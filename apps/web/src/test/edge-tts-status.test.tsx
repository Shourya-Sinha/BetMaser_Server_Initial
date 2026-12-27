import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EdgeTtsStatusCheck } from "@/components/edge-tts-status";
import { api } from "@/lib/api";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EdgeTtsStatusCheck", () => {
  it("checks the Sonia voice catalog only when requested", async () => {
    const check = vi.spyOn(api, "checkEdgeTtsHealth").mockResolvedValue({
      status: "ok",
      available: true,
      voice: "en-IN-SoniaNeural",
      message: "Edge TTS voice en-IN-SoniaNeural is available",
      checked_at: "2026-12-25T00:00:00Z",
    });
    render(<EdgeTtsStatusCheck />);

    expect(check).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Check Edge TTS health" }));

    expect(await screen.findByText(/Edge TTS voice en-IN-SoniaNeural is available/)).toBeInTheDocument();
    expect(check).toHaveBeenCalledTimes(1);
  });
});
