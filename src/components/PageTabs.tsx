"use client";

import { Suspense, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";

/** One tab of a page: its key (in the address as `?tab=`), its name and what it shows. */
export interface PageTab {
  key: string;
  label: string;
  content: ReactNode;
}

/** Puts the chosen tab in the address without loading the page again, so refresh, Back and shared links keep it. The first tab needs no key. */
function showTab(key: string, first: string) {
  const address = new URL(window.location.href);
  if (key === first) address.searchParams.delete("tab");
  else address.searchParams.set("tab", key);
  address.hash = "";
  window.history.replaceState(null, "", address);
}

function Tabs({ label, tabs }: { label: string; tabs: readonly PageTab[] }) {
  const asked = useSearchParams().get("tab");
  const first = tabs[0].key;
  const active = tabs.find((tab) => tab.key === asked)?.key ?? first;
  const container = useRef<HTMLDivElement>(null);
  // Some tabs only appear once the page's data has loaded, so the link below is checked again then.
  const available = tabs.map((tab) => tab.key).join(" ");

  // A link that names a section but not its tab (/insights#fire-h) still opens the right one.
  useEffect(() => {
    const section = window.location.hash ? document.getElementById(window.location.hash.slice(1)) : null;
    const panel = section?.closest<HTMLElement>("[data-tab]");
    if (!section || !panel?.hidden || !container.current?.contains(panel)) return;
    const { hash } = window.location;
    showTab(panel.dataset.tab!, first);
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
    requestAnimationFrame(() => section.scrollIntoView());
  }, [first, available]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const position = tabs.findIndex((tab) => tab.key === active);
    const target = { ArrowRight: position + 1, ArrowLeft: position - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = tabs[(target + tabs.length) % tabs.length];
    showTab(next.key, first);
    document.getElementById(`tab-${next.key}`)?.focus();
  };

  return (
    <div ref={container}>
      <div className="page-tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button key={tab.key} type="button" role="tab" id={`tab-${tab.key}`} aria-controls={`panel-${tab.key}`} aria-selected={tab.key === active} tabIndex={tab.key === active ? 0 : -1} onClick={() => showTab(tab.key, first)}>
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        // Hidden tabs stay on the page, so a half-typed form survives a look at another tab.
        <div key={tab.key} id={`panel-${tab.key}`} className="page-panel" role="tabpanel" aria-labelledby={`tab-${tab.key}`} data-tab={tab.key} hidden={tab.key !== active}>
          {tab.content}
        </div>
      ))}
    </div>
  );
}

/** Splits a long page into tabs: one subject at a time, the page's main answer in the first. The open tab is in the address (`?tab=`). */
export function PageTabs({ label, tabs }: { label: string; tabs: readonly PageTab[] }) {
  return (
    <Suspense fallback={null}>
      <Tabs label={label} tabs={tabs} />
    </Suspense>
  );
}
