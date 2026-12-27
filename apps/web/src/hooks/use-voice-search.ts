"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechLanguage } from "@/lib/types";

interface RecognitionAlternative {
  transcript: string;
}

interface RecognitionResult {
  readonly length: number;
  readonly isFinal: boolean;
  readonly [index: number]: RecognitionAlternative | undefined;
}

interface RecognitionResultList {
  readonly length: number;
  readonly [index: number]: RecognitionResult | undefined;
}

interface RecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: RecognitionResultList;
}

interface RecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}

interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecognitionConstructor = new () => Recognition;

type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

export interface VoiceSearchState {
  supported: boolean;
  listening: boolean;
  error: string | null;
  toggle: () => void;
  stop: () => void;
}

interface VoiceSearchOptions {
  onQueryChange: (value: string) => void;
  onSearch: (value: string) => void;
  disabled?: boolean;
  language?: SpeechLanguage;
}

function recognitionErrorMessage(error: string): string {
  switch (error) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Allow microphone access in your browser and try again.";
    case "audio-capture":
      return "No working microphone was found. Check your laptop microphone and try again.";
    case "no-speech":
      return "No speech was detected. Try speaking again.";
    case "network":
      return "The browser speech service is unavailable. Check your connection and try again.";
    case "aborted":
      return "";
    default:
      return "Voice search could not hear you. Try again or type your question.";
  }
}

/**
 * Owns one browser recognition session for both search forms. Final transcripts
 * are passed directly to onSearch so submission never waits for a React render.
 */
export function useVoiceSearch({
  onQueryChange,
  onSearch,
  disabled = false,
  language = "en",
}: VoiceSearchOptions): VoiceSearchState {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<Recognition | null>(null);
  const listeningRef = useRef(false);
  const submittedRef = useRef(false);
  const mountedRef = useRef(true);
  const onQueryChangeRef = useRef(onQueryChange);
  const onSearchRef = useRef(onSearch);
  const disabledRef = useRef(disabled);
  const languageRef = useRef(language);

  useEffect(() => {
    onQueryChangeRef.current = onQueryChange;
    onSearchRef.current = onSearch;
    disabledRef.current = disabled;
  }, [disabled, onQueryChange, onSearch]);

  const stop = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    // A late final result after an explicit Stop must not trigger a search.
    submittedRef.current = true;
    try {
      recognition.stop();
    } catch {
      // Some browsers throw when stop is called before start has completed.
      try {
        recognition.abort();
      } catch {
        // The recognition session is already ending or unavailable.
      }
    }
  }, []);

  useEffect(() => {
    const speechWindow = window as SpeechWindow;
    setSupported(Boolean(speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition));
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (recognition) {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.onstart = null;
        recognition.abort();
      }
    };
  }, []);

  useEffect(() => {
    languageRef.current = language;
    // A recognition session must not continue with the previous language.
    if (recognitionRef.current) stop();
  }, [language, stop]);

  useEffect(() => {
    if (disabled && recognitionRef.current) stop();
  }, [disabled, stop]);

  const start = useCallback(() => {
    if (disabledRef.current || listeningRef.current) return;
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setSupported(false);
      setError("Voice search is not supported in this browser. Type your question instead.");
      return;
    }

    const recognition = new Recognition();
    recognitionRef.current = recognition;
    listeningRef.current = false;
    submittedRef.current = false;
    setError(null);
    recognition.lang = languageRef.current === "hi" ? "hi-IN" : "en-IN";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (!mountedRef.current || recognitionRef.current !== recognition) return;
      listeningRef.current = true;
      setListening(true);
    };

    recognition.onresult = (event) => {
      if (!mountedRef.current || recognitionRef.current !== recognition || submittedRef.current) return;
      let interim = "";
      let finalTranscript = "";

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result?.[0]?.transcript?.trim() ?? "";
        if (!transcript) continue;
        if (result?.isFinal) finalTranscript += `${finalTranscript ? " " : ""}${transcript}`;
        else interim += `${interim ? " " : ""}${transcript}`;
      }

      if (interim) onQueryChangeRef.current(interim);
      if (!finalTranscript) return;

      const transcript = finalTranscript.trim();
      if (!transcript) return;
      submittedRef.current = true;
      onQueryChangeRef.current(transcript);
      setError(null);
      try {
        recognition.stop();
      } catch {
        try {
          recognition.abort();
        } catch {
          // The recognition session is already ending or unavailable.
        }
      }
      // Use the recognized text itself, not the possibly stale query state.
      onSearchRef.current(transcript);
    };

    recognition.onerror = (event) => {
      if (!mountedRef.current || recognitionRef.current !== recognition) return;
      const message = recognitionErrorMessage(event.error);
      if (message) setError(message);
      submittedRef.current = true;
      recognitionRef.current = null;
      listeningRef.current = false;
      setListening(false);
    };

    recognition.onend = () => {
      if (recognitionRef.current !== recognition) return;
      recognitionRef.current = null;
      listeningRef.current = false;
      if (mountedRef.current) setListening(false);
    };

    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setError("Voice search could not start. Check your microphone and try again.");
    }
  }, []);

  const toggle = useCallback(() => {
    if (listeningRef.current || recognitionRef.current) stop();
    else start();
  }, [start, stop]);

  return { supported, listening, error, toggle, stop };
}
