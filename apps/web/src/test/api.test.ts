import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";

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
