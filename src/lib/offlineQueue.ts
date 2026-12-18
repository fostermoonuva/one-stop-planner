import { useEffect, useState } from "react";
import { savePlannerData, type PlannerDataPayload } from "./plannerStorage";

export type OfflineQueueAction = "insert" | "update" | "delete";

export interface OfflineQueueItem {
  id: string;
  table: string;
  action: OfflineQueueAction;
  payload: unknown;
  userId?: string;
  timestamp: number;
}

const OFFLINE_QUEUE_KEY = "osp_offline_queue";

export interface OfflineSyncState {
  pendingCount: number;
  isOnline: boolean;
  isSyncing: boolean;
  justSynced: boolean;
}

type Listener = (state: OfflineSyncState) => void;
const listeners = new Set<Listener>();

let isSyncingFlag = false;
let justSyncedFlag = false;
let retryTimer: number | null = null;
let retryAttempt = 0;

function readQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: OfflineQueueItem[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    /* quota */
  }
}

function getSnapshot(): OfflineSyncState {
  return {
    pendingCount: readQueue().length,
    isOnline: typeof navigator === "undefined" ? true : navigator.onLine,
    isSyncing: isSyncingFlag,
    justSynced: justSyncedFlag,
  };
}

function notify() {
  const snap = getSnapshot();
  listeners.forEach(fn => fn(snap));
}

export function enqueueOfflineOp(item: Omit<OfflineQueueItem, "id" | "timestamp">): void {
  const queue = readQueue();
  const nextItem: OfflineQueueItem = {
    ...item,
    id: `oq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
  };

  // Deduplicate repeated full-state planner_data snapshots (keep latest only)
  const filtered =
    item.table === "planner_data"
      ? queue.filter(q => !(q.table === "planner_data" && q.userId === item.userId))
      : queue;

  filtered.push(nextItem);
  writeQueue(filtered);
  notify();
}

export async function flushOfflineQueue(): Promise<void> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (isSyncingFlag) return;

  const initial = readQueue();
  if (initial.length === 0) return;

  isSyncingFlag = true;
  justSyncedFlag = false;
  notify();

  const remaining: OfflineQueueItem[] = [];
  let hadFailure = false;

  for (const op of initial) {
    try {
      if (op.table === "planner_data" && op.userId) {
        await savePlannerData(op.userId, op.payload as PlannerDataPayload);
      }
    } catch {
      hadFailure = true;
      remaining.push(op);
    }
  }

  writeQueue(remaining);
  isSyncingFlag = false;

  if (hadFailure && typeof navigator !== "undefined" && navigator.onLine) {
    retryAttempt = Math.min(5, retryAttempt + 1);
    const delayMs = Math.min(30000, 1500 * Math.pow(2, retryAttempt));
    if (retryTimer) window.clearTimeout(retryTimer);
    retryTimer = window.setTimeout(() => {
      flushOfflineQueue().catch(() => {});
    }, delayMs);
  } else if (!hadFailure) {
    retryAttempt = 0;
    justSyncedFlag = true;
    notify();
    window.setTimeout(() => {
      justSyncedFlag = false;
      notify();
    }, 2200);
    return;
  }

  notify();
}

export function useOfflineSyncStatus(): OfflineSyncState {
  const [state, setState] = useState<OfflineSyncState>(() => getSnapshot());

  useEffect(() => {
    const onState = (s: OfflineSyncState) => setState(s);
    listeners.add(onState);

    const handleOnline = () => {
      notify();
      flushOfflineQueue().catch(() => {});
    };
    const handleOffline = () => {
      notify();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Attempt flush on mount if online with queued items
    if (navigator.onLine && readQueue().length > 0) {
      flushOfflineQueue().catch(() => {});
    }

    return () => {
      listeners.delete(onState);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return state;
}
