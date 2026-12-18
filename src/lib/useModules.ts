"use client";

import { useMe } from "./me";
import { MODULES, type ModuleKey } from "./modules";

/** True when a module is on for this install (assumed on until `/api/me` has loaded). */
export function useModuleOn(key: ModuleKey): boolean {
  const me = useMe((state) => state.me);
  return !me || me.modules.includes(key);
}

/** A module's page path when it's on for this install, otherwise null (so links to it are left out). */
export function useModuleHref(key: ModuleKey): string | null {
  const on = useModuleOn(key);
  return on ? (MODULES.find((definition) => definition.key === key)?.href ?? null) : null;
}
