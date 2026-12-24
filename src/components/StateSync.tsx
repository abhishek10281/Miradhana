"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useSettings } from "@/lib/store";
import { SYNC_KEYS, type SyncKey } from "@/lib/syncKeys";
import { isOutsideApp } from "@/lib/landing";
import { useMe } from "@/lib/me";
import { usePortfolioStore } from "@/lib/portfolio";

const LAST_USER = "miradhana-user";

type Status = "off" | "loading" | "synced" | "saving" | "error";
const listeners = new Set<(status: Status) => void>();
let current: Status = "loading";
const setStatus = (status: Status) => {
  current = status;
  listeners.forEach((listener) => listener(status));
};

/** Read the sync status anywhere (e.g. a small "Saved" indicator). */
export function useSyncStatus() {
  const [status, set] = useState<Status>(current);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  return status;
}

const pick = (state: Record<string, unknown>) => Object.fromEntries(SYNC_KEYS.map((key) => [key, state[key]])) as Record<SyncKey, unknown>;

/**
 * Keeps planner settings, simulator dials and preferences in the database.
 * On load: values saved on the server win (so laptop and iPhone agree); keys the
 * server doesn't have yet are uploaded from this device. After that, every
 * change is saved a second after you stop editing. Without a database it does
 * nothing and the app keeps using this browser's storage.
 */
export function StateSync() {
  const path = usePathname();
  return isOutsideApp(path) ? null : <Syncer />;
}

function Syncer() {
  const ready = useRef(false);
  const last = useRef<Record<string, string>>({});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsub: (() => void) | undefined;
    let cancelled = false;

    const push = async (changed: Partial<Record<SyncKey, unknown>>) => {
      if (!Object.keys(changed).length) return;
      setStatus("saving");
      try {
        const response = await fetch("/api/state", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(changed) });
        setStatus(response.ok ? "synced" : "error");
      } catch {
        setStatus("error");
      }
    };

    const start = async () => {
      // wait for the persisted local state to load first
      if (!useSettings.persist.hasHydrated()) await new Promise<void>((resolve) => useSettings.persist.onFinishHydration(() => resolve()));

      // Who is signed in? If this browser last held someone else's data, wipe it
      // before anything is uploaded, so one person's settings never land in another's account.
      const me = await useMe.getState().load();
      if (cancelled) return;
      if (me) {
        let previousJson: string | null = null;
        try {
          previousJson = localStorage.getItem(LAST_USER);
        } catch {}
        if (previousJson !== me.email) {
          if (previousJson) {
            useSettings.setState(useSettings.getInitialState(), true);
            usePortfolioStore.getState().reset();
            usePortfolioStore.getState().load();
          }
          try {
            localStorage.setItem(LAST_USER, me.email);
          } catch {}
        }
      }
      // Nowhere to save yet: their own database comes first, and connecting it reloads the page.
      if (me?.needsDatabase) return setStatus("off");
      let result: { configured: boolean; state?: Record<string, { value: unknown }> };
      try {
        const response = await fetch("/api/state", { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        result = await response.json();
      } catch {
        if (!cancelled) setStatus("error");
        return;
      }
      if (cancelled) return;
      if (!result.configured) return setStatus("off");

      const server = result.state ?? {};
      const patch: Record<string, unknown> = {};
      for (const key of SYNC_KEYS) if (server[key] !== undefined) patch[key] = server[key].value;
      if (Object.keys(patch).length) useSettings.setState(patch as never);

      // The demo is read-only: changes stay in this browser and go when someone signs in.
      if (me?.access === "demo") return setStatus("off");

      const local = pick(useSettings.getState() as unknown as Record<string, unknown>);
      const missing = Object.fromEntries(SYNC_KEYS.filter((key) => server[key] === undefined).map((key) => [key, local[key]]));
      for (const syncKey of SYNC_KEYS) last.current[syncKey] = JSON.stringify(local[syncKey]);
      ready.current = true;
      if (Object.keys(missing).length) await push(missing);
      else setStatus("synced");

      unsub = useSettings.subscribe((state) => {
        if (!ready.current) return;
        const now = pick(state as unknown as Record<string, unknown>);
        const changed: Record<string, unknown> = {};
        for (const key of SYNC_KEYS) {
          const serialized = JSON.stringify(now[key]);
          if (serialized !== last.current[key]) {
            changed[key] = now[key];
            last.current[key] = serialized;
          }
        }
        if (!Object.keys(changed).length) return;
        clearTimeout(timer);
        const batch = { ...(pending ?? {}), ...changed };
        pending = batch;
        timer = setTimeout(() => {
          const batchToSend = pending;
          pending = undefined;
          if (batchToSend) push(batchToSend);
        }, 1000);
      });
    };
    let pending: Record<string, unknown> | undefined;
    start();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsub?.();
    };
  }, []);

  return null;
}
