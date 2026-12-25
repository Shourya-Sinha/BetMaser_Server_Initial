"use client";

import { useMemo, useState } from "react";
import { History, Pin, PinOff, Search, Trash2 } from "lucide-react";
import type { ConversationSummary } from "@/lib/types";
import { formatDate } from "@/lib/utils";

export function HistoryView({
  conversations,
  onOpen,
  onDelete,
  onTogglePin,
}: {
  conversations: ConversationSummary[];
  onOpen: (id: string) => void;
  onDelete: (conversation: ConversationSummary) => void;
  onTogglePin: (conversation: ConversationSummary) => void;
}) {
  const [filter, setFilter] = useState("");
  const filtered = useMemo(() => {
    const term = filter.trim().toLowerCase();
    if (!term) return conversations;
    return conversations.filter((conversation) => conversation.title.toLowerCase().includes(term));
  }, [conversations, filter]);

  return (
    <div className="mx-auto w-full max-w-5xl px-1 py-8 sm:px-4 sm:py-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-accent"><History className="h-4 w-4" /> Library</div>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink">Search history</h1>
          <p className="mt-2 text-sm text-muted">Reopen, pin, or remove your local research workspaces.</p>
        </div>
        <div className="relative sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search history…" aria-label="Search history" className="h-11 w-full rounded-xl border border-line bg-panel pl-9 pr-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none" />
        </div>
      </div>

      <div className="mt-8 space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-5 py-12 text-center text-sm text-muted">
            {conversations.length === 0 ? "No research workspaces yet." : "No workspaces match this filter."}
          </div>
        ) : filtered.map((conversation) => (
          <article key={conversation.id} className="group flex flex-col gap-3 rounded-2xl border border-line bg-panel/60 p-4 transition hover:border-accent/40 sm:flex-row sm:items-center">
            <button type="button" onClick={() => onOpen(conversation.id)} className="min-w-0 flex-1 text-left">
              <div className="flex items-center gap-2">
                {conversation.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-accent" />}
                <h2 className="truncate text-sm font-semibold text-ink">{conversation.title}</h2>
              </div>
              <p className="mt-2 text-xs text-muted">{formatDate(conversation.updated_at)} · {conversation.message_count} messages</p>
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => onTogglePin(conversation)} aria-label={conversation.pinned ? `Unpin ${conversation.title}` : `Pin ${conversation.title}`} className="rounded-lg border border-line p-2 text-muted hover:bg-accent-soft/50 hover:text-accent">
                {conversation.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => onDelete(conversation)} aria-label={`Delete ${conversation.title}`} className="rounded-lg border border-red-500/20 p-2 text-red-500 hover:bg-red-500/10">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
