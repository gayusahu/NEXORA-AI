import { useState, useRef, useCallback, useEffect } from 'react';
import type { LanguageCode } from '../types/persona';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function languageToBcp47(lang: LanguageCode): string {
  if (lang === 'Hindi') return 'hi-IN';
  if (lang === 'Hinglish') return 'en-IN';
  return 'en-US';
}

export interface VoiceEngineOptions {
  assistantName: string;
  wakeWord: string;
  language: LanguageCode;
  voiceSpeed: number;
  voiceVolume: number;
  onCommandCaptured: (command: string, viaWakeWord: boolean) => void;
  onAuditEvent?: (eventType: string, summary: string) => void;
}

export interface VoiceEngineApi {
  isSupported: boolean;
  ttsSupported: boolean;
  isListening: boolean;
  wakeModeActive: boolean;
  wakeTriggered: boolean;
  isSpeaking: boolean;
  micMuted: boolean;
  interimTranscript: string;
  voiceError: string | null;
  audioLevels: number[];
  startSingleCommand: () => void;
  startWakeWordMode: () => void;
  stopListening: () => void;
  toggleMicMute: () => void;
  setMicMuted: (muted: boolean) => void;
  speak: (text: string) => void;
  stopSpeaking: () => void;
  clearVoiceError: () => void;
}

