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
  starterPrompts: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: GeminiChatModelId;
  createdAt: number;
}

export interface ChatThread {
  id: string;
  title: string;
  roleId: AssistantRoleId;
  model: GeminiChatModelId;
  messages: ChatMessage[];
  updatedAt: number;
}

export const GEMINI_CHAT_MODELS: GeminiModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    shortLabel: 'Fast',
    label: 'Fast · Flash Lite',
    description: 'Rapid answers, quick checklists, and instant cleanup',
  },
  {
    id: 'gemini-4-hydrogen',
    shortLabel: 'General',
    label: 'General · Hydrogen',
    description: 'Balanced everyday planning, summaries, and Q&A',
  },
  {
    id: 'gemini-4-neon',
    shortLabel: 'Interactive',
    label: 'Interactive · Neon',
    description: 'Complex brainstorming, outlining, and multi-step guidance',
  },
  {
    id: 'gemini-4-carbon',
    shortLabel: 'Deep Reasoning',
    label: 'Deep Reasoning · Carbon',
    description: 'Deep strategy, weekly reflection, and tough tradeoffs',
  },
];

export const ASSISTANT_ROLES: AssistantRoleOption[] = [
  {
    id: 'daily-planner',
    label: 'Daily Planner',
    description: 'Prioritize today, triage Inbox, and build calm time blocks.',
    defaultModel: 'gemini-4-hydrogen',
    starterPrompts: [
      'Help me pick my top 3 priorities for today.',
      'Suggest a calm schedule around my calendar events.',
      'Break my biggest overdue task into 3 tiny first steps.',
    ],
  },
  {
    id: 'deep-strategist',
    label: 'Deep Strategist',
    description: 'Plan big projects, weekly reviews, and long-term tradeoffs.',
    defaultModel: 'gemini-4-carbon',
    starterPrompts: [
      'Help me map out milestones for my next big project.',
      'Spot where my week looks overloaded and suggest what to defer.',
      'Design a sustainable weekly rhythm across my life areas.',
    ],
  },
  {
    id: 'interactive-coach',
    label: 'Interactive Coach',
    description: 'Brainstorm talks, coaching questions, and habit adjustments.',
    defaultModel: 'gemini-4-neon',
    starterPrompts: [
      'Help me outline a clear 20-minute talk or lesson.',
      'Ask me 3 sharp questions to clarify a tough decision.',
      'Help me redesign a habit I keep skipping.',
    ],
  },
  {
    id: 'quick-capture',
    label: 'Quick Capture',
    description: 'Turn rough brain dumps into crisp tasks and checklists fast.',
    defaultModel: 'gemini-3.5-flash-lite',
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
  signal?: AbortSignal;
  onChunk: (chunkText: string) => void;
}): Promise<string> {
  const response = await fetch('/api/gemini/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: params.model,
      roleId: params.roleId,
      history: params.history,
      message: params.message,
      plannerContext: params.plannerContext,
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
    }
  }

  return fullText;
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
