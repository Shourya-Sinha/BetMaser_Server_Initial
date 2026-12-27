import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVoiceSearch } from "@/hooks/use-voice-search";

interface MockResult {
  0: { transcript: string };
  length: number;
  isFinal: boolean;
}

interface MockEvent {
  resultIndex: number;
  results: { 0: MockResult; length: number };
}

class MockRecognition {
  static instances: MockRecognition[] = [];
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onresult: ((event: MockEvent) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;

  constructor() {
    MockRecognition.instances.push(this);
  }

  start() {
    this.onstart?.();
  }

  stop() {
    this.onend?.();
  }

  abort() {}

  emit(transcript: string, isFinal: boolean) {
    const result: MockResult = { 0: { transcript }, length: 1, isFinal };
    this.onresult?.({ resultIndex: 0, results: { 0: result, length: 1 } });
  }
}

afterEach(() => {
  MockRecognition.instances = [];
  Reflect.deleteProperty(window, "SpeechRecognition");
  Reflect.deleteProperty(window, "webkitSpeechRecognition");
});

describe("useVoiceSearch", () => {
  it("updates interim text and submits the final transcript directly", async () => {
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: MockRecognition });
    const onQueryChange = vi.fn();
    const onSearch = vi.fn();
    const { result } = renderHook(() => useVoiceSearch({ onQueryChange, onSearch }));

    await waitFor(() => expect(result.current.supported).toBe(true));
    act(() => result.current.toggle());
    const recognition = MockRecognition.instances[0];
    expect(recognition.interimResults).toBe(true);
    expect(recognition.lang).toBe("en-IN");
    expect(result.current.listening).toBe(true);

    act(() => recognition.emit("what is", false));
    expect(onQueryChange).toHaveBeenLastCalledWith("what is");
    expect(onSearch).not.toHaveBeenCalled();

    act(() => recognition.emit("retrieval augmented generation", true));
    expect(onQueryChange).toHaveBeenLastCalledWith("retrieval augmented generation");
    expect(onSearch).toHaveBeenCalledWith("retrieval augmented generation");
    expect(result.current.listening).toBe(false);
  });

  it("uses Hindi recognition and stops when the language changes", async () => {
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: MockRecognition });
    const { result, rerender } = renderHook(
      ({ language }: { language: "en" | "hi" }) =>
        useVoiceSearch({ onQueryChange: vi.fn(), onSearch: vi.fn(), language }),
      { initialProps: { language: "hi" as "en" | "hi" } },
    );

    await waitFor(() => expect(result.current.supported).toBe(true));
    act(() => result.current.toggle());
    expect(MockRecognition.instances[0].lang).toBe("hi-IN");

    rerender({ language: "en" });
    expect(result.current.listening).toBe(false);
    act(() => result.current.toggle());
    expect(MockRecognition.instances).toHaveLength(2);
    expect(MockRecognition.instances[1].lang).toBe("en-IN");
  });

  it("explains microphone permission failures", async () => {
    Object.defineProperty(window, "SpeechRecognition", { configurable: true, value: MockRecognition });
    const { result } = renderHook(() => useVoiceSearch({ onQueryChange: vi.fn(), onSearch: vi.fn() }));

    await waitFor(() => expect(result.current.supported).toBe(true));
    act(() => result.current.toggle());
    const recognition = MockRecognition.instances[0];
    act(() => recognition.onerror?.({ error: "not-allowed" }));

    expect(result.current.error).toMatch(/Microphone permission was denied/);
    expect(result.current.listening).toBe(false);

    act(() => result.current.toggle());
    expect(MockRecognition.instances).toHaveLength(2);
  });
});
