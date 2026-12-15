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

export type ProposedPlannerActionType =
  | 'create_tasks'
  | 'reschedule_tasks'
  | 'assign_area'
  | 'move_to_someday';

export interface ProposedCreateTaskItem {
  title: string;
  areaId?: string | null;
  dueDate?: string | null;
  dueTime?: string | null;
  priority?: 'none' | 'low' | 'medium' | 'high';
  notes?: string;
}

export interface ServerProposedPlannerAction {
  id: string;
  type: ProposedPlannerActionType;
  summary: string;
  status: 'pending';
  payload: {
    tasks?: ProposedCreateTaskItem[];
    taskIds?: string[];
    dueDate?: string | null;
    areaId?: string | null;
  };
}

const PLANNER_ACTION_TOOLS = [
  {
    type: 'function' as const,
    name: 'propose_create_tasks',
    description:
      'Propose one or more new tasks for the user to approve and add to their Cadence planner. Use when the user asks to create tasks, break a goal/project into steps, capture action items, or turn a brain dump into tasks.',
    parameters: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description:
            'Short plain-English summary of this proposal (e.g. "Add 3 prep tasks for Friday").',
        },
        tasks: {
          type: 'array',
          description: 'List of 1 to 10 concrete tasks to propose.',
          items: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: 'Clear, actionable task title (under 140 characters).',
              },
              areaId: {
                type: 'string',
                description:
                  'Optional exact areaId from the planner context snapshot (omit if Inbox/unassigned).',
              },
              dueDate: {
                type: 'string',
                description: 'Optional YYYY-MM-DD due date.',
              },
              dueTime: {
                type: 'string',
                description: 'Optional 24-hour HH:MM time (e.g. "09:30", "14:00").',
              },
              priority: {
                type: 'string',
                enum: ['none', 'low', 'medium', 'high'],
                description: 'Optional task priority.',
              },
              notes: {
                type: 'string',
                description: 'Optional short helpful context or checklist notes.',
              },
            },
            required: ['title'],
          },
        },
      },
      required: ['summary', 'tasks'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_reschedule_tasks',
    description:
      'Propose rescheduling one or more existing open tasks (by exact taskId from planner context) to a specific YYYY-MM-DD date, or clearing their due date.',
    parameters: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description:
            'Short plain-English summary (e.g. "Move 3 overdue tasks to tomorrow").',
        },
        taskIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Exact taskId values from the planner context snapshot.',
        },
        dueDate: {
          type: 'string',
          description:
            'Target date in YYYY-MM-DD format, or empty string "" to clear the due date.',
        },
      },
      required: ['summary', 'taskIds', 'dueDate'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_assign_area',
    description:
      'Propose assigning one or more existing tasks (such as Inbox items) to a specific life area using exact taskIds and areaId from the planner context.',
    parameters: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description:
            'Short plain-English summary (e.g. "Assign 2 Inbox tasks to Home").',
        },
        taskIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Exact taskId values from the planner context snapshot.',
        },
        areaId: {
          type: 'string',
          description:
            'Exact areaId from the planner context snapshot, or empty string "" for Inbox.',
        },
      },
      required: ['summary', 'taskIds', 'areaId'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_move_to_someday',
    description:
      'Propose deferring one or more existing tasks to the Someday list when the user is overloaded or wants to park lower-priority items.',
    parameters: {
      type: 'object',
      properties: {
        summary: {
          type: 'string',
          description: 'Short plain-English summary (e.g. "Defer 2 tasks to Someday").',
        },
        taskIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Exact taskId values from the planner context snapshot.',
        },
      },
      required: ['summary', 'taskIds'],
    },
  },
];

const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const VALID_PRIORITIES = new Set(['none', 'low', 'medium', 'high']);

