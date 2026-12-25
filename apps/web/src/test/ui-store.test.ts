import { beforeEach, describe, expect, it } from "vitest";
import { useUIStore } from "@/stores/ui-store";

const initialState = {
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  researchPanelOpen: false,
  activeSection: "search",
  activeConversationId: null,
};

describe("UI store", () => {
  beforeEach(() => {
    useUIStore.setState(initialState);
  });

  it("toggles the desktop sidebar", () => {
    useUIStore.getState().toggleSidebar();
    expect(useUIStore.getState().sidebarCollapsed).toBe(true);
    useUIStore.getState().toggleSidebar();
    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
  });

  it("closes the mobile menu when a section is selected", () => {
    useUIStore.setState({ mobileMenuOpen: true });
    useUIStore.getState().setActiveSection("history");
    expect(useUIStore.getState().activeSection).toBe("history");
    expect(useUIStore.getState().mobileMenuOpen).toBe(false);
  });

  it("tracks the active local conversation", () => {
    useUIStore.getState().setActiveConversationId("conversation-1");
    expect(useUIStore.getState().activeConversationId).toBe("conversation-1");
    useUIStore.getState().setActiveConversationId(null);
    expect(useUIStore.getState().activeConversationId).toBeNull();
  });
});
