import { BrandMark } from "@/components/Nav";
import { BrokerLogo } from "@/components/brokers/BrokerLogo";
import { DEMO_PATH, HOME_PATH } from "@/lib/appPath";
import type { BrokerId } from "@/lib/brokers";
import type { LandingDoors } from "@/lib/landing";
import { PlannerPanel } from "./PlannerPanel";
import { Poster, type PosterKind } from "./Poster";
import { QuestionShowcase } from "./QuestionShowcase";
import { SignInButton } from "./SignInButton";

const REPOSITORY = "https://github.com/abhishek10281/Miradhana";

/** The brokers a visitor can bring in, and how each one arrives. */
const SOURCES: { broker: BrokerId; name: string; how: string }[] = [
  { broker: "zerodha", name: "Zerodha", how: "Sign in on Kite. Funds and stocks." },
  { broker: "groww", name: "Groww", how: "Upload the stock holdings file you download." },
  { broker: "indmoney", name: "INDmoney", how: "Sign in on INDmoney. Indian stocks and funds." },
  { broker: "upstox", name: "Upstox", how: "Sign in on Upstox. Stocks and funds." },
  { broker: "fyers", name: "FYERS", how: "Sign in on FYERS. Stocks and funds." },
  { broker: "dhan", name: "Dhan", how: "Sign in on Dhan. Stocks." },
  { broker: "angelone", name: "Angel One", how: "Upload the holdings file you download." },
  { broker: "cas", name: "CAMS or KFintech statement", how: "Funds held anywhere else." },
];

const DOES = ["Adds up what you hold and what you've put in", "Works out the SIP a goal takes, at a return you choose", "Estimates your income tax and capital gains from your own records", "Flags a missed SIP, an overdue bill or one stock that has grown too big"];
const DOES_NOT = ["Recommend a fund, a stock or a trade", "Buy, sell or move money: broker access is read-only", "Promise or predict a return", "Replace a SEBI-registered investment adviser or your tax adviser"];

const PRIVACY = [
  { title: "Statements stay on your device", detail: "Bank, salary and fund statements are read in your browser. Only what you choose to save is sent." },
  { title: "Broker keys are encrypted", detail: "You sign in on the broker's own page. Miradhana never sees that password, and keeps the access it gets encrypted." },
  { title: "Bring your own database", detail: "Run your own copy and keep everything in a database you control." },
  { title: "Leave when you like", detail: "Download everything as a file, or delete your account and every row with it." },
];

const FAQ = [
  { question: "Is Miradhana registered with SEBI?", answer: "No. It isn't an investment adviser, research analyst or broker. It does the arithmetic on your own numbers, and what you do with them is your decision." },
  { question: "Can I get an account?", answer: "Accounts here are by invitation. Anyone can look around the demo, or run their own copy, which needs no invitation." },
  { question: "What does signing in with Google share?", answer: "Your name and email address, to check them against the invite list. Miradhana can't read your Gmail, Drive or Calendar." },
  { question: "What does it cost?", answer: "Nothing. The code is open source under the MIT licence. If you host your own copy, you pay only for the hosting you choose." },
  { question: "Where do the projections come from?", answer: "From the money you've put in, your SIPs and one yearly return that you pick. Returns are added monthly. It's a sum, so if the real return is lower, so is the result." },
];

/** The fan of cards under the headline, left to right. */
const FAN: { kind: PosterKind; title: string }[] = [
  { kind: "brokers", title: "Brokers" },
  { kind: "sips", title: "SIPs" },
  { kind: "budget", title: "Budget" },
  { kind: "sun", title: "Miradhana" },
  { kind: "goal", title: "Goals" },
  { kind: "tax", title: "Tax" },
  { kind: "lots", title: "Stocks" },
];

/** How a plan comes together, one step a card. */
const STEPS: { kind: PosterKind; title: string }[] = [
  { kind: "brokers", title: "1. Connect your brokers" },
  { kind: "budget", title: "2. Add salary and bills" },
  { kind: "goal", title: "3. Set a goal" },
  { kind: "sips", title: "4. Follow your SIPs" },
];

/** The two ways in. Someone signed in, or an install that is simply open, gets one button into the app. */
function Doors({ doors, next }: { doors: LandingDoors; next: string }) {
  return (
    <div className="land-doors">
      {(doors.demo || !doors.signIn) && (
        // A plain link: /demo sets a cookie, so nothing should fetch it ahead of the click.
        <a className="btn primary" href={doors.demo ? DEMO_PATH : next}>
          {doors.demo ? "See the demo" : "Open Miradhana"}
        </a>
      )}
      {doors.signIn && <SignInButton next={next} className={doors.demo ? "btn" : "btn primary"} />}
    </div>
  );
}

