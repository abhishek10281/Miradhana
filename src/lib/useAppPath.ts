"use client";

import { usePathname } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";
import { inDemo, isDemoPage, withoutDemo } from "./appPath";

/** The open page's plain address, the same in the demo as in the app itself: `/plan` for `/demo/plan`. */
export const useAppPath = (): string => withoutDemo(usePathname() ?? "");

const never = () => () => {};

/**
 * Turns a page's address into the one to link to: inside the demo it stays
 * under `/demo`. The server draws plain addresses, because the page it builds
 * doesn't know which of the two it is shown at, and the browser corrects them
 * as soon as the page starts.
 */
export function useAppHref(): (href: string) => string {
  const pathname = usePathname() ?? "";
  const started = useSyncExternalStore(never, () => true, () => false);
  const demo = started && isDemoPage(pathname);
  return useCallback((href: string) => (demo ? inDemo(href) : href), [demo]);
}
