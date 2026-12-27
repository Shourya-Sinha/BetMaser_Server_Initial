"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { api } from "@/lib/api";
import type { SpeechLanguage } from "@/lib/types";

type PlaybackStatus = "idle" | "loading" | "playing";

const languageOptions: Array<{
  id: SpeechLanguage;
  label: string;
  idleAriaLabel: string;
  stopAriaLabel: string;
  cancelAriaLabel: string;
}> = [
  {
    id: "en",
    label: "Speak in English",
    idleAriaLabel: "Speak answer",
    stopAriaLabel: "Stop answer audio",
    cancelAriaLabel: "Cancel answer audio",
  },
  {
    id: "hi",
    label: "Speak in Hindi",
    idleAriaLabel: "Speak answer in Hindi",
    stopAriaLabel: "Stop Hindi answer audio",
    cancelAriaLabel: "Cancel Hindi answer audio",
  },
];

function isAbortError(cause: unknown): boolean {
  return cause instanceof Error && cause.name === "AbortError";
}

function playbackError(cause: unknown): string {
  if (cause instanceof Error && cause.name === "NotAllowedError") {
    return "Your browser blocked automatic playback. Use the audio player below to play the answer.";
  }
  return cause instanceof Error ? cause.message : "The answer could not be played. Try speaking again.";
}

export function AnswerSpeechControls({ text }: { text: string }) {
  const [status, setStatus] = useState<PlaybackStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [activeLanguage, setActiveLanguage] = useState<SpeechLanguage>("en");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioLanguageRef = useRef<SpeechLanguage>("en");
  const activeLanguageRef = useRef<SpeechLanguage>("en");
  const statusRef = useRef<PlaybackStatus>("idle");

  const updateStatus = useCallback((next: PlaybackStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const discardAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio?.getAttribute("src") || audioUrlRef.current) audio?.pause();
    audio?.removeAttribute("src");
    if (objectUrlRef.current && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    objectUrlRef.current = null;
    audioUrlRef.current = null;
    setAudioUrl(null);
  }, []);

  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (audioRef.current?.getAttribute("src") || audioUrlRef.current) audioRef.current?.pause();
    updateStatus("idle");
  }, [updateStatus]);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    discardAudio();
    activeLanguageRef.current = "en";
    audioLanguageRef.current = "en";
    setActiveLanguage("en");
    setError(null);
    updateStatus("idle");
  }, [discardAudio, updateStatus]);

  useEffect(() => {
    const audio = audioRef.current;
    reset();
    return () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
      if (audio?.getAttribute("src") || audioUrlRef.current) audio?.pause();
      if (objectUrlRef.current && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = null;
      audioUrlRef.current = null;
    };
  }, [text, reset]);

  const speak = useCallback(
    async (language: SpeechLanguage) => {
      const audio = audioRef.current;
      if (!audio || !text.trim()) return;

      const activeForLanguage =
        statusRef.current !== "idle" && activeLanguageRef.current === language;
      if (activeForLanguage) {
        stop();
        return;
      }

      setError(null);

      // A stopped language can be replayed without another synthesis request.
      if (
        statusRef.current === "idle" &&
        audioUrlRef.current &&
        audioLanguageRef.current === language
      ) {
        const controller = new AbortController();
        controllerRef.current = controller;
        updateStatus("loading");
        try {
          audio.currentTime = 0;
          await audio.play();
          if (!controller.signal.aborted) updateStatus("playing");
        } catch (cause) {
          if (controller.signal.aborted) return;
          if (isAbortError(cause)) {
            updateStatus("idle");
            return;
          }
          setError(playbackError(cause));
          updateStatus("idle");
        } finally {
          if (controllerRef.current === controller) controllerRef.current = null;
        }
        return;
      }

      // Switching languages must not leave the previous request or audio playing.
      controllerRef.current?.abort();
      controllerRef.current = null;
      discardAudio();
      activeLanguageRef.current = language;
      audioLanguageRef.current = language;
      setActiveLanguage(language);
      updateStatus("loading");

      const controller = new AbortController();
      controllerRef.current = controller;
      try {
        const blob = await api.synthesizeSpeech(text, controller.signal, language);
        if (controller.signal.aborted) return;
        if (typeof URL.createObjectURL !== "function") {
          throw new Error("Audio playback is not supported in this browser.");
        }
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;
        audioUrlRef.current = url;
        setAudioUrl(url);
        audio.src = url;
        await audio.play();
        if (!controller.signal.aborted) updateStatus("playing");
      } catch (cause) {
        if (controller.signal.aborted) return;
        if (isAbortError(cause)) {
          updateStatus("idle");
          return;
        }
        setError(playbackError(cause));
        updateStatus("idle");
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [discardAudio, stop, text, updateStatus],
  );

  const active = status === "loading" || status === "playing";

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2" aria-label="Answer speech language">
        {languageOptions.map((option) => {
          const isActiveLanguage = active ? activeLanguage === option.id : false;
          const label = !isActiveLanguage
            ? option.idleAriaLabel
            : status === "loading"
              ? option.cancelAriaLabel
              : option.stopAriaLabel;
          const buttonLabel = !isActiveLanguage
            ? option.label
            : status === "loading"
              ? "Cancel"
              : "Stop";
          return (
            <button
              key={option.id}
              type="button"
              data-language={option.id}
              aria-label={label}
              aria-pressed={activeLanguage === option.id}
              onClick={() => speak(option.id)}
              disabled={!text.trim()}
              className="flex items-center gap-2 rounded-lg border border-accent/30 bg-accent-soft/50 px-3 py-2 text-xs font-medium text-accent transition hover:bg-accent-soft disabled:opacity-50"
            >
              {isActiveLanguage && status === "loading" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isActiveLanguage && status === "playing" ? (
                <Square className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
              {buttonLabel}
            </button>
          );
        })}
        <span className="text-[10px] text-muted">Edge TTS · English / हिन्दी</span>
      </div>
      {status === "loading" && (
        <p role="status" className="mt-2 text-xs text-muted">
          Preparing the {activeLanguage === "hi" ? "Hindi" : "English"} spoken answer…
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-xs leading-5 text-red-500">{error}</p>}
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        controls={Boolean(audioUrl)}
        aria-label="Generated answer audio"
        data-language={activeLanguage}
        className={audioUrl ? "mt-3 w-full" : "hidden"}
        onPlay={() => updateStatus("playing")}
        onPause={() => {
          if (statusRef.current === "playing") updateStatus("idle");
        }}
        onEnded={() => updateStatus("idle")}
        onError={() => {
          if (audioUrlRef.current) {
            discardAudio();
            setError("The audio could not be loaded. Press Speak to try again.");
            updateStatus("idle");
          }
        }}
      />
    </div>
  );
}
