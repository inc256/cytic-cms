import { useEffect, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Download, LoaderCircle, Moon, Search, Sun } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-context";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import {
  searchWorkspace,
  searchWorkspacePages,
  type WorkspaceSearchResult,
} from "@/lib/workspace-search";
import { findCrumbs } from "./nav";

const THEME_STORAGE_KEY = "cytic-cms-theme";
const LEGACY_THEME_STORAGE_KEY = "wpa-theme";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export function Topbar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const crumbs = findCrumbs(path);
  const { state } = useAuth();
  const role = state.status === "signed-in" ? state.role : null;
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<WorkspaceSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeResultIndex, setActiveResultIndex] = useState(-1);
  const searchPageResults =
    role && searchQuery.trim().length >= 2 ? searchWorkspacePages(searchQuery, role) : [];
  const allSearchResults = [...searchPageResults, ...searchResults].slice(0, 20);

  useEffect(() => {
    const savedTheme =
      localStorage.getItem(THEME_STORAGE_KEY) ?? localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (savedTheme) {
      localStorage.setItem(THEME_STORAGE_KEY, savedTheme);
      localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
    }
    const initialTheme = savedTheme === "dark" ? "dark" : "light";
    setTheme(initialTheme);
    document.documentElement.classList.toggle("dark", initialTheme === "dark");

    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2 || !role) {
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError(null);
      return;
    }

    let active = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
    const timeout = window.setTimeout(() => {
      setSearchLoading(true);
      setSearchError(null);
      void searchWorkspace(query, role, controller.signal)
        .then((results) => {
          if (active) setSearchResults(results);
        })
        .catch((cause: unknown) => {
          if (active) {
            const message = controller.signal.aborted
              ? "Workspace search timed out. Check your connection and try again."
              : cause instanceof Error
                ? cause.message
                : String(cause);
            setSearchResults([]);
            setSearchError(message);
          }
        })
        .finally(() => {
          window.clearTimeout(timeoutId);
          if (active) setSearchLoading(false);
        });
    }, 250);

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeoutId);
      window.clearTimeout(timeout);
    };
  }, [role, searchQuery]);

  const toggleTheme = () => {
    const nextTheme = theme === "light" ? "dark" : "light";
    setTheme(nextTheme);
    document.documentElement.classList.toggle("dark", nextTheme === "dark");
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  };

  const installApp = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch (error) {
      toast.error(
        `Could not install CYTIC CMS: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setInstallPrompt(null);
    }
  };

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery("");
    setActiveResultIndex(-1);
    setSearchResults([]);
    setSearchError(null);
  };

  const openSearchResult = (result: WorkspaceSearchResult) => {
    closeSearch();
    void navigate({ to: result.href });
  };

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-sidebar-border bg-sidebar px-4 text-sidebar-foreground shadow-sm md:px-6">
      <SidebarTrigger className="-ml-1 text-white hover:bg-white/10 hover:text-white focus-visible:ring-white" />
      <Separator orientation="vertical" className="h-5 bg-white/25" />
      <nav
        aria-label="Breadcrumb"
        className="hidden min-w-0 items-center gap-1.5 text-sm text-white sm:flex"
      >
        {crumbs.map((c, i) => (
          <span key={c} className="flex items-center gap-1.5 truncate">
            {i > 0 && <span className="text-sidebar-foreground/55">/</span>}
            <span
              className={
                i === crumbs.length - 1
                  ? "font-medium text-sidebar-foreground"
                  : "text-sidebar-foreground/75"
              }
            >
              {c}
            </span>
          </span>
        ))}
      </nav>
      <Popover open={searchOpen} onOpenChange={setSearchOpen}>
        <PopoverAnchor asChild>
          <div className="relative min-w-0 flex-1 md:ml-auto md:w-72 md:flex-none">
            {searchLoading ? (
              <LoaderCircle className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 animate-spin text-sidebar-foreground/70" />
            ) : (
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-sidebar-foreground/70" />
            )}
            <Input
              role="combobox"
              aria-label="Search the workspace"
              aria-autocomplete="list"
              aria-haspopup="listbox"
              aria-expanded={searchOpen}
              aria-controls="workspace-search-results"
              aria-activedescendant={
                activeResultIndex >= 0 ? `workspace-search-result-${activeResultIndex}` : undefined
              }
              placeholder="Search pages, clients, receipts…"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setSearchOpen(true);
                setActiveResultIndex(-1);
                setSearchResults([]);
                setSearchError(null);
                setSearchLoading(event.target.value.trim().length >= 2);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setSearchOpen(false);
                } else if (event.key === "ArrowDown" && allSearchResults.length > 0) {
                  event.preventDefault();
                  setActiveResultIndex((current) => (current + 1) % allSearchResults.length);
                } else if (event.key === "ArrowUp" && allSearchResults.length > 0) {
                  event.preventDefault();
                  setActiveResultIndex((current) =>
                    current <= 0 ? allSearchResults.length - 1 : current - 1,
                  );
                } else if (event.key === "Enter" && allSearchResults.length > 0) {
                  event.preventDefault();
                  const index = activeResultIndex < 0 ? 0 : activeResultIndex;
                  const result = allSearchResults[index];
                  if (result) openSearchResult(result);
                }
              }}
              className="h-9 w-full border-sidebar-border bg-white/10 pl-8 text-sidebar-foreground placeholder:text-sidebar-foreground/65 focus-visible:ring-sidebar-ring"
            />
          </div>
        </PopoverAnchor>
        <PopoverContent
          id="workspace-search-results"
          align="end"
          sideOffset={8}
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="max-h-[min(70vh,28rem)] w-[min(26rem,calc(100vw-1rem))] overflow-y-auto p-1"
        >
          {searchQuery.trim().length < 2 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">
              Type at least two characters to search pages and records.
            </p>
          ) : searchLoading && allSearchResults.length === 0 ? (
            <p className="px-3 py-4 text-sm text-muted-foreground" role="status">
              Searching the workspace…
            </p>
          ) : allSearchResults.length === 0 && !searchError ? (
            <p className="px-3 py-4 text-sm text-muted-foreground">No matching pages or records.</p>
          ) : (
            <div>
              {searchError && (
                <p className="px-3 py-2 text-sm text-destructive" role="alert">
                  {searchError}
                </p>
              )}
              {searchLoading && allSearchResults.length > 0 && (
                <p className="px-3 py-2 text-xs text-muted-foreground" role="status">
                  Searching records…
                </p>
              )}
              <ul className="grid gap-0.5" id="workspace-search-options" role="listbox">
                {allSearchResults.map((result, index) => (
                  <li
                    key={result.id}
                    id={`workspace-search-result-${index}`}
                    role="option"
                    aria-selected={index === activeResultIndex}
                    onMouseMove={() => setActiveResultIndex(index)}
                    onClick={() => openSearchResult(result)}
                    className={`flex cursor-pointer items-start gap-3 rounded-md px-3 py-2.5 outline-none transition-colors ${
                      index === activeResultIndex
                        ? "bg-accent"
                        : "hover:bg-accent focus-visible:bg-accent"
                    }`}
                  >
                    <span className="mt-0.5 min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {result.title}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {result.description}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-primary-subtle px-2 py-0.5 text-[10px] font-medium text-primary">
                      {result.type}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </PopoverContent>
      </Popover>
      <div className="ml-auto flex items-center gap-1 md:ml-0">
        {installPrompt && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void installApp()}
            className="border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
          >
            <Download className="size-4" />
            <span className="hidden sm:inline">Install CYTIC CMS</span>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
          onClick={toggleTheme}
          className="text-white hover:bg-white/10 hover:text-white focus-visible:ring-white"
        >
          {theme === "light" ? <Moon className="size-4" /> : <Sun className="size-4" />}
        </Button>
      </div>
    </header>
  );
}
