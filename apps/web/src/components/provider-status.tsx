"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  CircleAlert,
  CircleOff,
  Clock3,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import type { ProviderConnectionStatus, ProviderStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const statusPresentation: Record<
  ProviderConnectionStatus,
  { label: string; className: string }
> = {
  connected: {
    label: "Connected",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
  },
  not_configured: {
    label: "Not configured",
    className: "border-line bg-panel text-muted",
  },
  not_enabled: {
    label: "Cloud access off",
    className: "border-line bg-panel text-muted",
  },
  unavailable: {
    label: "Not reachable",
    className: "border-red-500/25 bg-red-500/10 text-red-500",
  },
  unauthorized: {
    label: "Key rejected",
    className: "border-red-500/25 bg-red-500/10 text-red-500",
  },
  rate_limited: {
    label: "Rate / quota limit",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-500",
  },
  model_missing: {
    label: "Model missing",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-500",
  },
  not_loaded: {
    label: "Not loaded",
    className: "border-amber-500/30 bg-amber-500/10 text-amber-500",
  },
  invalid_response: {
    label: "Invalid response",
    className: "border-red-500/25 bg-red-500/10 text-red-500",
  },
};

function StatusIcon({ status, className }: { status: ProviderConnectionStatus; className?: string }) {
  if (status === "connected") return <CheckCircle2 className={className} />;
  if (status === "rate_limited" || status === "not_loaded") return <Clock3 className={className} />;
  if (status === "not_configured" || status === "not_enabled") return <CircleOff className={className} />;
  return <CircleAlert className={className} />;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1_000_000)} MB`;
  return `${bytes} B`;
}

function ProviderBadge({ provider, detailed }: { provider: ProviderStatus; detailed: boolean }) {
  const presentation = statusPresentation[provider.status];
  return (
    <div
      data-provider={provider.name}
      data-status={provider.status}
      title={provider.message}
      className={cn(
        "rounded-xl border",
        detailed ? "p-4" : "inline-flex flex-col items-start gap-1.5 px-3 py-2",
        presentation.className,
      )}
    >
      <div className={cn("flex items-center gap-2", detailed && "justify-between")}>
        <div className="flex min-w-0 items-center gap-2">
          <StatusIcon status={provider.status} className="h-4 w-4 shrink-0" />
          <span className={cn("font-medium", detailed ? "text-sm text-ink" : "text-xs")}>
            {provider.label}
          </span>
        </div>
        <span className={cn("whitespace-nowrap text-xs", detailed && "ml-3")}>
          {presentation.label}
        </span>
      </div>
      {!detailed && provider.status !== "connected" && (
        <p className="max-w-72 text-[11px] leading-4 text-muted">{provider.message}</p>
      )}
      {!detailed && provider.automatic && (
        <p className="max-w-72 text-[11px] leading-4 text-muted">Automatic free-first</p>
      )}
      {detailed && (
        <div className="mt-3 space-y-1.5">
          <p className="text-xs leading-5 text-muted">{provider.message}</p>
          {provider.automatic && (
            <p className="text-[11px] font-medium text-accent">Model selection: Automatic free-first</p>
          )}
          {provider.model && <p className="break-words text-[11px] text-muted">Model: {provider.model}</p>}
          {provider.kind === "local" && provider.loaded && (
            <p className="text-[11px] text-muted">
              Memory: {provider.memory_bytes === null ? "not reported" : formatBytes(provider.memory_bytes)}
              {provider.memory_vram_bytes !== null && ` · VRAM: ${formatBytes(provider.memory_vram_bytes)}`}
            </p>
          )}
          {provider.expires_at && (
            <p className="text-[11px] text-muted">
              Loaded until: <time dateTime={provider.expires_at}>{new Date(provider.expires_at).toLocaleString()}</time>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function ProviderStatusPanel({ detailed = false }: { detailed?: boolean }) {
  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["provider-status"],
    queryFn: api.getProviderStatus,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });

  return (
    <section aria-label="AI provider status" className={cn("rounded-2xl border border-line p-4 sm:p-5", detailed ? "bg-panel/60 sm:p-6" : "bg-panel/40")}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink">AI provider status</h2>
          <p className="mt-1 text-xs leading-5 text-muted">
            Read-only connection checks. No answers are generated by these checks.
          </p>
        </div>
        <button
          type="button"
          aria-label="Refresh provider status"
          onClick={() => refetch()}
          disabled={isFetching}
          className="flex shrink-0 items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-xs text-muted transition hover:bg-accent-soft/50 hover:text-ink disabled:cursor-wait disabled:opacity-60"
        >
          {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {isFetching ? "Checking…" : "Refresh"}
        </button>
      </div>

      {isLoading ? (
        <div role="status" className="mt-5 flex items-center gap-2 text-xs text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking provider connections…
        </div>
      ) : error ? (
        <div role="alert" className="mt-5 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-500">
          <p>{error instanceof Error ? error.message : "Provider status could not be loaded."}</p>
          <button type="button" onClick={() => refetch()} className="mt-2 text-xs font-medium underline">
            Retry provider status
          </button>
        </div>
      ) : data ? (
        <div className={cn("mt-5", detailed ? "grid gap-3 sm:grid-cols-2" : "flex flex-wrap gap-2")}>
          {data.map((provider) => <ProviderBadge key={provider.name} provider={provider} detailed={detailed} />)}
        </div>
      ) : null}
      <p className="mt-4 text-[11px] leading-5 text-muted">
        Cloud badges confirm reachability and API-key acceptance, not remaining quota. Automatic free-first mode uses catalog pricing or free markers only; it never silently chooses a paid model. A rate/quota badge appears when a provider returns HTTP 429.
      </p>
    </section>
  );
}
