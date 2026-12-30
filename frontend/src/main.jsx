import { Clients } from "./clients";
import { defaults, filterRows, overall, ReviewFilters } from "./review-filters";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./site.css";

import { json, request, sessionToken, setSession } from "./api";
import { Account, AuthPage, Guide, Home, SiteFooter, SiteHeader } from "./pages";

const emptyBrief = { product: "", audience: "", rules: "" };
const overLimit = "Plan Better Campaigns With Our Headline Writing Panel";
const fields = [
  ["product", "Product or service", 2, 240, "e.g. A booking calendar for dental clinics"],
  ["audience", "Target audience", 3, 1200, "e.g. A busy dentist in Pune"],
  ["rules", "Brand rules", 3, 1200, "e.g. No discounts or superlatives"],
];

function Status({ message, kind = "" }) {
  return message ? <p className={`status ${kind}`} role={kind === "error" ? "alert" : "status"}>{message}</p> : null;
}

function CharacterCheck() {
  const [text, setText] = useState("");
  const [result, setResult] = useState(null);
  async function check(value) {
    setResult(null);
    try {
      const feedback = await json("/api/check", { method: "POST", body: { text: value } });
      setResult({
        message: `${feedback.accepted ? "Accepted" : "Rejected"} · ${feedback.count}/${feedback.limit} characters` +
          (feedback.reason ? `. ${feedback.reason}` : "."),
        kind: feedback.accepted ? "success" : "error",
      });
    } catch (error) {
      setResult({ message: error.message, kind: "error" });
    }
  }

  return <section className="surface validator">
    <div className="section-heading">
      <h2>Character check</h2><p>Google Ads headlines allow up to 30 characters.</p>
    </div>
    <form onSubmit={event => { event.preventDefault(); void check(text); }}>
      <label htmlFor="check-text">Test a headline</label>
      <input id="check-text" maxLength={500} value={text} onChange={event => setText(event.target.value)}
        placeholder="Enter a headline" required />
      <div className="check-actions">
        <button type="submit" className="secondary">Check limit</button>
        <button type="button" className="text-button" onClick={() => { setText(overLimit); void check(overLimit); }}>
          Try over-limit example
        </button>
      </div>
    </form>
    {result && <Status {...result} />}
  </section>;
}

function ExportForm({ boardId }) {
  const [status, setStatus] = useState(null);
  async function download(event) {
    event.preventDefault();
    setStatus(null);
    const params = new URLSearchParams(new FormData(event.currentTarget));
    try {
      const response = await request(`/api/briefs/${boardId}/export.csv?${params}`);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "ad-copy-shortlist.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus({ message: "CSV downloaded.", kind: "success" });
    } catch (error) {
      setStatus({ message: error.message, kind: "error" });
    }
  }

  return <details className="surface disclosure">
    <summary>Export shortlist CSV</summary>
    <form onSubmit={download}>
      <label htmlFor="campaign">Campaign name</label><input id="campaign" name="campaign" maxLength={200} required />
      <label htmlFor="ad-group">Ad group</label><input id="ad-group" name="ad_group" maxLength={200} required />
      <label htmlFor="final-url">Final URL</label>
      <input id="final-url" name="final_url" type="url" placeholder="https://example.com" required />
      <button className="secondary" type="submit">Download CSV</button>
      {status && <Status {...status} />}
    </form>
  </details>;
}

function Score({ review, brand }) {
  const flagged = review.compliant === false;
  return <td>
    <span className={`score ${flagged ? "flag" : brand ? "brand" : ""}`}>
      {review.score}/10{flagged && " · Rule flagged"}
    </span>
    <p>{review.reason}</p>
  </td>;
}

function StarButton({ boardId, row, onChange, onError }) {
  const [pending, setPending] = useState(false);
  async function toggle() {
    setPending(true);
    onError("");
    try {
      const saved = await json(`/api/briefs/${boardId}/headlines/${row.id}/star`, {
        method: "PATCH",
        body: { starred: !row.starred },
      });
      onChange(boardId, row.id, saved.starred);
    } catch (error) {
      onError(error.message);
    } finally {
      setPending(false);
    }
  }

  return <button type="button" className="star" aria-pressed={row.starred}
    aria-label={`Star ${row.text}`} disabled={pending} onClick={toggle}>{row.starred ? "★" : "☆"}</button>;
}

