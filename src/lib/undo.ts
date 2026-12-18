"use client";

import { useCallback } from "react";
import { useSettings } from "./store";
import { useToast } from "@/components/Toast";

/** Keys of user data that an undo can restore. */
const KEYS = ["sipOverrides", "sim", "fundPurpose", "customPurposes", "scenarios", "assets", "spending", "sipPlan", "alertDismissals"] as const;

/**
 * Runs a change to the user's data and offers Undo for a few seconds.
 * Restores exactly the data as it was before the change.
 */
export function useUndoable() {
  const toast = useToast();
  return useCallback(
    (message: string, change: () => void) => {
      const settings = useSettings.getState();
      const snapshot = Object.fromEntries(KEYS.map((key) => [key, settings[key]]));
      change();
      toast({ message, undo: () => useSettings.setState(snapshot) });
    },
    [toast],
  );
}
