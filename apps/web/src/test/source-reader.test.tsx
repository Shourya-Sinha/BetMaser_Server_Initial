import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SourceReader } from "@/components/source-reader";
import { api } from "@/lib/api";
import type { WebSource } from "@/lib/types";

const source: WebSource = {
  id: 7,
  url: "https://example.com/article",
  title: "Example article",
  domain: "example.com",
  snippet: "A retrieved excerpt.",
  engine: null,
  score: null,
  retrieved_at: "2026-12-25T00:00:00Z",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SourceReader", () => {
  it("loads and displays readable source text inside the app", async () => {
    const getSourceContent = vi.spyOn(api, "getSourceContent").mockResolvedValue({
      id: source.id,
      url: source.url,
      title: source.title,
      domain: source.domain,
      content: "Readable source text.",
      truncated: false,
    });
    const onClose = vi.fn();
    render(<SourceReader source={source} onClose={onClose} />);

    expect(await screen.findByText("Readable source text.")).toBeInTheDocument();
    expect(getSourceContent).toHaveBeenCalledWith(source.id);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close reader" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows a safe error when a site blocks automated reading", async () => {
    vi.spyOn(api, "getSourceContent").mockRejectedValue(new Error("The source blocked automated reading."));
    render(<SourceReader source={source} onClose={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("The source blocked automated reading.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
