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
import { HoverTooltip } from "@/components/hover-tooltip";

interface NavItem {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  phase?: string;
  available?: boolean;
  target?: string;
}

const workspaceItems: NavItem[] = [
  { id: "search", label: "New Search", description: "Start a research workspace and run a live web search.", icon: Search, available: true },
  { id: "future:ai-search", label: "AI Search", description: "Retrieve web evidence and generate a cited answer when a model provider is configured.", icon: Sparkles, phase: "Live", available: true, target: "search" },
  { id: "future:deep-research", label: "Deep Research", description: "Plan bounded multi-step research with progress and source verification.", icon: Brain, phase: "Phase 6" },
  { id: "future:discover", label: "Discover", description: "Browse a discovery feed populated only from real retrieved content.", icon: Compass, phase: "Phase 5" },
  { id: "future:images", label: "Images", description: "Search images and open their original source pages.", icon: Image, phase: "Phase 7" },
  { id: "future:videos", label: "Videos", description: "Search videos while preserving original source links.", icon: Video, phase: "Phase 7" },
  { id: "future:academic", label: "Academic Search", description: "Find academic publications and references.", icon: GraduationCap, phase: "Phase 7" },
];

const libraryItems: NavItem[] = [
  { id: "future:files", label: "Files & Documents", description: "Upload and analyze private PDF, DOCX, TXT, Markdown, CSV, XLSX, and JSON files.", icon: Folder, phase: "Phase 7" },
  { id: "history", label: "Search History", description: "Reopen, filter, pin, or delete saved research workspaces.", icon: History, available: true },
  { id: "future:saved", label: "Saved Research", description: "Save answers, bookmarks, and exportable research.", icon: Bookmark, phase: "Phase 13" },
  { id: "future:collections", label: "Collections", description: "Organize related research into collections.", icon: Layers, phase: "Phase 13" },
];

function itemStatus(item: NavItem) {
  if (item.available) return "Available now";
  return item.phase ? `${item.phase} · Not connected` : "Not connected";
}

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
  const destination = item.target ?? item.id;
  return (
    <HoverTooltip title={item.label} description={item.description} status={itemStatus(item)}>
      <button
        type="button"
        title={`${item.label}: ${item.description}`}
        aria-current={active ? "page" : undefined}
        onClick={() => onNavigate(destination)}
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
    </HoverTooltip>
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

        <HoverTooltip title="New Search" description="Start a fresh research workspace and search the live web." status="Available now">
          <button
            type="button"
            onClick={onNewSearch}
            title="New Search: start a fresh research workspace and search the live web."
            className={cn(
              "mt-7 flex items-center gap-3 rounded-xl bg-accent px-3 py-3 text-sm font-semibold text-white shadow-glow transition hover:brightness-110",
              collapsed && "lg:justify-center lg:px-0",
            )}
          >
            <Plus className="h-5 w-5 shrink-0" />
            {!collapsed && <span className="flex-1 text-left">New Search</span>}
            {!collapsed && <kbd className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-normal">⌘ K</kbd>}
          </button>
        </HoverTooltip>

        <nav className="scrollbar-thin mt-6 flex-1 space-y-6 overflow-y-auto pr-1">
          <div>
            {!collapsed && <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Workspace</div>}
            <div className="space-y-1">
              {workspaceItems.map((item) => (
                <NavButton key={item.id} item={item} active={activeSection === (item.target ?? item.id)} collapsed={collapsed} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
          <div>
            {!collapsed && <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Library</div>}
            <div className="space-y-1">
              {libraryItems.map((item) => (
                <NavButton key={item.id} item={item} active={activeSection === (item.target ?? item.id)} collapsed={collapsed} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        </nav>

        <div className="mt-4 space-y-1 border-t border-line pt-3">
          <NavButton
            item={{ id: "settings", label: "Settings", description: "Manage appearance, privacy, search, and model preferences.", icon: Settings, available: true }}
            active={activeSection === "settings"}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <div className="hidden lg:block">
            <HoverTooltip title={collapsed ? "Expand sidebar" : "Collapse sidebar"} description="Show or hide sidebar labels while keeping every destination accessible." status="Available now">
              <button
                type="button"
                onClick={onToggle}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted transition hover:bg-accent-soft/50 hover:text-ink",
                  collapsed && "justify-center px-0",
                )}
              >
                {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
                {!collapsed && <span>Collapse sidebar</span>}
              </button>
            </HoverTooltip>
          </div>
        </div>
      </aside>
    </>
  );
}
