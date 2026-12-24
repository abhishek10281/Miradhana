import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { AskBar } from "@/components/AskBar";
import { DemoBar } from "@/components/DemoBar";
import { SignOut } from "@/components/SignOut";
import { ToastProvider } from "@/components/Toast";
import { StateSync } from "@/components/StateSync";
import { PortfolioLoader } from "@/components/PortfolioLoader";
import { ThemeBarSync, themeBootScript } from "@/components/Theme";
import { DatabaseGate } from "@/components/settings/DatabaseGate";
import { ErrorReporter } from "@/components/platform/ErrorReporter";

export const metadata: Metadata = {
  title: { default: "Miradhana", template: "%s · Miradhana" },
  description: "Plan your future wealth: mutual funds, SIPs, stocks, budget and tax in one self-hosted planner.",
  applicationName: "Miradhana",
  appleWebApp: { capable: true, title: "Miradhana", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

/** Root layout: theme script, toasts, the navigation shell, the ask box on top of every page and sync of settings and portfolio. */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>
        <a href="#main" className="skip">
          Skip to content
        </a>
        <ToastProvider>
          <ErrorReporter />
          <StateSync />
          <PortfolioLoader />
          <ThemeBarSync />
          <div className="shell">
            <Nav signOut={<SignOut />} />
            <main className="main" id="main" tabIndex={-1}>
              <DemoBar />
              <AskBar />
              <DatabaseGate>{children}</DatabaseGate>
            </main>
          </div>
        </ToastProvider>
      </body>
    </html>
  );
}
