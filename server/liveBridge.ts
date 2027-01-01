import type http from 'http';
import {
  ActivityHandling,
  EndSensitivity,
  Modality,
  StartSensitivity,
  type GoogleGenAI,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { getLanguageDefinition } from '../src/config/languages.ts';
import {
  isAllowedWebSocketOrigin,
  verifyFirebaseIdToken,
  type VerifiedFirebaseUser,
} from './firebaseAuth.ts';
import {
  activityModeSchema,
  buildComprehensiveTutorInstruction,
  correctionModeSchema,
} from './teachingEngine.ts';

export const LIVE_MODEL = 'gemini-4-live';
export const LIVE_WS_PATH = '/api/live-voice';
export const INPUT_SAMPLE_RATE = 16000;
export const OUTPUT_SAMPLE_RATE = 24000;

const MAX_FRAME_BYTES = 96 * 1024;
const AUTH_TIMEOUT_MS = 12_000;
const HEARTBEAT_INTERVAL_MS = 25_000;
const MAX_CONCURRENT_SESSIONS_PER_USER = 2;
const MAX_MESSAGES_PER_SECOND = 40;
const MAX_SESSION_DURATION_MS = 45 * 60 * 1000;

const levelSchema = z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
const uiLangSchema = z.enum(['ru', 'en', 'ro']);
const tutorStyleSchema = z.enum(['supportive', 'conversational', 'structured']);
const speechPaceSchema = z.enum(['slow', 'natural', 'brisk']);

export const liveConfigSchema = z.object({
  languageCode: z.string().min(2).max(10).regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  variantCode: z.string().min(2).max(16).optional(),
  currentLevel: levelSchema,
  targetLevel: levelSchema,
  explanationLanguage: uiLangSchema,
  tutorStyle: tutorStyleSchema.default('supportive'),
  speechPace: speechPaceSchema.default('natural'),
  correctionMode: correctionModeSchema.default('balanced'),
  activityMode: activityModeSchema.default('free_conversation'),
  primaryGoalText: z.string().max(280).optional(),
});

export type LiveSessionConfig = z.infer<typeof liveConfigSchema>;

const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('start_session'),
    idToken: z.string().min(20).max(8192),
    config: liveConfigSchema,
    resumptionHandle: z.string().max(4096).optional(),
    greetOnStart: z.boolean().optional(),
    topicTitle: z.string().max(160).optional(),
    scenario: z.string().max(600).optional(),
    sessionObjective: z.string().max(320).optional(),
    adaptiveContextSummary: z.string().max(900).optional(),
  }),
  z.object({
    type: z.literal('audio'),
    data: z.string().min(4).max(65536),
  }),
  z.object({
    type: z.literal('audio_stream_end'),
  }),
  z.object({
    type: z.literal('interrupt'),
  }),
  z.object({
    type: z.literal('text_message'),
    text: z.string().min(1).max(1200),
  }),
  z.object({
    type: z.literal('update_config'),
    config: liveConfigSchema,
  }),
  z.object({
    type: z.literal('end_session'),
  }),
  z.object({
    type: z.literal('ping'),
  }),
]);

export function buildTutorSystemInstruction(
  input: LiveSessionConfig,
  topicTitle?: string,
  scenario?: string,
  sessionObjective?: string,
  adaptiveContextSummary?: string,
): string {
  return buildComprehensiveTutorInstruction({
    languageCode: input.languageCode,
    currentLevel: input.currentLevel,
    targetLevel: input.targetLevel,
    explanationLanguage: input.explanationLanguage,
    tutorStyle: input.tutorStyle,
    speechPace: input.speechPace,
    correctionMode: input.correctionMode,
    activityMode: input.activityMode,
    primaryGoalText: input.primaryGoalText,
    topicTitle,
    scenario,
    sessionObjective,
    adaptiveContextSummary,
  });
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function formatUpstreamError(error: unknown): { code: string; message: string; retryable: boolean } {
  const raw = error instanceof Error ? error.message : String(error ?? 'Unknown error');
  const lower = raw.toLowerCase();

  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      code: 'quota_exceeded',
      message: 'Gemini Live quota limit reached. Please retry shortly or check your API plan.',
      retryable: true,
    };
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key')) {
    return {
      code: 'api_key_error',
      message: 'Server Gemini credentials were rejected. Check GEMINI_API_KEY in Secrets.',
      retryable: false,
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      code: 'model_unavailable',
      message: 'The requested Gemini Live model is unavailable on this endpoint.',
      retryable: false,
    };
  }
  return {
    code: 'live_connection_error',
    message: 'Unable to maintain the Gemini Live voice session right now.',
    retryable: true,
  };
}

