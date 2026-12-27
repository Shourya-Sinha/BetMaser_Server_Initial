import type {
  AppSettings,
  Conversation,
  ConversationSummary,
  EdgeTtsHealth,
  Message,
  ProviderStatus,
  SearchProgressEvent,
  SearchStatus,
  SourceContent,
  SpeechLanguage,
  WebSearch,
} from "@/lib/types";

const API_ROOT = "/api";

async function errorFromResponse(response: Response): Promise<Error> {
  let message = `Request failed (${response.status})`;
  try {
    const body = (await response.json()) as { detail?: string };
    if (body.detail) message = body.detail;
  } catch {
    // Keep the status-based message when the response is not JSON.
  }
  return new Error(message);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_ROOT}${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) throw await errorFromResponse(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function synthesizeSpeech(
  text: string,
  signal?: AbortSignal,
  language?: SpeechLanguage,
): Promise<Blob> {
  const response = await fetch(`${API_ROOT}/tts/synthesize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, ...(language ? { language } : {}) }),
    signal,
  });
  if (!response.ok) throw await errorFromResponse(response);
  const audio = await response.blob();
  if (!audio.size) throw new Error("The speech service returned an empty audio file.");
  return audio;
}

async function searchStream(
  conversationId: string,
  query: string,
  onProgress: (event: SearchProgressEvent) => void,
  limit?: number,
  language?: SpeechLanguage,
): Promise<WebSearch> {
  const response = await fetch(`${API_ROOT}/search/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      conversation_id: conversationId,
      query,
      ...(limit ? { limit } : {}),
      ...(language ? { language } : {}),
    }),
  });
  if (!response.ok) throw await errorFromResponse(response);
  if (!response.body) throw new Error("The search stream is unavailable.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalSearch: WebSearch | null = null;

  const processBlock = (block: string) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) return;

    let event: SearchProgressEvent;
    try {
      event = JSON.parse(data) as SearchProgressEvent;
    } catch {
      throw new Error("The search stream returned an invalid response.");
    }
    onProgress(event);
    if (event.stage === "error") {
      throw new Error(event.message || "The search could not be completed.");
    }
    if (event.stage === "completed" && event.search) finalSearch = event.search;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";
      for (const block of blocks) processBlock(block);
    }
    if (buffer.trim()) processBlock(buffer);
  } finally {
    reader.releaseLock();
  }

  if (!finalSearch) throw new Error("The search stream ended before the answer was ready.");
  return finalSearch;
}

export const api = {
  getSettings: () => request<AppSettings>("/settings"),
  getProviderStatus: () => request<ProviderStatus[]>("/providers/status"),
  checkSearchStatus: () => request<SearchStatus>("/search/status"),
  checkEdgeTtsHealth: (language?: SpeechLanguage) =>
    request<EdgeTtsHealth>(language ? `/tts/health?language=${language}` : "/tts/health"),
  synthesizeSpeech,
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
  searchWeb: (
    conversationId: string,
    query: string,
    limit?: number,
    language?: SpeechLanguage,
  ) =>
    request<WebSearch>("/search", {
      method: "POST",
      body: JSON.stringify({
        conversation_id: conversationId,
        query,
        ...(limit ? { limit } : {}),
        ...(language ? { language } : {}),
      }),
    }),
  searchWebStream: (
    conversationId: string,
    query: string,
    onProgress: (event: SearchProgressEvent) => void,
    limit?: number,
    language?: SpeechLanguage,
  ) => searchStream(conversationId, query, onProgress, limit, language),
  getSourceContent: (id: number) => request<SourceContent>(`/sources/${id}/content`),
};
