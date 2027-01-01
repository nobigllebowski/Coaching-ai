import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  SUPPORTED_LANGUAGES,
  LEVEL_METADATA,
  getLanguageDefinition,
} from './src/config/languages.ts';
import { requireFirebaseAuth } from './server/firebaseAuth.ts';
import {
  INPUT_SAMPLE_RATE,
  LIVE_MODEL,
  LIVE_WS_PATH,
  OUTPUT_SAMPLE_RATE,
  attachLiveVoiceServer,
  buildTutorSystemInstruction,
  liveConfigSchema,
} from './server/liveBridge.ts';
import {
  analyzeSessionSchema,
  analyzeSessionWithGemini,
  evaluateActiveRecallAnswer,
  evaluateRecallSchema,
  generateActiveRecallQuiz,
  generateRecallSchema,
  prepareAdaptiveSessionWithGemini,
  prepareSessionSchema,
} from './server/teachingEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Shared Gemini text client (server-side only)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated module-scope Gemini Live client (v1beta required for BidiGenerateContent)
// Ready for Phase 2 real-time bidirectional audio streaming via liveAi.live.connect
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    env: process.env.NODE_ENV || 'development',
    phase: 2,
    liveVoiceEnabled: Boolean(process.env.GEMINI_API_KEY),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    textModel: 'gemini-helium',
    liveModel: LIVE_MODEL,
    liveWsPath: LIVE_WS_PATH,
    audioStorageDefault: false,
  });
});

app.get('/api/languages', (_req, res) => {
  res.json({
    languages: SUPPORTED_LANGUAGES,
    levels: LEVEL_METADATA,
  });
});

app.post('/api/coach/live-config', requireFirebaseAuth, (req, res) => {
  const parsed = liveConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid live configuration payload' });
    return;
  }

  const langDef = getLanguageDefinition(parsed.data.languageCode);
  const systemInstruction = buildTutorSystemInstruction(parsed.data);

  res.json({
    phase: 2,
    liveReady: true,
    voiceStreamingActive: Boolean(process.env.GEMINI_API_KEY),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    model: LIVE_MODEL,
    apiVersion: 'v1beta',
    voiceName: langDef.voicePresetName,
    wsPath: LIVE_WS_PATH,
    inputAudioFormat: {
      mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}`,
      sampleRate: INPUT_SAMPLE_RATE,
    },
    outputAudioFormat: {
      mimeType: `audio/pcm;rate=${OUTPUT_SAMPLE_RATE}`,
      sampleRate: OUTPUT_SAMPLE_RATE,
    },
    storeAudioDefault: false,
    systemInstructionPreview: systemInstruction,
  });
});

app.post('/api/coach/prepare-session', requireFirebaseAuth, async (req, res) => {
  const parsed = prepareSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid session preparation request' });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server.',
    });
    return;
  }

  try {
    const result = await prepareAdaptiveSessionWithGemini(ai, parsed.data);
    res.json(result);
  } catch (err) {
    console.error('Gemini prepare-session error:', err instanceof Error ? err.message : err);
    res.status(502).json({
      error: 'Unable to prepare adaptive session objective with Gemini right now.',
    });
  }
});

app.post('/api/coach/analyze-session', requireFirebaseAuth, async (req, res) => {
  const parsed = analyzeSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid session analysis payload' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  try {
    const analysis = await analyzeSessionWithGemini(ai, parsed.data);
    res.json(analysis);
  } catch (err) {
    console.error('Gemini analyze-session error:', err instanceof Error ? err.message : err);
    res.status(502).json({ error: 'Unable to analyze this session right now.' });
  }
});

app.post('/api/coach/generate-recall', requireFirebaseAuth, async (req, res) => {
  const parsed = generateRecallSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid active recall generation request' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  try {
    const challenges = await generateActiveRecallQuiz(ai, parsed.data);
    res.json({ challenges });
  } catch (err) {
    console.error('Gemini generate-recall error:', err instanceof Error ? err.message : err);
    res.status(502).json({ error: 'Unable to generate active recall prompts right now.' });
  }
});

app.post('/api/coach/evaluate-recall', requireFirebaseAuth, async (req, res) => {
  const parsed = evaluateRecallSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid active recall evaluation payload' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }
  try {
    const evaluation = await evaluateActiveRecallAnswer(ai, parsed.data);
    res.json(evaluation);
  } catch (err) {
    console.error('Gemini evaluate-recall error:', err instanceof Error ? err.message : err);
    res.status(502).json({ error: 'Unable to evaluate answer right now.' });
  }
});

const server = http.createServer(app);

// Attach the real-time authenticated Gemini Live bidirectional WebSocket bridge.
attachLiveVoiceServer(server, liveAi);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    app.use('/@vite/client', (req, res, next) => {
      delete req.headers['if-none-match'];
      delete req.headers['if-modified-since'];
      res.setHeader('Cache-Control', 'no-store');
      next();
    });
    app.get('/dev-sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(
        "self.addEventListener('install', () => self.skipWaiting());" +
          "self.addEventListener('activate', () => { self.registration.unregister(); });",
      );
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false as const },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'manifest.webmanifest' ||
            base.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      }),
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Multilingual AI Coach server listening on http://localhost:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.info(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
