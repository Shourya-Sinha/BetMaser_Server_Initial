"use client";

import type { SpeechLanguage } from "@/lib/types";
import { cn } from "@/lib/utils";

export function SearchLanguageSelect({
  value,
  onChange,
  label = "Search language",
  title = "Search results and microphone language",
  className,
}: {
  value: SpeechLanguage;
  onChange: (language: SpeechLanguage) => void;
  label?: string;
  title?: string;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      title={title}
      value={value}
      onChange={(event) => {
        const next = event.target.value;
        if (next === "en" || next === "hi") onChange(next);
      }}
      className={cn(
        "h-10 shrink-0 rounded-xl border border-line bg-panel px-2 text-xs font-medium text-ink focus:border-accent focus:outline-none",
        className,
      )}
    >
      <option value="en">English</option>
      <option value="hi">हिन्दी (Hindi)</option>
    </select>
  );
}
