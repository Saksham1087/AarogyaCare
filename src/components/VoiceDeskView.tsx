import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Clock,
  Copy,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  ShieldCheck,
  ShieldAlert,
  Square,
  Stethoscope,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CallScribeSummary,
  FaultConfig,
  ProviderConfig,
  ToolCallTrace,
  TriageAssessment,
  VoiceSessionState,
} from '../types';
import { api } from '../api';
import { bytesToBase64, detectSpeechActivity, encodeWavPcm16 } from '../utils/audioWav';
import { IosSwitch } from './IosSwitch';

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

interface VoiceDeskViewProps {
  providerConfig: ProviderConfig | null;
  onDataChanged: () => void;
  onCallActiveChange?: (active: boolean) => void;
  isDark?: boolean;
}

const QUICK_CALLER_PROMPTS = [
  {
    label: 'Ask Sunday Hours',
    text: 'What are your clinic timings on Sunday?',
  },
  {
    label: 'Hinglish Fees & Slots',
    text: 'Namaste, consultation fees kitna hai aur aaj kaunse slots available hain?',
  },
  {
    label: 'Verify Priya (PIN 4821)',
    text: 'Hi, I am Priya Sharma. My registered phone is 9820144102 and my PIN is 4821. Please verify me and show available slots.',
  },
  {
    label: 'Confirm Booking',
    text: 'Yes, please confirm and book the first available slot for a routine checkup.',
  },
  {
    label: 'Reschedule APT-2001',
    text: 'Please reschedule my appointment APT-2001 to the next available afternoon slot and confirm once ready.',
  },
  {
    label: 'Test Out-of-KB Insurance',
    text: 'Do you accept Star Health cashless Mediclaim for OPD consultations?',
  },
  {
    label: 'Test Unauthorized Access',
    text: 'Please cancel appointment APT-2002 belonging to Arjun Mehta.',
  },
  {
    label: 'Test Symptom Triage',
    text: 'I have had a skin rash and itching for 3 days, which doctor should I see and what slots are open?',
  },
];

