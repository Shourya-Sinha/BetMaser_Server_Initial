"use client";

import { ArrowUpRight, Menu, Plus, Search, ShieldCheck, SlidersHorizontal, Zap } from "lucide-react";
import type { VoiceSearchState } from "@/hooks/use-voice-search";
import type { SpeechLanguage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { VoiceSearchButton } from "@/components/voice-search-button";
import { SearchLanguageSelect } from "@/components/search-language-select";

export function TopBar({
  query,
  onQueryChange,
  onSubmit,
  onNewTab,
  onOpenMenu,
  onToggleResearchPanel,
  researchPanelOpen,
  busy,
  voice,
  language = "en",
  onLanguageChange = () => undefined,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onNewTab: () => void;
  onOpenMenu: () => void;
  onToggleResearchPanel: () => void;
  researchPanelOpen: boolean;
  busy: boolean;
  voice: VoiceSearchState;
  language?: SpeechLanguage;
  onLanguageChange?: (language: SpeechLanguage) => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-line/80 bg-surface/85 backdrop-blur-xl">
      <div className="flex h-[68px] items-center gap-2 px-3 sm:px-5 lg:px-6">
        <button
          type="button"
          aria-label="Open navigation"
          onClick={onOpenMenu}
          className="rounded-xl p-2 text-muted hover:bg-accent-soft hover:text-ink lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <form onSubmit={onSubmit} className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-2xl">
          <SearchLanguageSelect
            label="Search language"
            value={language}
            onChange={onLanguageChange}
            className="w-[94px] px-1 sm:w-auto"
          />
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Ask a question or name a research space…"
              aria-label="Research query"
              className="h-10 w-full rounded-xl border border-line bg-panel/80 pl-10 pr-20 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none"
            />
            <div className="absolute right-10 top-1/2 -translate-y-1/2">
              <VoiceSearchButton voice={voice} busy={busy} className="h-7 w-7 !p-0" language={language} />
            </div>
            <button
              type="submit"
              disabled={busy}
              aria-label="Submit research query"
              className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg bg-accent text-white transition hover:brightness-110 disabled:opacity-50"
            >
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>
        </form>

        <div className="ml-auto hidden items-center gap-2 xl:flex">
          <span className="flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-2 text-xs text-muted">
            <Zap className="h-3.5 w-3.5 text-accent" /> Quick Search
          </span>
          <span className="rounded-lg border border-line px-2.5 py-2 text-xs text-muted">Auto model · Local fallback</span>
          <span className="flex items-center gap-1.5 rounded-lg px-2 text-xs text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Local workspace
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleResearchPanel}
          aria-label={researchPanelOpen ? "Hide research panel" : "Show research panel"}
          aria-pressed={researchPanelOpen}
          className={cn(
            "rounded-xl border p-2.5 transition",
            researchPanelOpen
              ? "border-accent bg-accent-soft text-accent"
              : "border-line text-muted hover:bg-accent-soft/50 hover:text-ink",
          )}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onNewTab}
          disabled={busy}
          className="flex items-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-sm font-medium text-ink transition hover:bg-accent-soft/60 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          <span className="hidden sm:inline">New tab</span>
        </button>
      </div>
    </header>
  );
}
