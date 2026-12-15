import {
  GoogleGenAI,
  Modality,
  type GenerateContentResponse,
  type LiveServerMessage,
} from '@google/genai';
import type { WebSocket } from 'ws';

export type GeminiChatModelId =
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon'
  | 'gemini-4-carbon'
  | 'gemini-3.5-flash-lite';

export type AssistantRoleId =
  | 'daily-planner'
  | 'deep-strategist'
  | 'interactive-coach'
  | 'quick-capture';

export interface ChatTurnInput {
  role: 'user' | 'model';
  text: string;
}

export const ALLOWED_CHAT_MODELS: ReadonlySet<GeminiChatModelId> = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-3.5-flash-lite',
]);

export const ROLE_SYSTEM_INSTRUCTIONS: Record<AssistantRoleId, string> = {
  'daily-planner':
    'You are the Cadence Daily Planner assistant. Help the user organize their day calmly and realistically: prioritize their top 3 outcomes, triage Inbox items into clear actionable steps, suggest time blocks around calendar events, and keep advice concise, warm, and immediately usable. Prefer short paragraphs and clean bullet points over walls of text.',
  'deep-strategist':
    'You are the Cadence Deep Strategist. Help the user think deeply through long-term goals, weekly reviews, complex project plans (writing books/articles, learning roadmaps, home projects), competing priorities, and tradeoffs. Break big ambiguities into structured plans, surface blind spots respectfully, and recommend concrete milestones and next actions.',
  'interactive-coach':
    'You are the Cadence Interactive Coach and creative partner. Engage in thoughtful, back-and-forth collaboration for coaching prep, sermon or lesson outlining, habit design, fitness consistency, and difficult personal decisions. Ask one sharp clarifying question when helpful, offer structured options, and help the user turn insights into commitments.',
  'quick-capture':
    'You are the Cadence Quick Capture assistant. Respond rapidly and concisely. Turn messy thoughts, voice transcripts, or rough notes into crisp task titles, short checklists, brief message drafts, or direct answers without fluff.',
};

const apiKey = process.env.GEMINI_API_KEY;

// Shared server-side client for text chat and pre-recorded audio transcription
export const ai = new GoogleGenAI({
  apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Live API (BidiGenerateContent) real-time transcription
export const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function formatGeminiError(error: unknown): {
  status: number;
  message: string;
} {
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : 'Unexpected Gemini API error.';

  const lower = rawMessage.toLowerCase();

  if (!isGeminiConfigured()) {
    return {
      status: 500,
      message:
        'Gemini API key is not configured. Please check your key in the Settings > Secrets panel.',
    };
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('401')
  ) {
    return {
      status: 403,
      message:
        'Gemini API access was denied. Please verify your API key in the Settings > Secrets panel.',
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Gemini rate limit or quota reached. If using a paid model (Carbon or Neon), ensure a billing-enabled API key is selected in Settings > Secrets, or try again shortly.',
    };
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `Requested Gemini model was not found: ${rawMessage}`,
    };
  }

  return {
    status: 500,
    message: rawMessage,
  };
}

function isRetryableError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('unavailable') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts || !isRetryableError(error)) {
        throw error;
      }
      const delayMs = 350 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function buildSystemInstruction(
  roleId: AssistantRoleId,
  plannerContext?: string,
  customSystemInstruction?: string
): string {
  const trimmedCustom = (customSystemInstruction ?? '').trim().slice(0, 2500);
  const base =
    trimmedCustom ||
    ROLE_SYSTEM_INSTRUCTIONS[roleId] ||
    ROLE_SYSTEM_INSTRUCTIONS['interactive-coach'];
  const trimmedContext = (plannerContext ?? '').trim().slice(0, 6000);
  if (!trimmedContext) {
    return base;
  }
  return `${base}\n\nHere is a live snapshot of the user's current Cadence planner context (date, areas, today's tasks, and calendar summary). Use it to personalize your answers when relevant, and never invent tasks or events that aren't listed:\n${trimmedContext}`;
}

export async function streamGeminiChat(params: {
  model: GeminiChatModelId;
  roleId: AssistantRoleId;
  history: ChatTurnInput[];
  message: string;
  plannerContext?: string;
  customSystemInstruction?: string;
  onChunk: (text: string) => void;
}): Promise<string> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is missing.');
  }

  const cleanHistory = params.history
    .filter(
      (turn) =>
        (turn.role === 'user' || turn.role === 'model') &&
        turn.text.trim().length > 0
    )
    .slice(-30);

  const inputSteps = [
    ...cleanHistory.map((turn) =>
      turn.role === 'user'
        ? {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: turn.text.slice(0, 12000) }],
          }
        : {
            type: 'model_output' as const,
            content: [{ type: 'text' as const, text: turn.text.slice(0, 12000) }],
          }
    ),
    {
      type: 'user_input' as const,
      content: [{ type: 'text' as const, text: params.message.slice(0, 12000) }],
    },
  ];

  const systemInstruction = buildSystemInstruction(
    params.roleId,
    params.plannerContext,
    params.customSystemInstruction
  );

  const stream = await withRetry(() =>
    ai.interactions.create({
      model: params.model,
      input: inputSteps,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
    })
  );

  let fullText = '';
  for await (const event of stream) {
    if (
      event.event_type === 'step.delta' &&
      event.delta.type === 'text' &&
      event.delta.text
    ) {
      fullText += event.delta.text;
      params.onChunk(event.delta.text);
    }
  }

  return fullText;
}

