import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

    await waitFor(() => expect(api.synthesizeSpeech).toHaveBeenCalledWith("A spoken answer. [1]", expect.any(AbortSignal)));
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop answer audio" })).toBeInTheDocument());
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Stop answer audio" }));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Speak answer" })).toBeInTheDocument();
  });

  it("shows a speech service error without removing the answer controls", async () => {
    vi.spyOn(api, "synthesizeSpeech").mockRejectedValue(new Error("Edge TTS is unavailable"));
    render(<AnswerSpeechControls text="A spoken answer." />);

    fireEvent.click(screen.getByRole("button", { name: "Speak answer" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Edge TTS is unavailable");
    expect(screen.getByRole("button", { name: "Speak answer" })).toBeInTheDocument();
  });
});
