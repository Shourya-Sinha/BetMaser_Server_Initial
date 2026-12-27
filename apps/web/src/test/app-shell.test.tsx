import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/app-shell";
import { api } from "@/lib/api";
import type { AppSettings, Conversation, Message, ProviderStatus, WebSearch } from "@/lib/types";
import { useUIStore } from "@/stores/ui-store";

const settings: AppSettings = {
  theme: "dark",
  sidebar_collapsed: false,
  local_only: true,
  cloud_usage_permission: false,
  search_provider: "searxng",
  search_result_limit: 5,
  region: "us",
  language: "en",
  default_model: "auto",
};

const conversation: Conversation = {
  id: "conversation-1",
  title: "Existing research",
  pinned: false,
  created_at: "2026-12-25T00:00:00Z",
  updated_at: "2026-12-25T00:00:00Z",
  message_count: 0,
  messages: [],
  searches: [],
};

const message: Message = {
  id: 1,
  role: "user",
  content: "What is the current status of this topic?",
  created_at: "2026-12-25T00:01:00Z",
};

const webSearch: WebSearch = {
  id: 1,
  query: message.content,
  provider: "searxng",
  created_at: "2026-12-25T00:02:00Z",
  sources: [],
  answer: null,
  answer_error: null,
};

const providerStatus: ProviderStatus = {
  name: "groq",
  label: "Groq",
  kind: "cloud",
  configured: true,
  enabled: true,
  status: "connected",
  message: "API key accepted and model list is reachable.",
  checked_at: "2026-12-25T00:03:00Z",
  model: "groq-model",
  installed: null,
  loaded: null,
  memory_bytes: null,
  memory_vram_bytes: null,
  expires_at: null,
};

describe("AppShell search flow", () => {
  beforeEach(() => {
    useUIStore.setState({
      activeSection: "search",
      activeConversationId: conversation.id,
      sidebarCollapsed: false,
      mobileMenuOpen: false,
      researchPanelOpen: false,
    });
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    vi.spyOn(api, "getSettings").mockResolvedValue(settings);
    vi.spyOn(api, "listConversations").mockResolvedValue([]);
    vi.spyOn(api, "getConversation").mockResolvedValue(conversation);
    vi.spyOn(api, "addMessage").mockResolvedValue(message);
    vi.spyOn(api, "searchWebStream").mockImplementation(async (_conversationId, _query, onProgress) => {
      onProgress({ stage: "search_started", message: "Starting online search…" });
      onProgress({ stage: "completed", message: "AI summarization finished. Answer ready.", search: webSearch });
      return webSearch;
    });
    vi.spyOn(api, "createConversation").mockResolvedValue(conversation);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useUIStore.setState({ activeConversationId: null, activeSection: "search" });
  });

  it("asks and searches in the active conversation instead of creating a new one", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AppShell />
      </QueryClientProvider>,
    );

    await screen.findByText("Existing research");
    fireEvent.change(screen.getByLabelText("Research query"), {
      target: { value: message.content },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit research query" }));

    await waitFor(() => {
      expect(api.addMessage).toHaveBeenCalledWith(conversation.id, {
        role: "user",
        content: message.content,
      });
    });
    await waitFor(() => {
      expect(api.searchWebStream).toHaveBeenCalledWith(conversation.id, message.content, expect.any(Function), undefined, "en");
    });
    expect(api.createConversation).not.toHaveBeenCalled();
    queryClient.clear();
  });

  it("sends the selected Hindi language with a search", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AppShell />
      </QueryClientProvider>,
    );

    await screen.findByText("Existing research");
    fireEvent.change(screen.getByLabelText("Search language"), { target: { value: "hi" } });
    fireEvent.change(screen.getByLabelText("Research query"), {
      target: { value: "यह प्रश्न हिंदी में है" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit research query" }));

    await waitFor(() => {
      expect(api.searchWebStream).toHaveBeenCalledWith(
        conversation.id,
        "यह प्रश्न हिंदी में है",
        expect.any(Function),
        undefined,
        "hi",
      );
    });
    queryClient.clear();
  });

  it("shows provider badges on a new research workspace", async () => {
    useUIStore.setState({ activeConversationId: null, activeSection: "search" });
    vi.spyOn(api, "getProviderStatus").mockResolvedValue([providerStatus]);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AppShell />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("AI provider status")).toBeInTheDocument();
    expect(await screen.findByText("Groq")).toBeInTheDocument();
    expect(document.querySelector('[data-provider="groq"]')).toHaveAttribute("data-status", "connected");
    queryClient.clear();
  });
});
