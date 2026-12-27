import { useCallback, useEffect, useRef, useState } from 'react';

interface UseLiveTranscriptionOptions {
  language: string;
  onFinalTranscript: (text: string) => void;
  onError?: (message: string) => void;
}

function floatToPcm16Base64(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function useLiveTranscription({
  language,
  onFinalTranscript,
  onError,
}: UseLiveTranscriptionOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const onFinalRef = useRef(onFinalTranscript);
  const onErrorRef = useRef(onError);
  const isStoppingRef = useRef(false);

  onFinalRef.current = onFinalTranscript;
  onErrorRef.current = onError;

  const stop = useCallback(() => {
    isStoppingRef.current = true;
    setIsConnecting(false);
    setIsListening(false);
    setInterimText('');
    setAudioLevel(0);

    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'stop' }));
      }
      wsRef.current?.close();
    } catch {
      // Ignore cleanup errors
    }
    wsRef.current = null;

    try {
      processorRef.current?.disconnect();
      sourceRef.current?.disconnect();
      processorRef.current = null;
      sourceRef.current = null;
    } catch {
      // Ignore disconnect errors
    }

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const start = useCallback(async () => {
    if (isListening || isConnecting) return;
    isStoppingRef.current = false;
    setIsConnecting(true);
    setInterimText('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setIsConnecting(false);
      onErrorRef.current?.('Microphone access is not available in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      if (isStoppingRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/live-transcribe?language=${encodeURIComponent(
        language || 'English'
      )}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as {
            ready?: boolean;
            interimTranscript?: string;
            transcript?: string;
            error?: string;
            closed?: boolean;
          };

          if (data.error) {
            onErrorRef.current?.(data.error);
            stop();
            return;
          }
          if (data.ready) {
            setIsConnecting(false);
            setIsListening(true);
          }
          if (typeof data.interimTranscript === 'string') {
            setInterimText(data.interimTranscript);
          }
          if (typeof data.transcript === 'string' && data.transcript.trim()) {
            setInterimText('');
            onFinalRef.current(data.transcript.trim());
          }
          if (data.closed && !isStoppingRef.current) {
            stop();
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onerror = () => {
        if (!isStoppingRef.current) {
          onErrorRef.current?.('Could not connect to live transcription.');
          stop();
        }
      };

      ws.onclose = () => {
        if (!isStoppingRef.current) {
          stop();
        }
      };

      // Setup 16kHz PCM audio streaming
      const audioCtx = new AudioContext({ sampleRate: 16000 });
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }
      if (isStoppingRef.current) {
        audioCtx.close().catch(() => {});
        return;
      }
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(audioCtx.destination);

      processor.onaudioprocess = (e) => {
        if (isStoppingRef.current) return;
        const channel = e.inputBuffer.getChannelData(0);

        // Compute real RMS level for microphone visual indicator
        let sum = 0;
        for (let i = 0; i < channel.length; i++) {
          sum += channel[i] * channel[i];
        }
        const rms = Math.sqrt(sum / channel.length);
        setAudioLevel(Math.min(1, rms * 8));

        if (wsRef.current?.readyState === WebSocket.OPEN) {
          const base64 = floatToPcm16Base64(channel);
          wsRef.current.send(JSON.stringify({ audio: base64 }));
        }
      };
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Please allow mic access or upload an audio clip.'
          : 'Could not start microphone transcription.';
      onErrorRef.current?.(msg);
      stop();
    }
  }, [isConnecting, isListening, language, stop]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, [stop]);

  return {
    isListening,
    isConnecting,
    interimText,
    audioLevel,
    start,
    stop,
  };
}
