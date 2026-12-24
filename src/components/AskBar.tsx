"use client";

import { AppLink } from "@/components/AppLink";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { HOME_PATH } from "@/lib/appPath";
import { askTargets, findTargets, type AskTarget } from "@/lib/ask";
import { splitName } from "@/lib/fundInsights";
import { isOutsideApp } from "@/lib/landing";
import { useMe } from "@/lib/me";
import { MODULES, menuModules } from "@/lib/modules";
import { usePortfolio } from "@/lib/portfolio";
import { useSettings } from "@/lib/store";
import { useAppHref, useAppPath } from "@/lib/useAppPath";

/** How many question chips Overview shows under the box. */
const CHIP_COUNT = 5;

/**
 * The ask box on top of every page (Ctrl or ⌘ K): type to jump to a page, an
 * answer Miradhana already shows, or one of your funds and stocks. On Overview,
 * common questions sit under it as chips. It finds, it doesn't chat: the
 * Ask page (/ask) takes free-form questions. Its microphone button will go at
 * the right end of the box. What is typed never leaves the browser.
 */
export function AskBar() {
  const path = useAppPath();
  const appHref = useAppHref();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const me = useMe((state) => state.me);
  const hidden = useSettings((state) => state.hiddenModules);
  const { funds, stocks } = usePortfolio();
  const targets = useMemo(
    () =>
      askTargets(
        menuModules(me?.modules ?? MODULES.map((definition) => definition.key), hidden),
        funds.map((fund) => ({ id: fund.id, name: splitName(fund.name).short })),
        stocks.map((stock) => ({ id: stock.symbol, name: stock.symbol })),
      ),
    [me, hidden, funds, stocks],
  );
  const found = useMemo(() => findTargets(targets, query), [targets, query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // The Ask page has its own box for questions; two boxes would confuse.
  if (isOutsideApp(path) || path === "/ask" || me?.needsDatabase) return null;

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
  };
  const go = (target: AskTarget) => {
    close();
    input.current?.blur();
    router.push(appHref(target.href));
  };
  const onInputKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") return close();
    if (event.key === "Enter" && open && found[active]) {
      event.preventDefault();
      return go(found[active]);
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    setOpen(true);
    if (found.length) setActive((active + (event.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
  };

  return (
    <div className="ask" role="search">
      <div className="ask-box">
        <svg className="navicon" viewBox="0 0 24 24" aria-hidden>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m20 20-4.2-4.2" />
        </svg>
        <input
          ref={input}
          className="ask-input"
          type="text"
          role="combobox"
          aria-label="Find an answer, a page, a fund or a stock"
          aria-expanded={open}
          aria-controls="ask-list"
          aria-autocomplete="list"
          aria-activedescendant={open && found[active] ? `ask-option-${active}` : undefined}
          autoComplete="off"
          placeholder="Find an answer, a fund or a stock"
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onInputKey}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
        />
        <kbd className="ask-key">Ctrl K</kbd>
        {open && (
          <ul className="ask-list" id="ask-list" role="listbox" aria-label="Matches">
            {found.map((target, index) => (
              <li
                key={target.key}
                id={`ask-option-${index}`}
                role="option"
                aria-selected={index === active}
                className={`ask-option${index === active ? " on" : ""}`}
                onMouseEnter={() => setActive(index)}
                // Keeps the input focused, so the list doesn't close before the click lands.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => go(target)}
              >
                <span>{target.label}</span>
                <span className="small">{target.hint}</span>
              </li>
            ))}
            {!found.length && <li className="ask-none">Nothing matches &ldquo;{query.trim()}&rdquo;. Try a page, a fund or a stock.</li>}
          </ul>
        )}
      </div>
      {path === HOME_PATH && (
        <nav className="chips ask-chips" aria-label="Common questions">
          {targets.slice(0, CHIP_COUNT).map((target) => (
            <AppLink key={target.key} href={target.href} className="chip">
              {target.label}
            </AppLink>
          ))}
        </nav>
      )}
    </div>
  );
}
