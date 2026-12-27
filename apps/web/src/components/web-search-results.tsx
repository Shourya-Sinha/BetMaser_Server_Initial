"use client";

import { AlertCircle, BookOpen, Globe, Search, Sparkles } from "lucide-react";
import type { SearchProgressEvent, WebSearch, WebSource } from "@/lib/types";
import { SearchProgress } from "@/components/search-progress";
import { AnswerSpeechControls } from "@/components/answer-speech-controls";

function AnswerText({
  content,
  sources,
  onOpenSource,
}: {
  content: string;
  sources: WebSource[];
  onOpenSource: (source: WebSource) => void;
}) {
  const parts = content.split(/(\[\d+\])/g);
  return (
    <>
      {parts.map((part, index) => {
        const match = part.match(/^\[(\d+)\]$/);
        if (match) {
          const source = sources[Number(match[1]) - 1];
          if (source) {
            return (
              <button
                type="button"
                key={`${part}-${index}`}
                onClick={() => onOpenSource(source)}
                className="mx-0.5 rounded-md bg-accent/15 px-1.5 py-0.5 text-xs font-semibold text-accent hover:bg-accent/25"
                aria-label={`Read source ${match[1]} in NOVA AI: ${source.title}`}
              >
                [{match[1]}]
              </button>
            );
          }
        }
        return <span key={`${part}-${index}`}>{part}</span>;
      })}
    </>
  );
}

export function WebSearchResults({
  searches,
  searching,
  error,
  progress = null,
  onOpenSource,
}: {
  searches: WebSearch[];
  searching: boolean;
  error: string | null;
  progress?: SearchProgressEvent | null;
  onOpenSource: (source: WebSource) => void;
}) {
  if (searching) {
    return <SearchProgress progress={progress} />;
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-500" role="alert">
        <div className="flex items-center gap-2 font-medium"><AlertCircle className="h-4 w-4" /> Web search could not run</div>
        <p className="mt-2 text-xs leading-5">{error} Your question was saved locally. Check Settings and the SearXNG connection, then try again.</p>
      </div>
    );
  }

  const latest = searches[searches.length - 1];
  if (!latest) return null;

  return (
    <section className="rounded-2xl border border-line bg-surface/60 p-4 sm:p-5" aria-label="Web search and answer">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-accent"><Search className="h-4 w-4" /> Web results</div>
          <h2 className="mt-2 text-lg font-semibold text-ink">{latest.query}</h2>
        </div>
        <span className="rounded-full border border-line px-2.5 py-1 text-[11px] text-muted">{latest.sources.length} {latest.sources.length === 1 ? "result" : "results"}</span>
      </div>

      {latest.answer ? (
        <article className="mt-5 rounded-2xl border border-accent/25 bg-accent-soft/20 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-accent"><Sparkles className="h-4 w-4" /> Answer</div>
            <span className="text-[10px] text-muted">{latest.answer.provider} · {latest.answer.model}</span>
          </div>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-ink">
            <AnswerText content={latest.answer.content} sources={latest.sources} onOpenSource={onOpenSource} />
          </p>
          <AnswerSpeechControls key={latest.id} text={latest.answer.content} />
          <p className="mt-3 text-[11px] leading-5 text-muted">Generated from retrieved excerpts. Citation numbers open the source inside NOVA AI.</p>
        </article>
      ) : latest.answer_error ? (
        <div className="mt-5 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4" role="status">
          <div className="flex items-center gap-2 text-sm font-medium text-amber-600 dark:text-amber-400"><AlertCircle className="h-4 w-4" /> Answer unavailable</div>
          <p className="mt-2 text-xs leading-5 text-muted">{latest.answer_error} The real search results are still shown below.</p>
        </div>
      ) : null}

      {latest.sources.length === 0 ? (
        <p className="mt-5 rounded-xl border border-dashed border-line p-4 text-sm text-muted">The search provider returned no results for this query.</p>
      ) : (
        <ol className="mt-5 space-y-3">
          {latest.sources.map((source, index) => (
            <li key={source.id}>
              <button
                type="button"
                onClick={() => onOpenSource(source)}
                className="group block w-full rounded-xl border border-line bg-panel/70 p-4 text-left transition hover:border-accent/40 hover:bg-accent-soft/20"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-[11px] font-semibold text-accent">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-semibold leading-5 text-ink group-hover:text-accent">{source.title}</h3>
                      <BookOpen className="h-4 w-4 shrink-0 text-muted group-hover:text-accent" />
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted"><Globe className="h-3 w-3" />{source.domain}{source.engine ? ` · ${source.engine}` : ""}</div>
                    {source.snippet && <p className="mt-2 text-xs leading-5 text-muted">{source.snippet}</p>}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-4 text-[11px] leading-5 text-muted">Results are supplied by {latest.provider}. Select a result or citation to read it inside NOVA AI.</p>
      {searches.length > 1 && (
        <details className="mt-4 border-t border-line pt-3 text-xs text-muted">
          <summary className="cursor-pointer font-medium text-ink">Earlier searches in this workspace ({searches.length - 1})</summary>
          <div className="mt-2 space-y-1">{searches.slice(0, -1).reverse().map((search) => <div key={search.id}>{search.query} · {search.sources.length} results</div>)}</div>
        </details>
      )}
    </section>
  );
}