/** The public landing page: what Miradhana works out, where the numbers come from, and what it is not. Sign-in opens from here and goes on to `next`; `problem` says why the last try failed. */
export function LandingPage({ doors, next, problem }: { doors: LandingDoors; next: string; problem: string | null }) {
  return (
    <div className="land">
      <header className="land-wrap land-nav">
        <a href="#main" className="land-brand">
          <BrandMark />
          <span className="wordmark">Miradhana</span>
        </a>
        <nav aria-label="On this page">
          <a href="#planner">Planner</a>
          <a href="#answers">What it answers</a>
          <a href="#brokers">Brokers</a>
          <a href="#privacy">Privacy</a>
          <a href="#questions">Questions</a>
        </nav>
        {doors.signIn ? (
          <SignInButton next={next} label="Sign in" className="btn sm" />
        ) : (
          !doors.demo && (
            <a className="btn sm" href={next}>
              Open
            </a>
          )
        )}
      </header>

      <section className="land-hero">
        {doors.signIn && (problem || next !== HOME_PATH) && (
          <p className="land-notice" role={problem ? "alert" : "status"} data-problem={problem ? "" : undefined}>
            {problem ?? "Sign in to open that page."}
          </p>
        )}
        <h1 className="land-wrap">Your money and your goals, in one place</h1>
        <div className="land-fan">
          {FAN.map((card) => (
            <Poster key={card.kind} {...card} />
          ))}
          <span className="land-bubble land-bubble-sips">One SIP missed in July</span>
          <span className="land-bubble land-bubble-lots">Long-term in 68 days</span>
        </div>
        <p className="land-wrap">Miradhana brings your funds, SIPs, stocks, budget and tax together, and plans from the money you&apos;ve actually put in.</p>
        <Doors doors={doors} next={next} />
        <small className="land-caveat">The cards show made-up figures.</small>
      </section>

      <section id="planner" className="land-wrap land-section">
        <h2>See what your goal takes each month</h2>
        <PlannerPanel />
      </section>

      <section id="brokers" className="land-wrap land-section land-strip">
        <div>
          <h2>One portfolio, however many brokers</h2>
          <p>Miradhana can read what you hold there and nothing more: it never places an order.</p>
        </div>
        <ul>
          {SOURCES.map((source) => (
            <li key={source.broker}>
              <BrokerLogo broker={source.broker} />
              <b>{source.name}</b>
              <span>{source.how}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="land-wrap land-section land-steps">
        <div>
          <h2>From what you hold to what comes next</h2>
          <p>Each step works on its own, so start with whichever you have to hand.</p>
        </div>
        <div className="land-stair">
          {STEPS.map((card) => (
            <Poster key={card.kind} {...card} />
          ))}
        </div>
      </section>

      <section id="answers" className="land-wrap land-section">
        <h2>Questions about your money, answered from your own records</h2>
        <QuestionShowcase />
      </section>

      <section className="land-wrap land-section" aria-labelledby="land-planner">
        <h2 id="land-planner">A planner, not an adviser</h2>
        <div className="land-limits">
          <div className="land-tile land-tile-does">
            <h3>What it does</h3>
            <ul>
              {DOES.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
          <div className="land-tile">
            <h3>What it doesn&apos;t do</h3>
            <ul>
              {DOES_NOT.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="privacy" className="land-wrap land-section land-two">
        <h2>Your records stay yours</h2>
        <dl className="land-privacy">
          {PRIVACY.map((fact) => (
            <div key={fact.title}>
              <dt>{fact.title}</dt>
              <dd>{fact.detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section id="questions" className="land-wrap land-section land-two">
        <h2>Before you start</h2>
        <div className="land-faq">
          {FAQ.map((item) => (
            <details key={item.question}>
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="land-close">
        <div className="land-wrap">
          <h2>{doors.demo ? "Look around with made-up numbers first" : "Start with your own numbers"}</h2>
          <Doors doors={doors} next={next} />
        </div>
      </section>

      <footer className="land-foot">
        <div className="land-wrap">
          <div className="land-foot-top">
            <span className="land-brand">
              <BrandMark />
              <span className="wordmark">Miradhana</span>
            </span>
            <a href={REPOSITORY}>Source code</a>
            <a href={`${REPOSITORY}/blob/main/docs/self-hosting.md`}>Run your own copy</a>
            <a href={`${REPOSITORY}/blob/main/docs/reference/projections.md`}>How projections work</a>
          </div>
          <p>Miradhana is a personal planning and analytics tool. It is not registered with SEBI as an investment adviser, research analyst or stockbroker, and nothing here is investment, tax or legal advice or a recommendation to buy, sell or hold anything. Projections are arithmetic on figures you choose and are not a forecast or a guarantee. Investments in securities markets are subject to market risks; read all related documents carefully before investing.</p>
          <p>Broker names and logos belong to their owners and show only what you can connect. Miradhana is not affiliated with or endorsed by them.</p>
        </div>
      </footer>
    </div>
  );
}
