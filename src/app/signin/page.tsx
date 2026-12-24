import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { BrandMark } from "@/components/Nav";
import { MODULES } from "@/lib/modules";
import { DEMO_COOKIE, enabledDataSources, enabledModules } from "@/lib/config";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  AccessDenied: "That Google account hasn't been invited to Miradhana. Ask the owner to invite it, or sign in with the invited account.",
  Configuration: "Sign-in isn't configured correctly on the server.",
};

function GoogleG({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 18 18" width={size} height={size} aria-hidden>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

/** Privacy facts shown under the sign-in button. */
const FACTS: { title: string; detail: string }[] = [
  { title: "Invite only", detail: "Only Google accounts the owner invites can open Miradhana. Anyone else is turned away at sign-in." },
  { title: "Basic Google profile only", detail: "Sign-in asks Google for your name and email. Miradhana never reads Gmail, Drive or Calendar." },
  { title: "Your data is yours", detail: "Each person sees only their own money, plans and budget. Kite keys are encrypted, and Miradhana never places orders." },
];

/** Sign-in page: what Miradhana is, privacy facts, and Sign in with Google. */
export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const { error, callbackUrl } = await searchParams;
  const session = await auth();
  const next = callbackUrl?.startsWith("/") ? callbackUrl : "/";
  if (session?.user) redirect(next);
  const on = enabledModules();
  const modules = MODULES.filter((definition) => on.includes(definition.key));

  /** One click: straight to Google's own sign-in, then back to Miradhana. Leaves the demo first. */
  async function google() {
    "use server";
    (await cookies()).delete(DEMO_COOKIE);
    await signIn("google", { redirectTo: next });
  }

  const Button = ({ label = "Continue with Google", small = false }: { label?: string; small?: boolean }) => (
    <form action={google}>
      <button type="submit" className={small ? "lp-google sm" : "lp-google"}>
        <GoogleG size={small ? 16 : 20} />
        <span>{label}</span>
      </button>
    </form>
  );

  return (
    <div className="lp">
      <div className="lp-grid" aria-hidden />
      <div className="lp-aura" aria-hidden />

      <header className="lp-wrap lp-nav">
        <a href="#top" className="lp-lockup">
          <BrandMark />
          <span>
            <b className="wordmark">Miradhana</b>
            <small>The future over the ground</small>
          </span>
        </a>
        <nav aria-label="Sections">
          <a href="#modules">Modules</a>
          <a href="#privacy">Privacy</a>
        </nav>
        <Button label="Sign in" small />
      </header>

      <main id="top" className="lp-wrap lp-hero">
        <div className="lp-copy">
          <span className="lp-badge">
            <i aria-hidden />
            Private · invite only
          </span>
          <h1>
            Plan your <em>future wealth</em> in calm clarity.
          </h1>
          <p className="lp-lede">Funds, SIPs, stocks, budget and tax in one private place. No feeds, no noise, just where your money stands and where it&apos;s heading.</p>

          <div className="lp-card">
            <div className="lp-card-head">
              <span className="lp-card-mark">
                <BrandMark />
              </span>
              <div>
                <b>Sign in to Miradhana</b>
                <span>Single sign-on with Google</span>
              </div>
            </div>
            <p className="lp-card-copy">One click takes you to Google. Use the Google account you were invited with.</p>
            {error && (
              <p className="lp-error" role="alert">
                {ERRORS[error] ?? "Sign-in failed. Try again."}
              </p>
            )}
            <Button />
            {enabledDataSources().includes("demo") && (
              // A full page load: /demo sets a cookie, so it must not be fetched ahead of the click.
              <a className="lp-demo" href="/demo">
                Just looking? See the demo
              </a>
            )}
          </div>

          <ul className="lp-trust">
            <li>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>
              Google sign-in, invited accounts only
            </li>
            <li>
              <svg viewBox="0 0 24 24" aria-hidden><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" /></svg>
              Name and email only
            </li>
          </ul>
        </div>
      </main>

      <section id="modules" className="lp-wrap lp-section">
        <p className="lp-eyebrow">Plug in what you need</p>
        <h2>Modules you switch on.</h2>
        <p className="lp-sub">Each part of Miradhana is a definition. This install has these switched on; you can hide the ones you don&apos;t use in Settings.</p>
        <div className="lp-pillars">
          {modules.map((definition, index) => (
            <article key={definition.key} className="lp-pillar" style={{ ["--c" as string]: "var(--accent)" }}>
              <span className="lp-pillar-n">{String(index + 1).padStart(2, "0")}</span>
              <h3>{definition.label}</h3>
              <p>{definition.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="privacy" className="lp-wrap lp-section">
        <div className="lp-privacy">
          <div>
            <p className="lp-eyebrow">Privacy</p>
            <h2>
              Single-click Google sign-in.
              <br />
              <span className="mute">A workspace only invited people can open.</span>
            </h2>
            <p className="lp-sub">
              Google confirms who you are with the basic <code>openid email profile</code> scopes. Miradhana checks that address against its invite list and lets nobody else in. After you sign in, you plug in your own data: a CSV, a tradebook, or your own Kite.
            </p>
            <div className="lp-facts">
              {FACTS.map((fact) => (
                <div key={fact.title}>
                  <b>{fact.title}</b>
                  <span>{fact.detail}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="lp-cta">
            <span className="lp-card-mark lg">
              <BrandMark />
            </span>
            <h3>Step into your Miradhana</h3>
            <p>Pick up where you left off.</p>
            <Button />
          </div>
        </div>
      </section>

      <footer className="lp-wrap lp-foot">
        <span className="lp-brand">
          <BrandMark />
          <span className="wordmark">Miradhana</span>
        </span>
        <span>© {new Date().getFullYear()} · Plan your future wealth</span>
      </footer>
    </div>
  );
}
