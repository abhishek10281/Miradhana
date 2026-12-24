"use client";

import { AppLink } from "@/components/AppLink";
import { useAppPath } from "@/lib/useAppPath";
import { useEffect, useState, type ReactNode } from "react";
import { AccountMenu } from "./AccountMenu";
import { HOME_PATH } from "@/lib/appPath";
import { useMe } from "@/lib/me";
import { isOutsideApp } from "@/lib/landing";
import { MODULES, menuModules } from "@/lib/modules";
import { useSettings } from "@/lib/store";
import { useAlerts } from "@/lib/useAlerts";

/** 24px stroke icons on one grid so the set reads as a family. */
const ICON: Record<string, ReactNode> = {
  [HOME_PATH]: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z" />,
  "/plan": <path d="M4 19h16M5 16l4-4 3 2 7-7M15 7h4v4" />,
  "/insights": (
    <>
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.5-4.5M8.5 12.5l2-2 1.5 1.5 2-2.5" />
    </>
  ),
  "/budget": (
    <>
      <rect x="4" y="6" width="16" height="13" rx="2" />
      <path d="M4 10h16M15.5 14.5h1.5" />
    </>
  ),
  "/tax": <path d="M7 4h10v16l-2.5-1.5L12 20l-2.5-1.5L7 20zM9.5 9h5M9.5 13h5" />,
  "/stocks": <path d="M7 4v16M7 8H5v8h2M17 6v14M17 10h-2v6h2M12 9v8" />,
  "/history": (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  "/ask": <path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4.5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8.5 10.5h7" />,
  more: (
    <>
      <circle cx="6" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="18" cy="12" r="1.2" />
    </>
  ),
};

/** Phone tab bar: the first four sections + More (iOS pattern, max five tabs). */
const TAB_COUNT = 4;

const isOn = (path: string, href: string) => path.startsWith(href);
const Icon = ({ name }: { name: string }) => (
  <svg className="navicon" viewBox="0 0 24 24" aria-hidden>
    {ICON[name]}
  </svg>
);

/** Number of open alerts on the Overview link, where the alerts card is. Hidden when there are none. */
const AlertCount = ({ count, inTabBar }: { count: number; inTabBar?: boolean }) =>
  count ? (
    <span className={`navcount${inTabBar ? " in-tab" : ""}`} aria-label={`${count} ${count === 1 ? "alert" : "alerts"}`}>
      {count > 9 ? "9+" : count}
    </span>
  ) : null;

/**
 * Brand mark: a sun rising over two horizon lines with a star above ("the future over the ground").
 * The same shapes as src/app/icon.svg and apple-icon.tsx, in the logo's own colours for each theme.
 */
export function BrandMark() {
  return (
    <svg className="brandmark" viewBox="5 6 54 52" aria-hidden>
      <path d="M32 12.3l1.7 3.7 3.7 1.7-3.7 1.7L32 23.1l-1.7-3.7-3.7-1.7 3.7-1.7z" fill="var(--logo-star)" />
      <path d="M19 42.8a13 13 0 0 1 26 0z" fill="var(--logo-sun)" />
      <path d="M5.8 42.8h52.4v2.1H5.8zM14.6 49.4h34.8v2.1H14.6z" fill="var(--logo-ink)" />
    </svg>
  );
}

/** The menu, everywhere inside the app. The landing page and sign-in have none, and don't load the alerts it counts. */
export function Nav({ signOut }: { signOut?: ReactNode }) {
  const path = useAppPath();
  return isOutsideApp(path) ? null : <Sections path={path} signOut={signOut} />;
}

/** Side menu on wide screens and tab bar plus More sheet on phones, built from the sections the person may see. */
function Sections({ path, signOut }: { path: string; signOut?: ReactNode }) {
  // Which sections show: the modules on for this install (/api/me), minus the ones the person hid in Settings.
  const me = useMe((state) => state.me);
  const hidden = useSettings((state) => state.hiddenModules);
  const modules = menuModules(me?.modules ?? MODULES.map((definition) => definition.key), hidden);
  const tabs = modules.slice(0, TAB_COUNT).map((definition) => definition.href);
  const [more, setMore] = useState(false);
  const alertCount = useAlerts().visible.length;
  useEffect(() => setMore(false), [path]);
  useEffect(() => {
    if (!more) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && setMore(false);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [more]);
  const moreOn = !tabs.some((tab) => isOn(path, tab));

  return (
    <>
      <nav className="side" aria-label="Sections">
        <div className="brand">
          <BrandMark />
          <span className="wordmark">Miradhana</span>
        </div>
        {modules.map((definition) => {
          const on = isOn(path, definition.href);
          return (
            <AppLink key={definition.href} href={definition.href} className={`navlink${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
              <Icon name={definition.href} />
              <span>{definition.label}</span>
              {definition.href === HOME_PATH && <AlertCount count={alertCount} />}
            </AppLink>
          );
        })}
        <div className="navfoot">
          <AccountMenu signOut={signOut} />
        </div>
      </nav>

      <nav className="tabbar" aria-label="Sections">
        {tabs.map((href) => {
          const menuItem = modules.find((definition) => definition.href === href)!;
          const on = isOn(path, href);
          return (
            <AppLink key={href} href={href} className={`tab${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
              <Icon name={href} />
              {menuItem.label}
              {href === HOME_PATH && <AlertCount count={alertCount} inTabBar />}
            </AppLink>
          );
        })}
        <button type="button" className={`tab${moreOn ? " on" : ""}`} aria-expanded={more} aria-controls="more-sheet" onClick={() => setMore(true)}>
          <Icon name="more" />
          More
        </button>
      </nav>

      <div className="more-sheet" id="more-sheet" data-open={more} onClick={() => setMore(false)}>
        <div className="more-panel" role="dialog" aria-label="More sections" onClick={(event) => event.stopPropagation()}>
          <div className="more-grip" />
          {modules.filter((definition) => !tabs.includes(definition.href)).map((definition) => (
            <AppLink key={definition.href} href={definition.href} className={`navlink${isOn(path, definition.href) ? " on" : ""}`}>
              <Icon name={definition.href} />
              {definition.label}
            </AppLink>
          ))}
          <div className="more-foot">
            <AccountMenu signOut={signOut} placement="inline" />
          </div>
        </div>
      </div>
    </>
  );
}
