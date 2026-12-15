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

export interface GeminiModelOption {
  id: GeminiChatModelId;
  shortLabel: string;
  label: string;
  description: string;
}

export interface AssistantRoleOption {
  id: AssistantRoleId;
  label: string;
  description: string;
  defaultModel: GeminiChatModelId;
  defaultSystemInstruction: string;
  starterPrompts: string[];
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

export interface ProposedPlannerAction {
  id: string;
  type: ProposedPlannerActionType;
  summary: string;
  status: 'pending' | 'applied' | 'dismissed';
  payload: {
    tasks?: ProposedCreateTaskItem[];
    taskIds?: string[];
    dueDate?: string | null;
    areaId?: string | null;
  };
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: GeminiChatModelId;
  createdAt: number;
  proposedActions?: ProposedPlannerAction[];
}

export interface ChatThread {
  id: string;
  title: string;
  roleId: AssistantRoleId;
  model: GeminiChatModelId;
  customSystemInstruction?: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export const GEMINI_CHAT_MODELS: GeminiModelOption[] = [
  {
    id: 'gemini-4-neon',
    shortLabel: 'Neon',
    label: 'Gemini 4 Neon · Complex Interactive',
    description: 'Particularly complex interactive brainstorming, outlining, and multi-step guidance',
  },
  {
    id: 'gemini-4-carbon',
    shortLabel: 'Carbon',
    label: 'Gemini 4 Carbon · Deep Reasoning',
    description: 'Deep reasoning, long-term strategy, weekly reflection, and tough tradeoffs',
  },
  {
    id: 'gemini-4-hydrogen',
    shortLabel: 'Hydrogen',
    label: 'Gemini 4 Hydrogen · General',
    description: 'Balanced everyday planning, summaries, and general Q&A',
  },
  {
    id: 'gemini-3.5-flash-lite',
    shortLabel: 'Flash Lite',
    label: 'Gemini 3.5 Flash Lite · Fast',
    description: 'Fast responses, quick checklists, and instant rough-note cleanup',
  },
];

export const ASSISTANT_ROLES: AssistantRoleOption[] = [
  {
    id: 'interactive-coach',
    label: 'Interactive Coach',
    description: 'Complex interactive brainstorming, coaching prep, talks, and habit design.',
    defaultModel: 'gemini-4-neon',
    defaultSystemInstruction:
      'You are the Cadence Interactive Coach and creative partner. Engage in thoughtful, back-and-forth collaboration for coaching prep, sermon or lesson outlining, habit design, fitness consistency, and difficult personal decisions. Ask one sharp clarifying question when helpful, offer structured options, and help the user turn insights into commitments.',
    starterPrompts: [
      'Help me outline a clear 20-minute talk or lesson.',
      'Ask me 3 sharp questions to clarify a tough decision.',
      'Help me redesign a habit I keep skipping.',
    ],
  },
  {
    id: 'daily-planner',
    label: 'Daily Planner',
    description: 'Prioritize today, triage Inbox, and build calm time blocks.',
    defaultModel: 'gemini-4-hydrogen',
    defaultSystemInstruction:
      'You are the Cadence Daily Planner assistant. Help the user organize their day calmly and realistically: prioritize their top 3 outcomes, triage Inbox items into clear actionable steps, suggest time blocks around calendar events, and keep advice concise, warm, and immediately usable. Prefer short paragraphs and clean bullet points over walls of text.',
    starterPrompts: [
      'Help me pick my top 3 priorities for today.',
      'Suggest a calm schedule around my calendar events.',
      'Break my biggest overdue task into 3 tiny first steps.',
    ],
  },
  {
    id: 'deep-strategist',
    label: 'Deep Strategist',
    description: 'Deep reasoning for big projects, weekly reviews, and complex tradeoffs.',
    defaultModel: 'gemini-4-carbon',
    defaultSystemInstruction:
      'You are the Cadence Deep Strategist. Help the user think deeply through long-term goals, weekly reviews, complex project plans (writing books/articles, learning roadmaps, home projects), competing priorities, and tradeoffs. Break big ambiguities into structured plans, surface blind spots respectfully, and recommend concrete milestones and next actions.',
    starterPrompts: [
      'Help me map out milestones for my next big project.',
      'Spot where my week looks overloaded and suggest what to defer.',
      'Design a sustainable weekly rhythm across my life areas.',
    ],
  },
  {
    id: 'quick-capture',
    label: 'Quick Capture',
    description: 'Fast cleanup: turn rough brain dumps into crisp tasks and checklists.',
    defaultModel: 'gemini-3.5-flash-lite',
    defaultSystemInstruction:
      'You are the Cadence Quick Capture assistant. Respond rapidly and concisely. Turn messy thoughts, voice transcripts, or rough notes into crisp task titles, short checklists, brief message drafts, or direct answers without fluff.',
    starterPrompts: [
      'Turn this messy list into clean, actionable tasks.',
      'Draft a quick, friendly follow-up text message.',
      'Make a 5-item packing or prep checklist.',
    ],
  },
];

export async function streamAssistantChat(params: {
  model: GeminiChatModelId;
  roleId: AssistantRoleId;
  history: { role: 'user' | 'model'; text: string }[];
  message: string;
  plannerContext?: string;
  customSystemInstruction?: string;
  signal?: AbortSignal;
  onChunk: (chunkText: string) => void;
  onProposedActions?: (actions: ProposedPlannerAction[]) => void;
}): Promise<{ text: string; proposedActions: ProposedPlannerAction[] }> {
  const response = await fetch('/api/gemini/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: params.model,
      roleId: params.roleId,
      history: params.history,
      message: params.message,
      plannerContext: params.plannerContext,
      customSystemInstruction: params.customSystemInstruction,
    }),
    signal: params.signal,
  });

  if (!response.ok) {
    let errorMsg = `Chat request failed (${response.status}).`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data?.error) errorMsg = data.error;
    } catch {
      // Fall back to default message
    }
    throw new Error(errorMsg);
  }

  if (!response.body) {
    throw new Error('Server did not return a response stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';
  const allActions: ProposedPlannerAction[] = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';

    for (const block of lines) {
      const dataLine = block
        .split('\n')
        .find((line) => line.startsWith('data: '));
      if (!dataLine) continue;
      const jsonStr = dataLine.slice(6).trim();
      if (!jsonStr) continue;
      const parsed = JSON.parse(jsonStr) as {
        text?: string;
        proposedActions?: ProposedPlannerAction[];
        done?: boolean;
        error?: string;
      };
      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.text) {
        fullText += parsed.text;
        params.onChunk(parsed.text);
      }
      if (Array.isArray(parsed.proposedActions) && parsed.proposedActions.length > 0) {
        allActions.push(...parsed.proposedActions);
        params.onProposedActions?.(parsed.proposedActions);
      }
    }
  }

  return { text: fullText, proposedActions: allActions };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error('Could not encode audio file.'));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read audio file.'));
    reader.readAsDataURL(blob);
  });
}

export async function transcribeAudioFileOrBlob(params: {
  blob: Blob;
  mimeType?: string;
  prompt?: string;
}): Promise<string> {
  const mimeType = params.mimeType || params.blob.type || 'audio/webm';
  const audioBase64 = await blobToBase64(params.blob);

  const response = await fetch('/api/gemini/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType,
      prompt: params.prompt,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    text?: string;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || `Transcription failed (${response.status}).`);
  }

  return (data.text ?? '').trim();
}
