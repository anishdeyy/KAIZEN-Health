"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

export type ThemeMode = "dark" | "light";

const THEME_CHANGE_EVENT = "desimacro-theme-change";

function subscribe(callback: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getSnapshot(): ThemeMode {
  return document.documentElement.getAttribute("data-theme") === "light"
    ? "light"
    : "dark";
}

function getServerSnapshot(): ThemeMode {
  return "dark";
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function ThemeToggle({ iconOnly = false }: { iconOnly?: boolean }) {
  const theme = useThemeMode();

  function toggleTheme() {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("desimacro-theme", next);
    } catch {
      // Ignore storage failures in restricted contexts
    }
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={
        theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
      }
      className={
        iconOnly
          ? "inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          : "inline-flex items-center gap-2 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
      }
    >
      {theme === "dark" ? (
        <>
          <Sun className="h-4 w-4 text-[var(--accent)]" />
          {!iconOnly && <span>Light Mode</span>}
        </>
      ) : (
        <>
          <Moon className="h-4 w-4 text-[var(--text-primary)]" />
          {!iconOnly && <span>Dark Mode</span>}
        </>
      )}
    </button>
  );
}
