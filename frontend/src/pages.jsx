import { CircleUserRound, LogOut, ChevronDown, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { json, request, sessionToken, setSession } from "./api";

const perspectives = [
  { role: "Copywriter", mark: "✦", title: "Plan Your Clinic Day", score: "20 / 30", label: "Character count",
    description: "Direct, short, and built around a concrete benefit for a busy dentist." },
  { role: "Customer persona", mark: "◉", title: "Plan Your Clinic Day", score: "9 / 10", label: "Customer relevance",
    description: "I can see how this would help me organise appointments between patients." },
  { role: "Brand manager", mark: "◇", title: "Plan Your Clinic Day", score: "8 / 10", label: "Brand fit",
    description: "Practical wording, with no superlatives or promises about clinical outcomes." },
  { role: "Moderator", mark: "✓", title: "Plan Your Clinic Day", score: "8.5 / 10", label: "Overall score",
    description: "Pairs a clear use case with a credible promise that respects the brand's rules." },
];

const steps = [
  ["01", "Write the brief", "Give the panel a product, a specific buyer, and your brand rules. Start with a fictional client or write your own."],
  ["02", "Review the drafts", "Each headline has a matching description. Code checks the 30 and 90 character limits before both critics review the ads."],
  ["03", "Pick what to use", "Select a headline to see its description and reviews. Copy the ad, star favourites or export the shortlist for Google Ads Editor."],
];

export function SiteHeader({ path }) {
  const signedIn = Boolean(sessionToken());
  const [reduced, setReduced] = useState(() => localStorage.getItem("panel.reducedMotion") === "true");
  useEffect(() => {
    document.documentElement.dataset.reducedMotion = String(reduced);
    localStorage.setItem("panel.reducedMotion", String(reduced));
  }, [reduced]);
  const [error, setError] = useState("");
  async function logout() {
    try {
      await request("/api/auth/logout", { method: "POST" });
      setSession(null);
      location.assign("/");
    } catch (problem) { setError(problem.message); }
  }
  if (path === "/client-review") return <header className="topbar"><div className="studio top-inner">
    <span className="wordmark"><span>✦</span> Ad Copy Panel</span><span className="mode">Client review · Read only</span>
  </div></header>;
  if (signedIn && path !== "/sign-in") return <header className="topbar"><div className="studio top-inner">
    <a className="wordmark" href="/account"><span aria-hidden>✦</span> Ad Copy Panel</a>
    <nav className="top-actions" aria-label="Main navigation">
      <a href="/account" aria-current={["/account", "/workspace"].includes(path) ? "page" : undefined}>Campaigns</a>
      <a href="/clients" aria-current={path === "/clients" ? "page" : undefined}>Clients</a>
      <a href="/how-it-works" aria-current={path === "/how-it-works" ? "page" : undefined}>How it works</a>
    </nav>
    <details className="profile-menu">
      <summary><CircleUserRound /> Account <ChevronDown size={14}/></summary>
      <div className="paper">
        <a href="/workspace"><Plus /> New campaign</a>
        <button type="button" role="switch" aria-checked={reduced} onClick={() => setReduced(!reduced)}>
          <span className="switch-track" /> Reduce motion</button>
        <button type="button" onClick={logout}><LogOut /> Sign out</button>
        {error && <p className="error">{error}</p>}
      </div>
    </details>
  </div></header>;
  return <header className="topbar"><div className="shell top-inner">
    <a className="wordmark" href="/"><span aria-hidden="true">✦</span> Ad Copy Panel</a>
    <nav className="top-actions" aria-label="Main navigation">
      <a href="/" aria-current={path === "/" ? "page" : undefined}>Home</a>
      <a href="/workspace" aria-current={path === "/workspace" ? "page" : undefined}>Workspace</a>
      <a href="/clients" aria-current={path === "/clients" ? "page" : undefined}>Clients</a>
      <a href="/how-it-works" aria-current={path === "/how-it-works" ? "page" : undefined}>How it works</a>
    </nav>
    <div className="header-tools">
      <button type="button" className="motion-switch" role="switch" aria-checked={reduced}
        aria-label="Reduce motion" title="Reduce motion" onClick={() => setReduced(!reduced)}>
        <span aria-hidden="true">≈</span><span className="switch-track" aria-hidden="true" />
      </button>
      <a className="header-account" href={signedIn ? "/account" : "/sign-in"}>{signedIn ? "Account" : "Sign in"}</a>
    </div>
  </div></header>;
}

export function SiteFooter() {
  return <footer className="shell site-footer"><span>✦ Ad Copy Panel</span>
    <a href="https://support.google.com/google-ads/answer/7684791" target="_blank" rel="noopener noreferrer">Google Ads headline limits ↗</a>
  </footer>;
}

export function Home() {
  const [active, setActive] = useState(0);
  const item = perspectives[active];
  return <main id="main-content">
    <section className="home-hero">
      <div className="shell hero-grid">
        <div className="hero-copy">
          <p className="hero-kicker"><span /> GOOGLE ADS CREATIVE WORKSPACE</p>
          <h1>Better ads start with <em>better ideas.</em></h1>
          <p>Turn one brief into 15 search headlines, two independent critiques, and five ideas worth trying.</p>
          <div className="hero-actions">
            <a className="action action-lime" href="/workspace">Open workspace <span aria-hidden="true">↗</span></a>
            <a className="action action-line" href="/how-it-works">See how it works</a>
          </div>
        </div>
        <div className="hero-panel" aria-label="Interactive example panel">
          <div className="preview-top"><span className="preview-brand">✦ &nbsp; Chairside Planner</span><span className="preview-label">Example board</span></div>
          <div className="preview-tabs" role="group" aria-label="Choose an agent">
            {perspectives.map((entry, index) => <button key={entry.role} type="button"
              aria-pressed={active === index} onClick={() => setActive(index)} title={entry.role}>
              <span aria-hidden="true">{entry.mark}</span> {entry.role}
            </button>)}
          </div>
          <div className="preview-slide" key={active} aria-live="polite">
            <p>{item.role}</p><h2>{item.title}</h2>
            <div className="preview-score"><strong>{item.score}</strong><span>{item.label}</span></div>
            <p>{item.description}</p>
          </div>
          <div className="preview-bottom">
            <span>{active + 1} of {perspectives.length} perspectives</span>
            <div className="preview-arrows">
              <button type="button" aria-label="Previous agent" onClick={() => setActive((active + 3) % 4)}>←</button>
              <button type="button" aria-label="Next agent" onClick={() => setActive((active + 1) % 4)}>→</button>
            </div>
          </div>
        </div>
      </div>
    </section>
    <section className="shell home-steps" aria-labelledby="workflow">
      <div><p className="eyebrow">THE WORKFLOW</p><h2 id="workflow">From brief to shortlist.</h2></div>
      <div className="workflow-grid">{steps.map(([number, title, detail]) => <article key={number}>
        <span className="step">{number}</span><h3>{title}</h3><p>{detail}</p>
      </article>)}</div>
    </section>
  </main>;
}

export function Guide() {
  return <main className="shell inner-page enter" id="main-content">
    <p className="eyebrow">HOW IT WORKS</p><h1>Meet your brainstorm panel.</h1>
    <div className="guide-grid">{steps.map(([number, title, detail]) => <article className="surface" key={number}>
      <span className="step">{number}</span><div><h2>{title}</h2><p>{detail}</p></div>
    </article>)}</div>
    <section className="guide-roles" aria-label="Agent responsibilities">
      {[
        ["✦", "Copywriter", "Drafts a distinct headline and description for each idea."],
        ["◉", "Customer persona", "Scores whether each headline speaks to the audience’s search intent."],
        ["◇", "Brand manager", "Checks both lines for rule violations and rates brand fit."],
        ["✓", "Moderator", "Ranks the five highest brand-approved scores, breaks ties and explains each choice."],
      ].map(([mark, title, detail]) => <article key={title}><span>{mark}</span><h3>{title}</h3><p>{detail}</p></article>)}
    </section>
    <p className="guide-scoring"><strong>How the panel ranks ideas</strong> — A customer score of 9 and a brand score of 8 give an overall score of 8.5/10.
      A brand violation rules out a headline regardless of its score. For ties the moderator favours specific, distinct ideas.</p>
    <a className="action action-dark" href="/workspace">Open workspace ↗</a>
  </main>;
}

export function AuthPage() {
  const [create, setCreate] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const result = await json(create ? "/api/auth/register" : "/api/auth/login", { method: "POST", body });
      setSession(result.token);
      location.assign("/account");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  return <main className="shell inner-page auth-grid enter" id="main-content">
    <section className="auth-aside"><p className="hero-kicker"><span /> YOUR WORKSPACE</p>
      <h1>Keep your campaign ideas together.</h1><p>Sign in to save new boards privately and revisit them from your account.</p>
      <a className="action action-line" href="/workspace">Continue as guest</a></section>
    <section className="surface auth-card">
      <div className="tabs auth-tabs" role="group" aria-label="Account form">
        <button type="button" aria-pressed={!create} onClick={() => { setCreate(false); setError(""); }}>Sign in</button>
        <button type="button" aria-pressed={create} onClick={() => { setCreate(true); setError(""); }}>Create account</button>
      </div>
      <form onSubmit={submit} key={String(create)} className="enter">
        <h2>{create ? "Create your account" : "Sign in to your account"}</h2>
        <label htmlFor="email">Email address</label>
        <input id="email" name="email" type="email" autoComplete="email" maxLength={254} placeholder="name@example.com" required />
        <label htmlFor="password">Password</label>
        <div className="password-wrap">
          <input id="password" name="password" type={visible ? "text" : "password"}
            minLength={15} maxLength={128} aria-describedby="password-help"
            autoComplete={create ? "new-password" : "current-password"} required />
          <button type="button" className="text-button" aria-pressed={visible} aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button>
        </div>
        <p className="fineprint" id="password-help">Use at least 15 characters.</p>
        <button type="submit" className="primary" disabled={busy}>{busy ? "Please wait…" : create ? "Create account" : "Sign in"}</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </section>
  </main>;
}
