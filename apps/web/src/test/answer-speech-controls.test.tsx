import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnswerSpeechControls } from "@/components/answer-speech-controls";
import { api } from "@/lib/api";

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:answer") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  if (originalCreateObjectURL) URL.createObjectURL = originalCreateObjectURL;
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (originalRevokeObjectURL) URL.revokeObjectURL = originalRevokeObjectURL;
  else Reflect.deleteProperty(URL, "revokeObjectURL");
  vi.restoreAllMocks();
});

describe("AnswerSpeechControls", () => {
  it("speaks the answer on demand and can stop playback", async () => {
    vi.spyOn(api, "synthesizeSpeech").mockResolvedValue(new Blob(["audio"], { type: "audio/mpeg" }));
    render(<AnswerSpeechControls text="A spoken answer. [1]" />);

    fireEvent.click(screen.getByRole("button", { name: "Speak answer" }));

    await waitFor(() => expect(api.synthesizeSpeech).toHaveBeenCalledWith("A spoken answer. [1]", expect.any(AbortSignal), "en"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop answer audio" })).toBeInTheDocument());
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Stop answer audio" }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Speak answer" })).toBeInTheDocument();
  });

  it("offers a separate Hindi playback choice", async () => {
    vi.spyOn(api, "synthesizeSpeech").mockResolvedValue(new Blob(["hindi"], { type: "audio/mpeg" }));
    render(<AnswerSpeechControls text="यह एक हिंदी उत्तर है." />);

    fireEvent.click(screen.getByRole("button", { name: "Speak answer in Hindi" }));

    await waitFor(() =>
      expect(api.synthesizeSpeech).toHaveBeenCalledWith("यह एक हिंदी उत्तर है.", expect.any(AbortSignal), "hi"),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop Hindi answer audio" })).toBeInTheDocument());
    expect(screen.getByLabelText("Generated answer audio")).toHaveAttribute("data-language", "hi");
  });

  it("aborts the previous language request when switching playback", async () => {
    const signals: AbortSignal[] = [];
    let resolveEnglish: ((blob: Blob) => void) | undefined;
    vi.spyOn(api, "synthesizeSpeech").mockImplementation((_text, signal, language) => {
      if (signal) signals.push(signal);
      if (language === "en") {
        return new Promise<Blob>((resolve) => {
          resolveEnglish = resolve;
        });
      }
      return Promise.resolve(new Blob(["hindi"], { type: "audio/mpeg" }));
    });
    render(<AnswerSpeechControls text="An answer" />);

    fireEvent.click(screen.getByRole("button", { name: "Speak answer" }));
    await waitFor(() => expect(api.synthesizeSpeech).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Speak answer in Hindi" }));

    expect(signals[0].aborted).toBe(true);
    await waitFor(() =>
      expect(api.synthesizeSpeech).toHaveBeenCalledWith("An answer", expect.any(AbortSignal), "hi"),
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop Hindi answer audio" })).toBeInTheDocument());

    await act(async () => {
      resolveEnglish?.(new Blob(["late english"], { type: "audio/mpeg" }));
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a speech service error without removing the answer controls", async () => {
    vi.spyOn(api, "synthesizeSpeech").mockRejectedValue(new Error("Edge TTS is unavailable"));
    render(<AnswerSpeechControls text="A spoken answer." />);

    fireEvent.click(screen.getByRole("button", { name: "Speak answer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Edge TTS is unavailable");
    expect(screen.getByRole("button", { name: "Speak answer" })).toBeInTheDocument();
  });
});
