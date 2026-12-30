import { useEffect, useState } from "react";
import { ArrowRight, ChevronRight, Plus, Search, Star, Sparkles } from "lucide-react";
import { json, sessionToken, setSession } from "./api";
import { ProjectMark, Mode, productName, dateTime, campaignUrl } from "./controls";
import { overall } from "./review-filters";

function Latest({ item }) {
  const [best, setBest] = useState(null);
  useEffect(() => {
    json("/api/briefs/" + item.id).then(board => {
      setBest(board.headlines.find(row => row.id === board.shortlist[0].id));
    }).catch(() => setBest(null));
  }, [item.id]);
  return <a href={campaignUrl(item)} className="recent-campaign">
    <div><p className="kicker"><span /> Latest campaign</p>
      <h2>{productName(item.product)}</h2>
      <p className="recent-description">{item.client_name && item.client_name !== productName(item.product) ? item.client_name + " · " : ""}
        {item.mode === "demo" ? "Demo" : "AI"} · 15 headlines · 5 shortlisted</p>
      <span className="recent-open">Open campaign <ArrowRight /></span>
    </div>
    {best && <div className="sample-copy">
      <div className="split"><span><Sparkles /> Top pick</span><b>{overall(best).toFixed(1)}/10</b></div>
      <h3>{best.text}</h3><p>{best.description || item.product}</p>
    </div>}
  </a>;
}

export function Account() {
  const [boards, setBoards] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  useEffect(() => {
    if (!sessionToken()) { location.replace("/sign-in"); return; }
    json("/api/auth/boards").then(setBoards).catch(problem => {
      if (problem.status === 401) { setSession(null); location.replace("/sign-in"); }
      else setError(problem.message);
    });
  }, []);
  const shown = (boards || []).filter(b =>
    [b.product, b.client_name].join(" ").toLowerCase().includes(query.toLowerCase().trim()) &&
    (!filter || (filter === "starred" ? b.saved_count > 0 : filter === b.mode)));
  return <main className="studio dashboard enter" id="main-content">
    <header className="page-heading">
      <div><h1>Campaigns</h1><p>Review your ad copy or start a new brief.</p></div>
      <a className="solid-btn" href="/workspace"><Plus /> New campaign</a>
    </header>
    {error && <p role="alert" className="error">{error}</p>}
    {!boards && !error && <p role="status">Loading campaigns…</p>}
    {boards && !boards.length && <div className="paper blank">
      <Sparkles /><h2>Build your first shortlist</h2>
      <p>Describe your product and audience. The panel will write and review 15 ad ideas.</p>
      <a className="solid-btn" href="/workspace">Start a brief <ArrowRight /></a>
      <a className="soft-btn" href="/clients?examples=1">Browse examples</a>
    </div>}
    {boards?.length > 0 && <>
      <Latest item={boards[0]} />
      <div className="library-header split">
        <h2>Saved campaigns <span className="count">{shown.length}</span></h2>
        <div className="inline-tools">
          <div className="search-field"><Search /><input type="search" placeholder="Search campaigns or clients" aria-label="Search campaigns or clients"
            value={query} onChange={e => setQuery(e.target.value)} /></div>
          <select aria-label="Filter campaigns" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All campaigns</option><option value="starred">With stars</option><option value="ai">AI only</option><option value="demo">Demo only</option>
          </select>
        </div>
      </div>
      <section className="paper campaign-list" aria-label="Saved campaigns">
        <div className="campaign-row captions"><span>Campaign</span><span>Client</span><span>Mode</span><span>Starred</span><span>Created</span></div>
        {shown.map(item => <a key={item.id} className="campaign-row" href={campaignUrl(item)}>
          <span className="project-label"><ProjectMark name={item.product} /><span><strong>{productName(item.product)}</strong>
            <small>{item.product.includes(", ") ? item.product.slice(item.product.indexOf(", ")+2) : "Search campaign"}</small></span></span>
          <span className="campaign-client">{item.client_name || "Personal"}</span><Mode mode={item.mode} />
          <span className="star-total"><Star size={15} /> {item.saved_count ?? "–"}</span><span className="date">{dateTime(item.created_at)}</span><ChevronRight />
        </a>)}
        {!shown.length && <div className="blank"><p>No matching campaigns.</p><button className="soft-btn" onClick={() => {setQuery("");setFilter("");}}>Clear filters</button></div>}
      </section>
      {boards.length === 100 && <p className="hint">Showing your 100 most recent campaigns. Open a client to see their full history.</p>}
    </>}
  </main>;
}
