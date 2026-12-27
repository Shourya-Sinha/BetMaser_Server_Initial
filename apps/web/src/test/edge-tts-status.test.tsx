import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EdgeTtsStatusCheck } from "@/components/edge-tts-status";
import { api } from "@/lib/api";
import type { EdgeTtsHealth } from "@/lib/types";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EdgeTtsStatusCheck", () => {
  it("checks the selected Hindi Swara voice", async () => {
    const check = vi.spyOn(api, "checkEdgeTtsHealth").mockResolvedValue({
      status: "ok",
      available: true,
      voice: "hi-IN-SwaraNeural",
      message: "Edge TTS voice hi-IN-SwaraNeural is available",
      checked_at: "2026-12-25T00:00:00Z",
    });
    render(<EdgeTtsStatusCheck />);

    fireEvent.change(screen.getByLabelText("Edge TTS language"), { target: { value: "hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Check Edge TTS health" }));

    expect(await screen.findByText(/hi-IN-SwaraNeural is available/)).toBeInTheDocument();
    expect(check).toHaveBeenCalledWith("hi");
  });

  it("ignores a stale response after the health language changes", async () => {
    let resolveEnglish: ((value: EdgeTtsHealth) => void) | undefined;
    const check = vi.spyOn(api, "checkEdgeTtsHealth").mockImplementation((language) => {
      if (language === "en") {
        return new Promise<EdgeTtsHealth>((resolve) => {
          resolveEnglish = resolve;
        });
      }
      return Promise.resolve({
        status: "ok",
        available: true,
        voice: "hi-IN-SwaraNeural",
        message: "Edge TTS voice hi-IN-SwaraNeural is available",
        checked_at: "2026-12-25T00:00:00Z",
      });
    });
    render(<EdgeTtsStatusCheck />);

    fireEvent.click(screen.getByRole("button", { name: "Check Edge TTS health" }));
    await waitFor(() => expect(check).toHaveBeenCalledWith("en"));
    fireEvent.change(screen.getByLabelText("Edge TTS language"), { target: { value: "hi" } });
    await act(async () => {
      resolveEnglish?.({
        status: "ok",
        available: true,
        voice: "en-GB-SoniaNeural",
        message: "Edge TTS voice en-GB-SoniaNeural is available",
        checked_at: "2026-12-25T00:00:00Z",
      });
    });

    expect(screen.queryByText(/Sonia is available/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check Edge TTS health" }));
    expect(await screen.findByText(/hi-IN-SwaraNeural is available/)).toBeInTheDocument();
    expect(check).toHaveBeenCalledWith("hi");
  });

  it("checks the Sonia voice catalog only when requested", async () => {
    const check = vi.spyOn(api, "checkEdgeTtsHealth").mockResolvedValue({
      status: "ok",
      available: true,
      voice: "en-GB-SoniaNeural",
      message: "Edge TTS voice en-GB-SoniaNeural is available",
      checked_at: "2026-12-25T00:00:00Z",
    });
    render(<EdgeTtsStatusCheck />);

    expect(check).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Check Edge TTS health" }));

    expect(await screen.findByText(/Edge TTS voice en-GB-SoniaNeural is available/)).toBeInTheDocument();
    expect(check).toHaveBeenCalledTimes(1);
  });
});
