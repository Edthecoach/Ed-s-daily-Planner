import { useCallback, useEffect, useRef, useState } from 'react';

export type LiveTranscribeState = 'idle' | 'connecting' | 'listening' | 'error';

interface UseLiveTranscriptionOptions {
  onFinalSegment?: (text: string) => void;
}

function downsampleTo16kHz(
  input: Float32Array,
  inputSampleRate: number
): Float32Array {
  const targetRate = 16000;
  if (inputSampleRate === targetRate) return input;
  const ratio = inputSampleRate / targetRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < newLength) {
    const nextOffsetBuffer = Math.min(
      input.length,
      Math.round((offsetResult + 1) * ratio)
    );
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += input[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function float32ToPcm16Base64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function useLiveTranscription(options?: UseLiveTranscriptionOptions) {
  const [state, setState] = useState<LiveTranscribeState>('idle');
  const [interimText, setInterimText] = useState('');
  const [committedText, setCommittedText] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const activeRef = useRef(false);
  const onFinalSegmentRef = useRef(options?.onFinalSegment);

  useEffect(() => {
    onFinalSegmentRef.current = options?.onFinalSegment;
  }, [options?.onFinalSegment]);

  const teardownAudioAndSocket = useCallback((sendStopSignal: boolean) => {
    activeRef.current = false;

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }

    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceRef.current = null;
    }

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      if (sendStopSignal && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'stop' }));
        } catch {
          // Ignore
        }
        window.setTimeout(() => {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close();
          }
        }, 250);
      } else if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    }

    setAudioLevel(0);
    setInterimText('');
  }, []);

  const stop = useCallback(() => {
    teardownAudioAndSocket(true);
    setState('idle');
  }, [teardownAudioAndSocket]);

  const resetTranscript = useCallback(() => {
    setCommittedText('');
    setInterimText('');
    setError(null);
  }, []);

  const start = useCallback(async () => {
    if (activeRef.current) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setError('Microphone access is not supported in this browser.');
      setState('error');
      return;
    }

    setError(null);
    setInterimText('');
    setState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live-transcribe`);
      wsRef.current = ws;

      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioCtxClass({ sampleRate: 16000 });
      audioCtxRef.current = audioCtx;

      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      sourceRef.current = source;

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      activeRef.current = true;

      processor.onaudioprocess = (event) => {
        if (!activeRef.current) return;
        const inputData = event.inputBuffer.getChannelData(0);

        // Compute visual mic meter level (0..1)
        let sumSquares = 0;
        for (let i = 0; i < inputData.length; i++) {
          sumSquares += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sumSquares / inputData.length);
        setAudioLevel(Math.min(1, rms * 5.5));

        const socket = wsRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN) return;

        const samples16k = downsampleTo16kHz(inputData, audioCtx.sampleRate);
        const base64Pcm = float32ToPcm16Base64(samples16k);
        socket.send(JSON.stringify({ audio: base64Pcm }));
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);

      ws.onopen = () => {
        if (activeRef.current) {
          setState('listening');
        }
      };

      ws.onmessage = (msgEvent) => {
        try {
          const data = JSON.parse(String(msgEvent.data)) as {
            status?: string;
            interimTranscript?: string;
            transcript?: string;
            error?: string;
          };
          if (data.error) {
            setError(data.error);
            setState('error');
            teardownAudioAndSocket(false);
            return;
          }
          if (typeof data.interimTranscript === 'string') {
            setInterimText(data.interimTranscript);
          }
          if (typeof data.transcript === 'string' && data.transcript.trim()) {
            const segment = data.transcript.trim();
            setInterimText('');
            setCommittedText((prev) => (prev ? `${prev} ${segment}` : segment));
            onFinalSegmentRef.current?.(segment);
          }
        } catch {
          // Ignore non-JSON messages
        }
      };

      ws.onerror = () => {
        if (activeRef.current) {
          setError('Live transcription connection failed. Please try again.');
          setState('error');
          teardownAudioAndSocket(false);
        }
      };

      ws.onclose = () => {
        if (activeRef.current) {
          teardownAudioAndSocket(false);
          setState('idle');
        }
      };
    } catch (err) {
      teardownAudioAndSocket(false);
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please allow microphone access in your browser.'
          : err instanceof Error
          ? err.message
          : 'Could not access the microphone.';
      setError(message);
      setState('error');
    }
  }, [teardownAudioAndSocket]);

  useEffect(() => {
    return () => {
      teardownAudioAndSocket(false);
    };
  }, [teardownAudioAndSocket]);

  return {
    state,
    isListening: state === 'listening',
    isConnecting: state === 'connecting',
    interimText,
    committedText,
    audioLevel,
    error,
    start,
    stop,
    resetTranscript,
  };
}
