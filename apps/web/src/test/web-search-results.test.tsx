import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
  it("renders the retrieved source as a safe external link", () => {
    render(<WebSearchResults searches={[search]} searching={false} error={null} />);

    const link = screen.getByRole("link", { name: /Iron Man film cast/ });
    expect(link).toHaveAttribute("href", "https://example.com/iron-man-cast");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText("A retrieved source snippet.")).toBeInTheDocument();
  });

  it("explains provider failures without showing fabricated results", () => {
    render(<WebSearchResults searches={[]} searching={false} error="Provider unavailable" />);

    expect(screen.getByRole("alert")).toHaveTextContent("Provider unavailable");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
