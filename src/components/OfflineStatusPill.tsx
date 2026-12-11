"use client";

import { useSyncExternalStore } from "react";
import { RefreshCw, WifiOff } from "lucide-react";

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  return navigator.onLine;
}

function getOnlineServerSnapshot(): boolean {
  return true;
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getOnlineServerSnapshot
  );
}

interface OfflineStatusPillProps {
  pendingCount?: number;
  syncing?: boolean;
}

export function OfflineStatusPill({
  pendingCount = 0,
  syncing = false,
}: OfflineStatusPillProps) {
  const isOnline = useOnlineStatus();

  if (isOnline && !syncing && pendingCount === 0) {
    return null;
  }

  if (!isOnline) {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--coral)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-semibold text-[var(--coral)]"
      >
        <WifiOff className="h-3 w-3" />
        <span>
          Offline{pendingCount > 0 ? ` · ${pendingCount} queued` : ""}
        </span>
      </span>
    );
  }

  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-card)] bg-[var(--bg-card)] px-3 py-1 text-[11px] font-semibold text-[var(--accent)]"
    >
      <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
      <span>{syncing ? "Syncing..." : `${pendingCount} queued`}</span>
    </span>
  );
}