export function attachLiveVoiceServer(server: http.Server, liveAi: GoogleGenAI): WebSocketServer {
  const activeSessionsByUser = new Map<string, number>();

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_FRAME_BYTES,
  });

  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      return;
    }
    if (pathname !== LIVE_WS_PATH) {
      return;
    }
    if (!isAllowedWebSocketOrigin(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (clientWs) => {
    let authedUser: VerifiedFirebaseUser | null = null;
    let liveSession: Session | null = null;
    let sessionOpening = false;
    let closed = false;
    let isAlive = true;
    let countedForUser = false;
    let maxDurationTimer: NodeJS.Timeout | null = null;
    let latestResumptionHandle: string | null = null;
    let activeTurnOutputStarted = false;
    let suppressUntilTurnComplete = false;

    // Lightweight per-second sliding rate limiter for client messages.
    let rateWindowStart = Date.now();
    let rateCount = 0;

    const releaseUserSlot = () => {
      if (countedForUser && authedUser) {
        const current = activeSessionsByUser.get(authedUser.uid) ?? 1;
        if (current <= 1) {
          activeSessionsByUser.delete(authedUser.uid);
        } else {
          activeSessionsByUser.set(authedUser.uid, current - 1);
        }
        countedForUser = false;
      }
    };

    const cleanup = (reason?: string) => {
      if (closed) return;
      closed = true;
      clearTimeout(authTimer);
      clearInterval(heartbeatTimer);
      if (maxDurationTimer) {
        clearTimeout(maxDurationTimer);
        maxDurationTimer = null;
      }
      releaseUserSlot();

      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Session may already be closed
        }
        liveSession = null;
      }

      if (reason && clientWs.readyState === WebSocket.OPEN) {
        sendJson(clientWs, { type: 'session_closed', reason });
      }
    };

    const authTimer = setTimeout(() => {
      if (!authedUser && !closed) {
        sendJson(clientWs, {
          type: 'error',
          code: 'auth_timeout',
          message: 'Authentication handshake timed out.',
          retryable: true,
        });
        clientWs.close(4001, 'Auth timeout');
        cleanup();
      }
    }, AUTH_TIMEOUT_MS);

    const heartbeatTimer = setInterval(() => {
      if (closed) return;
      if (!isAlive) {
        clientWs.terminate();
        cleanup();
        return;
      }
      isAlive = false;
      try {
        clientWs.ping();
      } catch {
        cleanup();
      }
    }, HEARTBEAT_INTERVAL_MS);

    clientWs.on('pong', () => {
      isAlive = true;
    });

    clientWs.on('close', () => {
      cleanup();
    });

    clientWs.on('error', () => {
      cleanup();
    });

    sendJson(clientWs, {
      type: 'channel_ready',
      phase: 2,
      model: LIVE_MODEL,
      apiVersion: 'v1beta',
      voiceStreamingEnabled: Boolean(process.env.GEMINI_API_KEY),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      inputSampleRate: INPUT_SAMPLE_RATE,
      outputSampleRate: OUTPUT_SAMPLE_RATE,
      requiresAuthHandshake: true,
    });

    const handleStartSession = async (msg: Extract<z.infer<typeof clientMessageSchema>, { type: 'start_session' }>) => {
      if (liveSession || sessionOpening) {
        sendJson(clientWs, {
          type: 'error',
          code: 'session_already_active',
          message: 'Voice session is already active on this connection.',
          retryable: false,
        });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        sendJson(clientWs, {
          type: 'error',
          code: 'gemini_not_configured',
          message: 'GEMINI_API_KEY is not configured on the server.',
          retryable: false,
        });
        clientWs.close(4002, 'Gemini not configured');
        cleanup();
        return;
      }

      sessionOpening = true;
      try {
        const verified = await verifyFirebaseIdToken(msg.idToken);
        if (closed) return;

        const currentCount = activeSessionsByUser.get(verified.uid) ?? 0;
        if (currentCount >= MAX_CONCURRENT_SESSIONS_PER_USER) {
          sendJson(clientWs, {
            type: 'error',
            code: 'too_many_sessions',
            message: 'Too many active voice sessions for this account.',
            retryable: true,
          });
          clientWs.close(4003, 'Too many sessions');
          cleanup();
          return;
        }

        authedUser = verified;
        activeSessionsByUser.set(verified.uid, currentCount + 1);
        countedForUser = true;
        clearTimeout(authTimer);
      } catch (authErr) {
        console.warn(
          'Live WS auth rejected:',
          authErr instanceof Error ? authErr.message : 'invalid token',
        );
        sendJson(clientWs, {
          type: 'error',
          code: 'unauthorized',
          message: 'Authentication failed. Please sign in again.',
          retryable: false,
        });
        clientWs.close(4401, 'Unauthorized');
        cleanup();
        return;
      }

      const langDef = getLanguageDefinition(msg.config.languageCode);
      const systemInstruction = buildTutorSystemInstruction(
        msg.config,
        msg.topicTitle,
        msg.scenario,
        msg.sessionObjective,
        msg.adaptiveContextSummary,
      );

      // Adapt VAD sensitivity cleanly to learner pace so beginners have more thinking room.
      const startSensitivity = StartSensitivity.START_SENSITIVITY_HIGH;
      const endSensitivity =
        msg.config.currentLevel === 'A0' || msg.config.currentLevel === 'A1'
          ? EndSensitivity.END_SENSITIVITY_LOW
          : EndSensitivity.END_SENSITIVITY_HIGH;
      const silenceDurationMs =
        msg.config.currentLevel === 'A0'
          ? 1200
          : msg.config.currentLevel === 'A1'
            ? 950
            : 650;

      try {
        const session = await liveAi.live.connect({
          model: LIVE_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: langDef.voicePresetName,
                },
              },
            },
            systemInstruction,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            realtimeInputConfig: {
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity: startSensitivity,
                endOfSpeechSensitivity: endSensitivity,
                prefixPaddingMs: 220,
                silenceDurationMs,
              },
              activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS,
            },
            contextWindowCompression: {
              slidingWindow: {},
            },
            sessionResumption: msg.resumptionHandle
              ? { handle: msg.resumptionHandle }
              : {},
          },
          callbacks: {
            onopen: () => {
              // Handled right after connect() resolves with session reference.
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;

              const resumption = message.sessionResumptionUpdate;
              if (resumption?.resumable && resumption.newHandle) {
                latestResumptionHandle = resumption.newHandle;
                sendJson(clientWs, {
                  type: 'resumption_update',
                  handle: resumption.newHandle,
                });
              }

              if (message.goAway) {
                sendJson(clientWs, {
                  type: 'go_away',
                  timeLeft: message.goAway.timeLeft ?? null,
                  handle: latestResumptionHandle,
                });
              }

              const serverContent = message.serverContent;
              if (!serverContent) return;

              if (serverContent.interrupted) {
                activeTurnOutputStarted = false;
                suppressUntilTurnComplete = false;
                sendJson(clientWs, { type: 'interrupted' });
              }

              if (serverContent.inputTranscription?.text) {
                suppressUntilTurnComplete = false;
                sendJson(clientWs, {
                  type: 'input_transcript',
                  text: serverContent.inputTranscription.text,
                  finished: Boolean(serverContent.inputTranscription.finished),
                });
              }

              if (serverContent.outputTranscription?.text && !suppressUntilTurnComplete) {
                sendJson(clientWs, {
                  type: 'output_transcript',
                  text: serverContent.outputTranscription.text,
                  finished: Boolean(serverContent.outputTranscription.finished),
                });
              }

              const parts = serverContent.modelTurn?.parts ?? [];
              if (!suppressUntilTurnComplete) {
                for (const part of parts) {
                  if (part.inlineData?.data) {
                    if (!activeTurnOutputStarted) {
                      activeTurnOutputStarted = true;
                      sendJson(clientWs, { type: 'ai_turn_start' });
                    }
                    sendJson(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                      mimeType: part.inlineData.mimeType ?? `audio/pcm;rate=${OUTPUT_SAMPLE_RATE}`,
                    });
                  }
                }
              }

              if (serverContent.turnComplete) {
                activeTurnOutputStarted = false;
                suppressUntilTurnComplete = false;
                sendJson(clientWs, { type: 'turn_complete' });
              }
            },
            onerror: (event) => {
              if (closed) return;
              const formatted = formatUpstreamError(
                event instanceof Error ? event : (event as { message?: string })?.message ?? 'Live stream error',
              );
              console.error('Gemini Live upstream error:', formatted.code);
              sendJson(clientWs, {
                type: 'error',
                code: formatted.code,
                message: formatted.message,
                retryable: formatted.retryable,
              });
            },
            onclose: (event) => {
              if (closed) return;
              const reason = event?.reason || 'upstream_closed';
              console.info(`Gemini Live session closed (${event?.code ?? 'n/a'}): ${reason}`);
              sendJson(clientWs, {
                type: 'session_closed',
                reason,
                handle: latestResumptionHandle,
                resumable: Boolean(latestResumptionHandle) && event?.code !== 1000,
              });
              cleanup();
            },
          },
        });

        if (closed) {
          session.close();
          return;
        }

        liveSession = session;
        sessionOpening = false;

        maxDurationTimer = setTimeout(() => {
          sendJson(clientWs, {
            type: 'go_away',
            timeLeft: '0s',
            handle: latestResumptionHandle,
          });
        }, MAX_SESSION_DURATION_MS);

        sendJson(clientWs, {
          type: 'session_ready',
          model: LIVE_MODEL,
          languageCode: langDef.code,
          variantCode: msg.config.variantCode ?? langDef.defaultVariant,
          voiceName: langDef.voicePresetName,
          level: msg.config.currentLevel,
          inputSampleRate: INPUT_SAMPLE_RATE,
          outputSampleRate: OUTPUT_SAMPLE_RATE,
          resumed: Boolean(msg.resumptionHandle),
        });

        // Kick off a warm natural greeting when starting a brand-new conversation.
        if (msg.greetOnStart && !msg.resumptionHandle) {
          const kickoffPrompt = msg.topicTitle
            ? `Greet the learner warmly and start a brief natural voice conversation about "${msg.topicTitle}" adapted to level ${msg.config.currentLevel}.`
            : `Greet the learner warmly in character as their coach and invite them to say hello, adapted to level ${msg.config.currentLevel}.`;
          session.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: kickoffPrompt }] }],
            turnComplete: true,
          });
        }
      } catch (err) {
        sessionOpening = false;
        const formatted = formatUpstreamError(err);
        console.error('Failed to connect Gemini Live:', err instanceof Error ? err.message : err);
        sendJson(clientWs, {
          type: 'error',
          code: formatted.code,
          message: formatted.message,
          retryable: formatted.retryable,
        });
        cleanup();
      }
    };

    clientWs.on('message', (rawBuffer) => {
      if (closed) return;

      const now = Date.now();
      if (now - rateWindowStart >= 1000) {
        rateWindowStart = now;
        rateCount = 0;
      }
      rateCount += 1;
      if (rateCount > MAX_MESSAGES_PER_SECOND) {
        // Silently drop excess audio packets to protect upstream quota without crashing the call.
        return;
      }

      const rawByteLength = Array.isArray(rawBuffer)
        ? rawBuffer.reduce((sum, chunk) => sum + chunk.byteLength, 0)
        : rawBuffer instanceof ArrayBuffer
          ? rawBuffer.byteLength
          : Buffer.byteLength(rawBuffer);
      if (rawByteLength > MAX_FRAME_BYTES) {
        sendJson(clientWs, { type: 'error', code: 'payload_too_large', message: 'Payload too large', retryable: false });
        return;
      }

      let decoded: unknown;
      try {
        decoded = JSON.parse(rawBuffer.toString());
      } catch {
        sendJson(clientWs, { type: 'error', code: 'invalid_json', message: 'Invalid JSON payload', retryable: false });
        return;
      }

      const parsed = clientMessageSchema.safeParse(decoded);
      if (!parsed.success) {
        sendJson(clientWs, { type: 'error', code: 'invalid_message', message: 'Unsupported message format', retryable: false });
        return;
      }

      const msg = parsed.data;

      if (msg.type === 'ping') {
        sendJson(clientWs, { type: 'pong', ts: Date.now() });
        return;
      }

      if (msg.type === 'start_session') {
        void handleStartSession(msg);
        return;
      }

      if (!authedUser || !liveSession) {
        if (msg.type === 'end_session') {
          cleanup('client_ended');
          return;
        }
        sendJson(clientWs, {
          type: 'error',
          code: 'not_connected',
          message: 'Voice session is not active yet.',
          retryable: true,
        });
        return;
      }

      try {
        switch (msg.type) {
          case 'audio':
            liveSession.sendRealtimeInput({
              audio: {
                data: msg.data,
                mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}`,
              },
            });
            break;

          case 'audio_stream_end':
            liveSession.sendRealtimeInput({
              audioStreamEnd: true,
            });
            break;

          case 'interrupt':
            activeTurnOutputStarted = false;
            suppressUntilTurnComplete = true;
            sendJson(clientWs, { type: 'interrupted' });
            break;

          case 'text_message':
            suppressUntilTurnComplete = false;
            liveSession.sendRealtimeInput({
              text: msg.text,
            });
            break;

          case 'update_config': {
            const nextInstruction = buildTutorSystemInstruction(msg.config);
            liveSession.sendContextUpdate({ systemInstruction: nextInstruction });
            break;
          }

          case 'end_session':
            cleanup('client_ended');
            clientWs.close(1000, 'Session ended');
            break;
        }
      } catch (err) {
        console.warn('Error forwarding live input:', err instanceof Error ? err.message : err);
        sendJson(clientWs, {
          type: 'error',
          code: 'upstream_send_failed',
          message: 'Could not send audio to Gemini Live.',
          retryable: true,
        });
      }
    });
  });

  return wss;
}
