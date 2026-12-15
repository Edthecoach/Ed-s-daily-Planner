import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  ALLOWED_CHAT_MODELS,
  attachLiveTranscriptionSession,
  formatGeminiError,
  isSupportedAudioMimeType,
  ROLE_SYSTEM_INSTRUCTIONS,
  streamGeminiChat,
  transcribeAudioBuffer,
  type AssistantRoleId,
  type ChatTurnInput,
  type GeminiChatModelId,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Multi-turn streaming Gemini chat (SSE)
  app.post('/api/gemini/chat', async (req, res) => {
    const body = req.body as {
      model?: string;
      roleId?: string;
      history?: unknown;
      message?: unknown;
      plannerContext?: unknown;
      customSystemInstruction?: unknown;
    };

    const rawModel = (body?.model || 'gemini-4-neon') as GeminiChatModelId;
    if (!ALLOWED_CHAT_MODELS.has(rawModel)) {
      res.status(400).json({ error: 'Unsupported model selected.' });
      return;
    }

    const rawRole = (body?.roleId || 'interactive-coach') as AssistantRoleId;
    const roleId: AssistantRoleId = Object.prototype.hasOwnProperty.call(
      ROLE_SYSTEM_INSTRUCTIONS,
      rawRole
    )
      ? rawRole
      : 'interactive-coach';

    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const history: ChatTurnInput[] = Array.isArray(body?.history)
      ? body.history
          .filter(
            (item): item is ChatTurnInput =>
              Boolean(item) &&
              typeof item === 'object' &&
              ((item as ChatTurnInput).role === 'user' ||
                (item as ChatTurnInput).role === 'model') &&
              typeof (item as ChatTurnInput).text === 'string'
          )
          .slice(-30)
      : [];

    const plannerContext =
      typeof body?.plannerContext === 'string' ? body.plannerContext : undefined;
    const customSystemInstruction =
      typeof body?.customSystemInstruction === 'string'
        ? body.customSystemInstruction.trim().slice(0, 2500)
        : undefined;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      await streamGeminiChat({
        model: rawModel,
        roleId,
        history,
        message: message.slice(0, 12000),
        plannerContext,
        customSystemInstruction,
        onChunk: (chunkText) => {
          writeEvent({ text: chunkText });
        },
        onProposedActions: (proposedActions) => {
          writeEvent({ proposedActions });
        },
      });
      writeEvent({ done: true });
    } catch (error) {
      const formatted = formatGeminiError(error);
      writeEvent({ error: formatted.message, status: formatted.status });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Pre-recorded or uploaded audio file transcription via gemini-3.5-transcribe
  app.post('/api/gemini/transcribe', async (req, res) => {
    const body = req.body as {
      audioBase64?: unknown;
      mimeType?: unknown;
      prompt?: unknown;
    };

    const audioBase64 =
      typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType =
      typeof body?.mimeType === 'string' ? body.mimeType.trim() : '';
    const prompt =
      typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 500) : undefined;

    if (!audioBase64 || !mimeType) {
      res.status(400).json({ error: 'Audio data and MIME type are required.' });
      return;
    }

    if (!isSupportedAudioMimeType(mimeType)) {
      res.status(400).json({
        error: `Unsupported audio format (${mimeType}). Please use MP3, WAV, M4A, OGG, FLAC, or WebM audio.`,
      });
      return;
    }

    // ~22MB raw audio cap (~30MB base64)
    if (audioBase64.length > 30 * 1024 * 1024) {
      res.status(413).json({
        error: 'Audio file is too large. Please keep recordings under 20 MB.',
      });
      return;
    }

    try {
      const text = await transcribeAudioBuffer({
        audioBase64,
        mimeType,
        prompt,
      });
      res.json({ text });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const server = http.createServer(app);

  // WebSocket bridge for Live API real-time microphone transcription (gemini-3.5-transcribe-live)
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname === '/api/live-transcribe') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        attachLiveTranscriptionSession(ws);
      });
      return;
    }

    // Let Vite's own WebSocket listener handle dev client connections (vite-hmr / vite-ping)
    const protocol = request.headers['sec-websocket-protocol'];
    if (!IS_PROD && (protocol === 'vite-hmr' || protocol === 'vite-ping')) {
      return;
    }

    socket.destroy();
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: {
          server,
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Cadence server:', err);
  process.exit(1);
});
