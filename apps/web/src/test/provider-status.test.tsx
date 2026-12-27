import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderStatusPanel } from "@/components/provider-status";
import { api } from "@/lib/api";
import type { ProviderStatus } from "@/lib/types";

function provider(overrides: Partial<ProviderStatus> = {}): ProviderStatus {
  return {
    name: "groq",
    label: "Groq",
    kind: "cloud",
    configured: true,
    enabled: true,
    status: "connected",
    message: "API key accepted and model list is reachable.",
    checked_at: "2026-12-24T12:00:00Z",
    model: "groq-model",
    installed: null,
    loaded: null,
    memory_bytes: null,
    memory_vram_bytes: null,
    expires_at: null,
    ...overrides,
  };
}

function renderPanel(detailed = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ProviderStatusPanel detailed={detailed} />
    </QueryClientProvider>,
  );
  return queryClient;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ProviderStatusPanel", () => {
  it("shows connected, disconnected, key, and quota states as distinct badges", async () => {
    vi.spyOn(api, "getProviderStatus").mockResolvedValue([
      provider(),
      provider({ name: "gemini", label: "Gemini", status: "unauthorized", message: "Key rejected" }),
      provider({ name: "openrouter", label: "OpenRouter", status: "rate_limited", message: "Rate limit or quota reached" }),
      provider({ name: "cerebras", label: "Cerebras", status: "not_configured", configured: false }),
      provider({
        name: "ollama",
        label: "Ollama (local)",
        kind: "local",
        status: "not_loaded",
        installed: true,
        loaded: false,
        model: "qwen3.5:4b",
      }),
    ]);
    const queryClient = renderPanel();

    expect(await screen.findByText("Groq")).toBeInTheDocument();
    expect(document.querySelector('[data-provider="groq"]')).toHaveAttribute("data-status", "connected");
    const geminiBadge = document.querySelector('[data-provider="gemini"]') as HTMLElement;
    expect(geminiBadge).toHaveAttribute("data-status", "unauthorized");
    expect(geminiBadge).toHaveTextContent("Key rejected");
    expect(screen.getByText("Rate / quota limit")).toBeInTheDocument();
    expect(screen.getByText("Not configured")).toBeInTheDocument();
    expect(screen.getByText("Not loaded")).toBeInTheDocument();
    queryClient.clear();
  });

  it("shows Ollama loaded-model memory and VRAM usage", async () => {
    vi.spyOn(api, "getProviderStatus").mockResolvedValue([
      provider({
        name: "ollama",
        label: "Ollama (local)",
        kind: "local",
        status: "connected",
        installed: true,
        loaded: true,
        model: "qwen3.5:4b",
        memory_bytes: 4_000_000_000,
        memory_vram_bytes: 3_500_000_000,
        expires_at: "2026-12-24T13:00:00Z",
      }),
    ]);
    const queryClient = renderPanel();

    expect(await screen.findByText("Memory: 4.0 GB · VRAM: 3.5 GB")).toBeInTheDocument();
    expect(screen.getByText(/Loaded until:/)).toBeInTheDocument();
    queryClient.clear();
  });

  it("shows automatic free-first selection without claiming quota", async () => {
    vi.spyOn(api, "getProviderStatus").mockResolvedValue([
      provider({
        automatic: true,
        model: "free-chat",
        message: "Automatic free-first mode selected a free chat model. Remaining quota was not tested.",
      }),
    ]);
    const queryClient = renderPanel();

    expect(await screen.findByText("Model selection: Automatic free-first")).toBeInTheDocument();
    expect(screen.getByText("Model: free-chat")).toBeInTheDocument();
    expect(screen.getByText(/Remaining quota was not tested/)).toBeInTheDocument();
    queryClient.clear();
  });

  it("shows the automatic label on compact provider badges", async () => {
    vi.spyOn(api, "getProviderStatus").mockResolvedValue([
      provider({ automatic: true, model: "free-chat" }),
    ]);
    const queryClient = renderPanel(false);

    expect(await screen.findByText("Automatic free-first")).toBeInTheDocument();
    queryClient.clear();
  });

  it("refreshes provider checks on request", async () => {
    const getProviderStatus = vi.spyOn(api, "getProviderStatus").mockResolvedValue([provider()]);
    const queryClient = renderPanel();
    await screen.findByText("Groq");

    fireEvent.click(screen.getByRole("button", { name: "Refresh provider status" }));

    expect(getProviderStatus).toHaveBeenCalledTimes(2);
    queryClient.clear();
  });

  it("shows a safe retry state when the backend status request fails", async () => {
    vi.spyOn(api, "getProviderStatus").mockRejectedValue(new Error("Status unavailable"));
    const queryClient = renderPanel();

    expect(await screen.findByRole("alert")).toHaveTextContent("Status unavailable");
    expect(screen.getByRole("button", { name: "Retry provider status" })).toBeInTheDocument();
    queryClient.clear();
  });
});
