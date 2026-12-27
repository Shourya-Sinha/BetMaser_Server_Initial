"use client";

import { useEffect, useState } from "react";
import { Check, Monitor, Moon, Save, ShieldCheck, Sun } from "lucide-react";
import type { AppSettings, Theme } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ProviderStatusPanel } from "@/components/provider-status";
import { SearchStatusCheck } from "@/components/search-status";
import { EdgeTtsStatusCheck } from "@/components/edge-tts-status";

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cn("relative h-6 w-11 shrink-0 rounded-full transition", checked ? "bg-accent" : "bg-line")}>
      <span className={cn("absolute top-1 h-4 w-4 rounded-full bg-white shadow transition-all", checked ? "left-6" : "left-1")} />
    </button>
  );
}

export function SettingsView({
  settings,
  onSave,
  saving,
  error,
}: {
  settings: AppSettings;
  onSave: (settings: AppSettings) => void;
  saving: boolean;
  error: string | null;
}) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  useEffect(() => setDraft(settings), [settings]);

  function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-1 py-8 sm:px-4 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-xs uppercase tracking-[0.16em] text-accent">Control center</div>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink">Settings</h1>
          <p className="mt-2 text-sm text-muted">Tune your local workspace and privacy preferences.</p>
        </div>
        <button type="button" onClick={() => onSave(draft)} disabled={saving} className="flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">
          {saving ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Save className="h-4 w-4" />}
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
      {error && <p role="alert" className="mt-5 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-500">{error}</p>}

      <div className="mt-8 space-y-5">
        <section className="rounded-2xl border border-line bg-panel/60 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-ink">Appearance</h2>
          <p className="mt-1 text-xs text-muted">Choose a dark-first workspace or follow your device.</p>
          <div className="mt-5 grid grid-cols-3 gap-2">
            {([{ value: "dark", label: "Dark", icon: Moon }, { value: "light", label: "Light", icon: Sun }, { value: "system", label: "System", icon: Monitor }] as const).map((option) => (
              <button key={option.value} type="button" onClick={() => update("theme", option.value as Theme)} className={cn("flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-xs transition", draft.theme === option.value ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:bg-accent-soft/40")}>
                <option.icon className="h-5 w-5" />{option.label}{draft.theme === option.value && <Check className="h-3.5 w-3.5" />}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel/60 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-ink">Privacy & data</h2>
          <div className="mt-5 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div><div className="flex items-center gap-2 text-sm text-ink"><ShieldCheck className="h-4 w-4 text-emerald-500" /> Local-only mode</div><p className="mt-1 text-xs leading-5 text-muted">Keep private documents and conversations on this installation by default.</p></div>
              <Toggle label="Local-only mode" checked={draft.local_only} onChange={(value) => update("local_only", value)} />
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-line pt-5">
              <div><div className="text-sm text-ink">Allow cloud AI usage</div><p className="mt-1 text-xs leading-5 text-muted">Allows configured cloud providers for AI requests. API keys remain in backend environment variables.</p></div>
              <Toggle label="Allow cloud AI usage" checked={draft.cloud_usage_permission} onChange={(value) => update("cloud_usage_permission", value)} />
            </div>
          </div>
        </section>

        <ProviderStatusPanel detailed />

        <section className="rounded-2xl border border-line bg-panel/60 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-ink">Search & models</h2>
          <p className="mt-1 text-xs text-muted">Search and model preferences for this workspace.</p>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <label className="text-xs font-medium text-muted">Search provider
              <select value={draft.search_provider} onChange={(event) => update("search_provider", event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none">
                <option value="searxng">SearXNG</option>
                <option value="disabled">Disabled</option>
              </select>
            </label>
            <label className="text-xs font-medium text-muted">Result limit
              <input type="number" min={1} max={20} value={draft.search_result_limit} onChange={(event) => update("search_result_limit", Number(event.target.value))} className="mt-2 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none" />
            </label>
            <label className="text-xs font-medium text-muted">Region
              <input value={draft.region} onChange={(event) => update("region", event.target.value)} placeholder="us" className="mt-2 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none" />
            </label>
            <label className="text-xs font-medium text-muted">Language
              <input value={draft.language} onChange={(event) => update("language", event.target.value)} placeholder="en" className="mt-2 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none" />
            </label>
            <label className="text-xs font-medium text-muted sm:col-span-2">Default model
              <input value={draft.default_model} onChange={(event) => update("default_model", event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none" />
              <span className="mt-2 block text-[11px] font-normal text-muted">Applies to the local Ollama provider. Leave auto to use the backend-configured model. Cloud credentials are read only from backend environment variables.</span>
            </label>
          </div>
          <div className="mt-5">
            <SearchStatusCheck />
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel/60 p-5 sm:p-6">
          <h2 className="text-sm font-semibold text-ink">Voice & speech</h2>
          <p className="mt-1 text-xs text-muted">Check the selected Edge TTS voice before using English or Hindi playback. English uses Sonia by default; Hindi uses Swara. If a voice is unavailable, the check reports an error without fallback.</p>
          <div className="mt-5">
            <EdgeTtsStatusCheck />
          </div>
        </section>
      </div>
    </div>
  );
}