function parseFunctionCallToProposedAction(
  callId: string,
  name: string,
  rawArgs: unknown
): ServerProposedPlannerAction | null {
  let args: Record<string, unknown> = {};
  if (typeof rawArgs === 'string') {
    try {
      const parsed = JSON.parse(rawArgs);
      if (parsed && typeof parsed === 'object') {
        args = parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  } else if (rawArgs && typeof rawArgs === 'object') {
    args = rawArgs as Record<string, unknown>;
  }

  const safeId = `act_${Date.now().toString(36)}_${(callId || Math.random().toString(36).slice(2, 7)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`;
  const rawSummary =
    typeof args.summary === 'string' && args.summary.trim()
      ? args.summary.trim().slice(0, 220)
      : '';

  if (name === 'propose_create_tasks') {
    const rawTasks = Array.isArray(args.tasks) ? args.tasks : [];
    const tasks: ProposedCreateTaskItem[] = [];
    for (const item of rawTasks.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 200) : '';
      if (!title) continue;
      const dueDate =
        typeof rec.dueDate === 'string' && YMD_REGEX.test(rec.dueDate.trim())
          ? rec.dueDate.trim()
          : null;
      const dueTime =
        typeof rec.dueTime === 'string' && HHMM_REGEX.test(rec.dueTime.trim())
          ? rec.dueTime.trim()
          : null;
      const areaId =
        typeof rec.areaId === 'string' && rec.areaId.trim().length > 0
          ? rec.areaId.trim().slice(0, 100)
          : null;
      const priority =
        typeof rec.priority === 'string' && VALID_PRIORITIES.has(rec.priority)
          ? (rec.priority as 'none' | 'low' | 'medium' | 'high')
          : 'none';
      const notes =
        typeof rec.notes === 'string' && rec.notes.trim().length > 0
          ? rec.notes.trim().slice(0, 1000)
          : undefined;
      tasks.push({ title, areaId, dueDate, dueTime, priority, notes });
    }
    if (tasks.length === 0) return null;
    return {
      id: safeId,
      type: 'create_tasks',
      summary:
        rawSummary ||
        `Create ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`,
      status: 'pending',
      payload: { tasks },
    };
  }

  if (name === 'propose_reschedule_tasks') {
    const taskIds = Array.isArray(args.taskIds)
      ? Array.from(
          new Set(
            args.taskIds
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 128))
          )
        ).slice(0, 20)
      : [];
    if (taskIds.length === 0) return null;
    const rawDue = typeof args.dueDate === 'string' ? args.dueDate.trim() : '';
    const dueDate = rawDue && YMD_REGEX.test(rawDue) ? rawDue : null;
    return {
      id: safeId,
      type: 'reschedule_tasks',
      summary:
        rawSummary ||
        (dueDate
          ? `Reschedule ${taskIds.length} ${taskIds.length === 1 ? 'task' : 'tasks'} to ${dueDate}`
          : `Clear due date for ${taskIds.length} ${taskIds.length === 1 ? 'task' : 'tasks'}`),
      status: 'pending',
      payload: { taskIds, dueDate },
    };
  }

  if (name === 'propose_assign_area') {
    const taskIds = Array.isArray(args.taskIds)
      ? Array.from(
          new Set(
            args.taskIds
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 128))
          )
        ).slice(0, 20)
      : [];
    if (taskIds.length === 0) return null;
    const rawArea = typeof args.areaId === 'string' ? args.areaId.trim() : '';
    const areaId = rawArea.length > 0 ? rawArea.slice(0, 128) : null;
    return {
      id: safeId,
      type: 'assign_area',
      summary:
        rawSummary ||
        `Assign ${taskIds.length} ${taskIds.length === 1 ? 'task' : 'tasks'}`,
      status: 'pending',
      payload: { taskIds, areaId },
    };
  }

  if (name === 'propose_move_to_someday') {
    const taskIds = Array.isArray(args.taskIds)
      ? Array.from(
          new Set(
            args.taskIds
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 128))
          )
        ).slice(0, 20)
      : [];
    if (taskIds.length === 0) return null;
    return {
      id: safeId,
      type: 'move_to_someday',
      summary:
        rawSummary ||
        `Defer ${taskIds.length} ${taskIds.length === 1 ? 'task' : 'tasks'} to Someday`,
      status: 'pending',
      payload: { taskIds },
    };
  }

  return null;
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
  const trimmedContext = (plannerContext ?? '').trim().slice(0, 7500);
  const actionGuidance =
    '\n\nActionable Proposals: You have planner proposal tools (propose_create_tasks, propose_reschedule_tasks, propose_assign_area, propose_move_to_someday). Calling these tools NEVER mutates the planner automatically—it renders a one-tap Approve/Dismiss confirmation card for the user. Whenever the user asks you to add tasks, break down a goal into tasks, triage their Inbox, reschedule overdue work, or defer tasks to Someday, call the appropriate proposal tool(s) using the exact taskId and areaId values shown in the planner context snapshot (never invent IDs) AND also provide a brief, friendly text explanation.';
  if (!trimmedContext) {
    return `${base}${actionGuidance}`;
  }
  return `${base}${actionGuidance}\n\nHere is a live snapshot of the user's current Cadence planner context (date, areas with areaId, open tasks with taskId, and calendar summary). Use it to personalize your answers when relevant, and never invent tasks, events, or IDs that aren't listed:\n${trimmedContext}`;
}