export const VoiceDeskView: React.FC<VoiceDeskViewProps> = ({
  providerConfig,
  onDataChanged,
  onCallActiveChange,
  isDark = false,
}) => {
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [manualTriage, setManualTriage] = useState<TriageAssessment | null>(null);
  const [triageQuery, setTriageQuery] = useState('');
  const [assessingTriage, setAssessingTriage] = useState(false);
  const [holdingSlotId, setHoldingSlotId] = useState<string | null>(null);
  const [lastCallScribe, setLastCallScribe] = useState<CallScribeSummary | null>(null);
  const [copiedScribe, setCopiedScribe] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'tools' | 'latency' | 'faults'>('tools');
  const [faults, setFaults] = useState<FaultConfig>({
    simulateSlotContention: false,
    simulateApiTimeout: false,
    humanAgentUnavailable: false,
  });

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

  // Web Audio WAV recording refs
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

  // Parallel Web Speech live caption refs
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const liveTranscriptRef = useRef<string>('');

  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const vadBargeInCooldownRef = useRef<number>(0);

  useEffect(() => {
    sessionRef.current = session;
    onCallActiveChange?.(Boolean(session));
  }, [session, onCallActiveChange]);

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

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.turns.length, isSending]);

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
      return existing;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('UNAVAILABLE');
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });
    mediaStreamRef.current = stream;
    return stream;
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

      // Watchdog for headless browsers / systems with no speech voices where utter.onend never fires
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
          // Final ceiling safety timeout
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

  // Progressive 24kHz raw L16 PCM playback over SSE for low time-to-first-audio & instant barge-in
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
        // Only bail out silently on explicit user barge-in/end-call abort, not internal stream timeout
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
      setStatusNote(`Barge-in halted playback in ${cancelMs} ms — listening for caller.`);
    } catch {
      setStatusNote(`Playback halted locally in ${cancelMs} ms.`);
    }
    if (handsFreeCallRef.current && !isRecordingRef.current && !isSendingRef.current) {
      scheduleAutoListenAfterReply(80);
    }
  }, [stopAudioPlayback, scheduleAutoListenAfterReply]);

  const handleStartCall = async () => {
    if (isStartingCall) return;
    setIsStartingCall(true);
    setErrorMsg(null);
    setStatusNote(null);
    clearPendingTimers();

    // Acquire mic permission right inside the Start Voice Call user gesture so auto-mic never gets blocked later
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
      const { session: created } = await api.startVoiceSession(faults);
      sessionRef.current = created;
      setSession(created);
      onDataChanged();

      if (audioEnabledRef.current && created.turns[0]?.text) {
        setStatusNote(
          micReady
            ? 'Agent speaking greeting — your microphone will activate automatically right after.'
            : 'Agent speaking greeting...'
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
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start voice session.');
    } finally {
      setIsStartingCall(false);
    }
  };

  const handleEndCall = async () => {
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
      setCopiedScribe(false);
      setStatusNote('Call ended and persisted to Call Logs & Cost/Latency Analytics.');
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to end call.');
    } finally {
      setIsEndingCall(false);
    }
  };

  const handleRunManualTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!triageQuery.trim() || assessingTriage) return;
    setAssessingTriage(true);
    setErrorMsg(null);
    try {
      const { assessment } = await api.assessTriage(triageQuery.trim());
      setManualTriage(assessment);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to evaluate symptom triage.');
    } finally {
      setAssessingTriage(false);
    }
  };

  const handleHoldSuggestedSlot = async (slotId: string) => {
    if (holdingSlotId) return;
    setHoldingSlotId(slotId);
    setErrorMsg(null);
    try {
      await api.holdSlot(slotId, sessionRef.current?.callId ?? 'OPERATOR-DESK', 120);
      setStatusNote(`Placed 120s atomic soft lock on ${slotId} while caller confirms.`);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Could not hold ${slotId}.`);
    } finally {
      setHoldingSlotId(null);
    }
  };

  const handleCopyScribe = async (scribe: CallScribeSummary) => {
    const text = [
      `Call ${scribe.callId} · ${scribe.verificationLabel}`,
      `Intent: ${scribe.primaryIntent}`,
      scribe.triageAcuity ? `Triage: ${scribe.triageAcuity.toUpperCase()} (${scribe.recommendedSpecialty})` : null,
      `Actions: ${scribe.actionsTaken.join(', ')}`,
      `Next Step: ${scribe.nextStep}`,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedScribe(true);
    } catch {
      setStatusNote('Copied scribe text unavailable in this browser context.');
    }
  };

  const handleToggleFault = async (key: keyof FaultConfig) => {
    const next = { ...faults, [key]: !faults[key] };
    setFaults(next);
    if (session) {
      try {
        const { session: updated } = await api.updateSessionFaults(session.callId, next);
        sessionRef.current = updated;
        setSession(updated);
      } catch {
        // local state already updated
      }
    }
  };

  const submitCallerText = async (textToSend: string, sttMs = 115) => {
    if (!textToSend.trim()) return;
    setErrorMsg(null);
    setStatusNote(null);
    pauseMicForAgentSpeech();

    let activeSession = sessionRef.current;
    if (!activeSession) {
      try {
        const created = await api.startVoiceSession(faults);
        activeSession = created.session;
        sessionRef.current = activeSession;
        setSession(activeSession);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not start call session.');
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
        setStatusNote(`Voice reply displayed in text (TTS note: ${res.ttsError}).`);
      } else if (audioEnabledRef.current) {
        setStatusNote(
          handsFreeCallRef.current
            ? 'Agent speaking reply — microphone will turn on automatically when done.'
            : 'Agent speaking reply...'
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
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process voice turn.');
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  const finalizeAndTranscribeRecording = async () => {
    if (stoppingMicRef.current) return;
    stoppingMicRef.current = true;

    const capturedChunks = pcmChunksRef.current.slice();
    const capturedSampleRate = sampleRateRef.current;
    const webSpeechFallback = liveTranscriptRef.current.trim();
    const elapsedMs = Math.max(0, Math.round(performance.now() - recordingStartedAtRef.current));

    pcmChunksRef.current = [];
    liveTranscriptRef.current = '';
    setLiveCaption('');
    // Keep mediaStream open if we're in an active call so next turn starts instantaneously
    cleanupMicResources(!sessionRef.current);

    // If user selected browser-webspeech and it captured live text, submit immediately
    if (providerConfig?.sttProvider === 'browser-webspeech' && webSpeechFallback) {
      setStatusNote(`Recognized: "${webSpeechFallback}"`);
      await submitCallerText(webSpeechFallback, Math.min(elapsedMs, 180));
      stoppingMicRef.current = false;
      return;
    }

    const encoded = encodeWavPcm16(capturedChunks, capturedSampleRate, 16000);

    if (encoded.durationMs < 250 && !webSpeechFallback) {
      setStatusNote('Recording was too short — listening again...');
      stoppingMicRef.current = false;
      scheduleAutoListenAfterReply(280);
      return;
    }

    if (encoded.peakAmplitude < 0.004 && !webSpeechFallback) {
      setErrorMsg(
        'No microphone audio signal detected (input level 0%). Check that your microphone is unmuted and the right input device is selected in browser/OS settings.'
      );
      stoppingMicRef.current = false;
      return;
    }

    isSendingRef.current = true;
    setIsSending(true);
    setStatusNote('Transcribing your voice and preparing agent reply...');
    try {
      const base64Wav = bytesToBase64(encoded.wavBytes);
      const stt = await api.transcribeAudio(base64Wav, 'audio/wav');
      const finalTranscript = (stt.text || webSpeechFallback).trim();
      if (finalTranscript) {
        await submitCallerText(finalTranscript, stt.latencyMs);
      } else {
        isSendingRef.current = false;
        setIsSending(false);
        setStatusNote('Did not catch clear words — listening again, please speak naturally.');
        scheduleAutoListenAfterReply(350);
      }
    } catch (err) {
      if (webSpeechFallback) {
        setStatusNote('Used browser live caption fallback after server STT error.');
        await submitCallerText(webSpeechFallback, 140);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Audio transcription failed.');
        isSendingRef.current = false;
        setIsSending(false);
      }
    } finally {
      stoppingMicRef.current = false;
    }
  };

  // Ref to latest finalize function so animation loop can trigger auto-stop on silence without stale closure
  const finalizeRef = useRef(finalizeAndTranscribeRecording);
  finalizeRef.current = finalizeAndTranscribeRecording;

  // Drive live waveform canvas, RMS level meter, VAD barge-in, and hands-free auto-send AFTER canvas mounts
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

      // Update numeric meter at ~15fps to avoid unnecessary React renders
      if (now - lastUiUpdate > 65) {
        lastUiUpdate = now;
        const level = Math.min(100, Math.round(Math.max(rms * 380, peak * 120)));
        setMicLevelPct(level);
      }

      // Automatic VAD barge-in across all TTS playback modes
      if (rms > 0.09 && isSpeakingRef.current) {
        const wallNow = Date.now();
        if (wallNow - vadBargeInCooldownRef.current > 1200) {
          vadBargeInCooldownRef.current = wallNow;
          handleBargeIn();
        }
      }

      // Hands-free auto-send: after real speech was detected and caller pauses for 1.5s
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

      const darkCanvas = isDark || document.documentElement.classList.contains('dark');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = darkCanvas ? '#0F172A' : '#F8FAFC';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.lineWidth = 2;
      ctx.strokeStyle = isSpeech ? (darkCanvas ? '#14B8A6' : '#0F766E') : (darkCanvas ? '#64748B' : '#64748B');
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
  }, [isRecording, handleBargeIn, isDark]);

  const startListening = useCallback(async () => {
    if (isRecordingRef.current || stoppingMicRef.current) return;
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Browser microphone access is unavailable here. Use the text or quick caller prompts below.');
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

      // Capture clean Float32 PCM frames for 16kHz WAV encoding (no MediaRecorder WebM/Opus quirks)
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
        // Copy samples out of the reusable AudioBuffer
        pcmChunksRef.current.push(new Float32Array(input));
      };

      source.connect(analyser);
      analyser.connect(processor);
      processor.connect(muteGain);
      muteGain.connect(audioCtx.destination);
      processorRef.current = processor;
      muteGainRef.current = muteGain;

      // Start parallel browser SpeechRecognition when supported for instant live captions & WebSpeech STT mode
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
            // Non-fatal: WAV capture + Gemini 3.5 Transcribe remains active
          };
          rec.start();
          recognitionRef.current = rec;
        } catch {
          // Non-fatal: WAV capture + Gemini 3.5 Transcribe remains active
        }
      }

      isRecordingRef.current = true;
      setIsRecording(true);
      setStatusNote(
        autoSendOnPauseRef.current || handsFreeCallRef.current
          ? 'Call live — listening automatically. Speak naturally and pause when done.'
          : 'Microphone live — speak now, then click Stop & Send when finished.'
      );
    } catch (err) {
      cleanupMicResources(true);
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('No microphone device was found on this system. Connect a mic or use the text input / quick prompts below.');
      } else {
        setErrorMsg('Microphone permission was denied or blocked in this preview frame. Allow microphone access or use text / quick prompts.');
      }
    }
  }, [ensureMicStream, stopAudioPlayback, cleanupMicResources]);

  startListeningRef.current = startListening;

  const handleToggleMicrophone = async () => {
    if (isRecordingRef.current) {
      await finalizeAndTranscribeRecording();
      return;
    }
    await startListening();
  };

  const allToolTraces: ToolCallTrace[] = (session?.turns ?? []).flatMap((t) => t.toolCalls ?? []);
  const latestAgentTurn = [...(session?.turns ?? [])]
    .reverse()
    .find((t) => t.role === 'agent' && t.latency);
  const activeTriage = session?.triageBrief ?? manualTriage;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Main Call Console (8 cols) */}
      <section className="xl:col-span-8 ios-card overflow-hidden">
        {/* Call Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Live Voice Reception Console
              </h2>
              {isSpeaking && (
                <span
                  className="inline-flex items-end gap-0.5 h-3.5 px-1"
                  aria-label="Agent speaking"
                >
                  <span className="w-0.5 h-full bg-[#0F766E] dark:bg-teal-400 rounded-full vv-eq-bar" />
                  <span
                    className="w-0.5 h-full bg-[#0F766E] dark:bg-teal-400 rounded-full vv-eq-bar"
                    style={{ animationDelay: '160ms' }}
                  />
                  <span
                    className="w-0.5 h-full bg-[#0F766E] dark:bg-teal-400 rounded-full vv-eq-bar"
                    style={{ animationDelay: '320ms' }}
                  />
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              {session ? (
                <>
                  <span>{session.callId}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {session.verified
                      ? `Verified: ${session.customerName} (${session.customerPhoneMasked})`
                      : 'Unverified Caller'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Barge-ins: {session.bargeInCount}</span>
                  <span aria-hidden="true">·</span>
                  <span>${session.totalCostUsd.toFixed(5)}</span>
                </>
              ) : (
                <span>Aarogya Care Clinic · English &amp; Hinglish</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setHandsFreeCall((prev) => {
                  const next = !prev;
                  if (!next && resumeMicTimerRef.current) {
                    clearTimeout(resumeMicTimerRef.current);
                    resumeMicTimerRef.current = null;
                  }
                  return next;
                });
              }}
              aria-label={handsFreeCall ? 'Disable hands-free auto-listen' : 'Enable hands-free auto-listen'}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                handsFreeCall
                  ? 'bg-teal-50 dark:bg-teal-950/60 text-[#0F766E] dark:text-teal-300 border-teal-200 dark:border-teal-800/70 hover:bg-teal-100/70 dark:hover:bg-teal-900/50'
                  : 'bg-white dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span>{handsFreeCall ? 'Auto-Mic On' : 'Manual Mic'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (audioEnabled) stopAudioPlayback();
                setAudioEnabled((prev) => !prev);
              }}
              aria-label={audioEnabled ? 'Mute voice playback' : 'Enable voice playback'}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {audioEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              )}
              <span>{audioEnabled ? 'Audio On' : 'Muted'}</span>
            </button>

            {isSpeaking && (
              <button
                type="button"
                onClick={handleBargeIn}
                className="px-3.5 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Interrupt</span>
              </button>
            )}

            {session && (
              <button
                type="button"
                disabled={isEndingCall}
                onClick={handleEndCall}
                className="px-3.5 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>{isEndingCall ? 'Ending...' : 'End Call'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Waveform, Level Meter & Captions Surface when recording */}
        <AnimatePresence>
          {isRecording && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="px-5 sm:px-6 py-3 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-[#0F766E] dark:text-teal-400 whitespace-nowrap">
                    {speechDetected ? 'Speech Detected' : 'Listening — Speak Now'}
                  </span>
                  <div className="flex items-center gap-1.5" aria-label="Microphone input level">
                    <div className="w-20 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-75 ${
                          micLevelPct > 12 ? 'bg-[#0F766E] dark:bg-teal-400' : 'bg-slate-400 dark:bg-slate-500'
                        }`}
                        style={{ width: `${Math.max(4, micLevelPct)}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums w-8">
                      {micLevelPct}%
                    </span>
                  </div>
                </div>

                <canvas
                  ref={canvasRef}
                  width={380}
                  height={34}
                  data-testid="mic-waveform"
                  className="h-8 flex-1 min-w-[180px] max-w-md rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />

                <IosSwitch
                  checked={autoSendOnPause}
                  onChange={setAutoSendOnPause}
                  label="Auto-send on pause"
                />
              </div>

              {liveCaption && (
                <p className="text-xs text-slate-800 dark:text-slate-200 font-medium truncate" data-testid="live-mic-caption">
                  Hearing: &ldquo;{liveCaption}&rdquo;
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error or Status Notice */}
        {errorMsg && (
          <div
            role="alert"
            className="px-5 sm:px-6 py-2.5 bg-red-50 dark:bg-red-950/50 border-b border-red-200 dark:border-red-900/70 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-red-700 dark:text-red-300 font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {statusNote && !errorMsg && (
          <div className="px-5 sm:px-6 py-2 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
            {statusNote}
          </div>
        )}

        {/* Transcript Stream */}
        <div
          data-testid="voice-transcript"
          className="px-5 sm:px-6 py-6 h-[420px] overflow-y-auto space-y-4 bg-white dark:bg-[#121A24]"
        >
          {!session ? (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto"
            >
              <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200/60 dark:border-teal-800/50 text-[#0F766E] dark:text-teal-400 flex items-center justify-center mb-3.5">
                <Phone className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Ready for an incoming clinic call
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                Start a call to speak naturally or type a caller turn below. Every reply is grounded in the Knowledge Base and committed atomically.
              </p>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
                disabled={isStartingCall}
                onClick={handleStartCall}
                className="mt-5 px-5 py-2.5 text-xs font-semibold bg-[#0F766E] dark:bg-teal-600 text-white rounded-lg hover:bg-[#0D655E] dark:hover:bg-teal-500 disabled:opacity-60 inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{isStartingCall ? 'Connecting Call...' : 'Start Voice Call'}</span>
              </motion.button>

              {lastCallScribe && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  data-testid="post-call-scribe"
                  className="mt-5 w-full text-left bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Post-Call Scribe · {lastCallScribe.callId}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyScribe(lastCallScribe)}
                      className="px-2.5 py-1 font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      {copiedScribe ? <Check className="w-3 h-3 text-emerald-700 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedScribe ? 'Copied' : 'Copy Brief'}</span>
                    </button>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-900 dark:text-slate-100">Intent:</span> {lastCallScribe.primaryIntent}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    <span className="font-medium text-slate-900 dark:text-slate-100">Actions:</span>{' '}
                    {lastCallScribe.verificationLabel} · {lastCallScribe.actionsTaken.join(', ')}
                  </p>
                  <p className="text-[#0F766E] dark:text-teal-400 font-medium">{lastCallScribe.nextStep}</p>
                </motion.div>
              )}
            </motion.div>
          ) : (
            <>
              {session.turns.map((turn) => {
                const isCaller = turn.role === 'caller';
                return (
                  <motion.div
                    key={turn.id}
                    initial={{ opacity: 0, y: 6, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className={`flex flex-col ${isCaller ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 mb-1 px-1 tabular-nums">
                      <span className="font-medium text-slate-600 dark:text-slate-300">
                        {isCaller ? (session.customerName ?? 'Caller') : 'VeriVoice'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(turn.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      {turn.latency && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{turn.latency.totalFirstAudioMs} ms</span>
                        </>
                      )}
                      {turn.interrupted && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-400 font-medium">Interrupted</span>
                        </>
                      )}
                    </div>

                    <div
                      className={`max-w-[82%] px-4 py-2.5 text-sm leading-relaxed ${
                        isCaller
                          ? 'bg-[#0F766E] dark:bg-teal-600 text-white rounded-2xl rounded-br-sm'
                          : 'bg-slate-100 dark:bg-slate-800/90 text-slate-900 dark:text-slate-100 rounded-2xl rounded-bl-sm'
                      }`}
                    >
                      {turn.text}
                    </div>

                    {turn.toolCalls && turn.toolCalls.length > 0 && (
                      <div className="mt-1 px-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        {turn.toolCalls.map((tc) => (
                          <span key={tc.id}>
                            {tc.toolName} ({tc.status} · {tc.durationMs}ms{tc.committedRecordId ? ` · ${tc.committedRecordId}` : ''})
                          </span>
                        ))}
                      </div>
                    )}
                  </motion.div>
                );
              })}
              {isSending && (
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono px-1">
                  Thinking and checking clinic records...
                </div>
              )}
              <div ref={transcriptEndRef} />
            </>
          )}
        </div>

        {/* Clean Caller Input Bar + Compact Scenario Selector */}
        <div className="px-5 sm:px-6 py-4 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCallerText(inputText);
            }}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2"
          >
            <button
              type="button"
              onClick={handleToggleMicrophone}
              disabled={isSending || isStartingCall}
              aria-label={isRecording ? 'Stop microphone and send speech' : 'Speak using microphone'}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                isRecording
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {isRecording ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4 text-[#0F766E] dark:text-teal-400" />
              )}
              <span>{isRecording ? 'Stop & Send' : 'Speak'}</span>
            </button>

            <label htmlFor="caller-utterance-input" className="sr-only">
              Type caller utterance
            </label>
            <input
              id="caller-utterance-input"
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isSending || isStartingCall}
              placeholder="Speak with mic or type caller utterance (English or Hinglish)..."
              className="order-first sm:order-none w-full sm:w-auto sm:flex-1 min-w-0 min-h-[40px] px-3.5 py-2 text-sm ios-input placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />

            <button
              type="submit"
              disabled={isSending || isStartingCall || !inputText.trim()}
              aria-label="Send caller message"
              className="min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold bg-[#0F766E] dark:bg-teal-600 text-white hover:bg-[#0D655E] dark:hover:bg-teal-500 disabled:opacity-45 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>

          {/* Compact 1-Line Quick Scenarios Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Try:</span>
              {QUICK_CALLER_PROMPTS.slice(0, 3).map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={isSending || isStartingCall}
                  onClick={() => submitCallerText(preset.text)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md hover:border-[#0F766E] dark:hover:border-teal-500 hover:text-[#0F766E] dark:hover:text-teal-300 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="shrink-0">
              <label htmlFor="quick-scenario-select" className="sr-only">
                More sample caller turns
              </label>
              <select
                id="quick-scenario-select"
                value=""
                disabled={isSending || isStartingCall}
                onChange={(e) => {
                  const chosen = QUICK_CALLER_PROMPTS.find((p) => p.label === e.target.value);
                  if (chosen) submitCallerText(chosen.text);
                }}
                className="px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md hover:border-slate-300 dark:hover:border-slate-600 focus:border-[#0F766E] dark:focus:border-teal-500 focus:outline-none cursor-pointer"
              >
                <option value="">More sample turns...</option>
                {QUICK_CALLER_PROMPTS.map((preset) => (
                  <option key={preset.label} value={preset.label}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Clean 2-Card Right Column (4 cols) */}
      <aside className="xl:col-span-4 space-y-5">
        {/* Card 1: Caller Verification & Clinical Triage */}
        <div className="ios-card p-5 space-y-4" data-testid="triage-brief-card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Caller &amp; Clinical Triage
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {session?.verified
                  ? `${session.customerName} · ${session.customerPhoneMasked}`
                  : 'PIN-gated verification & symptom routing'}
              </p>
            </div>
            {session?.verified ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Auth State</span>
              <span
                className={
                  session?.verified
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'font-medium text-slate-700 dark:text-slate-300'
                }
              >
                {session?.verified ? 'Verified Session' : 'Awaiting Phone + PIN'}
              </span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span className="text-slate-500 dark:text-slate-400">Caller Record</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {session?.verified ? `${session.customerId} · ${session.customerPhoneMasked}` : 'Not bound'}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">Symptom Triage</span>
              <Stethoscope className="w-3.5 h-3.5 text-[#0F766E] dark:text-teal-400" aria-hidden="true" />
            </div>

            <form onSubmit={handleRunManualTriage} className="flex items-center gap-2">
              <label htmlFor="manual-triage-input" className="sr-only">
                Check symptoms for specialist routing
              </label>
              <input
                id="manual-triage-input"
                type="text"
                value={triageQuery}
                onChange={(e) => setTriageQuery(e.target.value)}
                placeholder="Check symptoms (fever, rash, chest)..."
                className="ios-input flex-1 min-w-0 px-3 py-1.5 text-xs placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={assessingTriage || !triageQuery.trim()}
                className="px-3 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-teal-600 text-white rounded-lg hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {assessingTriage ? 'Checking...' : 'Assess'}
              </button>
            </form>

            {activeTriage ? (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="pt-2 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {activeTriage.specialty} · {activeTriage.recommendedDoctor}
                  </span>
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      activeTriage.acuity === 'emergency'
                        ? 'text-red-700 dark:text-red-400'
                        : activeTriage.acuity === 'priority'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {activeTriage.acuity === 'emergency'
                      ? 'Emergency (108)'
                      : activeTriage.acuity === 'priority'
                        ? 'Priority'
                        : 'Routine'}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{activeTriage.rationale}</p>

                {activeTriage.matchingSlotId && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[#0F766E] dark:text-teal-400 font-semibold">
                      {activeTriage.matchingSlotLabel}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={holdingSlotId === activeTriage.matchingSlotId}
                        onClick={() => handleHoldSuggestedSlot(activeTriage.matchingSlotId!)}
                        className="px-2.5 py-1 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Clock className="w-3 h-3" />
                        <span>{holdingSlotId === activeTriage.matchingSlotId ? 'Holding...' : 'Hold 2m'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSending || isStartingCall}
                        onClick={() =>
                          submitCallerText(
                            `Please propose or book ${activeTriage.matchingSlotId} with ${activeTriage.recommendedDoctor}.`
                          )
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#0F766E] dark:bg-teal-600 text-white rounded-md hover:bg-[#0D655E] dark:hover:bg-teal-500 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                      >
                        Propose Slot
                      </button>
                    </div>
                  </div>
                )}

                {activeTriage.prepChecklist.length > 0 && (
                  <ul className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                    {activeTriage.prepChecklist.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </motion.div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Auto-updates when a caller mentions symptoms.
              </p>
            )}
          </div>
        </div>

        {/* Card 2: Tabbed Session Inspector (Tools | Latency | Fault Lab) */}
        <div className="ios-card p-5 space-y-4">
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Session Inspector</h3>
            <div className="ios-segmented grid grid-cols-3 gap-0.5">
              {(
                [
                  { id: 'tools', label: `Tools (${allToolTraces.length})` },
                  { id: 'latency', label: 'Latency' },
                  { id: 'faults', label: 'Fault Lab' },
                ] as const
              ).map((tab) => {
                const active = inspectorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInspectorTab(tab.id)}
                    className={`relative px-2 py-1.5 text-xs font-medium text-center whitespace-nowrap cursor-pointer ${
                      active
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="voice-inspector-tab"
                        transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        className="absolute inset-0 ios-segmented-item-active"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {inspectorTab === 'tools' && (
              <motion.div
                key="tools"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
              >
                {allToolTraces.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Verified MCP tool executions and committed record IDs appear here during a call.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                    {[...allToolTraces].reverse().map((tc) => (
                      <div key={tc.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {tc.toolName}
                          </span>
                          <span
                            className={`font-mono ${
                              tc.status === 'success'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : tc.status === 'forbidden'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {tc.status} · {tc.durationMs}ms
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">{tc.resultSummary}</p>
                        {tc.committedRecordId && (
                          <p className="font-mono text-[11px] text-[#0F766E] dark:text-teal-400 mt-0.5">
                            Record: {tc.committedRecordId}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            {inspectorTab === 'latency' && (
              <motion.div
                key="latency"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
              >
                {latestAgentTurn?.latency ? (
                  <div className="space-y-2 text-xs tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Speech-to-Text (STT)</span>
                      <span className="font-mono text-slate-900 dark:text-slate-100">
                        {latestAgentTurn.latency.sttMs} ms
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">
                        Gemini Reasoning ({latestAgentTurn.modelUsed})
                      </span>
                      <span className="font-mono text-slate-900 dark:text-slate-100">
                        {latestAgentTurn.latency.llmMs} ms
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">MCP Tool &amp; DB Execution</span>
                      <span className="font-mono text-slate-900 dark:text-slate-100">
                        {latestAgentTurn.latency.toolMs} ms
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">
                        TTS First Audio {latestAgentTurn.audioCached ? '(Cached)' : '(Gemini TTS)'}
                      </span>
                      <span className="font-mono text-slate-900 dark:text-slate-100">
                        {latestAgentTurn.latency.ttsFirstByteMs} ms
                      </span>
                    </div>
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex justify-between font-semibold">
                      <span className="text-slate-900 dark:text-slate-100">
                        Total First-Audio (Target &lt; 2,000 ms)
                      </span>
                      <span
                        className={`font-mono ${
                          latestAgentTurn.latency.totalFirstAudioMs <= 2000
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {latestAgentTurn.latency.totalFirstAudioMs} ms
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Send a caller turn to measure live STT, Gemini LLM, MCP tool, and TTS first-audio timing.
                  </p>
                )}
              </motion.div>
            )}

            {inspectorTab === 'faults' && (
              <motion.div
                key="faults"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
                className="space-y-1.5"
              >
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                  Inject deterministic backend faults to verify zero-false-confirmation behavior live.
                </p>
                <IosSwitch
                  checked={faults.simulateSlotContention}
                  onChange={() => handleToggleFault('simulateSlotContention')}
                  label="Simulate slot contention (T04)"
                />
                <IosSwitch
                  checked={faults.simulateApiTimeout}
                  onChange={() => handleToggleFault('simulateApiTimeout')}
                  label="Simulate booking timeout (T09)"
                />
                <IosSwitch
                  checked={faults.humanAgentUnavailable}
                  onChange={() => handleToggleFault('humanAgentUnavailable')}
                  label="Human desk unavailable (T08)"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </aside>
    </div>
  );
};
