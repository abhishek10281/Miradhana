import type { Metadata } from "next";
import { ErrorList } from "@/components/platform/ErrorList";
import { SetupChecks } from "@/components/platform/SetupChecks";

export const metadata: Metadata = { title: "Setup" };

/** /setup (owners only, enforced in middleware and the API): what's configured, what's missing and how to fix it, plus recent errors. */
export default function SetupPage() {
  return (
    <>
      <header className="pagehead">
        <div>
          <h1>Setup</h1>
          <p className="sub">Environment, database, migrations, Google sign-in and Kite. Values are never shown, only whether they&apos;re set.</p>
        </div>
      </header>
      <div style={{ display: "grid", gap: 16 }}>
        <SetupChecks />
        <ErrorList />
      </div>
    </>
  );
}
