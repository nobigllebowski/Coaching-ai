import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MIC_WORKLET_CODE,
  PcmStreamPlayer,
  TARGET_INPUT_RATE,
  computeRms,
  createAudioContextCompatible,
  downsampleFloat32,
  float32ToPcm16,
  int16ToBase64,
} from '../lib/audioPcm.ts';
import type { ActivityMode, LanguageProfileRecord } from '../types/domain.ts';

export type LiveConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export type LiveMicState =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'muted'
  | 'denied'
  | 'interrupted_by_os';

export type LiveTurnState =
  | 'idle'
  | 'starting'
  | 'listening'
  | 'user_speaking'
  | 'ai_speaking'
  | 'paused';

export type LiveErrorCode =
  | 'mic_denied'
  | 'mic_unavailable'
  | 'auth_error'
  | 'quota_exceeded'
  | 'api_key_error'
  | 'model_unavailable'
  | 'connection_failed'
  | 'os_interrupted'
  | 'session_ended_unexpectedly'
  | null;

export interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  finalized: boolean;
  interrupted?: boolean;
  timestamp: number;
}

interface UseGeminiLiveSessionOptions {
  profile: LanguageProfileRecord;
  activityMode: ActivityMode;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  topicTitle?: string;
  scenario?: string;
  sessionObjective?: string;
  adaptiveContextSummary?: string;
  onSessionCompleted?: (payload: {
    languageCode: string;
    durationSeconds: number;
    transcript: LiveTranscriptItem[];
    topicTitle?: string;
    activityMode: ActivityMode;
  }) => Promise<void> | void;
}

