"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  History,
  Loader2,
  Plus,
  Search,
  Settings,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import type { AppSettings, Conversation, ConversationSummary, SearchProgressEvent, SpeechLanguage, WebSource } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/ui-store";
import { ConversationView } from "@/components/conversation-view";
import { HistoryView } from "@/components/history-view";
import { Sidebar } from "@/components/sidebar";
import { SettingsView } from "@/components/settings-view";
import { TopBar } from "@/components/top-bar";
import { ResearchPanel, FutureView } from "@/components/workspace-views";
import { SourceReader } from "@/components/source-reader";
import { Welcome } from "@/components/welcome";
import { useVoiceSearch } from "@/hooks/use-voice-search";

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "The request could not be completed.";
}

function StatusView({
  loading,
  error,
  onRetry,
  onBack,
}: {
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onBack?: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[55vh] w-full max-w-xl items-center justify-center px-4 py-12">
      <div className="w-full rounded-2xl border border-line bg-panel/60 p-8 text-center">
        {loading ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-accent" /> : <AlertCircle className="mx-auto h-6 w-6 text-red-500" />}
        <h1 className="mt-4 text-lg font-semibold text-ink">{loading ? "Loading your workspace…" : "The local API is unavailable"}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">{loading ? "Fetching the latest local data." : error ?? "Start the backend and try again."}</p>
        {!loading && onRetry && <button type="button" onClick={onRetry} className="mt-5 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white">Try again</button>}
        {onBack && <button type="button" onClick={onBack} className="mt-5 ml-2 rounded-xl border border-line px-4 py-2.5 text-sm text-ink">Back</button>}
      </div>
    </div>
  );
}

export function AppShell() {
  const queryClient = useQueryClient();
  const sidebarCollapsed = useUIStore((state) => state.sidebarCollapsed);
  const mobileMenuOpen = useUIStore((state) => state.mobileMenuOpen);
  const researchPanelOpen = useUIStore((state) => state.researchPanelOpen);
  const activeSection = useUIStore((state) => state.activeSection);
  const activeConversationId = useUIStore((state) => state.activeConversationId);
  const toggleSidebar = useUIStore((state) => state.toggleSidebar);
  const setSidebarCollapsed = useUIStore((state) => state.setSidebarCollapsed);
  const setMobileMenuOpen = useUIStore((state) => state.setMobileMenuOpen);
  const toggleResearchPanel = useUIStore((state) => state.toggleResearchPanel);
  const setActiveSection = useUIStore((state) => state.setActiveSection);
  const setActiveConversationId = useUIStore((state) => state.setActiveConversationId);

  const [query, setQuery] = useState("");
  const [searchLanguage, setSearchLanguage] = useState<SpeechLanguage>("en");
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<WebSource | null>(null);
  const [searchProgress, setSearchProgress] = useState<{
    conversationId: string;
    event: SearchProgressEvent;
  } | null>(null);
  const closeSourceReader = useCallback(() => setSelectedSource(null), []);

  const settingsQuery = useQuery({ queryKey: ["settings"], queryFn: api.getSettings });
  const conversationsQuery = useQuery({ queryKey: ["conversations"], queryFn: api.listConversations });
  const activeConversationQuery = useQuery({
    queryKey: ["conversation", activeConversationId],
    queryFn: () => api.getConversation(activeConversationId!),
    enabled: Boolean(activeConversationId) && activeSection === "search",
  });

  useEffect(() => {
    if (settingsQuery.data) setSidebarCollapsed(settingsQuery.data.sidebar_collapsed);
  }, [settingsQuery.data, setSidebarCollapsed]);

  useEffect(() => {
    const theme = settingsQuery.data?.theme ?? "dark";
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const dark = theme === "dark" || (theme === "system" && media.matches);
      document.documentElement.classList.toggle("dark", dark);
      document.documentElement.style.colorScheme = dark ? "dark" : "light";
    };
    applyTheme();
    if (theme === "system") {
      media.addEventListener("change", applyTheme);
      return () => media.removeEventListener("change", applyTheme);
    }
  }, [settingsQuery.data?.theme]);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setActiveSection("search");
        document.querySelector<HTMLInputElement>('input[aria-label="Research query"]')?.focus();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [setActiveSection]);

  const createConversationMutation = useMutation({
    mutationFn: async (title?: string) => {
      const created = await api.createConversation(title);
      if (!title) return created;
      const message = await api.addMessage(created.id, { role: "user", content: title });
      return { ...created, messages: [message], message_count: 1 };
    },
    onSuccess: (conversation) => {
      queryClient.setQueryData(["conversation", conversation.id], conversation);
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setActiveConversationId(conversation.id);
      setActiveSection("search");
      setQuery("");
      setActionError(null);
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const searchMutation = useMutation({
    mutationFn: ({ conversationId, query, language }: { conversationId: string; query: string; language: SpeechLanguage }) => {
      setSearchProgress({
        conversationId,
        event: { stage: "search_started", message: "Starting online search…" },
      });
      return api.searchWebStream(
        conversationId,
        query,
        (event) => {
          setSearchProgress({ conversationId, event });
          const search = event.search;
          if (search) {
            queryClient.setQueryData<Conversation>(["conversation", conversationId], (current) => {
              if (!current) return current;
              return {
                ...current,
                searches: [
                  ...current.searches.filter((item) => item.id !== search.id),
                  search,
                ],
              };
            });
          }
        },
        undefined,
        language,
      );
    },
    onSuccess: (_, { conversationId }) => {
      setSearchProgress(null);
      queryClient.invalidateQueries({ queryKey: ["conversation", conversationId] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setActionError(null);
    },
    onError: (error) => {
      setSearchProgress(null);
      setActionError(errorMessage(error));
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) =>
      api.addMessage(id, { role: "user", content }),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["conversation", id] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setActionError(null);
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const updateConversationMutation = useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: { title?: string; pinned?: boolean } }) =>
      api.updateConversation(id, changes),
    onSuccess: (conversation) => {
      queryClient.setQueryData(["conversation", conversation.id], conversation);
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      setActionError(null);
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const deleteConversationMutation = useMutation({
    mutationFn: (id: string) => api.deleteConversation(id),
    onSuccess: (_, id) => {
      queryClient.removeQueries({ queryKey: ["conversation", id] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      if (activeConversationId === id) setActiveConversationId(null);
      setActionError(null);
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: (settings: AppSettings) => api.updateSettings(settings),
    onSuccess: (settings) => {
      queryClient.setQueryData(["settings"], settings);
      queryClient.invalidateQueries({ queryKey: ["provider-status"] });
      setSidebarCollapsed(settings.sidebar_collapsed);
      setActionError(null);
    },
    onError: (error) => setActionError(errorMessage(error)),
  });

  function submitQuery(rawQuery: string) {
    if (createConversationMutation.isPending || searchMutation.isPending || addNoteMutation.isPending) return;
    const title = rawQuery.trim();
    const language = searchLanguage;
    if (!title) {
      setActionError("Enter a question or research topic first.");
      return;
    }
    if (activeSection === "search" && activeConversationId) {
      addNoteMutation.mutate(
        { id: activeConversationId, content: title },
        {
          onSuccess: () => {
            searchMutation.mutate({ conversationId: activeConversationId, query: title, language });
            setQuery("");
          },
        },
      );
      return;
    }
    createConversationMutation.mutate(title, {
      onSuccess: (conversation) => {
        searchMutation.mutate({ conversationId: conversation.id, query: title, language });
        setQuery("");
      },
    });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitQuery(query);
  }

  const voiceSearch = useVoiceSearch({
    onQueryChange: setQuery,
    onSearch: submitQuery,
    disabled: createConversationMutation.isPending || searchMutation.isPending || addNoteMutation.isPending,
    language: searchLanguage,
  });

  function handleNavigate(id: string) {
    setActionError(null);
    if (id === "search") {
      setActiveConversationId(null);
      setQuery("");
    }
    setActiveSection(id);
  }

  function handleNewSearch() {
    handleNavigate("search");
  }

  function handleOpenConversation(id: string) {
    setActiveConversationId(id);
    setActiveSection("search");
    setQuery("");
    setActionError(null);
  }

  function confirmDelete(conversation: ConversationSummary) {
    if (window.confirm(`Delete “${conversation.title}”? This cannot be undone.`)) {
      deleteConversationMutation.mutate(conversation.id);
    }
  }

  function togglePin(conversation: ConversationSummary) {
    updateConversationMutation.mutate({
      id: conversation.id,
      changes: { pinned: !conversation.pinned },
    });
  }

  const conversations = conversationsQuery.data ?? [];
  const activeConversation = activeConversationQuery.data;
  let content: React.ReactNode;

  if (activeSection === "settings") {
    if (settingsQuery.isLoading) {
      content = <StatusView loading />;
    } else if (settingsQuery.error || !settingsQuery.data) {
      content = <StatusView error={errorMessage(settingsQuery.error)} onRetry={() => settingsQuery.refetch()} />;
    } else {
      content = (
        <SettingsView
          settings={settingsQuery.data}
          onSave={(settings) => saveSettingsMutation.mutate(settings)}
          saving={saveSettingsMutation.isPending}
          error={actionError}
        />
      );
    }
  } else if (activeSection === "history") {
    if (conversationsQuery.isLoading) {
      content = <StatusView loading />;
    } else if (conversationsQuery.error) {
      content = <StatusView error={errorMessage(conversationsQuery.error)} onRetry={() => conversationsQuery.refetch()} />;
    } else {
      content = (
        <HistoryView
          conversations={conversations}
          onOpen={handleOpenConversation}
          onDelete={confirmDelete}
          onTogglePin={togglePin}
        />
      );
    }
  } else if (activeSection === "search") {
    if (activeConversationId) {
      if (activeConversationQuery.isLoading) {
        content = <StatusView loading />;
      } else if (activeConversationQuery.error || !activeConversation) {
        content = <StatusView error={errorMessage(activeConversationQuery.error)} onRetry={() => activeConversationQuery.refetch()} onBack={handleNewSearch} />;
      } else {
        content = (
          <ConversationView
            conversation={activeConversation}
            onBack={handleNewSearch}
            onDelete={() => confirmDelete(activeConversation)}
            onTogglePin={() => togglePin(activeConversation)}
            onAddNote={(content) => addNoteMutation.mutate({ id: activeConversation.id, content })}
            busy={addNoteMutation.isPending}
            searching={searchMutation.isPending && searchMutation.variables?.conversationId === activeConversation.id}
            searchError={searchMutation.isError && searchMutation.variables?.conversationId === activeConversation.id ? actionError : null}
            searchProgress={
              searchMutation.isPending &&
              searchMutation.variables?.conversationId === activeConversation.id &&
              searchProgress?.conversationId === activeConversation.id
                ? searchProgress.event
                : null
            }
            onOpenSource={setSelectedSource}
          />
        );
      }
    } else {
      content = (
        <Welcome
          query={query}
          onQueryChange={setQuery}
          onSubmit={handleSubmit}
          recent={conversations}
          onOpenConversation={handleOpenConversation}
          busy={createConversationMutation.isPending || searchMutation.isPending}
          error={actionError ?? (conversationsQuery.error ? errorMessage(conversationsQuery.error) : null)}
          voice={voiceSearch}
          language={searchLanguage}
          onLanguageChange={setSearchLanguage}
        />
      );
    }
  } else {
    content = <FutureView id={activeSection} />;
  }

  return (
    <div className="min-h-screen">
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onNewSearch={handleNewSearch}
        onToggle={toggleSidebar}
        onClose={() => setMobileMenuOpen(false)}
      />
      <div className={cn("min-h-screen transition-[padding] duration-300", sidebarCollapsed ? "lg:pl-[78px]" : "lg:pl-[268px]")}>
        <TopBar
          query={query}
          onQueryChange={setQuery}
          onSubmit={handleSubmit}
          onNewTab={() => createConversationMutation.mutate(undefined)}
          onOpenMenu={() => setMobileMenuOpen(true)}
          onToggleResearchPanel={toggleResearchPanel}
          researchPanelOpen={researchPanelOpen}
          busy={createConversationMutation.isPending || searchMutation.isPending || addNoteMutation.isPending}
          voice={voiceSearch}
          language={searchLanguage}
          onLanguageChange={setSearchLanguage}
        />
        {voiceSearch.error && (
          <div role="alert" className="mx-4 mt-3 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-500">{voiceSearch.error}</div>
        )}
        <div className="flex flex-col xl:flex-row">
          <main className="min-w-0 flex-1 pb-24 lg:pb-0">
            {actionError && activeSection !== "search" && activeSection !== "settings" && (
              <div role="alert" className="mx-4 mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-500">{actionError}</div>
            )}
            {content}
          </main>
          <ResearchPanel
            open={researchPanelOpen}
            onClose={toggleResearchPanel}
            title={activeConversation?.title}
            sources={activeConversation?.searches?.at(-1)?.sources ?? []}
            onOpenSource={setSelectedSource}
          />
        </div>
      </div>

      <nav className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-2xl border border-line bg-panel/95 px-2 py-2 shadow-card backdrop-blur-xl lg:hidden" aria-label="Mobile navigation">
        <button type="button" onClick={handleNewSearch} className={cn("flex flex-col items-center gap-1 rounded-xl px-4 py-2 text-[10px]", activeSection === "search" ? "bg-accent-soft text-accent" : "text-muted")}><Search className="h-4 w-4" />Search</button>
        <button type="button" onClick={() => handleNavigate("history")} className={cn("flex flex-col items-center gap-1 rounded-xl px-4 py-2 text-[10px]", activeSection === "history" ? "bg-accent-soft text-accent" : "text-muted")}><History className="h-4 w-4" />History</button>
        <button type="button" onClick={() => createConversationMutation.mutate(undefined)} disabled={createConversationMutation.isPending} className="flex flex-col items-center gap-1 rounded-xl bg-accent px-4 py-2 text-[10px] text-white disabled:opacity-50"><Plus className="h-4 w-4" />New</button>
        <button type="button" onClick={() => handleNavigate("settings")} className={cn("flex flex-col items-center gap-1 rounded-xl px-4 py-2 text-[10px]", activeSection === "settings" ? "bg-accent-soft text-accent" : "text-muted")}><Settings className="h-4 w-4" />Settings</button>
      </nav>
      <SourceReader source={selectedSource} onClose={closeSourceReader} />
    </div>
  );
}
