"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, CircleOff, Loader2, RefreshCw, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { SearchConnectionStatus, SearchStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const statusClasses: Record<SearchConnectionStatus, string> = {
  connected: "text-emerald-500",
  no_results: "text-amber-500",
  disabled: "text-muted",
  not_configured: "text-muted",
  unavailable: "text-red-500",
  unauthorized: "text-red-500",
  rate_limited: "text-amber-500",
  invalid_response: "text-red-500",
};

function StatusIcon({ status }: { status: SearchConnectionStatus }) {
  if (status === "connected") return <CheckCircle2 className="h-4 w-4" />;
  if (status === "disabled" || status === "not_configured") return <CircleOff className="h-4 w-4" />;
  return <CircleAlert className="h-4 w-4" />;
}

export function SearchStatusCheck({ compact = false }: { compact?: boolean }) {
  const [status, setStatus] = useState<SearchStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function check() {
    setChecking(true);
    setError(null);
    try {
      setStatus(await api.checkSearchStatus());
    } catch (cause) {
      setStatus(null);
      setError(cause instanceof Error ? cause.message : "The SearXNG check could not be completed.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className={cn("rounded-xl border border-line bg-panel/50 p-3", compact && "bg-panel/40")}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs font-medium text-ink">
          <Search className="h-4 w-4 text-muted" /> SearXNG search
        </div>
        <button
          type="button"
          aria-label="Check SearXNG status"
          onClick={check}
          disabled={checking}
          className="flex shrink-0 items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-xs text-muted transition hover:bg-accent-soft/50 hover:text-ink disabled:cursor-wait disabled:opacity-60"
        >
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {checking ? "Checking…" : "Check SearXNG"}
        </button>
      </div>
      {checking && <p role="status" className="mt-3 text-xs text-muted">Checking SearXNG connectivity and JSON search…</p>}
      {error && <p role="alert" className="mt-3 text-xs text-red-500">{error}</p>}
      {status && !checking && (
        <p data-search-status={status.status} aria-live="polite" className={cn("mt-3 text-xs leading-5", statusClasses[status.status])}>
          <StatusIcon status={status.status} /> <span className="ml-1">{status.message}</span>
        </p>
      )}
      {!status && !error && !checking && <p className="mt-3 text-xs text-muted">Not checked yet. Use the button to test SearXNG.</p>}
    </div>
  );
}