export function useVoiceEngine(options: VoiceEngineOptions): VoiceEngineApi {
  const { language, voiceSpeed, voiceVolume } = options;

  const isSupported = Boolean(getSpeechRecognitionCtor());
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [isListening, setIsListening] = useState(false);
  const [wakeModeActive, setWakeModeActive] = useState(false);
  const [wakeTriggered, setWakeTriggered] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [micMuted, setMicMutedState] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioLevels, setAudioLevels] = useState<number[]>([0.12, 0.14, 0.12, 0.14, 0.12, 0.14, 0.12, 0.14]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wakeModeRef = useRef(false);
  const awaitingAfterWakeRef = useRef(false);
  const micMutedRef = useRef(false);
  const speakingUntilRef = useRef<number>(0);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const wakeTimerRef = useRef<number | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const stopAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevels([0.12, 0.14, 0.12, 0.14, 0.12, 0.14, 0.12, 0.14]);
  }, []);

  const startAudioMeter = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(buffer);
        const bars: number[] = [];
        for (let i = 0; i < 8; i++) {
          const val = buffer[i * 2] ?? 0;
          bars.push(Math.max(0.14, Math.min(1, val / 190)));
        }
        setAudioLevels(bars);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // SpeechRecognition can still function if secondary level meter is unavailable
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (ttsSupported) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      speakingUntilRef.current = 0;
    }
  }, [ttsSupported]);

  const speak = useCallback(
    (text: string) => {
      if (!ttsSupported || !text.trim()) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 1200));
      utterance.lang = languageToBcp47(language);
      utterance.rate = Math.max(0.5, Math.min(2, voiceSpeed || 1));
      utterance.volume = Math.max(0, Math.min(1, voiceVolume ?? 0.9));
      utterance.onstart = () => {
        setIsSpeaking(true);
        speakingUntilRef.current = Date.now() + 30_000;
      };
      utterance.onend = () => {
        setIsSpeaking(false);
        speakingUntilRef.current = Date.now() + 450;
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        speakingUntilRef.current = Date.now() + 200;
      };
      window.speechSynthesis.speak(utterance);
    },
    [ttsSupported, language, voiceSpeed, voiceVolume]
  );

  const stopListening = useCallback(() => {
    wakeModeRef.current = false;
    awaitingAfterWakeRef.current = false;
    setWakeModeActive(false);
    setWakeTriggered(false);
    setIsListening(false);
    setInterimTranscript('');
    if (wakeTimerRef.current !== null) {
      window.clearTimeout(wakeTimerRef.current);
      wakeTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    stopAudioMeter();
  }, [stopAudioMeter]);

  const setMicMuted = useCallback(
    (muted: boolean) => {
      micMutedRef.current = muted;
      setMicMutedState(muted);
      if (muted) {
        stopListening();
      } else {
        setVoiceError(null);
      }
    },
    [stopListening]
  );

  const toggleMicMute = useCallback(() => {
    setMicMuted(!micMutedRef.current);
  }, [setMicMuted]);

  const startSession = useCallback(
    (continuousWake: boolean) => {
      setVoiceError(null);
      if (micMutedRef.current) {
        setVoiceError('Microphone is muted. Unmute the microphone to speak.');
        return;
      }
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setVoiceError('Voice recognition is not supported in this browser. You can still type commands anytime.');
        return;
      }

      stopListening();
      if (!continuousWake) {
        stopSpeaking();
      }
      wakeModeRef.current = continuousWake;
      setWakeModeActive(continuousWake);

      const rec = new Ctor();
      rec.continuous = continuousWake;
      rec.interimResults = true;
      rec.lang = languageToBcp47(optionsRef.current.language);

      rec.onstart = () => {
        setIsListening(true);
        void startAudioMeter();
        optionsRef.current.onAuditEvent?.(
          continuousWake ? 'wake_word_enabled' : 'voice_command_started',
          continuousWake
            ? `Continuous wake-word listening enabled for "${optionsRef.current.wakeWord}".`
            : 'Single voice command capture started.'
        );
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError(
            'Microphone access was denied. Click the lock or microphone icon in your browser address bar, set Microphone to Allow, and try again — or type your command below.'
          );
          stopListening();
        } else if (event.error === 'audio-capture') {
          setVoiceError(
            'No working microphone was detected. Check that your microphone is connected and not muted by your system.'
          );
          stopListening();
        } else if (event.error === 'network') {
          setVoiceError(
            'Speech recognition needs an active internet connection. Please check your connection or use text input.'
          );
          stopListening();
        } else if (event.error === 'no-speech') {
          if (!wakeModeRef.current) {
            setVoiceError('No speech detected. Tap the microphone and speak clearly.');
          }
        } else if (event.error !== 'aborted') {
          setVoiceError(`Voice recognition error: ${event.error}. You can retry or type below.`);
        }
      };

      rec.onresult = (event) => {
        // Ignore TTS self-echo while the assistant is speaking
        if (
          (typeof window !== 'undefined' && window.speechSynthesis?.speaking) ||
          Date.now() < speakingUntilRef.current
        ) {
          return;
        }

        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript ?? '';
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interim += piece;
          }
        }
        setInterimTranscript(interim.trim());

        const cleanFinal = finalText.trim();
        if (!cleanFinal) return;
        const lower = cleanFinal.toLowerCase();

        // Immediately interrupt AI speech when the user says "stop" / "ruko" / "chup"
        if (
          lower === 'stop' ||
          lower === 'stop speaking' ||
          lower === 'stop talking' ||
          lower === 'ruko' ||
          lower === 'chup' ||
          lower === 'bas'
        ) {
          stopSpeaking();
          setInterimTranscript('');
          if (!wakeModeRef.current) {
            stopListening();
          }
          optionsRef.current.onCommandCaptured('stop', wakeModeRef.current);
          return;
        }

        // Always honor stop-listening or mute voice commands immediately
        if (lower.includes('stop listening') || lower.includes('band karo')) {
          stopSpeaking();
          stopListening();
          return;
        }

        if (lower === 'mute microphone' || lower === 'mute mic' || lower === 'mute yourself') {
          stopSpeaking();
          setMicMuted(true);
          return;
        }

        if (!wakeModeRef.current) {
          setInterimTranscript('');
          optionsRef.current.onCommandCaptured(cleanFinal, false);
          stopListening();
          return;
        }

        // Continuous Wake-Word Detection Mode
        const targetWake = optionsRef.current.wakeWord.trim().toLowerCase();
        const targetName = optionsRef.current.assistantName.trim().toLowerCase();

        const candidates = Array.from(
          new Set(
            [
              targetWake,
              `hey ${targetName}`,
              `ok ${targetName}`,
              `okay ${targetName}`,
              `hi ${targetName}`,
              `hello ${targetName}`,
            ].filter((c) => c.length > 1)
          )
        );

        let matchedIdx = -1;
        let matchedLen = 0;

        for (const phrase of candidates) {
          const idx = lower.indexOf(phrase);
          if (idx !== -1) {
            matchedIdx = idx;
            matchedLen = phrase.length;
            break;
          }
        }

        // Also match bare assistant name at the start of the phrase (e.g. "Jarvis open my calendar")
        if (matchedIdx === -1 && targetName.length >= 2) {
          const nameRegex = new RegExp(`^${targetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\b|[\\s,.:!?-])`, 'i');
          if (nameRegex.test(lower)) {
            matchedIdx = 0;
            matchedLen = targetName.length;
          }
        }

        if (matchedIdx !== -1) {
          const remainder = cleanFinal
            .slice(matchedIdx + matchedLen)
            .replace(/^[\s,.:!?-]+/, '')
            .trim();
          setWakeTriggered(true);
          if (wakeTimerRef.current !== null) {
            window.clearTimeout(wakeTimerRef.current);
          }

          if (remainder.length > 1) {
            awaitingAfterWakeRef.current = false;
            setInterimTranscript('');
            optionsRef.current.onCommandCaptured(remainder, true);
            wakeTimerRef.current = window.setTimeout(() => setWakeTriggered(false), 3000);
          } else {
            awaitingAfterWakeRef.current = true;
            const ack =
              optionsRef.current.language === 'Hindi'
                ? 'जी, मैं सुन रहा हूँ।'
                : optionsRef.current.language === 'Hinglish'
                  ? 'Haan, main sun raha hoon.'
                  : "Yes, I'm listening.";
            speak(ack);
            wakeTimerRef.current = window.setTimeout(() => {
              awaitingAfterWakeRef.current = false;
              setWakeTriggered(false);
            }, 12000);
          }
        } else if (awaitingAfterWakeRef.current) {
          awaitingAfterWakeRef.current = false;
          setWakeTriggered(false);
          setInterimTranscript('');
          if (wakeTimerRef.current !== null) {
            window.clearTimeout(wakeTimerRef.current);
            wakeTimerRef.current = null;
          }
          optionsRef.current.onCommandCaptured(cleanFinal, true);
        }
      };

      rec.onend = () => {
        if (wakeModeRef.current && !micMutedRef.current) {
          try {
            rec.start();
          } catch {
            setIsListening(false);
            stopAudioMeter();
          }
        } else {
          setIsListening(false);
          stopAudioMeter();
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        setVoiceError('Could not start microphone capture.');
        stopListening();
      }
    },
    [setMicMuted, speak, startAudioMeter, stopAudioMeter, stopListening, stopSpeaking]
  );

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    isSupported,
    ttsSupported,
    isListening,
    wakeModeActive,
    wakeTriggered,
    isSpeaking,
    micMuted,
    interimTranscript,
    voiceError,
    audioLevels,
    startSingleCommand: () => startSession(false),
    startWakeWordMode: () => startSession(true),
    stopListening,
    toggleMicMute,
    setMicMuted,
    speak,
    stopSpeaking,
    clearVoiceError: () => setVoiceError(null),
  };
}
