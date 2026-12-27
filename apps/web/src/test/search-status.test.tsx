import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SearchStatusCheck } from "@/components/search-status";
import { api } from "@/lib/api";
import type { SearchStatus } from "@/lib/types";

const connected: SearchStatus = {
  provider: "searxng",
  status: "connected",
  enabled: true,
  message: "SearXNG is working and returned valid search JSON (1 result).",
  checked_at: "2026-12-24T12:00:00Z",
  result_count: 1,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SearchStatusCheck", () => {
  it("checks SearXNG only when the user presses the button", async () => {
    const checkSearchStatus = vi.spyOn(api, "checkSearchStatus").mockResolvedValue(connected);
    render(<SearchStatusCheck />);

    expect(screen.getByText("Not checked yet. Use the button to test SearXNG.")).toBeInTheDocument();
    expect(checkSearchStatus).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Check SearXNG status" }));

    expect(await screen.findByText(connected.message)).toBeInTheDocument();
    expect(checkSearchStatus).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-search-status]")).toHaveAttribute("data-search-status", "connected");
  });

  it("shows empty-result and unavailable states distinctly", async () => {
    const checkSearchStatus = vi.spyOn(api, "checkSearchStatus")
      .mockResolvedValueOnce({
        ...connected,
        status: "no_results",
        message: "SearXNG returned valid JSON, but no results.",
        result_count: 0,
      })
      .mockResolvedValueOnce({
        ...connected,
        status: "unavailable",
        message: "Could not reach SearXNG from the backend.",
        result_count: null,
      });
    render(<SearchStatusCheck />);
    const button = screen.getByRole("button", { name: "Check SearXNG status" });

    fireEvent.click(button);
    expect(await screen.findByText("SearXNG returned valid JSON, but no results.")).toBeInTheDocument();
    expect(document.querySelector("[data-search-status]")).toHaveAttribute("data-search-status", "no_results");

    fireEvent.click(button);
    expect(await screen.findByText("Could not reach SearXNG from the backend.")).toBeInTheDocument();
    expect(document.querySelector("[data-search-status]")).toHaveAttribute("data-search-status", "unavailable");
    expect(checkSearchStatus).toHaveBeenCalledTimes(2);
  });

  it("shows a safe retryable error when the backend check fails", async () => {
    vi.spyOn(api, "checkSearchStatus").mockRejectedValue(new Error("Status endpoint unavailable"));
    render(<SearchStatusCheck />);

    fireEvent.click(screen.getByRole("button", { name: "Check SearXNG status" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Status endpoint unavailable");
    expect(screen.getByRole("button", { name: "Check SearXNG status" })).toBeEnabled();
  });
});
