import type {
  AppSettings,
  Conversation,
  ConversationSummary,
  Message,
  SourceContent,
  WebSearch,
} from "@/lib/types";

const API_ROOT = "/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body.detail) message = body.detail;
    } catch {
      // Keep the status-based message when the response is not JSON.
    }
    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const api = {
  getSettings: () => request<AppSettings>("/settings"),
  updateSettings: (changes: Partial<AppSettings>) =>
    request<AppSettings>("/settings", {
      method: "PATCH",
      body: JSON.stringify(changes),
    }),
  listConversations: () => request<ConversationSummary[]>("/conversations"),
  getConversation: (id: string) => request<Conversation>(`/conversations/${id}`),
  createConversation: (title?: string) =>
    request<Conversation>("/conversations", {
      method: "POST",
      body: JSON.stringify(title ? { title } : {}),
    }),
  updateConversation: (
    id: string,
    changes: { title?: string; pinned?: boolean },
  ) =>
    request<Conversation>(`/conversations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(changes),
    }),
  deleteConversation: (id: string) =>
    request<void>(`/conversations/${id}`, { method: "DELETE" }),
  addMessage: (
    id: string,
    message: { role: "user" | "assistant" | "system"; content: string },
  ) =>
    request<Message>(`/conversations/${id}/messages`, {
      method: "POST",
      body: JSON.stringify(message),
    }),
  searchWeb: (conversationId: string, query: string, limit?: number) =>
    request<WebSearch>("/search", {
      method: "POST",
      body: JSON.stringify({ conversation_id: conversationId, query, ...(limit ? { limit } : {}) }),
    }),
  getSourceContent: (id: number) => request<SourceContent>(`/sources/${id}/content`),
};