function Feedback({ boardId, row, update }) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  async function save(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    try {
      const feedback = await json(`/api/briefs/${boardId}/headlines/${row.id}/feedback`, { method: "PUT", body });
      update(row.id, { feedback });
      setMessage("Feedback saved.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setPending(false);
    }
  }
  return <details className="feedback">
    <summary>{row.feedback ? `Feedback · ${row.feedback.verdict}` : "Add feedback"}</summary>
    <form onSubmit={save} onChange={() => setMessage("")}>
      <label>Direction<select name="verdict" defaultValue={row.feedback?.verdict ?? "keep"}>
        <option value="keep">Keep</option><option value="revise">Revise</option><option value="avoid">Avoid</option>
      </select></label>
      <label>Note for writer<textarea name="note" maxLength={240} defaultValue={row.feedback?.note} /></label>
      <button className="secondary" disabled={pending}>Save feedback</button>
      <span role="status">{message}</span>
    </form>
  </details>;
}

function Board({ board, readOnly = false, onStarCount }) {
  const [headlines, setHeadlines] = useState(board.headlines);
  const [filters, setFilters] = useState(defaults);
  const [error, setError] = useState("");
  const ranks = new Map(board.shortlist.map(pick => [pick.id, pick.rank]));
  const rows = filterRows(headlines, filters, ranks);
  const canReview = Boolean(board.client_id && !readOnly && sessionToken());
  function update(id, values) {
    setHeadlines(current => current.map(row => row.id === id ? { ...row, ...values } : row));
  }
  function onStar(boardId, id, starred) {
    update(id, { starred });
    onStarCount?.(boardId, starred ? 1 : -1);
  }
  const byId = new Map(board.headlines.map(row => [row.id, row]));
  const ai = board.mode === "ai";
  const legacy = board.ranking_method !== "overall_v1";
  const manual = board.headlines.some(row => row.brand.compliant == null);
  const reviewType = ai ? "AI agent reviews" : manual ? "Template reviews · Manual brand check needed" : "Sample reviews";
  const rankRule = legacy
    ? "This saved board used the earlier ranking method. Overall scores are shown for comparison. The original picks are unchanged."
    : ai
      ? "The five highest scores that pass brand review qualify. The moderator breaks ties using specificity and variety."
      : "The five highest sample scores qualify. Ties favour a new angle, then the earlier draft.";
  return <>
    <section className="shortlist">
      <div className="shortlist-heading">
        <div><p className="eyebrow">{ai ? "MODERATOR’S PICKS" : "DEMO PICKS"}</p><h2>Final shortlist</h2></div>
        <span className="pill">Top 5</span>
      </div>
      <p className="rank-info"><strong>Overall score = (Customer + Brand) ÷ 2.</strong> {rankRule}
        {manual && " These templates need a manual brand check."}</p>
      <ol id="picks">{board.shortlist.map(pick => {
        const row = byId.get(pick.id);
        return <li key={pick.id}>
          <span className="rank">{pick.rank}</span>
          <div className="pick-copy">
            <strong>{row.text}</strong>
            <p>{pick.reason}</p>
            <span className="pick-critics">Customer {row.customer.score}/10 · Brand {row.brand.score}/10</span>
          </div>
          <div className="pick-score"><span>Overall</span><b>{overall(row).toFixed(1)}<small>/10</small></b></div>
        </li>;
      })}</ol>
    </section>
    <section className="surface review">
      <div className="review-heading">
        <div><h2>Headline board</h2><p>{board.headlines.length} validated headlines · {reviewType}</p></div>
      </div>
      {canReview && <p className="fineprint">Star ideas or review any draft. The next AI writer receives up to eight examples for this client, prioritising explicit feedback over stars. Notes go to Gemini and stay hidden from the client link.</p>}
      <ReviewFilters filters={filters} onChange={setFilters} rows={headlines} shown={rows.length} canReview={canReview} />
      <Status message={error} kind="error" />
      <div className="table-wrap enter"><table>
        <thead><tr><th scope="col">Copywriter</th><th scope="col">Overall</th><th scope="col">Customer persona</th><th scope="col">Brand manager</th>
          <th scope="col"><span className="sr-only">Favourite</span></th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}>
          <td><strong>{row.text}</strong><small>{row.count} / 30 characters</small>
            {canReview && <Feedback boardId={board.id} row={row} update={update} />}</td>
          <td className="overall-cell">
            <span>{overall(row).toFixed(1)}/10</span>
            {ranks.has(row.id) && <small>Pick #{ranks.get(row.id)}</small>}
            {row.brand.compliant === false && <small className="excluded">Excluded</small>}
          </td>
          <Score review={row.customer} /><Score brand review={row.brand} />
          <td>{readOnly ? (row.starred ? "★" : "") : <StarButton boardId={board.id} row={row} onChange={onStar} onError={setError} />}</td>
        </tr>)}</tbody>
      </table></div>
      {!rows.length && <p className="empty-filter">No matches. Try resetting the filters.</p>}
    </section>
    <details className="surface disclosure">
      <summary>Rejected drafts <span>({board.rejected.length})</span></summary>
      <ul>{board.rejected.length ? board.rejected.map((item, index) =>
        <li key={index}>{item.text} — {item.count}/{item.limit}. {item.reason}</li>) :
        <li>All submitted drafts passed the character check.</li>}</ul>
    </details>
    <details className="surface disclosure">
      <summary>Ad descriptions <span>({board.descriptions.length})</span></summary>
      <ul>{board.descriptions.map(item => <li key={item.text}>{item.text} · {item.count}/90</li>)}</ul>
      <p className="fineprint">Review descriptions against your brand rules before using them in an ad.</p>
    </details>
    {!readOnly && <ExportForm boardId={board.id} />}
  </>;
}

