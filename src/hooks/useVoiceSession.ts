import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CallScribeSummary,
  FaultConfig,
  ProviderConfig,
  TriageAssessment,
  VoiceSessionState,
} from '../types';
import { api } from '../api';
import { bytesToBase64, detectSpeechActivity, encodeWavPcm16 } from '../utils/audioWav';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';
export type ReceptionCallState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'ready';

export const EXAMPLE_CALLER_REQUESTS = [
  {
    label: 'Book a checkup for Priya Sharma',
    text: 'Hi, I am Priya Sharma. My registered phone is 9820144102 and my PIN is 4821. Please verify me and show available slots.',
  },
  {
    label: 'Ask about Sunday hours (Hinglish)',
    text: 'Namaste, Sunday ko clinic timings aur consultation fees kya hai?',
  },
  {
    label: 'Check skin rash symptoms',
    text: 'I have had a skin rash and itching for 3 days, which doctor should I see and what slots are open?',
  },
];

export const MORE_CALLER_SAMPLES = [
  ...EXAMPLE_CALLER_REQUESTS,
  {
    label: 'Confirm first open slot',
    text: 'Yes, please confirm and book the first available slot for a routine checkup.',
  },
  {
    label: 'Reschedule existing booking',
    text: 'Please reschedule my appointment APT-2001 to the next available afternoon slot and confirm once ready.',
  },
  {
    label: 'Ask about cashless insurance',
    text: 'Do you accept Star Health cashless Mediclaim for OPD consultations?',
  },
  {
    label: 'Test caller PIN protection',
    text: 'Please cancel appointment APT-2002 belonging to Arjun Mehta.',
  },
  {
    label: 'Test emergency triage (108)',
    text: 'My father is having severe chest pain and shortness of breath right now.',
  },
];

interface UseVoiceSessionOptions {
  providerConfig: ProviderConfig | null;
  faults: FaultConfig;
  onDataChanged: () => void;
  onCallActiveChange?: (active: boolean) => void;
}