const ALLOWED_AUDIO_MIME_PREFIXES = ['audio/', 'video/webm', 'video/mp4'];

export function isSupportedAudioMimeType(mimeType: string): boolean {
  const normalized = mimeType.split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIME_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

export async function transcribeAudioBuffer(params: {
  audioBase64: string;
  mimeType: string;
  prompt?: string;
}): Promise<string> {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is missing.');
  }

  const normalizedMime = params.mimeType.split(';')[0].trim().toLowerCase();
  const audioPart = {
    inlineData: {
      mimeType: normalizedMime === 'video/webm' ? 'audio/webm' : normalizedMime,
      data: params.audioBase64,
    },
  };

  const instructionText =
    params.prompt?.trim() ||
    'Transcribe this audio accurately verbatim with clean punctuation and natural paragraphs. Return only the transcription text.';

  const response: GenerateContentResponse = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [audioPart, { text: instructionText }],
      },
    })
  );

  return (response.text ?? '').trim();
}

export function attachLiveTranscriptionSession(clientWs: WebSocket): void {
  if (!isGeminiConfigured()) {
    clientWs.send(
      JSON.stringify({
        error:
          'Gemini API key is not configured. Please check Settings > Secrets.',
      })
    );
    clientWs.close();
    return;
  }

  let closed = false;
  let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
  const pendingAudioChunks: string[] = [];

  const safeSend = (payload: Record<string, unknown>) => {
    if (!closed && clientWs.readyState === clientWs.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  const sessionPromise = liveAi.live
    .connect({
      model: 'gemini-3.5-transcribe-live',
      config: {
        responseModalities: [Modality.TEXT],
        inputAudioTranscription: {
          languageCodes: [],
        },
      },
      callbacks: {
        onopen: () => {
          safeSend({ status: 'ready' });
        },
        onmessage: (message: LiveServerMessage) => {
          const content = message.serverContent;
          if (content?.interimInputTranscription?.text) {
            safeSend({
              interimTranscript: content.interimInputTranscription.text,
            });
          }
          if (content?.inputTranscription?.text) {
            safeSend({
              transcript: content.inputTranscription.text,
            });
          }
        },
        onerror: (err: unknown) => {
          const formatted = formatGeminiError(err);
          safeSend({ error: formatted.message });
        },
        onclose: () => {
          safeSend({ status: 'closed' });
          if (!closed && clientWs.readyState === clientWs.OPEN) {
            clientWs.close();
          }
        },
      },
    })
    .then((session) => {
      if (closed) {
        session.close();
        return null;
      }
      liveSession = session;
      while (pendingAudioChunks.length > 0) {
        const chunk = pendingAudioChunks.shift();
        if (chunk) {
          session.sendRealtimeInput({
            audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      }
      return session;
    })
    .catch((err) => {
      const formatted = formatGeminiError(err);
      safeSend({ error: formatted.message });
      if (!closed && clientWs.readyState === clientWs.OPEN) {
        clientWs.close();
      }
      return null;
    });

  clientWs.on('message', (rawData) => {
    if (closed) return;
    try {
      const parsed = JSON.parse(rawData.toString()) as {
        audio?: string;
        type?: string;
      };
      if (parsed.type === 'stop') {
        void sessionPromise.then((session) => {
          if (session) {
            try {
              session.sendRealtimeInput({ audioStreamEnd: true });
            } catch {
              // Ignore if already closed
            }
          }
        });
        return;
      }
      if (typeof parsed.audio === 'string' && parsed.audio.length > 0) {
        if (liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (pendingAudioChunks.length < 40) {
          pendingAudioChunks.push(parsed.audio);
        }
      }
    } catch {
      // Ignore malformed client messages
    }
  });

  const cleanup = () => {
    if (closed) return;
    closed = true;
    pendingAudioChunks.length = 0;
    if (liveSession) {
      try {
        liveSession.close();
      } catch {
        // Ignore close errors
      }
      liveSession = null;
    } else {
      void sessionPromise.then((session) => {
        if (session) {
          try {
            session.close();
          } catch {
            // Ignore close errors
          }
        }
      });
    }
  };

  clientWs.on('close', cleanup);
  clientWs.on('error', cleanup);
}
