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
});
