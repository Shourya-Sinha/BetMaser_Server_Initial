export type Theme = "dark" | "light" | "system";
export type SpeechLanguage = "en" | "hi";

export interface AppSettings {
  theme: Theme;
  sidebar_collapsed: boolean;
  local_only: boolean;
  cloud_usage_permission: boolean;
  search_provider: string;
  search_result_limit: number;
  region: string;
  language: string;
  default_model: string;
}

export type ProviderConnectionStatus =
  | "connected"
  | "not_configured"
  | "not_enabled"
  | "unavailable"
  | "unauthorized"
  | "rate_limited"
  | "model_missing"
  | "not_loaded"
  | "invalid_response";

export interface ProviderStatus {
  name: string;
  label: string;
  kind: "local" | "cloud";
  configured: boolean;
  enabled: boolean;
  status: ProviderConnectionStatus;
  message: string;
  checked_at: string;
  model: string | null;
  automatic?: boolean;
  installed: boolean | null;
  loaded: boolean | null;
  memory_bytes: number | null;
  memory_vram_bytes: number | null;
  expires_at: string | null;
}

export type SearchConnectionStatus =
  | "connected"
  | "no_results"
  | "disabled"
  | "not_configured"
  | "unavailable"
  | "unauthorized"
  | "rate_limited"
  | "invalid_response";

export interface SearchStatus {
  provider: string;
  status: SearchConnectionStatus;
  enabled: boolean;
  message: string;
  checked_at: string;
  result_count: number | null;
}

export interface EdgeTtsHealth {
  status: string;
  available: boolean;
  voice: string;
  message: string;
  checked_at: string;
}

export interface Message {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
}

export interface WebSource {
  id: number;
  url: string;
  title: string;
  domain: string;
  snippet: string;
  engine: string | null;
  score: number | null;
  retrieved_at: string;
}

export interface SourceBlock {
  kind: "heading" | "paragraph" | "list" | "quote";
  text?: string;
  level?: number;
  items?: string[];
}

export interface SourceContent {
  id: number;
  url: string;
  title: string;
  domain: string;
  content: string;
  truncated: boolean;
  blocks?: SourceBlock[];
}

export interface AIAnswer {
  content: string;
  provider: string;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  created_at: string;
}

export interface WebSearch {
  id: number;
  query: string;
  provider: string;
  created_at: string;
  sources: WebSource[];
  answer?: AIAnswer | null;
  answer_error?: string | null;
}

export type SearchStage =
  | "search_started"
  | "citations_preparing"
  | "ai_started"
  | "completed"
  | "error";

export interface SearchProgressEvent {
  stage: SearchStage;
  message: string;
  search?: WebSearch;
  source_count?: number;
  status_code?: number;
}

export interface ConversationSummary {
  id: string;
  title: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface Conversation extends ConversationSummary {
  messages: Message[];
  searches: WebSearch[];
}
