import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HoverTooltip } from "@/components/hover-tooltip";

describe("HoverTooltip", () => {
  it("shows a description and availability status on hover", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1200 });
    render(
      <HoverTooltip title="AI Search" description="Searches the live web." status="Available now">
        <button type="button">AI Search</button>
      </HoverTooltip>,
    );

    fireEvent.mouseEnter(screen.getByRole("button").parentElement!);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Searches the live web.");
    expect(screen.getByRole("tooltip")).toHaveTextContent("Available now");
  });
});
