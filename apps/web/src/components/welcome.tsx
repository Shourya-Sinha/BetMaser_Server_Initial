"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  Clock,
  FileText,
  FolderOpen,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { ConversationSummary, SpeechLanguage } from "@/lib/types";
import type { VoiceSearchState } from "@/hooks/use-voice-search";
import { formatDate } from "@/lib/utils";
import { ProviderStatusPanel } from "@/components/provider-status";
import { SearchStatusCheck } from "@/components/search-status";
import { EdgeTtsStatusCheck } from "@/components/edge-tts-status";
import { VoiceSearchButton } from "@/components/voice-search-button";
import { SearchLanguageSelect } from "@/components/search-language-select";

const suggestions = [
  "Compare local and cloud AI research workflows",
  "Explain how retrieval-augmented generation works",
  "Plan a privacy-focused personal knowledge base",
];

export function Welcome({
  query,
  onQueryChange,
  onSubmit,
  recent,
  onOpenConversation,
  busy,
  error,
  voice,
  language = "en",
  onLanguageChange = () => undefined,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  recent: ConversationSummary[];
  onOpenConversation: (id: string) => void;
  busy: boolean;
  error: string | null;
  voice: VoiceSearchState;
  language?: SpeechLanguage;
  onLanguageChange?: (language: SpeechLanguage) => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto w-full max-w-5xl px-1 py-10 sm:px-4 sm:py-16"
    >
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel/70 px-5 py-10 shadow-card sm:px-10 sm:py-14">
        <div className="soft-grid pointer-events-none absolute inset-0 opacity-60" />
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent-soft/70 px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-accent">
            <Sparkles className="h-3.5 w-3.5" /> Local-first research workspace
          </div>
          <h1 className="max-w-2xl font-display text-4xl font-bold leading-[1.08] tracking-[-0.04em] text-ink sm:text-6xl">
            Search beyond <span className="text-gradient">limits.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-6 text-muted sm:text-base">
            A calm, browser-like space for your next question. Enter a question to retrieve real web results and, when a model is configured, a cited answer.
          </p>

          <form onSubmit={onSubmit} className="mt-8">
            <div className="mb-3 flex flex-wrap items-center gap-2 px-1">
              <SearchLanguageSelect
                label="Research language"
                value={language}
                onChange={onLanguageChange}
              />
              <span className="text-xs text-muted">Results and microphone language</span>
            </div>
            <div className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-2 shadow-glow sm:flex-row sm:items-center">
              <input
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="What would you like to explore?"
                aria-label="Start a research workspace"
                className="min-w-0 flex-1 bg-transparent px-3 py-3 text-sm text-ink placeholder:text-muted/70 focus:outline-none sm:text-base"
              />
              <VoiceSearchButton voice={voice} busy={busy} showLabel language={language} />
              <button
                type="submit"
                disabled={busy}
                className="flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
              >
                {busy ? "Searching…" : "Search the web"}
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>
            {error && <p role="alert" className="mt-2 px-2 text-sm text-red-500">{error}</p>}
            {voice.listening && <p role="status" className="mt-2 px-2 text-xs text-accent">Listening… speak your question and it will search automatically.</p>}
            {!voice.supported && <p className="mt-2 px-2 text-xs text-muted">Voice search is unavailable in this browser. You can still type your question.</p>}
          </form>

          <div className="mt-5 flex flex-wrap gap-2">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => onQueryChange(suggestion)}
                className="rounded-full border border-line px-3 py-1.5 text-left text-xs text-muted transition hover:border-accent/40 hover:bg-accent-soft/50 hover:text-ink"
              >
                {suggestion}
              </button>
            ))}
          </div>
          <div className="mt-8 space-y-4">
            <ProviderStatusPanel />
            <SearchStatusCheck compact />
            <EdgeTtsStatusCheck compact />
          </div>
        </div>
      </section>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {[
          { icon: FolderOpen, title: "Persistent workspaces", text: "Create and reopen local research conversations." },
          { icon: ShieldCheck, title: "Privacy controls", text: "Local-only defaults and explicit cloud permission." },
          { icon: FileText, title: "Ready for evidence", text: "A home for sources and citations in later phases." },
        ].map((card) => (
          <div key={card.title} className="rounded-2xl border border-line bg-panel/60 p-5">
            <card.icon className="h-5 w-5 text-accent" strokeWidth={1.8} />
            <h2 className="mt-4 text-sm font-semibold text-ink">{card.title}</h2>
            <p className="mt-2 text-xs leading-5 text-muted">{card.text}</p>
          </div>
        ))}
      </div>

      <section className="mt-9">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink"><Clock className="h-4 w-4 text-muted" /> Recent research</h2>
          <span className="text-xs text-muted">{recent.length} {recent.length === 1 ? "workspace" : "workspaces"}</span>
        </div>
        {recent.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-5 py-7 text-center text-sm text-muted">
            Your saved research spaces will appear here.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {recent.slice(0, 4).map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                onClick={() => onOpenConversation(conversation.id)}
                className="group rounded-2xl border border-line bg-panel/60 p-4 text-left transition hover:border-accent/40 hover:bg-accent-soft/30"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="line-clamp-2 text-sm font-medium text-ink">{conversation.title}</span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-muted transition group-hover:text-accent" />
                </div>
                <div className="mt-3 text-xs text-muted">{formatDate(conversation.updated_at)} · {conversation.message_count} messages</div>
              </button>
            ))}
          </div>
        )}
      </section>
    </motion.div>
  );
}