function Workspace() {
  const [client, setClient] = useState(null);
  const [fallback, setFallback] = useState(false);
  const [mode, setMode] = useState("");
  const [examples, setExamples] = useState([]);
  const [selected, setSelected] = useState("");
  const [brief, setBrief] = useState(emptyBrief);
  const [board, setBoard] = useState(null);
  const [connectionError, setConnectionError] = useState("");
  const [runStatus, setRunStatus] = useState(null);
  const [running, setRunning] = useState(false);

  async function connect() {
    setMode("");
    setConnectionError("");
    try {
      const [health, samples] = await Promise.all([json("/api/health"), json("/api/examples")]);
      const candidate = new URLSearchParams(location.search).get("brief") ?? "";
      const saved = /^[a-f0-9-]{36}$/i.test(candidate) ? candidate : null;
      let initial;
      if (saved) {
        try {
          initial = await json(`/api/briefs/${saved}`);
        } catch (error) {
          setRunStatus({ message: error.message, kind: "error" });
        }
      }
      const requested = new URLSearchParams(location.search).get("client");
      const clientId = requested || initial?.client_id;
      if (clientId) {
        if (initial && initial.client_id !== clientId) throw new Error("Board belongs to a different workspace.");
        setClient(await json(`/api/clients/${encodeURIComponent(clientId)}`));
      }
      if (!clientId && !initial && samples.length) initial = await json(`/api/briefs/${samples[0].id}`);
      if (initial) {
        setBoard(initial);
        setBrief(Object.fromEntries(fields.map(([field]) => [field, initial[field]])));
        setSelected(initial.seed_key ? initial.id : "");
      }
      setMode(health.mode);
      setExamples(samples);
    } catch (error) {
      if (error.status === 401 && sessionToken()) {
        setSession(null);
        location.replace("/sign-in");
        return;
      }
      setConnectionError(`Could not connect to the panel. ${error.message}`);
    }
  }

  useEffect(() => { void connect(); }, []);

  async function run(event, demo = false) {
    event.preventDefault();
    if (running) return;
    const body = Object.fromEntries(fields.map(([field]) => [field, brief[field].trim()]));
    if (Object.values(body).some(value => !value)) {
      setRunStatus({ message: "Fill in all three brief fields.", kind: "error" });
      return;
    }
    setFallback(false);
    setRunning(true);
    setRunStatus({ message: !demo && mode === "ai" ? "Writing, scoring and selecting headlines…" : "Running the demo panel…" });
    try {
      const params = new URLSearchParams();
      if (client) params.set("client_id", client.id);
      if (demo) params.set("run_mode", "demo");
      const result = await json("/api/briefs?" + params, { method: "POST", body });
      const url = new URL(location.href);
      url.pathname = "/workspace";
      url.searchParams.set("brief", result.id);
      if (client) url.searchParams.set("client", client.id);
      url.hash = "";
      history.replaceState(null, "", url);
      setBoard(result);
      setRunStatus({ message: result.mode === "ai" ? "AI board ready. 15 reviewed and 5 shortlisted." : "Template board ready. Check brand rules manually.", kind: "success" });
    } catch (error) {
      setFallback(!demo && mode === "ai" && [502, 504].includes(error.status));
      setRunStatus({ message: error.message, kind: "error" });
    } finally {
      setRunning(false);
    }
  }

  function chooseExample(event) {
    const id = event.target.value;
    const sample = examples.find(item => item.id === id);
    setSelected(id);
    setBrief(sample ? Object.fromEntries(fields.map(([field]) => [field, sample[field]])) : emptyBrief);
  }

  return <main className="shell enter" id="main-content">
      <section className="intro">
        <div><p className="eyebrow">GOOGLE ADS WORKSPACE</p><h1>Ad copy brainstorm</h1></div>
        <span className="mode">{connectionError ? "Offline" : mode === "ai" ? "AI panel" : mode === "demo" ? "Demo mode" : "Connecting"}</span>
        <p>Draft headlines, get two perspectives, and shortlist the strongest ideas.</p>
      </section>
      {connectionError && <>
        <Status message={connectionError} kind="error" />
        <button type="button" className="subtle" onClick={connect}>Retry connection</button>
      </>}
      <div className="workspace">
        <aside className="sidebar">
          <section className="surface form-panel" id="brief">
            <div className="section-heading"><h2>Campaign brief</h2><p>{client ? <a href={`/clients?client=${client.id}`}>Saving to {client.name} ↗</a> : <a href="/clients">Start from Clients to save feedback ↗</a>}</p></div>
            <label htmlFor="examples">Fictional client</label>
            <select id="examples" value={selected} disabled={running} onChange={chooseExample}>
              <option value="">Custom brief</option>
              {examples.map(sample => <option value={sample.id} key={sample.id}>{sample.name}</option>)}
            </select>
            <form onSubmit={run}>
              {fields.map(([field, label, rows, maxLength, placeholder]) => <div key={field}>
                <label htmlFor={field}>{label}</label>
                <textarea id={field} value={brief[field]} rows={rows} maxLength={maxLength}
                  placeholder={placeholder} disabled={running} required
                  onChange={event => { setSelected(""); setBrief({ ...brief, [field]: event.target.value }); }} />
              </div>)}
              <button className="primary" type="submit" disabled={!mode || running}><span aria-hidden="true">✦</span> Run panel</button>
            </form>
            {runStatus && <Status {...runStatus} />}
            {mode === "ai" && <button type="button" className={fallback ? "secondary" : "text-button"} disabled={running}
              onClick={event => run(event, true)}>{fallback ? "Use templates · no extra Gemini tokens" : "Run demo · no Gemini tokens"}</button>}
          </section>
          <details className="surface disclosure tools-drawer" open><summary>Headline tools</summary><CharacterCheck /></details>
        </aside>
        <section id="board" className="board" aria-label="Headline board">
          {board ? <Board key={board.id} board={board} /> :
            <div className="surface empty" role="status">
              <h2>Headline board</h2><p>Run the panel to see headlines, critiques and the moderator’s top five.</p>
            </div>}
        </section>
      </div>
  </main>;
}

function App() {
  const path = location.pathname.replace(/\/$/, "") || "/";
  const fromBoardLink = path === "/" && new URLSearchParams(location.search).has("brief");
  const route = fromBoardLink ? "/workspace" : path;
  const clients = <Clients renderBoard={(board, readOnly, onStarCount) =>
    <Board key={board.id} board={board} readOnly={readOnly} onStarCount={onStarCount} />} />;
  const page = {
    "/clients": clients, "/client-review": clients,
    "/": <Home />, "/workspace": <Workspace />, "/how-it-works": <Guide />,
    "/sign-in": <AuthPage />, "/account": <Account />,
  }[route] ?? <main className="shell inner-page" id="main-content">
    <h1>Page not found</h1><a className="action action-dark" href="/">Back to home</a>
  </main>;
  return <><a className="skip-link" href="#main-content">Skip to content</a>
    <SiteHeader path={route} />{page}<SiteFooter /></>;
}

createRoot(document.getElementById("root")).render(<App />);
