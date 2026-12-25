"use client";

import { BookOpen, FileText, Globe, LockKeyhole, Sparkles, X } from "lucide-react";
import type { WebSource } from "@/lib/types";

const futureFeatures: Record<string, { title: string; phase: string; description: string }> = {
  "future:ai-search": { title: "AI Search", phase: "Available now", description: "Use the main search box to retrieve real web results and generate a cited answer when a model provider is configured." },
  "future:deep-research": { title: "Deep Research", phase: "Phase 6", description: "Bounded multi-step research plans and verifiable reports will be added here." },
  "future:discover": { title: "Discover", phase: "Phase 5", description: "A discovery feed will be populated only from real retrieved content." },
  "future:images": { title: "Images", phase: "Phase 7", description: "Image results will link to their original sources; no fake gallery will be shown." },
  "future:videos": { title: "Videos", phase: "Phase 7", description: "Video search will use a configured provider and preserve source links." },
  "future:academic": { title: "Academic Search", phase: "Phase 7", description: "Academic retrieval and reference handling will be added here." },
  "future:files": { title: "Files & Documents", phase: "Phase 7", description: "Private document extraction and question answering will be added here." },
  "future:saved": { title: "Saved Research", phase: "Phase 13", description: "Saved answers, bookmarks, and exportable research will be added here." },
  "future:collections": { title: "Collections", phase: "Phase 13", description: "Organized research collections will be added here." },
};

export function FutureView({ id }: { id: string }) {
  const feature = futureFeatures[id] ?? { title: "Research workspace", phase: "Later phase", description: "This capability is not connected yet." };
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-3xl items-center justify-center px-4 py-12">
      <div className="w-full rounded-3xl border border-line bg-panel/60 p-8 text-center shadow-card sm:p-12">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent"><Sparkles className="h-6 w-6" /></div>
        <div className="mt-6 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">{feature.phase}</div>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink">{feature.title}</h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-muted">{feature.description}</p>
        <div className="mx-auto mt-6 flex max-w-sm items-center justify-center gap-2 rounded-xl border border-line px-4 py-3 text-xs text-muted"><LockKeyhole className="h-4 w-4" /> No fabricated results or integrations.</div>
      </div>
    </div>
  );
}

export function ResearchPanel({
  open,
  onClose,
  title,
  sources = [],
  onOpenSource,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  sources?: WebSource[];
  onOpenSource: (source: WebSource) => void;
}) {
  if (!open) return null;
  return (
    <aside className="w-full shrink-0 border-t border-line bg-panel/50 xl:w-80 xl:border-l xl:border-t-0">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div><div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Research panel</div><div className="mt-1 max-w-48 truncate text-sm text-ink">{title ?? "No active workspace"}</div></div>
        <button type="button" onClick={onClose} aria-label="Hide research panel" className="rounded-lg p-2 text-muted hover:bg-accent-soft hover:text-ink"><X className="h-4 w-4" /></button>
      </div>
      <div className="p-5">
        {sources.length > 0 ? (
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-ink"><Globe className="h-4 w-4 text-accent" /> Sources discovered <span className="text-xs font-normal text-muted">({sources.length})</span></div>
            <div className="mt-4 space-y-2">
              {sources.slice(0, 6).map((source) => (
                <button key={source.id} type="button" onClick={() => onOpenSource(source)} className="group flex w-full items-start gap-2 rounded-xl border border-line p-3 text-left text-xs text-ink transition hover:border-accent/40 hover:bg-accent-soft/30">
                  <span className="min-w-0 flex-1"><span className="line-clamp-2 font-medium group-hover:text-accent">{source.title}</span><span className="mt-1 block text-[10px] text-muted">{source.domain}</span></span>
                  <BookOpen className="h-3.5 w-3.5 shrink-0 text-muted" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-line p-5 text-center">
            <Globe className="mx-auto h-5 w-5 text-accent" />
            <h2 className="mt-3 text-sm font-semibold text-ink">Sources discovered</h2>
            <p className="mt-2 text-xs leading-5 text-muted">Run a web search to retrieve real results. This panel will never invent source entries.</p>
          </div>
        )}
        <div className="mt-5 space-y-3 text-xs text-muted">
          <div className="flex items-center gap-2"><FileText className="h-4 w-4" /> Research progress</div>
          <div className="flex items-center gap-2"><LockKeyhole className="h-4 w-4" /> Local workspace with retrieved source links</div>
        </div>
      </div>
    </aside>
  );
}
