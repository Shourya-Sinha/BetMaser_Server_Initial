"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, Loader2, RefreshCw, Volume2 } from "lucide-react";
import { api } from "@/lib/api";
import type { EdgeTtsHealth } from "@/lib/types";
import { cn } from "@/lib/utils";

export function EdgeTtsStatusCheck({ compact = false }: { compact?: boolean }) {
  const [health, setHealth] = useState<EdgeTtsHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function check() {
    setChecking(true);
    setError(null);
    try {
      setHealth(await api.checkEdgeTtsHealth());
    } catch (cause) {
      setHealth(null);
      setError(cause instanceof Error ? cause.message : "The Edge TTS check could not be completed.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className={cn("rounded-xl border border-line bg-panel/50 p-3", compact && "bg-panel/40")}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs font-medium text-ink">
          <Volume2 className="h-4 w-4 text-muted" /> Edge TTS voice
        </div>
        <button
          type="button"
          aria-label="Check Edge TTS health"
          onClick={check}
          disabled={checking}
          className="flex shrink-0 items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-xs text-muted transition hover:bg-accent-soft/50 hover:text-ink disabled:cursor-wait disabled:opacity-60"
        >
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {checking ? "Checking…" : "Check Edge TTS"}
        </button>
      </div>
      {checking && <p role="status" className="mt-3 text-xs text-muted">Checking the Sonia neural voice catalog…</p>}
      {error && <p role="alert" className="mt-3 text-xs text-red-500">{error}</p>}
      {health && !checking && (
        <p aria-live="polite" className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-emerald-500">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{health.message} · {health.voice}</span>
        </p>
      )}
      {!health && !error && !checking && (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Not checked yet. This read-only check does not generate speech.
        </p>
      )}
    </div>
  );
}
