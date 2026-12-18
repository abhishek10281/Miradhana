"use client";

import { useEffect, useState } from "react";

/** Theme setting: follow the system, or force light or dark. */
export type ThemeChoice = "system" | "light" | "dark";
const KEY = "miradhana-theme";

/**
 * With nothing saved, Miradhana follows the device (light or dark, and live when
 * the device switches). Day or Night only apply once picked in the toggle.
 */
const DEFAULT_THEME: ThemeChoice = "system";

const BAR = { light: "#f5f1ea", dark: "#111113" };

/** Runs before paint (inlined in <head>) so a saved Day/Night choice never flashes. */
export const themeBootScript = `try{var t=localStorage.getItem("${KEY}"),e=document.documentElement;if(t==="light"||t==="dark")e.dataset.theme=t;else delete e.dataset.theme}catch(x){}`;

/** Browser / iPhone status bar colour: per device scheme on Auto, fixed when Day or Night is picked. */
function syncBar(themeChoice: ThemeChoice) {
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((htmlMetaElement) => {
    const media = htmlMetaElement.getAttribute("media") ?? "";
    htmlMetaElement.content = themeChoice === "system" ? (media.includes("dark") ? BAR.dark : BAR.light) : BAR[themeChoice];
  });
}

function apply(themeChoice: ThemeChoice) {
  const root = document.documentElement;
  if (themeChoice === "system") delete root.dataset.theme;
  else root.dataset.theme = themeChoice;
  syncBar(themeChoice);
  try {
    localStorage.setItem(KEY, themeChoice);
  } catch {
    /* storage unavailable: theme still applies for this visit */
  }
}

/** Applies the saved choice to the status-bar colour on every page, including sign-in (no toggle there). */
export function ThemeBarSync() {
  useEffect(() => {
    try {
      const stored = localStorage.getItem(KEY);
      syncBar(stored === "light" || stored === "dark" ? stored : "system");
    } catch {}
  }, []);
  return null;
}

/** Auto / Day / Night switch; the choice is saved in this browser and applied before first paint. */
export function ThemeToggle() {
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(DEFAULT_THEME);
  useEffect(() => {
    try {
      const stored = localStorage.getItem(KEY);
      const saved: ThemeChoice = stored === "light" || stored === "dark" ? stored : "system";
      setThemeChoice(saved);
      syncBar(saved);
    } catch {}
  }, []);
  const options: [ThemeChoice, string][] = [
    ["system", "Auto"],
    ["light", "Day"],
    ["dark", "Night"],
  ];
  return (
    <div className="seg" role="group" aria-label="Theme">
      {options.map(([key, value]) => (
        <button
          key={key}
          type="button"
          aria-pressed={themeChoice === key}
          onClick={() => {
            setThemeChoice(key);
            apply(key);
          }}
        >
          {value}
        </button>
      ))}
    </div>
  );
}