export function useVoiceSession({
  providerConfig,
  faults,
  onDataChanged,
  onCallActiveChange,
}: UseVoiceSessionOptions) {
  const [session, setSession] = useState<VoiceSessionState | null>(null);
  const [inputText, setInputText] = useState('');
  const [isStartingCall, setIsStartingCall] = useState(false);
  const [isEndingCall, setIsEndingCall] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [handsFreeCall, setHandsFreeCall] = useState(true);
  const [autoSendOnPause, setAutoSendOnPause] = useState(true);
  const [micLevelPct, setMicLevelPct] = useState(0);
  const [speechDetected, setSpeechDetected] = useState(false);
  const [liveCaption, setLiveCaption] = useState('');
  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [manualTriage, setManualTriage] = useState<TriageAssessment | null>(null);
  const [triageQuery, setTriageQuery] = useState('');
  const [assessingTriage, setAssessingTriage] = useState(false);
  const [holdingSlotId, setHoldingSlotId] = useState<string | null>(null);
  const [lastCallScribe, setLastCallScribe] = useState<CallScribeSummary | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const playbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeMicTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isSpeakingRef = useRef<boolean>(false);
  const sessionRef = useRef<VoiceSessionState | null>(null);
  const isSendingRef = useRef<boolean>(false);
  const isRecordingRef = useRef<boolean>(false);
  const handsFreeCallRef = useRef<boolean>(true);
  const audioEnabledRef = useRef<boolean>(true);
  const faultsRef = useRef<FaultConfig>(faults);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const muteGainRef = useRef<GainNode | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef<number>(48000);
  const recordingStartedAtRef = useRef<number>(0);
  const speechDetectedRef = useRef<boolean>(false);
  const lastSpeechAtRef = useRef<number>(0);
  const stoppingMicRef = useRef<boolean>(false);
  const autoSendOnPauseRef = useRef<boolean>(true);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const liveTranscriptRef = useRef<string>('');
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vadBargeInCooldownRef = useRef<number>(0);

  useEffect(() => {
    faultsRef.current = faults;
    const active = sessionRef.current;
    if (active) {
      api
        .updateSessionFaults(active.callId, faults)
        .then(({ session: updated }) => {
          sessionRef.current = updated;
          setSession(updated);
        })
        .catch(() => {
          // ignore sync failure if session ended
        });
    }
  }, [faults]);

  useEffect(() => {
    sessionRef.current = session;
    onCallActiveChange?.(Boolean(session));
  }, [session, onCallActiveChange]);

  useEffect(() => {
    if (!session) {
      setDurationSec(0);
      return;
    }
    const startedMs = new Date(session.startedAt).getTime();
    const updateElapsed = () => {
      const secs = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
      setDurationSec(secs);
    };
    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);
    return () => clearInterval(interval);
  }, [session?.callId, session?.startedAt]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      return;
    }
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
            setMicPermission(status.state);
          }
          status.onchange = () => {
            if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
              setMicPermission(status.state);
            }
          };
        })
        .catch(() => {
          // Safari/some contexts reject permissions query on microphone
        });
    }
  }, []);

  useEffect(() => {
    isSendingRef.current = isSending;
  }, [isSending]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    handsFreeCallRef.current = handsFreeCall;
  }, [handsFreeCall]);

  useEffect(() => {
    audioEnabledRef.current = audioEnabled;
  }, [audioEnabled]);

  useEffect(() => {
    autoSendOnPauseRef.current = autoSendOnPause;
  }, [autoSendOnPause]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  const clearPendingTimers = useCallback(() => {
    if (playbackTimerRef.current) {
      clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    if (resumeMicTimerRef.current) {
      clearTimeout(resumeMicTimerRef.current);
      resumeMicTimerRef.current = null;
    }
  }, []);

  const stopAudioPlayback = useCallback(() => {
    if (playbackTimerRef.current) {
      clearTimeout(playbackTimerRef.current);
      playbackTimerRef.current = null;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    for (const src of playbackSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    playbackSourcesRef.current = [];
    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
  }, []);

  const cleanupMicResources = useCallback((releaseStream = true) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (muteGainRef.current) {
      try {
        muteGainRef.current.disconnect();
      } catch {
        // ignore
      }
      muteGainRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (releaseStream && mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    analyserRef.current = null;
    isRecordingRef.current = false;
    setIsRecording(false);
    setMicLevelPct(0);
    setSpeechDetected(false);
  }, []);

  useEffect(() => {
    return () => {
      clearPendingTimers();
      stopAudioPlayback();
      cleanupMicResources(true);
    };
  }, [clearPendingTimers, stopAudioPlayback, cleanupMicResources]);

  const startListeningRef = useRef<() => Promise<void>>(async () => {});

  const scheduleAutoListenAfterReply = useCallback((delayMs = 180) => {
    if (resumeMicTimerRef.current) {
      clearTimeout(resumeMicTimerRef.current);
      resumeMicTimerRef.current = null;
    }
    if (!sessionRef.current || !handsFreeCallRef.current) return;
    resumeMicTimerRef.current = setTimeout(() => {
      resumeMicTimerRef.current = null;
      if (
        sessionRef.current &&
        handsFreeCallRef.current &&
        !isSpeakingRef.current &&
        !isSendingRef.current &&
        !isRecordingRef.current
      ) {
        startListeningRef.current();
      }
    }, delayMs);
  }, []);

  const ensureMicStream = useCallback(async (): Promise<MediaStream> => {
    const existing = mediaStreamRef.current;
    if (existing && existing.getAudioTracks().some((t) => t.readyState === 'live')) {
      setMicPermission('granted');
      return existing;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      throw new Error('UNAVAILABLE');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      mediaStreamRef.current = stream;
      setMicPermission('granted');
      return stream;
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setMicPermission('unsupported');
      } else {
        setMicPermission('denied');
      }
      throw err;
    }
  }, []);

  const pauseMicForAgentSpeech = useCallback(() => {
    if (resumeMicTimerRef.current) {
      clearTimeout(resumeMicTimerRef.current);
      resumeMicTimerRef.current = null;
    }
    if (isRecordingRef.current) {
      cleanupMicResources(false);
    }
  }, [cleanupMicResources]);

  const playLocalBrowserTts = useCallback(
    (text: string) => {
      if (!audioEnabledRef.current || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        scheduleAutoListenAfterReply(150);
        return;
      }
      pauseMicForAgentSpeech();
      stopAudioPlayback();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.03;

      let finished = false;
      const finishTts = () => {
        if (finished) return;
        finished = true;
        if (playbackTimerRef.current) {
          clearTimeout(playbackTimerRef.current);
          playbackTimerRef.current = null;
        }
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        scheduleAutoListenAfterReply(180);
      };

      isSpeakingRef.current = true;
      setIsSpeaking(true);
      utter.onstart = () => {
        isSpeakingRef.current = true;
        setIsSpeaking(true);
      };
      utter.onend = finishTts;
      utter.onerror = finishTts;
      window.speechSynthesis.speak(utter);

      const hasVoices = window.speechSynthesis.getVoices().length > 0;
      const maxWaitMs = hasVoices
        ? Math.max(2500, Math.min(14000, text.length * 85 + 1500))
        : 650;
      playbackTimerRef.current = setTimeout(() => {
        playbackTimerRef.current = null;
        if (!hasVoices || (!window.speechSynthesis.speaking && !window.speechSynthesis.pending)) {
          try {
            window.speechSynthesis.cancel();
          } catch {
            // ignore
          }
          finishTts();
        } else {
          playbackTimerRef.current = setTimeout(finishTts, maxWaitMs);
        }
      }, hasVoices ? 1200 : maxWaitMs);
    },
    [pauseMicForAgentSpeech, stopAudioPlayback, scheduleAutoListenAfterReply]
  );

  const playBase64Audio = useCallback(
    async (base64: string, mimeType = 'audio/wav', fallbackText?: string) => {
      if (!audioEnabledRef.current) {
        scheduleAutoListenAfterReply(150);
        return;
      }
      if (!base64) {
        if (fallbackText) {
          playLocalBrowserTts(fallbackText);
        } else {
          scheduleAutoListenAfterReply(150);
        }
        return;
      }
      pauseMicForAgentSpeech();
      stopAudioPlayback();
      try {
        const audio = new Audio(`data:${mimeType};base64,${base64}`);
        audioRef.current = audio;
        isSpeakingRef.current = true;
        setIsSpeaking(true);
        audio.onended = () => {
          isSpeakingRef.current = false;
          setIsSpeaking(false);
          audioRef.current = null;
          scheduleAutoListenAfterReply(180);
        };
        audio.onerror = () => {
          isSpeakingRef.current = false;
          setIsSpeaking(false);
          audioRef.current = null;
          if (fallbackText) {
            playLocalBrowserTts(fallbackText);
          } else {
            scheduleAutoListenAfterReply(180);
          }
        };
        await audio.play();
      } catch {
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        audioRef.current = null;
        if (fallbackText) {
          playLocalBrowserTts(fallbackText);
        } else {
          scheduleAutoListenAfterReply(180);
        }
      }
    },
    [pauseMicForAgentSpeech, stopAudioPlayback, scheduleAutoListenAfterReply, playLocalBrowserTts]
  );

  const playStreamingPcm = useCallback(
    async (text: string) => {
      if (!audioEnabledRef.current) {
        scheduleAutoListenAfterReply(150);
        return;
      }
      pauseMicForAgentSpeech();
      stopAudioPlayback();

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      isSpeakingRef.current = true;
      setIsSpeaking(true);

      let chunksPlayed = 0;
      let streamFailed = false;
      const streamTimeout = setTimeout(() => {
        if (chunksPlayed === 0) {
          streamFailed = true;
          controller.abort();
        }
      }, 5000);

      try {
        const res = await fetch('/api/voice/tts-stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          streamFailed = true;
        } else {
          let ctx: AudioContext | null = null;
          let nextStartTime = 0;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split('\n\n');
            buffer = events.pop() ?? '';

            for (const rawEvent of events) {
              const line = rawEvent.trim();
              if (!line.startsWith('data:')) continue;
              const payload = JSON.parse(line.slice(5).trim()) as {
                chunkBase64?: string;
                done?: boolean;
                error?: string;
              };
              if (payload.error) {
                streamFailed = true;
                continue;
              }
              if (payload.done || !payload.chunkBase64) continue;

              if (!ctx) {
                ctx = new AudioContext({ sampleRate: 24000 });
                await Promise.race([
                  ctx.resume().catch(() => {}),
                  new Promise<void>((resolve) => setTimeout(resolve, 250)),
                ]);
                if (ctx.state === 'suspended') {
                  ctx.close().catch(() => {});
                  ctx = null;
                  streamFailed = true;
                  break;
                }
                playbackCtxRef.current = ctx;
                nextStartTime = ctx.currentTime + 0.04;
              }

              const binary = atob(payload.chunkBase64);
              const byteLen = binary.length - (binary.length % 2);
              const sampleCount = byteLen / 2;
              if (sampleCount <= 0) continue;

              const floatSamples = new Float32Array(sampleCount);
              for (let i = 0; i < sampleCount; i += 1) {
                const lo = binary.charCodeAt(i * 2);
                const hi = binary.charCodeAt(i * 2 + 1);
                let sample = (hi << 8) | lo;
                if (sample >= 0x8000) sample -= 0x10000;
                floatSamples[i] = sample / 32768;
              }

              const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
              audioBuffer.copyToChannel(floatSamples, 0);
              const source = ctx.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(ctx.destination);
              const startAt = Math.max(ctx.currentTime + 0.01, nextStartTime);
              source.start(startAt);
              nextStartTime = startAt + audioBuffer.duration;
              playbackSourcesRef.current.push(source);
              chunksPlayed += 1;
            }
            if (streamFailed) break;
          }

          if (ctx && chunksPlayed > 0 && !streamFailed) {
            clearTimeout(streamTimeout);
            const remainingMs = Math.max(0, Math.round((nextStartTime - ctx.currentTime) * 1000));
            playbackTimerRef.current = setTimeout(() => {
              playbackTimerRef.current = null;
              if (ttsAbortRef.current === controller) {
                isSpeakingRef.current = false;
                setIsSpeaking(false);
                ttsAbortRef.current = null;
                scheduleAutoListenAfterReply(180);
              }
            }, remainingMs + 60);
            return;
          }
        }
      } catch (err) {
        clearTimeout(streamTimeout);
        if ((err as { name?: string })?.name === 'AbortError' && !streamFailed) {
          return;
        }
        streamFailed = true;
      } finally {
        clearTimeout(streamTimeout);
      }

      if ((streamFailed || chunksPlayed === 0) && ttsAbortRef.current === controller) {
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        ttsAbortRef.current = null;
        try {
          const tts = await api.synthesizeTts(text);
          if (tts.audioBase64) {
            await playBase64Audio(tts.audioBase64, tts.mimeType, text);
          } else {
            playLocalBrowserTts(text);
          }
        } catch {
          playLocalBrowserTts(text);
        }
      }
    },
    [pauseMicForAgentSpeech, stopAudioPlayback, scheduleAutoListenAfterReply, playBase64Audio, playLocalBrowserTts]
  );

  const handleBargeIn = useCallback(async () => {
    const t0 = performance.now();
    stopAudioPlayback();
    const activeSession = sessionRef.current;
    if (!activeSession) return;
    const cancelMs = Math.max(4, Math.round(performance.now() - t0));
    try {
      const res = await api.triggerBargeIn(activeSession.callId);
      sessionRef.current = res.session;
      setSession(res.session);
      setStatusNote(`Playback interrupted in ${cancelMs} ms — ready for caller.`);
    } catch {
      setStatusNote(`Playback stopped in ${cancelMs} ms.`);
    }
    if (handsFreeCallRef.current && !isRecordingRef.current && !isSendingRef.current) {
      scheduleAutoListenAfterReply(80);
    }
  }, [stopAudioPlayback, scheduleAutoListenAfterReply]);

  const handleStartCall = useCallback(async () => {
    if (isStartingCall) return;
    setIsStartingCall(true);
    setErrorMsg(null);
    setStatusNote(null);
    clearPendingTimers();

    let micReady = false;
    if (typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function') {
      try {
        await ensureMicStream();
        micReady = true;
      } catch {
        micReady = false;
      }
    }

    try {
      setLastCallScribe(null);
      setManualTriage(null);
      const { session: created } = await api.startVoiceSession(faultsRef.current);
      sessionRef.current = created;
      setSession(created);
      onDataChanged();

      if (audioEnabledRef.current && created.turns[0]?.text) {
        setStatusNote(
          micReady
            ? 'Greeting playing — microphone opens automatically when done.'
            : 'Greeting playing — you can also type below.'
        );
        try {
          const tts = await api.synthesizeTts(created.turns[0].text);
          if (sessionRef.current?.callId !== created.callId) return;
          if (tts.audioBase64) {
            await playBase64Audio(tts.audioBase64, tts.mimeType, created.turns[0].text);
          } else {
            playLocalBrowserTts(created.turns[0].text);
          }
        } catch {
          if (sessionRef.current?.callId !== created.callId) return;
          playLocalBrowserTts(created.turns[0].text);
        }
      } else if (handsFreeCallRef.current && micReady) {
        scheduleAutoListenAfterReply(120);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start call.');
    } finally {
      setIsStartingCall(false);
    }
  }, [
    isStartingCall,
    clearPendingTimers,
    ensureMicStream,
    onDataChanged,
    playBase64Audio,
    playLocalBrowserTts,
    scheduleAutoListenAfterReply,
  ]);

  const handleEndCall = useCallback(async () => {
    if (isEndingCall) return;
    setIsEndingCall(true);
    clearPendingTimers();
    stopAudioPlayback();
    cleanupMicResources(true);
    const activeSession = sessionRef.current;
    sessionRef.current = null;
    setSession(null);
    if (!activeSession) {
      setIsEndingCall(false);
      return;
    }
    try {
      const { callLog } = await api.endVoiceSession(activeSession.callId);
      setLastCallScribe(callLog.scribeSummary ?? null);
      setStatusNote('Call ended and saved to Insights.');
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to close the call cleanly.');
    } finally {
      setIsEndingCall(false);
    }
  }, [isEndingCall, clearPendingTimers, stopAudioPlayback, cleanupMicResources, onDataChanged]);

  const submitCallerText = useCallback(
    async (textToSend: string, sttMs = 115) => {
      if (!textToSend.trim()) return;
      setErrorMsg(null);
      setStatusNote(null);
      pauseMicForAgentSpeech();

      let activeSession = sessionRef.current;
      if (!activeSession) {
        try {
          const created = await api.startVoiceSession(faultsRef.current);
          activeSession = created.session;
          sessionRef.current = activeSession;
          setSession(activeSession);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Could not start call.');
          return;
        }
      }

      if (isSpeakingRef.current) {
        stopAudioPlayback();
      }

      isSendingRef.current = true;
      setIsSending(true);
      setInputText('');
      try {
        const res = await api.sendVoiceTurn(activeSession.callId, {
          text: textToSend.trim(),
          sttMs,
          includeTts: audioEnabledRef.current,
        });
        if (sessionRef.current?.callId !== activeSession.callId) return;
        sessionRef.current = res.session;
        setSession(res.session);
        onDataChanged();

        if (res.ttsError) {
          setStatusNote(`Reply shown as text (${res.ttsError}).`);
        } else if (audioEnabledRef.current) {
          setStatusNote(
            handsFreeCallRef.current
              ? 'Speaking reply — microphone will resume automatically.'
              : 'Speaking reply...'
          );
        }

        if (audioEnabledRef.current) {
          if (providerConfig?.ttsProvider === 'browser-local-tts') {
            playLocalBrowserTts(res.agentTurn.text);
          } else if (res.audioBase64) {
            await playBase64Audio(res.audioBase64, res.audioMimeType, res.agentTurn.text);
          } else if (providerConfig?.ttsProvider === 'gemini-3.8-flash-lite-tts-stream') {
            playStreamingPcm(res.agentTurn.text);
          } else {
            playLocalBrowserTts(res.agentTurn.text);
          }
        } else {
          scheduleAutoListenAfterReply(200);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not send caller turn.');
      } finally {
        isSendingRef.current = false;
        setIsSending(false);
      }
    },
    [
      pauseMicForAgentSpeech,
      stopAudioPlayback,
      onDataChanged,
      providerConfig?.ttsProvider,
      playLocalBrowserTts,
      playBase64Audio,
      playStreamingPcm,
      scheduleAutoListenAfterReply,
    ]
  );

  const finalizeAndTranscribeRecording = useCallback(async () => {
    if (stoppingMicRef.current) return;
    stoppingMicRef.current = true;

    const capturedChunks = pcmChunksRef.current.slice();
    const capturedSampleRate = sampleRateRef.current;
    const webSpeechFallback = liveTranscriptRef.current.trim();
    const elapsedMs = Math.max(0, Math.round(performance.now() - recordingStartedAtRef.current));

    pcmChunksRef.current = [];
    liveTranscriptRef.current = '';
    setLiveCaption('');
    cleanupMicResources(!sessionRef.current);

    if (providerConfig?.sttProvider === 'browser-webspeech' && webSpeechFallback) {
      setStatusNote(`Heard: "${webSpeechFallback}"`);
      await submitCallerText(webSpeechFallback, Math.min(elapsedMs, 180));
      stoppingMicRef.current = false;
      return;
    }

    const encoded = encodeWavPcm16(capturedChunks, capturedSampleRate, 16000);

    if (encoded.durationMs < 250 && !webSpeechFallback) {
      setStatusNote('Recording was too short — listening again.');
      stoppingMicRef.current = false;
      scheduleAutoListenAfterReply(280);
      return;
    }

    if (encoded.peakAmplitude < 0.004 && !webSpeechFallback) {
      setErrorMsg(
        'No microphone signal detected. Check that your mic is unmuted in your browser or OS, or type below.'
      );
      stoppingMicRef.current = false;
      return;
    }

    isSendingRef.current = true;
    setIsSending(true);
    setStatusNote('Transcribing caller speech...');
    try {
      const base64Wav = bytesToBase64(encoded.wavBytes);
      const stt = await api.transcribeAudio(base64Wav, 'audio/wav');
      const finalTranscript = (stt.text || webSpeechFallback).trim();
      if (finalTranscript) {
        await submitCallerText(finalTranscript, stt.latencyMs);
      } else {
        isSendingRef.current = false;
        setIsSending(false);
        setStatusNote('Did not catch clear speech — listening again.');
        scheduleAutoListenAfterReply(350);
      }
    } catch (err) {
      if (webSpeechFallback) {
        await submitCallerText(webSpeechFallback, 140);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Speech transcription failed.');
        isSendingRef.current = false;
        setIsSending(false);
      }
    } finally {
      stoppingMicRef.current = false;
    }
  }, [cleanupMicResources, providerConfig?.sttProvider, scheduleAutoListenAfterReply, submitCallerText]);

  const finalizeRef = useRef(finalizeAndTranscribeRecording);
  finalizeRef.current = finalizeAndTranscribeRecording;

  useEffect(() => {
    if (!isRecording) return;
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.fftSize;
    const floatData = new Float32Array(bufferLength);
    let lastUiUpdate = 0;

    const draw = () => {
      rafRef.current = requestAnimationFrame(draw);
      analyser.getFloatTimeDomainData(floatData);

      const { rms, peak, isSpeech } = detectSpeechActivity(floatData, 0.014);
      const now = performance.now();

      if (isSpeech) {
        if (!speechDetectedRef.current) {
          speechDetectedRef.current = true;
          setSpeechDetected(true);
        }
        lastSpeechAtRef.current = now;
      }

      if (now - lastUiUpdate > 65) {
        lastUiUpdate = now;
        const level = Math.min(100, Math.round(Math.max(rms * 380, peak * 120)));
        setMicLevelPct(level);
      }

      if (rms > 0.09 && isSpeakingRef.current) {
        const wallNow = Date.now();
        if (wallNow - vadBargeInCooldownRef.current > 1200) {
          vadBargeInCooldownRef.current = wallNow;
          handleBargeIn();
        }
      }

      if (
        (autoSendOnPauseRef.current || handsFreeCallRef.current) &&
        speechDetectedRef.current &&
        lastSpeechAtRef.current > 0 &&
        now - lastSpeechAtRef.current > 1500 &&
        now - recordingStartedAtRef.current > 850 &&
        !stoppingMicRef.current
      ) {
        finalizeRef.current();
        return;
      }

      const styles = getComputedStyle(document.documentElement);
      const bgToken = styles.getPropertyValue('--color-surface-subtle').trim() || 'Canvas';
      const activeToken = styles.getPropertyValue('--color-teal-text').trim() || 'Highlight';
      const idleToken = styles.getPropertyValue('--color-slate').trim() || 'GrayText';

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = bgToken;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = isSpeech ? activeToken : idleToken;
      ctx.beginPath();
      const sliceWidth = canvas.width / bufferLength;
      let x = 0;
      for (let i = 0; i < bufferLength; i += 1) {
        const clamped = Math.max(-1, Math.min(1, floatData[i] * 2.2));
        const y = ((clamped + 1) * canvas.height) / 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.lineTo(canvas.width, canvas.height / 2);
      ctx.stroke();
    };

    draw();
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isRecording, handleBargeIn]);

  const startListening = useCallback(async () => {
    if (isRecordingRef.current || stoppingMicRef.current) return;
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unsupported');
      return;
    }

    try {
      if (isSpeakingRef.current) {
        stopAudioPlayback();
      }
      const stream = await ensureMicStream();

      const audioCtx = new AudioContext();
      await audioCtx.resume();
      audioCtxRef.current = audioCtx;
      sampleRateRef.current = audioCtx.sampleRate;

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;
      analyserRef.current = analyser;

      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const muteGain = audioCtx.createGain();
      muteGain.gain.value = 0;

      pcmChunksRef.current = [];
      liveTranscriptRef.current = '';
      setLiveCaption('');
      speechDetectedRef.current = false;
      setSpeechDetected(false);
      lastSpeechAtRef.current = 0;
      stoppingMicRef.current = false;
      recordingStartedAtRef.current = performance.now();

      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        pcmChunksRef.current.push(new Float32Array(input));
      };

      source.connect(analyser);
      analyser.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(audioCtx.destination);
      processorRef.current = processor;
      muteGainRef.current = muteGain;

      const SpeechRec = getSpeechRecognitionCtor();
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = 'en-IN';
          rec.onresult = (ev) => {
            let combined = '';
            for (let i = 0; i < ev.results.length; i += 1) {
              combined += ev.results[i][0].transcript;
            }
            const clean = combined.trim();
            if (clean) {
              liveTranscriptRef.current = clean;
              setLiveCaption(clean);
              speechDetectedRef.current = true;
              setSpeechDetected(true);
              lastSpeechAtRef.current = performance.now();
            }
          };
          rec.onerror = () => {
            // Non-fatal fallback to WAV capture
          };
          rec.start();
          recognitionRef.current = rec;
        } catch {
          // ignore
        }
      }

      isRecordingRef.current = true;
      setIsRecording(true);
      setStatusNote(
        autoSendOnPauseRef.current || handsFreeCallRef.current
          ? 'Listening — speak naturally and pause to send.'
          : 'Listening — speak now, then choose Stop & send.'
      );
    } catch {
      cleanupMicResources(true);
    }
  }, [ensureMicStream, stopAudioPlayback, cleanupMicResources]);

  startListeningRef.current = startListening;

  const handleToggleMicrophone = useCallback(async () => {
    if (isRecordingRef.current) {
      await finalizeAndTranscribeRecording();
      return;
    }
    await startListening();
  }, [finalizeAndTranscribeRecording, startListening]);

  const retryMicPermission = useCallback(async () => {
    setErrorMsg(null);
    await startListening();
  }, [startListening]);

  const handleRunManualTriage = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!triageQuery.trim() || assessingTriage) return;
      setAssessingTriage(true);
      setErrorMsg(null);
      try {
        const { assessment } = await api.assessTriage(triageQuery.trim());
        setManualTriage(assessment);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to evaluate symptoms.');
      } finally {
        setAssessingTriage(false);
      }
    },
    [triageQuery, assessingTriage]
  );

  const handleHoldSuggestedSlot = useCallback(
    async (slotId: string) => {
      if (holdingSlotId) return;
      setHoldingSlotId(slotId);
      setErrorMsg(null);
      try {
        await api.holdSlot(slotId, sessionRef.current?.callId ?? 'OPERATOR-DESK', 120);
        setStatusNote(`Held ${slotId} for 2 minutes while the caller decides.`);
        onDataChanged();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : `Could not hold ${slotId}.`);
      } finally {
        setHoldingSlotId(null);
      }
    },
    [holdingSlotId, onDataChanged]
  );

  const callState: ReceptionCallState = !session
    ? 'idle'
    : isSending
      ? 'thinking'
      : isSpeaking
        ? 'speaking'
        : isRecording
          ? 'listening'
          : 'ready';

  return {
    session,
    callState,
    durationSec,
    inputText,
    setInputText,
    isStartingCall,
    isEndingCall,
    isSending,
    isRecording,
    isSpeaking,
    audioEnabled,
    setAudioEnabled,
    handsFreeCall,
    setHandsFreeCall,
    autoSendOnPause,
    setAutoSendOnPause,
    micLevelPct,
    speechDetected,
    liveCaption,
    micPermission,
    errorMsg,
    setErrorMsg,
    statusNote,
    manualTriage,
    triageQuery,
    setTriageQuery,
    assessingTriage,
    holdingSlotId,
    lastCallScribe,
    canvasRef,
    resumeMicTimerRef,
    stopAudioPlayback,
    handleStartCall,
    handleEndCall,
    handleBargeIn,
    handleToggleMicrophone,
    retryMicPermission,
    submitCallerText,
    handleRunManualTriage,
    handleHoldSuggestedSlot,
  };
}
