import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { SearchProgressEvent } from "@/lib/types";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API client", () => {
  it("uses same-origin API routes and parses JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ theme: "dark" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.getSettings()).resolves.toEqual({ theme: "dark" });
    expect(fetchMock).toHaveBeenCalledWith("/api/settings", expect.objectContaining({ headers: {} }));
  });

  it("loads provider status through the same-origin backend proxy", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [],
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.getProviderStatus()).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledWith("/api/providers/status", expect.objectContaining({ headers: {} }));
  });

  it("checks SearXNG through the same-origin backend proxy", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "connected" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.checkSearchStatus()).resolves.toEqual({ status: "connected" });
    expect(fetchMock).toHaveBeenCalledWith("/api/search/status", expect.objectContaining({ headers: {} }));
  });

  it("checks Edge TTS health through the same-origin backend proxy", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok", available: true, voice: "en-GB-SoniaNeural" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.checkEdgeTtsHealth()).resolves.toEqual({ status: "ok", available: true, voice: "en-GB-SoniaNeural" });
    expect(fetchMock).toHaveBeenCalledWith("/api/tts/health", expect.objectContaining({ headers: {} }));
  });

  it("requests answer audio as a same-origin MP3 blob", async () => {
    const audio = new Blob(["audio"], { type: "audio/mpeg" });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => audio });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.synthesizeSpeech("Hello")).resolves.toBe(audio);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/tts/synthesize",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ text: "Hello" }) }),
    );
  });

  it("requests Hindi answer audio with the explicit language", async () => {
    const audio = new Blob(["hindi"], { type: "audio/mpeg" });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => audio });
    vi.stubGlobal("fetch", fetchMock);

    await expect(api.synthesizeSpeech("नमस्ते", undefined, "hi")).resolves.toBe(audio);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/tts/synthesize",
      expect.objectContaining({ body: JSON.stringify({ text: "नमस्ते", language: "hi" }) }),
    );
  });

  it("checks the selected Hindi voice without substituting English", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok", available: true, voice: "hi-IN-SwaraNeural" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.checkEdgeTtsHealth("hi");
    expect(fetchMock).toHaveBeenCalledWith("/api/tts/health?language=hi", expect.anything());
  });

  it("posts a web search with its conversation context", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: 1, query: "Iron Man", sources: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.searchWeb("conversation-1", "Iron Man", 5);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/search",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ conversation_id: "conversation-1", query: "Iron Man", limit: 5 }),
      }),
    );
  });

  it("sends the selected language with a web search", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ id: 1, query: "नमस्ते", sources: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.searchWeb("conversation-1", "नमस्ते", 5, "hi");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/search",
      expect.objectContaining({
        body: JSON.stringify({ conversation_id: "conversation-1", query: "नमस्ते", limit: 5, language: "hi" }),
      }),
    );
  });

  it("surfaces API validation details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 422,
        json: async () => ({ detail: "Invalid settings" }),
      }),
    );

    await expect(api.updateSettings({ theme: "light" })).rejects.toThrow("Invalid settings");
  });

  it("reads real search progress events from the stream", async () => {
    const search = {
      id: 1,
      query: "Iron Man",
      provider: "searxng",
      created_at: "2026-12-25T00:02:00Z",
      sources: [],
      answer: null,
      answer_error: null,
    };
    const events = [
      { stage: "search_started", message: "Starting online search…" },
      { stage: "citations_preparing", message: "Online search complete. Preparing citations…", search },
      { stage: "ai_started", message: "AI summarization started…" },
      { stage: "completed", message: "AI summarization finished. Answer ready.", search },
    ];
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const event of events) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        }
        controller.close();
      },
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, body });
    vi.stubGlobal("fetch", fetchMock);
    const received: SearchProgressEvent[] = [];

    const result = await api.searchWebStream("conversation-1", "Iron Man", (event) => received.push(event), undefined, "hi");

    expect(received.map((event) => event.stage)).toEqual([
      "search_started",
      "citations_preparing",
      "ai_started",
      "completed",
    ]);
    expect(result).toEqual(search);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/search/stream",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ conversation_id: "conversation-1", query: "Iron Man", language: "hi" }),
      }),
    );
  });

  it("loads a saved source for the in-app reader", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 7, content: "Readable source text." }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await api.getSourceContent(7);
    expect(fetchMock).toHaveBeenCalledWith("/api/sources/7/content", expect.objectContaining({ headers: {} }));
  });
});
