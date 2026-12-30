import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowLeft, ArrowRight, Check, ChevronRight, LoaderCircle, Sparkles, WandSparkles } from "lucide-react";
import "./styles.css";
import "./site.css";
import "./studio.css";
import { json, sessionToken, setSession } from "./api";
import { AuthPage, Guide, Home, SiteFooter, SiteHeader } from "./pages";
import { Account } from "./dashboard";
import { Clients } from "./clients";
import { Board } from "./board";
import { CharacterCheck, Status } from "./actions";
import { ProjectMark } from "./controls";

const empty = { product: "", audience: "", rules: "" };
const fields = [
  ["product", "What are you advertising?", 2, 240, "A booking calendar for dental clinics"],
  ["audience", "Who do you want to reach?", 3, 1200, "A dentist in Pune managing appointments between patients"],
  ["rules", "What are the brand rules?", 3, 1200, "Keep it practical. No discounts, guarantees or superlatives."],
];
const query = new URLSearchParams(location.search);
const briefFrom = item => Object.fromEntries(fields.map(([key]) => [key, item[key]]));

function Workspace() {
  const [brief, setBrief] = useState(empty);
  const [board, setBoard] = useState(null);
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState(query.get("client") || "");
  const [samples, setSamples] = useState([]);
  const [mode, setMode] = useState(null);
  const [error, setError] = useState("");
  const [runStatus, setRunStatus] = useState(null);
  const [running, setRunning] = useState(false);
  const signed = Boolean(sessionToken());
  const client = clients.find(c => c.id === clientId);
  const back = clientId ? "/clients?client=" + encodeURIComponent(clientId) : signed ? "/account" : "/";

  useEffect(() => {
    async function load() {
      try {
        const id = query.get("brief");
        const [health, examples, owned, saved] = await Promise.all([
          json("/api/health"), json("/api/examples"), signed ? json("/api/clients") : [],
          id ? json("/api/briefs/" + encodeURIComponent(id)) : null,
        ]);
        const target = clientId || saved?.client_id;
        if (target && (!owned.some(c => c.id === target) || (saved && saved.client_id !== target))) {
          throw new Error("This brief is unavailable for the selected client.");
        }
        if (target) setClientId(target);
        if (saved) {
          setBrief(briefFrom(saved));
          if (!query.get("edit")) setBoard(saved);
        }
        setMode(health.mode);
        setClients(owned);
        setSamples(examples);
      } catch (problem) {
        if (problem.status === 401) { setSession(null); location.replace("/sign-in"); }
        else setError(problem.message);
      }
    }
    void load();
  }, []);

  async function run(event) {
    event.preventDefault();
    if (running || !mode) return;
    const demo = mode === "demo" || event.nativeEvent.submitter?.value === "demo";
    const body = Object.fromEntries(Object.entries(brief).map(([key,value]) => [key, value.trim()]));
    if (Object.values(body).some(value => !value)) {
      setRunStatus({message:"Fill in all three fields.", kind:"error"}); return;
    }
    setRunning(true);
    setRunStatus(null);
    try {
      const params = new URLSearchParams({ run_mode:demo ? "demo" : "auto" });
      if (clientId) params.set("client_id", clientId);
      const result = await json("/api/briefs?" + params, {method:"POST",body});
      if (result.client_id) {
        location.assign("/clients?client=" + result.client_id + "&brief=" + result.id);
      } else {
        history.replaceState(null, "", "/workspace?brief=" + result.id);
        setBoard(result);
        window.scrollTo(0,0);
      }
    } catch (problem) {
      setRunStatus({message:problem.message + (!demo && [502,504].includes(problem.status) ? " You can try a demo without using Gemini." : ""), kind:"error"});
    } finally { setRunning(false); }
  }

  return <main className="studio enter" id="main-content">
    <a href={back} className="back-link"><ArrowLeft /> {client?.name || (signed ? "Campaigns" : "Home")}</a>
    {error ? <div className="paper blank"><Status kind="error" message={error}/><a href="/workspace" className="soft-btn">Start a new brief</a></div> :
      !mode ? <p role="status">Opening workspace…</p> :
      board ? <Board board={board} client={client?.name} /> :
      <>
        <header className="page-heading"><div><h1>{query.has("edit") ? "Edit brief" : "New campaign"}</h1>
          <p>{query.has("edit") ? "Running the panel saves a new version and keeps your original campaign." : "Start with a brief or try an example."}</p></div>
        </header>
        <div className="builder">
          <form className="paper brief-editor" onSubmit={run}>
            <h2>Campaign brief</h2>
            <fieldset disabled={running}>
              {signed && <label>Client<select value={clientId} onChange={e => setClientId(e.target.value)}>
                <option value="">Personal campaign</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>}
              {clientId && <p className="hint">This will save to {client?.name}. Anyone with an active client link will see it.</p>}
              {fields.map(([field, label, rows, maxLength, placeholder]) => <div key={field}>
                <label htmlFor={field}>{label}</label>
                <textarea id={field} value={brief[field]} rows={rows} maxLength={maxLength} placeholder={placeholder} required
                  onChange={e => setBrief({...brief, [field]:e.target.value})} />
              </div>)}
              {!signed && <p className="hint"><a href="/sign-in">Sign in</a> for private saved campaigns. Guest boards are accessible to anyone with the link.</p>}
              {mode === "demo" && <p className="hint">Demo mode uses templates. Check your brand rules manually.</p>}
              <div className="run-actions">
                <button className="solid-btn" type="submit">{running ? <><LoaderCircle className="spinning" /> Preparing results…</> : <><WandSparkles /> Run panel <ArrowRight /></>}</button>
                {mode === "ai" && <button type="submit" value="demo" className="soft-btn">Run demo · no tokens</button>}
              </div>
            </fieldset>
            {running && <p role="status" className="hint">Preparing headlines, descriptions and both reviews. Please keep this page open.</p>}
            {runStatus && <Status {...runStatus} />}
          </form>
          <aside className="builder-tools">
            <section className="paper starter-list">
              <h2><Sparkles /> Example briefs</h2><p>Choose one to fill the form. You can edit it before running.</p>
              {samples.map(sample => {
                const selected = fields.every(([key]) => sample[key] === brief[key]);
                return <button key={sample.id} disabled={running} type="button" aria-pressed={selected}
                  onClick={() => {setBrief(briefFrom(sample));setRunStatus(null);}}>
                  <ProjectMark name={sample.name} />{sample.name}{selected ? <Check /> : <ChevronRight />}
                </button>;
              })}
            </section>
            <CharacterCheck />
          </aside>
        </div>
      </>}
  </main>;
}

function App() {
  const path = location.pathname.replace(/\/$/, "") || "/";
  const route = path === "/" && query.has("brief") ? "/workspace" : path === "/" && sessionToken() ? "/account" : path;
  const page = {
    "/clients": <Clients />, "/client-review": <Clients />,
    "/": <Home />, "/workspace": <Workspace />, "/how-it-works": <Guide />,
    "/sign-in": <AuthPage />, "/account": <Account />,
  }[route] ?? <main className="studio" id="main-content"><h1>Page not found</h1><a href="/">Back to home</a></main>;
  return <><a className="skip-link" href="#main-content">Skip to content</a>
    <SiteHeader path={route} />{page}<SiteFooter /></>;
}

createRoot(document.getElementById("root")).render(<App />);
