import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileAudio,
  Loader2,
  MessageSquare,
  Mic,
  Plus,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useLiveTranscription } from '../hooks/useLiveTranscription';
import { transcribeAudioFileOrBlob } from '../services/geminiClient';

interface SavedTranscript {
  id: string;
  source: 'live' | 'recording' | 'upload';
  label: string;
  text: string;
  createdAt: number;
}

const HISTORY_STORAGE_KEY = 'cadence_audio_transcripts_v1';

function loadTranscriptHistory(): SavedTranscript[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

function saveTranscriptHistory(items: SavedTranscript[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(items.slice(0, 12))
    );
  } catch {
    // Ignore quota errors
  }
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

interface AudioTranscribePanelProps {
  onAddTaskToInbox: (title: string) => Promise<void>;
  onSendToChat: (text: string) => void;
}

export const AudioTranscribePanel: React.FC<AudioTranscribePanelProps> = ({
  onAddTaskToInbox,
  onSendToChat,
}) => {
  const [mode, setMode] = useState<'live' | 'file'>('live');
  const [transcriptText, setTranscriptText] = useState('');
  const [history, setHistory] = useState<SavedTranscript[]>(() =>
    loadTranscriptHistory()
  );

  // Pre-recorded memo & file upload state
  const [isRecordingMemo, setIsRecordingMemo] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedPreviewUrl, setRecordedPreviewUrl] = useState<string | null>(
    null
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isTranscribingFile, setIsTranscribingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Feedback states
  const [copied, setCopied] = useState(false);
  const [addingTask, setAddingTask] = useState(false);
  const [addedTaskFeedback, setAddedTaskFeedback] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const live = useLiveTranscription({
    onFinalSegment: (segment) => {
      setTranscriptText((prev) =>
        prev.trim() ? `${prev.trim()} ${segment}` : segment
      );
    },
  });

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordedPreviewUrl) {
        URL.revokeObjectURL(recordedPreviewUrl);
      }
    };
  }, [recordedPreviewUrl]);

  const recordInHistory = (
    source: SavedTranscript['source'],
    label: string,
    text: string
  ) => {
    const clean = text.trim();
    if (!clean) return;
    const entry: SavedTranscript = {
      id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      source,
      label,
      text: clean,
      createdAt: Date.now(),
    };
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 12);
      saveTranscriptHistory(next);
      return next;
    });
  };

  const handleToggleLive = () => {
    if (live.isListening || live.isConnecting) {
      live.stop();
      if (transcriptText.trim()) {
        recordInHistory('live', 'Live dictation', transcriptText);
      }
    } else {
      void live.start();
    }
  };

  const handleStartMemoRecording = async () => {
    setFileError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setFileError('Audio recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickSupportedRecorderMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        if (recordedPreviewUrl) URL.revokeObjectURL(recordedPreviewUrl);
        setRecordedBlob(blob);
        setRecordedPreviewUrl(URL.createObjectURL(blob));
        setSelectedFile(null);
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      };

      recorder.start(250);
      setIsRecordingMemo(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setFileError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please enable it in browser settings.'
          : err instanceof Error
          ? err.message
          : 'Could not start recording.'
      );
    }
  };

  const handleStopMemoRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingMemo(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFileError(null);
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setFileError('Please choose an audio file under 20 MB.');
      return;
    }
    setSelectedFile(file);
    setRecordedBlob(null);
    if (recordedPreviewUrl) {
      URL.revokeObjectURL(recordedPreviewUrl);
      setRecordedPreviewUrl(null);
    }
  };

  const handleTranscribeSelectedAudio = async () => {
    const blob = selectedFile || recordedBlob;
    if (!blob || isTranscribingFile) return;

    setFileError(null);
    setIsTranscribingFile(true);
    try {
      const text = await transcribeAudioFileOrBlob({
        blob,
        mimeType: selectedFile?.type || recordedBlob?.type || 'audio/webm',
      });
      if (!text) {
        setFileError('No speech was detected in that audio clip.');
        return;
      }
      setTranscriptText((prev) =>
        prev.trim() ? `${prev.trim()}\n\n${text}` : text
      );
      recordInHistory(
        selectedFile ? 'upload' : 'recording',
        selectedFile ? selectedFile.name : `Voice memo (${formatDuration(recordingSeconds)})`,
        text
      );
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : 'Audio transcription failed.'
      );
    } finally {
      setIsTranscribingFile(false);
    }
  };

  const handleCopy = async () => {
    const full = [transcriptText, live.interimText].filter(Boolean).join(' ').trim();
    if (!full) return;
    try {
      await navigator.clipboard.writeText(full);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveAsInboxTask = async () => {
    const clean = transcriptText.trim();
    if (!clean || addingTask) return;
    setAddingTask(true);
    try {
      const taskTitle =
        clean.length > 260 ? `${clean.slice(0, 257).trim()}...` : clean;
      await onAddTaskToInbox(taskTitle);
      setAddedTaskFeedback(true);
      window.setTimeout(() => setAddedTaskFeedback(false), 2200);
    } finally {
      setAddingTask(false);
    }
  };

  const handleDeleteHistoryItem = (id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveTranscriptHistory(next);
      return next;
    });
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const wordCount = transcriptText
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return (
    <div className="space-y-5">
      {/* Mode Switcher: Live Microphone vs Record / Upload File */}
      <div
        role="tablist"
        aria-label="Transcription mode"
        className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'live'}
          onClick={() => {
            if (isRecordingMemo) handleStopMemoRecording();
            setMode('live');
          }}
          className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-sm sm:text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
            mode === 'live'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <Mic className="w-4 h-4 shrink-0" />
          Live Microphone
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === 'file'}
          onClick={() => {
            if (live.isListening || live.isConnecting) live.stop();
            setMode('file');
          }}
          className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-sm sm:text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
            mode === 'file'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <FileAudio className="w-4 h-4 shrink-0" />
          Record or Upload
        </button>
      </div>

      {/* Mode 1: Real-time Live Microphone Streaming (gemini-3.5-transcribe-live) */}
      {mode === 'live' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Real-time speech to text
              </h2>
              <p className="text-sm sm:text-xs text-slate-500 dark:text-slate-400">
                Speak naturally and watch words appear live as you talk.
              </p>
            </div>

            <button
              type="button"
              onClick={handleToggleLive}
              className={`min-h-[50px] px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${
                live.isListening
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : live.isConnecting
                  ? 'bg-slate-700 text-white'
                  : 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 hover:opacity-95'
              }`}
            >
              {live.isConnecting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Connecting...
                </>
              ) : live.isListening ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  Stop Listening
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5" />
                  Start Live Dictation
                </>
              )}
            </button>
          </div>

          {/* Real-time Audio Level Bar */}
          {live.isListening && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-rose-600 dark:text-rose-400">
                  Listening via microphone
                </span>
                <span className="tabular-nums">16 kHz PCM live stream</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-600 dark:bg-sky-400 transition-all duration-75"
                  style={{ width: `${Math.max(6, Math.round(live.audioLevel * 100))}%` }}
                />
              </div>
            </div>
          )}

          {live.interimText && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 text-sm text-slate-600 dark:text-slate-300 italic">
              {live.interimText}
            </div>
          )}

          {live.error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-4 py-3 flex items-start gap-2.5 text-sm sm:text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{live.error}</span>
            </div>
          )}
        </section>
      )}

      {/* Mode 2: Pre-recorded Voice Memo or Uploaded Audio File (gemini-3.5-transcribe) */}
      {mode === 'file' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Record a voice memo or upload audio
            </h2>
            <p className="text-sm sm:text-xs text-slate-500 dark:text-slate-400">
              Supports MP3, WAV, M4A, OGG, FLAC, and WebM recordings up to 20 MB.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Record Memo Button */}
            <button
              type="button"
              onClick={
                isRecordingMemo
                  ? handleStopMemoRecording
                  : handleStartMemoRecording
              }
              className={`min-h-[54px] px-4 py-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors ${
                isRecordingMemo
                  ? 'bg-rose-600 border-rose-600 text-white'
                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {isRecordingMemo ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  <span className="tabular-nums">
                    Stop Recording ({formatDuration(recordingSeconds)})
                  </span>
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                  <span>Record Voice Memo</span>
                </>
              )}
            </button>

            {/* Upload File Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isRecordingMemo}
              className="min-h-[54px] px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 flex items-center justify-center gap-2.5 transition-colors"
            >
              <Upload className="w-5 h-5 text-slate-600 dark:text-slate-300" />
              <span>Upload Audio File</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {/* Ready-to-transcribe Audio Preview */}
          {(selectedFile || recordedBlob) && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {selectedFile
                      ? selectedFile.name
                      : `Recorded voice memo (${formatDuration(recordingSeconds)})`}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {((selectedFile || recordedBlob)!.size / (1024 * 1024)).toFixed(2)}{' '}
                    MB
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setRecordedBlob(null);
                    if (recordedPreviewUrl) {
                      URL.revokeObjectURL(recordedPreviewUrl);
                      setRecordedPreviewUrl(null);
                    }
                  }}
                  aria-label="Remove audio clip"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {recordedPreviewUrl && (
                <audio
                  controls
                  src={recordedPreviewUrl}
                  className="w-full h-10"
                />
              )}

              <button
                type="button"
                onClick={handleTranscribeSelectedAudio}
                disabled={isTranscribingFile}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-sm font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-opacity"
              >
                {isTranscribingFile ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Transcribing audio...
                  </>
                ) : (
                  <>
                    <FileAudio className="w-4 h-4" />
                    Transcribe Audio
                  </>
                )}
              </button>
            </div>
          )}

          {fileError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-4 py-3 flex items-start gap-2.5 text-sm sm:text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{fileError}</span>
            </div>
          )}
        </section>
      )}

      {/* Editable Transcript Output + Planner Actions */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <span>Transcript</span>
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400 tabular-nums">
              · {wordCount} {wordCount === 1 ? 'word' : 'words'}
            </span>
          </div>

          {transcriptText && (
            <button
              type="button"
              onClick={() => {
                setTranscriptText('');
                live.resetTranscript();
              }}
              className="min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
            >
              Clear
            </button>
          )}
        </div>

        <textarea
          value={transcriptText}
          onChange={(e) => setTranscriptText(e.target.value)}
          rows={6}
          placeholder="Your transcription will appear here. You can edit it freely, copy it, add it to your Inbox, or send it to Gemini Chat for summary and action items."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 px-4 py-3 text-base sm:text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!transcriptText.trim()}
            onClick={handleCopy}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm sm:text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Copy
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!transcriptText.trim() || addingTask}
            onClick={handleSaveAsInboxTask}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm sm:text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            {addedTaskFeedback ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                Added to Inbox
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                Add to Inbox
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!transcriptText.trim()}
            onClick={() =>
              onSendToChat(
                `Please summarize this voice transcript and pull out any clear action items:\n\n${transcriptText.trim()}`
              )
            }
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-sm sm:text-xs font-semibold hover:opacity-95 disabled:opacity-40 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-4 h-4" />
            Summarize in Chat
          </button>
        </div>
      </section>

      {/* Recent Local Transcripts */}
      {history.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Recent transcripts (saved on this device)
            </h3>
            <span className="text-xs text-slate-400 tabular-nums">
              {history.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {history.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex items-start justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => setTranscriptText(item.text)}
                  className="text-left min-w-0 flex-1 space-y-1"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{item.label}</span>
                    <span aria-hidden="true"> · </span>
                    <span>
                      {new Date(item.createdAt).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200 line-clamp-2">
                    {item.text}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteHistoryItem(item.id)}
                  aria-label="Delete transcript"
                  className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
