"use client";

import { Mic, Square } from "lucide-react";
import type { VoiceSearchState } from "@/hooks/use-voice-search";
import type { SpeechLanguage } from "@/lib/types";
import { cn } from "@/lib/utils";

export function VoiceSearchButton({
  voice,
  busy = false,
  showLabel = false,
  className,
  language = "en",
}: {
  voice: VoiceSearchState;
  busy?: boolean;
  showLabel?: boolean;
  className?: string;
  language?: SpeechLanguage;
}) {
  const languageName = language === "hi" ? "Hindi" : "English";
  const label = voice.listening
    ? language === "hi"
      ? "Stop Hindi voice search"
      : "Stop voice search"
    : language === "hi"
      ? "Start voice search in Hindi"
      : "Start voice search";
  const unavailableMessage = !voice.supported
    ? "Voice search is not supported in this browser. Type your question instead."
    : voice.error ?? (voice.listening ? "Listening; your question will search automatically." : `Search using your ${languageName} microphone`);

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={voice.listening}
      title={unavailableMessage}
      onClick={voice.toggle}
      disabled={busy || !voice.supported}
      className={cn(
        "flex shrink-0 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        voice.listening
          ? "border-red-500/40 bg-red-500/10 text-red-500 hover:bg-red-500/20"
          : "border-line text-muted hover:border-accent/40 hover:bg-accent-soft/50 hover:text-ink",
        className,
      )}
    >
      {voice.listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4" />}
      {showLabel && (
        <span>
          {voice.listening ? "Listening…" : "Voice search"} · {language === "hi" ? "हिन्दी" : "EN"}
        </span>
      )}
    </button>
  );
}
