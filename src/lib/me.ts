"use client";

import { create } from "zustand";
import type { ModuleKey } from "./modules";
import type { DataSourceKey } from "./dataSources";

/** The signed-in person as `/api/me` returns it: profile, what this install has plugged in, and Kite connection state. */
export interface Me {
  email: string;
  name: string | null;
  owner: boolean;
  /** modules on for this install (`MIRADHANA_MODULES`) */
  modules: ModuleKey[];
  /** data sources on for this install (`MIRADHANA_DATA_SOURCES`) */
  dataSources: DataSourceKey[];
  /** google: Google sign-in; open: one local user, no sign-in; demo: a visitor of /demo, read-only */
  access: "google" | "open" | "demo";
  /** supabase, your own Postgres by connection string, or the built-in database kept in a folder (local) or in memory */
  storage: "supabase" | "own" | "local" | "memory";
  /** this person keeps their data in a database of their own (invited people, unless the install shares one) */
  ownDatabase: boolean;
  /** they haven't connected it yet, so nothing can be shown or saved */
  needsDatabase: boolean;
  setup: { database: boolean; encryption: boolean };
  kite: {
    hasKeys: boolean;
    apiKey: string | null;
    connected: boolean;
    kiteUserId: string | null;
    kiteUserName: string | null;
    expiresAt: string | null;
    lastSyncAt: string | null;
    redirectUrl: string;
  };
  /** Kite quick connect through Kite MCP (no API keys) */
  kiteMcp: {
    used: boolean;
    connected: boolean;
    kiteUserId: string | null;
    kiteUserName: string | null;
    expiresAt: string | null;
    lastSyncAt: string | null;
  };
}

interface MeState {
  me: Me | null;
  load: () => Promise<Me | null>;
}

/** Client store for the signed-in person (`/api/me`), loaded once and shared. */
export const useMe = create<MeState>((set) => ({
  me: null,
  load: async () => {
    try {
      const response = await fetch("/api/me", { cache: "no-store" });
      if (!response.ok) return null;
      const me = (await response.json()) as Me;
      set({ me });
      return me;
    } catch {
      return null;
    }
  },
}));

/** First name for greetings, falling back to the part of the email before @. */
export const firstName = (me: Me | null) => me?.name?.split(" ")[0] ?? me?.email.split("@")[0] ?? "";

/** Where "Log in with Kite" goes: the user's own Kite app if they saved one (and that source is on), otherwise quick connect. */
export function kiteLoginHref(me: Me | null, next: string) {
  const ownApp = me?.kite.hasKeys && me.dataSources.includes("kite");
  const base = ownApp || !me?.dataSources.includes("kite-mcp") ? "/api/kite/login" : "/api/kite-mcp/login";
  return `${base}?next=${encodeURIComponent(next)}`;
}

/** Connected to Kite by either route. */
export const kiteConnected = (me: Me | null) => Boolean(me?.kite.connected || me?.kiteMcp?.connected);

/** True when either Kite data source is switched on for this install. */
export const kiteAvailable = (me: Me | null) => Boolean(me?.dataSources.some((source) => source === "kite" || source === "kite-mcp"));
