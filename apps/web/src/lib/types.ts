export type Theme = "dark" | "light" | "system";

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

export interface SourceContent {
  id: number;
  url: string;
  title: string;
  domain: string;
  content: string;
  truncated: boolean;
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
