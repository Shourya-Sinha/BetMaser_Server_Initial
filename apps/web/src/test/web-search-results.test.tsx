import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WebSearchResults } from "@/components/web-search-results";
import type { WebSearch } from "@/lib/types";

const search: WebSearch = {
  id: 1,
  query: "who acts in Iron Man",
  provider: "searxng",
  created_at: "2026-12-25T00:00:00Z",
  sources: [
    {
      id: 1,
      url: "https://example.com/iron-man-cast",
      title: "Iron Man film cast",
      domain: "example.com",
      snippet: "A retrieved source snippet.",
      engine: "test-engine",
      score: 0.9,
      retrieved_at: "2026-12-25T00:00:00Z",
    },
  ],
};

describe("WebSearchResults", () => {
  it("opens a retrieved source in the app instead of a new browser tab", () => {
    const onOpenSource = vi.fn();
    render(<WebSearchResults searches={[search]} searching={false} error={null} onOpenSource={onOpenSource} />);

    const resultButton = screen.getByRole("button", { name: /Iron Man film cast/ });
    expect(resultButton).not.toHaveAttribute("target", "_blank");
    expect(screen.getByText("A retrieved source snippet.")).toBeInTheDocument();

    fireEvent.click(resultButton);
    expect(onOpenSource).toHaveBeenCalledWith(search.sources[0]);
  });

  it("opens answer citations in the app reader", () => {
    const onOpenSource = vi.fn();
    render(
      <WebSearchResults
        searches={[
          {
            ...search,
            answer: {
              content: "The lead actor is identified in the retrieved cast source. [1]",
              provider: "ollama",
              model: "test-model",
              input_tokens: 10,
              output_tokens: 8,
              created_at: "2026-12-25T00:00:00Z",
            },
          },
        ]}
        searching={false}
        error={null}
        onOpenSource={onOpenSource}
      />,
    );

    const citation = screen.getByRole("button", { name: /Read source 1 in NOVA AI/ });
    fireEvent.click(citation);
    expect(onOpenSource).toHaveBeenCalledWith(search.sources[0]);
    expect(screen.getByText(/The lead actor is identified/)).toBeInTheDocument();
  });

  it("shows backend progress stages while search is running", () => {
    render(
      <WebSearchResults
        searches={[search]}
        searching={true}
        error={null}
        progress={{ stage: "ai_started", message: "AI summarization started…" }}
        onOpenSource={vi.fn()}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("AI summarization started…");
    expect(screen.getByText("Online search")).toBeInTheDocument();
    expect(screen.getByText("Preparing citations")).toBeInTheDocument();
    expect(screen.getByText("AI summarization")).toBeInTheDocument();
  });

  it("explains provider failures without showing fabricated results", () => {
    render(<WebSearchResults searches={[]} searching={false} error="Provider unavailable" onOpenSource={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Provider unavailable");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
