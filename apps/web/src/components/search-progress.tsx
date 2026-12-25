"use client";

import { AlertCircle, Check, Circle, Loader2 } from "lucide-react";
import type { SearchProgressEvent, SearchStage } from "@/lib/types";

const steps: { stage: SearchStage; label: string; description: string }[] = [
  { stage: "search_started", label: "Online search", description: "Contacting the search provider" },
  { stage: "citations_preparing", label: "Preparing citations", description: "Matching retrieved sources" },
  { stage: "ai_started", label: "AI summarization", description: "Generating an answer from evidence" },
  { stage: "completed", label: "Answer ready", description: "Finishing and saving the result" },
];

export function SearchProgress({ progress }: { progress: SearchProgressEvent | null }) {
  const event = progress ?? {
    stage: "search_started" as const,
    message: "Starting online search…",
  };

  if (event.stage === "error") {
    return (
      <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-500" role="alert">
        <div className="flex items-center gap-2 font-medium"><AlertCircle className="h-4 w-4" /> Search could not be completed</div>
        <p className="mt-2 text-xs leading-5">{event.message}</p>
      </div>
    );
  }

  const currentIndex = Math.max(0, steps.findIndex((step) => step.stage === event.stage));
  const finished = event.stage === "completed";

  return (
    <section className="rounded-2xl border border-accent/20 bg-accent-soft/20 p-4 sm:p-5" aria-label="Research progress">
      <div className="flex items-start gap-3">
        {finished ? (
          <Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
        ) : (
          <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-accent" />
        )}
        <div>
          <p className="text-sm font-medium text-ink" role="status" aria-live="polite">{event.message}</p>
          <p className="mt-1 text-xs leading-5 text-muted">These updates come from the backend as each stage completes.</p>
        </div>
      </div>
      <ol className="mt-5 grid gap-3 sm:grid-cols-2">
        {steps.map((step, index) => {
          const complete = finished || index < currentIndex;
          const active = !finished && index === currentIndex;
          return (
            <li key={step.stage} className="flex items-start gap-2.5 rounded-xl border border-line/70 bg-panel/60 p-3">
              <span className={active ? "mt-0.5 text-accent" : complete ? "mt-0.5 text-emerald-500" : "mt-0.5 text-muted"}>
                {complete ? <Check className="h-4 w-4" /> : active ? <Loader2 className="h-4 w-4 animate-spin" /> : <Circle className="h-4 w-4" />}
              </span>
              <span className="min-w-0">
                <span className={active || complete ? "block text-xs font-medium text-ink" : "block text-xs font-medium text-muted"}>{step.label}</span>
                <span className="mt-0.5 block text-[10px] leading-4 text-muted">{step.description}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
