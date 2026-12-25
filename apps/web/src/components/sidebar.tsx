"use client";

import {
  Bookmark,
  Brain,
  ChevronRight,
  Compass,
  Folder,
  GraduationCap,
  History,
  Image,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sparkles,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  phase?: string;
}

const workspaceItems: NavItem[] = [
  { id: "search", label: "New Search", icon: Search },
  { id: "future:ai-search", label: "AI Search", icon: Sparkles, phase: "Phases 3 & 5" },
  { id: "future:deep-research", label: "Deep Research", icon: Brain, phase: "Phase 6" },
  { id: "future:discover", label: "Discover", icon: Compass, phase: "Phase 5" },
  { id: "future:images", label: "Images", icon: Image, phase: "Phase 7" },
  { id: "future:videos", label: "Videos", icon: Video, phase: "Phase 7" },
  { id: "future:academic", label: "Academic Search", icon: GraduationCap, phase: "Phase 7" },
];

const libraryItems: NavItem[] = [
  { id: "future:files", label: "Files & Documents", icon: Folder, phase: "Phase 7" },
  { id: "history", label: "Search History", icon: History },
  { id: "future:saved", label: "Saved Research", icon: Bookmark, phase: "Phase 13" },
  { id: "future:collections", label: "Collections", icon: Layers, phase: "Phase 13" },
];

function NavButton({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onNavigate: (id: string) => void;
}) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      title={collapsed ? `${item.label}${item.phase ? ` · ${item.phase}` : ""}` : undefined}
      aria-current={active ? "page" : undefined}
      onClick={() => onNavigate(item.id)}
      className={cn(
        "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
        active
          ? "bg-accent-soft font-medium text-accent"
          : "text-muted hover:bg-accent-soft/50 hover:text-ink",
        collapsed && "justify-center px-0",
      )}
    >
      <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
      {!collapsed && (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.phase ? (
            <span className="rounded-md border border-line px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-muted">
              {item.phase.replace("Phase", "P")}
            </span>
          ) : (
            <ChevronRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-60" />
          )}
        </>
      )}
    </button>
  );
}

export function Sidebar({
  collapsed,
  mobileOpen,
  activeSection,
  onNavigate,
  onNewSearch,
  onToggle,
  onClose,
}: {
  collapsed: boolean;
  mobileOpen: boolean;
  activeSection: string;
  onNavigate: (id: string) => void;
  onNewSearch: () => void;
  onToggle: () => void;
  onClose: () => void;
}) {
  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col border-r border-line bg-panel/95 px-3 py-4 backdrop-blur-xl transition-[width,transform] duration-300 lg:translate-x-0",
          collapsed ? "lg:w-[78px]" : "lg:w-[268px]",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className={cn("flex items-center gap-3 px-2", collapsed && "lg:justify-center lg:px-0")}>
          <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-400 shadow-glow">
            <Sparkles className="h-5 w-5 text-white" strokeWidth={1.8} />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="font-display text-lg font-bold tracking-tight text-ink">NOVA AI</div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-muted">Search beyond limits</div>
            </div>
          )}
          <button
            type="button"
            aria-label="Close navigation"
            onClick={onClose}
            className="rounded-lg p-2 text-muted hover:bg-accent-soft hover:text-ink lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onNewSearch}
          className={cn(
            "mt-7 flex items-center gap-3 rounded-xl bg-accent px-3 py-3 text-sm font-semibold text-white shadow-glow transition hover:brightness-110",
            collapsed && "lg:justify-center lg:px-0",
          )}
          title={collapsed ? "New Search" : undefined}
        >
          <Plus className="h-5 w-5 shrink-0" />
          {!collapsed && <span className="flex-1 text-left">New Search</span>}
          {!collapsed && <kbd className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-normal">⌘ K</kbd>}
        </button>

        <nav className="scrollbar-thin mt-6 flex-1 space-y-6 overflow-y-auto pr-1">
          <div>
            {!collapsed && <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Workspace</div>}
            <div className="space-y-1">
              {workspaceItems.map((item) => (
                <NavButton
                  key={item.id}
                  item={item}
                  active={activeSection === item.id}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
          <div>
            {!collapsed && <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Library</div>}
            <div className="space-y-1">
              {libraryItems.map((item) => (
                <NavButton
                  key={item.id}
                  item={item}
                  active={activeSection === item.id}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
        </nav>

        <div className="mt-4 space-y-1 border-t border-line pt-3">
          <NavButton
            item={{ id: "settings", label: "Settings", icon: Settings }}
            active={activeSection === "settings"}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "hidden w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted transition hover:bg-accent-soft/50 hover:text-ink lg:flex",
              collapsed && "justify-center px-0",
            )}
          >
            {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