export async function streamGeminiChat(params: {
  model: GeminiChatModelId;
  roleId: AssistantRoleId;
  history: ChatTurnInput[];
  message: string;
  plannerContext?: string;
  customSystemInstruction?: string;
  onChunk: (text: string) => void;
  onProposedActions?: (actions: ServerProposedPlannerAction[]) => void;
}): Promise<{ text: string; proposedActions: ServerProposedPlannerAction[] }> {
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
      tools: PLANNER_ACTION_TOOLS,
      stream: true,
      store: false,
    })
  );

  let fullText = '';
  const collectedCalls = new Map<string, { id: string; name: string; arguments: unknown }>();

  const registerCallStep = (step: unknown) => {
    if (!step || typeof step !== 'object') return;
    const s = step as Record<string, unknown>;
    if (s.type !== 'function_call') return;
    const name = typeof s.name === 'string' ? s.name : '';
    if (!name) return;
    const id =
      typeof s.id === 'string' && s.id.trim()
        ? s.id
        : `${name}_${collectedCalls.size}`;
    collectedCalls.set(id, { id, name, arguments: s.arguments });
  };

  for await (const event of stream) {
    const ev = event as unknown as Record<string, unknown>;
    if (
      event.event_type === 'step.delta' &&
      event.delta.type === 'text' &&
      event.delta.text
    ) {
      fullText += event.delta.text;
      params.onChunk(event.delta.text);
    } else if (event.event_type === 'step.start' || event.event_type === 'step.stop') {
      registerCallStep(ev.step);
    } else if (event.event_type === 'interaction.completed') {
      const interaction = ev.interaction as Record<string, unknown> | undefined;
      if (interaction && Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          registerCallStep(step);
        }
      }
    }
  }

  const proposedActions: ServerProposedPlannerAction[] = [];
  for (const call of collectedCalls.values()) {
    const parsed = parseFunctionCallToProposedAction(
      call.id,
      call.name,
      call.arguments
    );
    if (parsed) {
      proposedActions.push(parsed);
    }
  }

  if (proposedActions.length > 0) {
    if (!fullText.trim()) {
      const fallbackText =
        proposedActions.length === 1
          ? `I prepared a suggested planner update below: **${proposedActions[0].summary}**. Tap **Apply** to confirm or **Dismiss** to skip.`
          : `I prepared ${proposedActions.length} suggested planner updates below. Review each card and tap **Apply** to confirm.`;
      fullText = fallbackText;
      params.onChunk(fallbackText);
    }
    params.onProposedActions?.(proposedActions);
  }

  return { text: fullText, proposedActions };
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
