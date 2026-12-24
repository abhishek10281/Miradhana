"use client";

import type { ReactNode } from "react";
import { AppLink } from "@/components/AppLink";
import { useAppPath } from "@/lib/useAppPath";
import { useMe } from "@/lib/me";
import { PERSON_DATABASE_PATH, worksWithoutDatabase } from "@/lib/personPages";

/** Shows someone who hasn't connected their own database yet what to do first, in place of pages that would have nothing to show and nowhere to save. Everyone else sees the page. */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const pathname = useAppPath();
  const needsDatabase = useMe((state) => state.me?.needsDatabase);
  if (!needsDatabase || worksWithoutDatabase(pathname)) return children;
  return (
    <>
      <header className="pagehead">
        <div>
          <h1>Connect your database first</h1>
          <p className="sub">Your funds, stocks and budget are kept in a database of your own, so Miradhana needs its address before you start.</p>
        </div>
      </header>
      <section className="panel settings-block" aria-labelledby="gate-h">
        <h2 id="gate-h">What you need</h2>
        <p>An empty MySQL, MariaDB or Postgres database that accepts connections from the internet, and its connection string.</p>
        <div className="row-actions">
          <AppLink className="btn primary" href={PERSON_DATABASE_PATH}>
            Connect a database
          </AppLink>
        </div>
      </section>
    </>
  );
}
