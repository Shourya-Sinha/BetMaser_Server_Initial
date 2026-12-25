"use client";

import { create } from "zustand";

export type SectionId =
  | "search"
  | "history"
  | "settings"
  | "future";

interface UIState {
  sidebarCollapsed: boolean;
  mobileMenuOpen: boolean;
  researchPanelOpen: boolean;
  activeSection: string;
  activeConversationId: string | null;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setMobileMenuOpen: (open: boolean) => void;
  toggleResearchPanel: () => void;
  setActiveSection: (section: string) => void;
  setActiveConversationId: (id: string | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  sidebarCollapsed: false,
  mobileMenuOpen: false,
  researchPanelOpen: false,
  activeSection: "search",
  activeConversationId: null,
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),
  toggleResearchPanel: () =>
    set((state) => ({ researchPanelOpen: !state.researchPanelOpen })),
  setActiveSection: (activeSection) =>
    set({ activeSection, mobileMenuOpen: false }),
  setActiveConversationId: (activeConversationId) =>
    set({ activeConversationId }),
}));
