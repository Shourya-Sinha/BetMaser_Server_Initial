"use client";

import { AlertCircle, BookOpen, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import type { SourceContent, WebSource } from "@/lib/types";
import { ReadableSourceContent } from "@/components/readable-source-content";

export function SourceReader({
  source,
  onClose,
}: {
  source: WebSource | null;
  onClose: () => void;
}) {
  const [content, setContent] = useState<SourceContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const sourceId = source?.id;

  useEffect(() => {
    if (!sourceId) {
      setContent(null);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setContent(null);
    api
      .getSourceContent(sourceId)
      .then((result) => {
        if (!cancelled) setContent(result);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "The source could not be read.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceId, attempt]);

  useEffect(() => {
    if (!sourceId) return;
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [sourceId, onClose]);

  if (!source || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-reader-title"
    >
      <button
        type="button"
        aria-label="Close source reader"
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-line bg-panel shadow-card">
        <header className="flex items-start justify-between gap-4 border-b border-line p-5 sm:p-6">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-accent">NOVA AI reader</div>
            <h2 id="source-reader-title" className="mt-2 text-lg font-semibold leading-6 text-ink">{source.title}</h2>
            <p className="mt-1 text-xs text-muted">{source.domain}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Close reader"
            onClick={onClose}
            className="rounded-xl p-2 text-muted transition hover:bg-accent-soft hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="overflow-y-auto p-5 sm:p-8">
          {loading || (!content && !error) ? (
            <div className="flex items-center gap-3 py-10 text-sm text-accent" role="status">
              <Loader2 className="h-5 w-5 animate-spin" /> Fetching readable source text…
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-5" role="alert">
              <div className="flex items-center gap-2 font-medium text-red-500"><AlertCircle className="h-5 w-5" /> Source could not be opened</div>
              <p className="mt-2 text-sm leading-6 text-muted">{error}</p>
              <button
                type="button"
                onClick={() => setAttempt((value) => value + 1)}
                className="mt-4 rounded-xl border border-line px-4 py-2 text-xs font-medium text-ink hover:bg-accent-soft"
              >
                Try again
              </button>
            </div>
          ) : content ? (
            <>
              <ReadableSourceContent content={content} />
              {content.truncated && <p className="mt-5 text-xs text-muted">This page is long; only the first part is shown.</p>}
            </>
          ) : null}
        </div>

        <footer className="flex flex-col gap-3 border-t border-line p-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Readable text stays inside NOVA AI.</span>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline disabled:opacity-50"
          >
            <BookOpen className="h-3.5 w-3.5" /> Open in NOVA AI reader
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
