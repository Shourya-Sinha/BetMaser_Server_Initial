"use client";

import { useState } from "react";
import { ArrowLeft, FileText, Pin, PinOff, Send, Trash2 } from "lucide-react";
import type { Conversation, SearchProgressEvent, WebSource } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { WebSearchResults } from "@/components/web-search-results";

export function ConversationView({
  conversation,
  onBack,
  onDelete,
  onTogglePin,
  onAddNote,
  busy,
  searching,
  searchError,
  searchProgress = null,
  onOpenSource,
}: {
  conversation: Conversation;
  onBack: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onAddNote: (content: string) => void;
  busy: boolean;
  searching: boolean;
  searchError: string | null;
  searchProgress?: SearchProgressEvent | null;
  onOpenSource: (source: WebSource) => void;
}) {
  const [note, setNote] = useState("");

  function submitNote(event: React.FormEvent) {
    event.preventDefault();
    const content = note.trim();
    if (!content) return;
    onAddNote(content);
    setNote("");
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-1 py-7 sm:px-4 sm:py-10">
      <div className="mb-6 flex items-center gap-2">
        <button type="button" onClick={onBack} className="rounded-xl p-2 text-muted hover:bg-accent-soft hover:text-ink" aria-label="Back to welcome">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <span className="text-xs uppercase tracking-[0.16em] text-muted">Research workspace</span>
      </div>
      <section className="overflow-hidden rounded-3xl border border-line bg-panel/70 shadow-card">
        <div className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{conversation.title}</h1>
            <p className="mt-2 text-xs text-muted">Updated {formatDate(conversation.updated_at)}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onTogglePin} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs text-muted hover:bg-accent-soft/50 hover:text-ink">
              {conversation.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
              {conversation.pinned ? "Unpin" : "Pin"}
            </button>
            <button type="button" onClick={onDelete} className="flex items-center gap-2 rounded-xl border border-red-500/20 px-3 py-2 text-xs text-red-500 hover:bg-red-500/10">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {conversation.messages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line px-5 py-10 text-center">
              <FileText className="mx-auto h-6 w-6 text-accent" />
              <h2 className="mt-3 text-sm font-semibold text-ink">This workspace is ready</h2>
              <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-muted">Use the search box above for live web results, or add a local note below.</p>
            </div>
          ) : (
            conversation.messages.map((message) => (
              <article key={message.id} className={message.role === "user" ? "ml-auto max-w-[85%]" : "mr-auto max-w-[85%]"}>
                <div className={message.role === "user" ? "rounded-2xl rounded-br-md bg-accent px-4 py-3 text-white" : "rounded-2xl rounded-bl-md border border-line bg-accent-soft/40 px-4 py-3 text-ink"}>
                  <p className="whitespace-pre-wrap text-sm leading-6">{message.content}</p>
                </div>
                <div className="mt-1.5 px-1 text-[10px] text-muted">{message.role} · {formatDate(message.created_at)}</div>
              </article>
            ))
          )}

          <WebSearchResults searches={conversation.searches ?? []} searching={searching} error={searchError} progress={searchProgress} onOpenSource={onOpenSource} />

          <div className="rounded-2xl border border-accent/20 bg-accent-soft/30 p-4 text-xs leading-5 text-muted">
            <strong className="font-medium text-accent">Local workspace:</strong> questions and notes are saved here. Answers use retrieved excerpts and verified citation markers when a model provider is configured.
          </div>
        </div>

        <form onSubmit={submitNote} className="border-t border-line p-4 sm:p-5">
          <label htmlFor="local-note" className="mb-2 block text-xs font-medium text-muted">Add a local note</label>
          <div className="flex gap-2">
            <input id="local-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Write something to remember…" className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-3 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none" />
            <button type="submit" disabled={busy || !note.trim()} className="flex items-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-medium text-white disabled:opacity-50">
              <Send className="h-4 w-4" /><span className="hidden sm:inline">Save note</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
