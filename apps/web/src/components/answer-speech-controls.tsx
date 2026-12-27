"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { api } from "@/lib/api";

type PlaybackStatus = "idle" | "loading" | "playing";

function isAbortError(cause: unknown): boolean {
  return cause instanceof Error && cause.name === "AbortError";
}

function playbackError(cause: unknown): string {
  if (cause instanceof Error && cause.name === "NotAllowedError") {
    return "Your browser blocked automatic playback. Use the audio player below to play the answer.";
  }
  return cause instanceof Error ? cause.message : "The answer could not be played. Try Speak again.";
}

export function AnswerSpeechControls({ text }: { text: string }) {
  const [status, setStatus] = useState<PlaybackStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const statusRef = useRef<PlaybackStatus>("idle");

  const updateStatus = useCallback((next: PlaybackStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    audioRef.current?.pause();
    updateStatus("idle");
  }, [updateStatus]);

  useEffect(() => {
    const audio = audioRef.current;
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (audio?.getAttribute("src")) audio.pause();
    if (objectUrlRef.current && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    objectUrlRef.current = null;
    setAudioUrl(null);
    setError(null);
    updateStatus("idle");

    return () => {
      controllerRef.current?.abort();
      if (audio?.getAttribute("src")) audio.pause();
      if (objectUrlRef.current && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = null;
    };
  }, [text, updateStatus]);

  const speak = useCallback(async () => {
    if (statusRef.current === "loading" || statusRef.current === "playing") {
      stop();
      return;
    }
    if (!text.trim()) return;

    setError(null);
    const audio = audioRef.current;
    if (!audio) return;

    if (audioUrl) {
      try {
        audio.currentTime = 0;
        await audio.play();
        updateStatus("playing");
      } catch (cause) {
        setError(playbackError(cause));
        updateStatus("idle");
      }
      return;
    }

    const controller = new AbortController();
    controllerRef.current = controller;
    updateStatus("loading");
    try {
      const blob = await api.synthesizeSpeech(text, controller.signal);
      if (controller.signal.aborted) return;
      if (typeof URL.createObjectURL !== "function") {
        throw new Error("Audio playback is not supported in this browser.");
      }
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      setAudioUrl(url);
      audio.src = url;
      await audio.play();
      if (!controller.signal.aborted) updateStatus("playing");
    } catch (cause) {
      if (controller.signal.aborted || isAbortError(cause)) return;
      setError(playbackError(cause));
      updateStatus("idle");
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }, [audioUrl, stop, text, updateStatus]);

  const active = status === "loading" || status === "playing";

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={speak}
          disabled={!text.trim()}
          aria-label={active ? "Stop answer audio" : "Speak answer"}
          className="flex items-center gap-2 rounded-lg border border-accent/30 bg-accent-soft/50 px-3 py-2 text-xs font-medium text-accent transition hover:bg-accent-soft disabled:opacity-50"
        >
          {status === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : active ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-4 w-4" />}
          {status === "loading" ? "Cancel" : active ? "Stop" : "Speak"}
        </button>
        <span className="text-[10px] text-muted">Edge TTS neural voice · Sonia is the default</span>
      </div>
      {status === "loading" && <p role="status" className="mt-2 text-xs text-muted">Preparing the spoken answer…</p>}
      {error && <p role="alert" className="mt-2 text-xs leading-5 text-red-500">{error}</p>}
      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        controls={Boolean(audioUrl)}
        aria-label="Generated answer audio"
        className={audioUrl ? "mt-3 w-full" : "hidden"}
        onPlay={() => updateStatus("playing")}
        onPause={() => {
          if (statusRef.current === "playing") updateStatus("idle");
        }}
        onEnded={() => updateStatus("idle")}
        onError={() => {
          if (audioUrl) {
            setError("The audio could not be loaded. Press Speak to try again.");
            updateStatus("idle");
          }
        }}
      />
    </div>
  );
}