const VAD_SPEECH_RMS_THRESHOLD = 0.018;
const VAD_BARGE_IN_RMS_THRESHOLD = 0.055;
const VAD_BARGE_IN_CONSECUTIVE_FRAMES = 3;
const VAD_HANGOVER_MS = 520;
const MAX_RECONNECT_ATTEMPTS = 4;

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export function useGeminiLiveSession({
  profile,
  activityMode,
  getIdToken,
  topicTitle,
  scenario,
  sessionObjective,
  adaptiveContextSummary,
  onSessionCompleted,
}: UseGeminiLiveSessionOptions) {
  const [connectionState, setConnectionState] = useState<LiveConnectionState>('disconnected');
  const [micState, setMicState] = useState<LiveMicState>('idle');
  const [turnState, setTurnState] = useState<LiveTurnState>('idle');
  const [errorCode, setErrorCode] = useState<LiveErrorCode>(null);
  const [errorDetail, setErrorDetail] = useState<string>('');
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [transcript, setTranscript] = useState<LiveTranscriptItem[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [voiceName, setVoiceName] = useState<string>('');
  const [modelName, setModelName] = useState<string>('gemini-4-live');
  const [reconnectAttempt, setReconnectAttempt] = useState<number>(0);
  const [iosBackgroundPaused, setIosBackgroundPaused] = useState<boolean>(false);

  // Refs used inside audio callbacks, WebSocket handlers, timers, and lifecycle events.
  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const playerRef = useRef<PcmStreamPlayer | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const scriptNodeRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const workletBlobUrlRef = useRef<string | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const sessionWantedRef = useRef(false);
  const fatalErrorRef = useRef(false);
  const sessionLanguageCodeRef = useRef(profile.languageCode);
  const mutedRef = useRef(false);
  const isAiSpeakingRef = useRef(false);
  const isUserSpeakingRef = useRef(false);
  const lastVoiceMsRef = useRef(0);
  const bargeInFramesRef = useRef(0);
  const resumptionHandleRef = useRef<string | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const durationTimerRef = useRef<number | null>(null);
  const sessionStartedAtRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const transcriptRef = useRef<LiveTranscriptItem[]>([]);
  const activeUserTurnIdRef = useRef<string | null>(null);
  const activeAiTurnIdRef = useRef<string | null>(null);
  const profileRef = useRef(profile);
  const activityModeRef = useRef<ActivityMode>(activityMode);
  const topicRef = useRef({ topicTitle, scenario, sessionObjective, adaptiveContextSummary });
  const getIdTokenRef = useRef(getIdToken);
  const onCompletedRef = useRef(onSessionCompleted);
  const lastLevelEmitRef = useRef(0);

  profileRef.current = profile;
  activityModeRef.current = activityMode;
  topicRef.current = { topicTitle, scenario, sessionObjective, adaptiveContextSummary };
  getIdTokenRef.current = getIdToken;
  onCompletedRef.current = onSessionCompleted;

  const updateTranscript = useCallback((updater: (prev: LiveTranscriptItem[]) => LiveTranscriptItem[]) => {
    setTranscript((prev) => {
      const next = updater(prev);
      transcriptRef.current = next;
      return next;
    });
  }, []);

  const appendTranscriptDelta = useCallback(
    (role: 'user' | 'assistant', delta: string, finished = false) => {
      if (!delta) return;
      const now = Date.now();
      const targetRef = role === 'user' ? activeUserTurnIdRef : activeAiTurnIdRef;
      const otherRef = role === 'user' ? activeAiTurnIdRef : activeUserTurnIdRef;

      // Finalize the opposite role's bubble when speaker flips.
      if (otherRef.current) {
        const finalizeId = otherRef.current;
        otherRef.current = null;
        updateTranscript((prev) =>
          prev.map((item) => (item.id === finalizeId ? { ...item, finalized: true } : item)),
        );
      }

      if (!targetRef.current) {
        const newId = `${role}_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        targetRef.current = finished ? null : newId;
        updateTranscript((prev) => [
          ...prev,
          {
            id: newId,
            role,
            text: delta,
            finalized: finished,
            timestamp: now,
          },
        ]);
      } else {
        const activeId = targetRef.current;
        if (finished) targetRef.current = null;
        updateTranscript((prev) =>
          prev.map((item) =>
            item.id === activeId
              ? {
                  ...item,
                  text: `${item.text}${delta}`,
                  finalized: finished,
                }
              : item,
          ),
        );
      }
    },
    [updateTranscript],
  );

  const finalizeTurn = useCallback(
    (role: 'user' | 'assistant' | 'all', interrupted = false) => {
      const idsToFinalize: string[] = [];
      if (role === 'user' || role === 'all') {
        if (activeUserTurnIdRef.current) {
          idsToFinalize.push(activeUserTurnIdRef.current);
          activeUserTurnIdRef.current = null;
        }
      }
      if (role === 'assistant' || role === 'all') {
        if (activeAiTurnIdRef.current) {
          idsToFinalize.push(activeAiTurnIdRef.current);
          activeAiTurnIdRef.current = null;
        }
      }
      if (idsToFinalize.length === 0) return;
      updateTranscript((prev) =>
        prev.map((item) =>
          idsToFinalize.includes(item.id)
            ? {
                ...item,
                finalized: true,
                interrupted: interrupted && item.role === 'assistant' ? true : item.interrupted,
              }
            : item,
        ),
      );
    },
    [updateTranscript],
  );

  const emitLevel = useCallback((next: number) => {
    const now = performance.now();
    if (now - lastLevelEmitRef.current >= 55 || next === 0) {
      lastLevelEmitRef.current = now;
      setAudioLevel(next);
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      if (nav.wakeLock && !wakeLockRef.current) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Optional enhancement; safe to ignore on browsers without Wake Lock.
    }
  }, []);

  const stopDurationTimer = useCallback(() => {
    if (durationTimerRef.current !== null) {
      window.clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
  }, []);

  const startDurationTimer = useCallback(() => {
    stopDurationTimer();
    if (!sessionStartedAtRef.current) {
      sessionStartedAtRef.current = Date.now();
    }
    durationTimerRef.current = window.setInterval(() => {
      if (sessionStartedAtRef.current) {
        const secs = Math.floor((Date.now() - sessionStartedAtRef.current) / 1000);
        elapsedRef.current = secs;
        setElapsedSeconds(secs);
      }
    }, 1000);
  }, [stopDurationTimer]);

  const stopMicPipeline = useCallback(() => {
    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (scriptNodeRef.current) {
      scriptNodeRef.current.onaudioprocess = null;
      scriptNodeRef.current.disconnect();
      scriptNodeRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    if (zeroGainRef.current) {
      zeroGainRef.current.disconnect();
      zeroGainRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (workletBlobUrlRef.current) {
      URL.revokeObjectURL(workletBlobUrlRef.current);
      workletBlobUrlRef.current = null;
    }
  }, []);

  const disposeAudioContexts = useCallback(() => {
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const interruptAiLocally = useCallback(
    (notifyServer: boolean) => {
      if (playerRef.current) {
        playerRef.current.stopAll();
      }
      isAiSpeakingRef.current = false;
      finalizeTurn('assistant', true);
      if (notifyServer && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'interrupt' }));
      }
      if (sessionWantedRef.current && !mutedRef.current) {
        setTurnState(isUserSpeakingRef.current ? 'user_speaking' : 'listening');
      }
    },
    [finalizeTurn],
  );

  const processMicChunk = useCallback(
    (rawSamples: Float32Array, nativeRate: number) => {
      if (!sessionWantedRef.current || mutedRef.current) {
        return;
      }

      const rms = computeRms(rawSamples);
      const now = Date.now();

      // Local VAD + visual amplitude feedback.
      if (!isAiSpeakingRef.current) {
        emitLevel(Math.min(1, rms * 8));
      }

      if (rms >= VAD_SPEECH_RMS_THRESHOLD) {
        lastVoiceMsRef.current = now;
        if (!isUserSpeakingRef.current && !isAiSpeakingRef.current) {
          isUserSpeakingRef.current = true;
          setTurnState('user_speaking');
        }
      } else if (isUserSpeakingRef.current && now - lastVoiceMsRef.current > VAD_HANGOVER_MS) {
        isUserSpeakingRef.current = false;
        if (!isAiSpeakingRef.current && !mutedRef.current) {
          setTurnState('listening');
        }
      }

      // Guarded sustained barge-in: immediately halts queued AI audio when learner clearly speaks over coach.
      if (isAiSpeakingRef.current) {
        if (rms >= VAD_BARGE_IN_RMS_THRESHOLD) {
          bargeInFramesRef.current += 1;
          if (bargeInFramesRef.current >= VAD_BARGE_IN_CONSECUTIVE_FRAMES) {
            bargeInFramesRef.current = 0;
            interruptAiLocally(false);
          }
        } else {
          bargeInFramesRef.current = 0;
        }
      } else {
        bargeInFramesRef.current = 0;
      }

      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        return;
      }

      const downsampled = downsampleFloat32(rawSamples, nativeRate, TARGET_INPUT_RATE);
      const pcm16 = float32ToPcm16(downsampled);
      const base64 = int16ToBase64(pcm16);

      ws.send(
        JSON.stringify({
          type: 'audio',
          data: base64,
        }),
      );
    },
    [emitLevel, interruptAiLocally],
  );

  const attachMicrophoneCapture = useCallback(async (): Promise<boolean> => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicState('denied');
      setErrorCode('mic_unavailable');
      return false;
    }

    setMicState('requesting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicState('denied');
        setErrorCode('mic_denied');
      } else {
        setMicState('denied');
        setErrorCode('mic_unavailable');
      }
      return false;
    }

    if (!sessionWantedRef.current) {
      for (const track of stream.getTracks()) track.stop();
      return false;
    }

    mediaStreamRef.current = stream;

    // Detect iOS calls, Siri, or Control Center interrupting the microphone track.
    const audioTrack = stream.getAudioTracks()[0];
    if (audioTrack) {
      audioTrack.addEventListener('ended', () => {
        if (sessionWantedRef.current) {
          setMicState('interrupted_by_os');
          setErrorCode('os_interrupted');
          setTurnState('paused');
        }
      });
      audioTrack.addEventListener('mute', () => {
        if (sessionWantedRef.current) {
          setMicState('interrupted_by_os');
        }
      });
      audioTrack.addEventListener('unmute', () => {
        if (sessionWantedRef.current && !mutedRef.current) {
          setMicState('active');
          setErrorCode((prev) => (prev === 'os_interrupted' ? null : prev));
          setTurnState(isAiSpeakingRef.current ? 'ai_speaking' : 'listening');
        }
      });
    }

    const inputCtx = inputCtxRef.current ?? createAudioContextCompatible();
    inputCtxRef.current = inputCtx;
    if (inputCtx.state === 'suspended') {
      await inputCtx.resume().catch(() => {});
    }

    const source = inputCtx.createMediaStreamSource(stream);
    sourceNodeRef.current = source;

    // Keep graph connected through a zero-gain sink so iOS WebKit keeps firing process callbacks without feedback.
    const zeroGain = inputCtx.createGain();
    zeroGain.gain.value = 0;
    zeroGain.connect(inputCtx.destination);
    zeroGainRef.current = zeroGain;

    let workletLoaded = false;
    if (inputCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        const blob = new Blob([MIC_WORKLET_CODE], { type: 'application/javascript' });
        const blobUrl = URL.createObjectURL(blob);
        workletBlobUrlRef.current = blobUrl;
        await inputCtx.audioWorklet.addModule(blobUrl);
        if (!sessionWantedRef.current) return false;
        const workletNode = new AudioWorkletNode(inputCtx, 'pcm-capture-processor');
        workletNode.port.onmessage = (event) => {
          const data = event.data as { samples?: Float32Array; sampleRate?: number };
          if (data?.samples && data.sampleRate) {
            processMicChunk(data.samples, data.sampleRate);
          }
        };
        source.connect(workletNode);
        workletNode.connect(zeroGain);
        workletNodeRef.current = workletNode;
        workletLoaded = true;
      } catch {
        // Fallback to ScriptProcessorNode below for older Safari / restricted contexts.
        if (workletBlobUrlRef.current) {
          URL.revokeObjectURL(workletBlobUrlRef.current);
          workletBlobUrlRef.current = null;
        }
      }
    }

    if (!workletLoaded) {
      const scriptNode = inputCtx.createScriptProcessor(4096, 1, 1);
      scriptNode.onaudioprocess = (event) => {
        const samples = event.inputBuffer.getChannelData(0);
        processMicChunk(samples, inputCtx.sampleRate);
      };
      source.connect(scriptNode);
      scriptNode.connect(zeroGain);
      scriptNodeRef.current = scriptNode;
    }

    setMicState(mutedRef.current ? 'muted' : 'active');
    return true;
  }, [processMicChunk]);

  const openWebSocket = useCallback(
    async (isReconnect: boolean) => {
      if (!sessionWantedRef.current) return;

      clearReconnectTimer();
      setConnectionState(isReconnect ? 'reconnecting' : 'connecting');

      const token = await getIdTokenRef.current(isReconnect);
      if (!sessionWantedRef.current) return;
      if (!token) {
        setConnectionState('error');
        setErrorCode('auth_error');
        return;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live-voice`);
      wsRef.current = ws;

      let receivedSessionReady = false;
      let deliberateClose = false;

      ws.onopen = () => {
        if (!sessionWantedRef.current) {
          deliberateClose = true;
          ws.close(1000, 'Cancelled');
          return;
        }
        const p = profileRef.current;
        ws.send(
          JSON.stringify({
            type: 'start_session',
            idToken: token,
            config: {
              languageCode: p.languageCode,
              variantCode: p.variantCode,
              currentLevel: p.currentLevel,
              targetLevel: p.targetLevel,
              explanationLanguage: p.explanationLanguage,
              tutorStyle: p.tutorStyle,
              speechPace: p.speechPace,
              correctionMode: p.correctionMode,
              activityMode: activityModeRef.current,
              primaryGoalText: p.primaryGoalText || undefined,
            },
            resumptionHandle: isReconnect ? (resumptionHandleRef.current ?? undefined) : undefined,
            greetOnStart: !isReconnect,
            topicTitle: topicRef.current.topicTitle || undefined,
            scenario: topicRef.current.scenario || undefined,
            sessionObjective: topicRef.current.sessionObjective || undefined,
            adaptiveContextSummary: topicRef.current.adaptiveContextSummary || undefined,
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: {
          type: string;
          data?: string;
          text?: string;
          finished?: boolean;
          voiceName?: string;
          model?: string;
          handle?: string | null;
          code?: string;
          message?: string;
          retryable?: boolean;
          resumable?: boolean;
          reason?: string;
        };
        try {
          msg = JSON.parse(event.data as string);
        } catch {
          return;
        }

        switch (msg.type) {
          case 'session_ready':
            receivedSessionReady = true;
            reconnectAttemptsRef.current = 0;
            setReconnectAttempt(0);
            setConnectionState('connected');
            setErrorCode(null);
            setErrorDetail('');
            if (msg.voiceName) setVoiceName(msg.voiceName);
            if (msg.model) setModelName(msg.model);
            setTurnState(mutedRef.current ? 'paused' : 'listening');
            startDurationTimer();
            break;

          case 'resumption_update':
            if (msg.handle) {
              resumptionHandleRef.current = msg.handle;
            }
            break;

          case 'go_away':
            if (msg.handle) {
              resumptionHandleRef.current = msg.handle;
            }
            if (sessionWantedRef.current) {
              deliberateClose = true;
              ws.close(1000, 'Rotating live session');
              void openWebSocket(true);
            }
            break;

          case 'ai_turn_start':
            isAiSpeakingRef.current = true;
            setTurnState('ai_speaking');
            break;

          case 'audio':
            if (msg.data && playerRef.current) {
              playerRef.current.enqueueBase64(msg.data);
            }
            break;

          case 'input_transcript':
            if (msg.text) {
              appendTranscriptDelta('user', msg.text, Boolean(msg.finished));
            }
            break;

          case 'output_transcript':
            if (msg.text) {
              appendTranscriptDelta('assistant', msg.text, Boolean(msg.finished));
            }
            break;

          case 'interrupted':
            if (playerRef.current) {
              playerRef.current.stopAll();
            }
            isAiSpeakingRef.current = false;
            finalizeTurn('assistant', true);
            if (sessionWantedRef.current && !mutedRef.current) {
              setTurnState(isUserSpeakingRef.current ? 'user_speaking' : 'listening');
            }
            break;

          case 'turn_complete':
            finalizeTurn('all', false);
            if (!playerRef.current?.isPlaying) {
              isAiSpeakingRef.current = false;
              if (sessionWantedRef.current && !mutedRef.current) {
                setTurnState('listening');
              }
            }
            break;

          case 'error':
            if (msg.message) setErrorDetail(msg.message);
            if (msg.code === 'unauthorized') {
              fatalErrorRef.current = true;
              sessionWantedRef.current = false;
              setConnectionState('error');
              setErrorCode('auth_error');
            } else if (msg.code === 'quota_exceeded') {
              fatalErrorRef.current = true;
              sessionWantedRef.current = false;
              setConnectionState('error');
              setErrorCode('quota_exceeded');
            } else if (msg.code === 'api_key_error' || msg.code === 'gemini_not_configured') {
              fatalErrorRef.current = true;
              sessionWantedRef.current = false;
              setConnectionState('error');
              setErrorCode('api_key_error');
            } else if (msg.code === 'model_unavailable') {
              fatalErrorRef.current = true;
              sessionWantedRef.current = false;
              setConnectionState('error');
              setErrorCode('model_unavailable');
            } else {
              setErrorCode('connection_failed');
            }
            break;

          case 'session_closed':
            if (msg.handle) {
              resumptionHandleRef.current = msg.handle;
            }
            if (msg.reason === 'client_ended' || !sessionWantedRef.current) {
              deliberateClose = true;
            }
            break;
        }
      };

      ws.onerror = () => {
        if (!sessionWantedRef.current) return;
        setConnectionState('error');
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        finalizeTurn('all', false);

        if (deliberateClose || !sessionWantedRef.current) {
          if (!sessionWantedRef.current && !fatalErrorRef.current) {
            setConnectionState('disconnected');
          }
          return;
        }

        // Exponential backoff auto-reconnect using resumptionHandle when available.
        if (reconnectAttemptsRef.current < MAX_RECONNECT_ATTEMPTS) {
          const nextAttempt = reconnectAttemptsRef.current + 1;
          reconnectAttemptsRef.current = nextAttempt;
          setReconnectAttempt(nextAttempt);
          setConnectionState('reconnecting');
          const delayMs = receivedSessionReady ? 800 : Math.min(8000, 1000 * 2 ** (nextAttempt - 1));
          reconnectTimerRef.current = window.setTimeout(() => {
            void openWebSocket(true);
          }, delayMs);
        } else {
          sessionWantedRef.current = false;
          stopMicPipeline();
          stopDurationTimer();
          releaseWakeLock();
          setConnectionState('error');
          setMicState('idle');
          setTurnState('idle');
          setErrorCode('session_ended_unexpectedly');
        }
      };
    },
    [
      appendTranscriptDelta,
      clearReconnectTimer,
      finalizeTurn,
      releaseWakeLock,
      startDurationTimer,
      stopDurationTimer,
      stopMicPipeline,
    ],
  );

  const endSession = useCallback(
    async (notifyCompleted = true) => {
      const wasActive = sessionWantedRef.current || connectionState !== 'disconnected';
      const durationSeconds = elapsedRef.current;
      const finalTranscript = [...transcriptRef.current];
      const topicAtStart = topicRef.current.topicTitle;

      const finishedLanguageCode = sessionLanguageCodeRef.current;

      sessionWantedRef.current = false;
      fatalErrorRef.current = false;
      mutedRef.current = false;
      isAiSpeakingRef.current = false;
      isUserSpeakingRef.current = false;
      resumptionHandleRef.current = null;
      reconnectAttemptsRef.current = 0;
      setReconnectAttempt(0);
      setIosBackgroundPaused(false);
      clearReconnectTimer();
      stopDurationTimer();
      releaseWakeLock();

      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'end_session' }));
          }
          wsRef.current.close(1000, 'Ended by user');
        } catch {
          // Ignore close errors
        }
        wsRef.current = null;
      }

      stopMicPipeline();
      disposeAudioContexts();
      finalizeTurn('all', false);

      setConnectionState('disconnected');
      setMicState('idle');
      setTurnState('idle');
      setAudioLevel(0);
      sessionStartedAtRef.current = null;
      elapsedRef.current = 0;
      setElapsedSeconds(0);

      if (notifyCompleted && wasActive && (durationSeconds >= 5 || finalTranscript.length > 0)) {
        await onCompletedRef.current?.({
          languageCode: finishedLanguageCode,
          durationSeconds,
          transcript: finalTranscript,
          topicTitle: topicAtStart,
          activityMode: activityModeRef.current,
        });
      }
    },
    [
      clearReconnectTimer,
      connectionState,
      disposeAudioContexts,
      finalizeTurn,
      releaseWakeLock,
      stopDurationTimer,
      stopMicPipeline,
    ],
  );

  const startSession = useCallback(async () => {
    if (sessionWantedRef.current) {
      await endSession(true);
      return;
    }

    setErrorCode(null);
    setErrorDetail('');
    setIosBackgroundPaused(false);
    setTranscript([]);
    transcriptRef.current = [];
    activeUserTurnIdRef.current = null;
    activeAiTurnIdRef.current = null;
    resumptionHandleRef.current = null;
    reconnectAttemptsRef.current = 0;
    setReconnectAttempt(0);
    sessionStartedAtRef.current = null;
    elapsedRef.current = 0;
    setElapsedSeconds(0);
    mutedRef.current = false;
    fatalErrorRef.current = false;
    sessionLanguageCodeRef.current = profileRef.current.languageCode;
    sessionWantedRef.current = true;
    setTurnState('starting');
    setConnectionState('connecting');

    // Create and resume BOTH AudioContexts synchronously inside the tap gesture for iOS Safari/PWA.
    try {
      const inputCtx = createAudioContextCompatible();
      const outputCtx = createAudioContextCompatible();
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      playerRef.current = new PcmStreamPlayer(
        outputCtx,
        (playing) => {
          isAiSpeakingRef.current = playing;
          if (playing) {
            setTurnState('ai_speaking');
          } else if (sessionWantedRef.current) {
            setTurnState(
              mutedRef.current
                ? 'paused'
                : isUserSpeakingRef.current
                  ? 'user_speaking'
                  : 'listening',
            );
          }
        },
        (level) => {
          if (isAiSpeakingRef.current) {
            emitLevel(level);
          }
        },
      );

      void inputCtx.resume().catch(() => {});
      void outputCtx.resume().catch(() => {});
    } catch {
      sessionWantedRef.current = false;
      setConnectionState('error');
      setErrorCode('mic_unavailable');
      return;
    }

    void requestWakeLock();

    const micReady = await attachMicrophoneCapture();
    if (!micReady) {
      sessionWantedRef.current = false;
      stopMicPipeline();
      disposeAudioContexts();
      releaseWakeLock();
      setConnectionState('error');
      setTurnState('idle');
      return;
    }

    await openWebSocket(false);
  }, [
    attachMicrophoneCapture,
    disposeAudioContexts,
    emitLevel,
    endSession,
    openWebSocket,
    releaseWakeLock,
    requestWakeLock,
    stopMicPipeline,
  ]);

  const toggleMute = useCallback(() => {
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMicState(nextMuted ? 'muted' : 'active');
    if (nextMuted) {
      isUserSpeakingRef.current = false;
      emitLevel(0);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'audio_stream_end' }));
      }
      if (!isAiSpeakingRef.current) {
        setTurnState('paused');
      }
    } else if (!isAiSpeakingRef.current) {
      setTurnState('listening');
    }
  }, [emitLevel]);

  const interruptAi = useCallback(() => {
    interruptAiLocally(true);
  }, [interruptAiLocally]);

  const sendTextTurn = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
      if (isAiSpeakingRef.current) {
        interruptAiLocally(false);
      }
      appendTranscriptDelta('user', clean, true);
      wsRef.current.send(JSON.stringify({ type: 'text_message', text: clean }));
    },
    [appendTranscriptDelta, interruptAiLocally],
  );

  // Keep English and Romanian live sessions strictly isolated if the active language changes.
  const prevLangRef = useRef(profile.languageCode);
  useEffect(() => {
    if (prevLangRef.current !== profile.languageCode) {
      prevLangRef.current = profile.languageCode;
      if (sessionWantedRef.current) {
        void endSession(true);
      }
      setTranscript([]);
      transcriptRef.current = [];
      resumptionHandleRef.current = null;
    }
  }, [profile.languageCode, endSession]);

  // Sync live session context only when learner actually modifies level/pace/style mid-call.
  const lastConfigKeyRef = useRef('');
  useEffect(() => {
    const configPayload = {
      languageCode: profile.languageCode,
      variantCode: profile.variantCode,
      currentLevel: profile.currentLevel,
      targetLevel: profile.targetLevel,
      explanationLanguage: profile.explanationLanguage,
      tutorStyle: profile.tutorStyle,
      speechPace: profile.speechPace,
      correctionMode: profile.correctionMode,
      activityMode,
      primaryGoalText: profile.primaryGoalText || undefined,
    };
    const key = JSON.stringify(configPayload);
    if (connectionState !== 'connected') {
      lastConfigKeyRef.current = key;
      return;
    }
    if (key === lastConfigKeyRef.current) return;
    lastConfigKeyRef.current = key;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'update_config',
          config: configPayload,
        }),
      );
    }
  }, [
    connectionState,
    activityMode,
    profile.languageCode,
    profile.variantCode,
    profile.currentLevel,
    profile.targetLevel,
    profile.explanationLanguage,
    profile.tutorStyle,
    profile.speechPace,
    profile.correctionMode,
    profile.primaryGoalText,
  ]);

  // iOS Safari / PWA background & pagehide lifecycle safety.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!sessionWantedRef.current) return;
      if (document.visibilityState === 'hidden') {
        setIosBackgroundPaused(true);
      } else {
        setIosBackgroundPaused(false);
        void inputCtxRef.current?.resume().catch(() => {});
        void outputCtxRef.current?.resume().catch(() => {});
        void requestWakeLock();
      }
    };

    const handlePageHide = () => {
      if (sessionWantedRef.current) {
        void endSession(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [endSession, requestWakeLock]);

  // Tear down cleanly on unmount.
  useEffect(() => {
    return () => {
      sessionWantedRef.current = false;
      clearReconnectTimer();
      stopDurationTimer();
      releaseWakeLock();
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, 'Unmount');
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }
      stopMicPipeline();
      disposeAudioContexts();
    };
  }, [clearReconnectTimer, disposeAudioContexts, releaseWakeLock, stopDurationTimer, stopMicPipeline]);

  const isSessionActive =
    connectionState === 'connecting' ||
    connectionState === 'connected' ||
    connectionState === 'reconnecting';

  return {
    connectionState,
    micState,
    turnState,
    isSessionActive,
    isMuted: micState === 'muted',
    errorCode,
    errorDetail,
    audioLevel,
    transcript,
    elapsedSeconds,
    voiceName,
    modelName,
    reconnectAttempt,
    iosBackgroundPaused,
    startSession,
    endSession,
    toggleMute,
    interruptAi,
    sendTextTurn,
  };
}
