import { ArrowLeft, ArrowUpRight, ChevronRight, Link2, Plus, UserRound } from "lucide-react";
import { Board } from "./board";
import { CopyButton, Modal, ProjectMark, dateTime } from "./controls";
import { useEffect, useState } from "react";
import { json, sessionToken, setSession } from "./api";

const query = new URLSearchParams(location.search);
const clientId = location.pathname.startsWith("/client-review") ? null : query.get("client");
const exampleId = query.get("example");
const shareKey = location.pathname.startsWith("/client-review") && new URLSearchParams(location.hash.slice(1)).get("share");

function Status({ children, error }) {
  return children ? <p className={error ? "error" : "status"} role={error ? "alert" : "status"}>{children}</p> : null;
}

const exampleName = sample => sample.seed_key === "chairside" ? "Ananya Rao" : sample.name;

export function Clients() {
  const [modal, setModal] = useState("");
  const [unassigned, setUnassigned] = useState([]);
  const [samples, setSamples] = useState([]);
  const [clients, setClients] = useState([]);
  const [name, setName] = useState("");
  const [info, setInfo] = useState(null);
  const [board, setBoard] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(true);
  const [writeBusy, setWriteBusy] = useState(false);
  const detail = Boolean(clientId || exampleId || shareKey);

  async function fetchBoard(id) {
    if (shareKey) {
      return (await json("/api/shared-client", { method: "POST", body: { key: shareKey, board_id: id } })).board;
    }
    return json(`/api/briefs/${encodeURIComponent(id)}`);
  }

  useEffect(() => {
    async function initialize() {
      try {
        if (location.pathname.startsWith("/client-review") && !shareKey) throw new Error("This review link is incomplete.");
        if (shareKey) {
          const data = await json("/api/shared-client", { method: "POST", body: { key: shareKey } });
          setInfo(data);
          if (data.boards[0]) setBoard(await fetchBoard(data.boards[0].id));
        } else if (clientId) {
          const data = await json(`/api/clients/${encodeURIComponent(clientId)}`);
          setInfo(data);
          const selected = data.boards.find(b => b.id === query.get("brief")) ?? data.boards[0];
          if (selected) setBoard(await fetchBoard(selected.id));
          setUnassigned((await json("/api/auth/boards")).filter(item => !item.client_id));
        } else {
          const available = await json("/api/examples");
          setSamples(available);
          if (exampleId) {
            const sample = available.find(item => item.id === exampleId);
            if (!sample) throw new Error("Example client not found.");
            setInfo({ name: exampleName(sample), boards: [sample] });
            setBoard(await fetchBoard(sample.id));
          } else if (sessionToken()) {
            setClients(await json("/api/clients"));
          }
        }
      } catch (problem) {
        if (!shareKey && problem.status === 401) {
          setSession(null);
          location.replace("/sign-in");
        } else setError(problem.message);
      } finally {
        setBusy(false);
      }
    }
    void initialize();
  }, []);

  async function selectBoard(id) {
    setBusy(true);
    setError("");
    try {
      setBoard(await fetchBoard(id));
      if (clientId) history.replaceState(null, "", "/clients?client=" + clientId + "&brief=" + id);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  async function create(event) {
    event.preventDefault();
    setWriteBusy(true);
    setError("");
    try {
      const client = await json("/api/clients", { method: "POST", body: { name } });
      location.assign(`/clients?client=${client.id}`);
    } catch (problem) {
      setError(problem.message);
      setWriteBusy(false);
    }
  }

  async function attach(event) {
    event.preventDefault();
    const id = new FormData(event.currentTarget).get("board");
    setWriteBusy(true);
    try {
      await json(`/api/clients/${clientId}/boards/${id}`, { method: "PUT" });
      location.reload();
    } catch (problem) {
      setError(problem.message);
      setWriteBusy(false);
    }
  }

  async function share(enabled) {
    setWriteBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await json(`/api/clients/${encodeURIComponent(clientId)}/share`, {
        method: "PATCH", body: { enabled },
      });
      setInfo(current => ({ ...current, share_key: result.share_key }));
      setNotice(enabled ? "Client link created." : "Client link revoked.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setWriteBusy(false);
    }
  }

  const link = info?.share_key ? new URL(`/client-review#share=${info.share_key}`, location.origin).href : "";
  const signed = Boolean(sessionToken());
  const ananya = samples.find(sample => sample.seed_key === "chairside");
  const demo = ananya && !clients.some(c => c.name.toLowerCase() === "ananya rao");
  const closeModal = () => {setModal("");setNotice("");setError("");};
  return <main className="studio client-page enter" id="main-content">
    {!modal && <Status error>{error}</Status>}
    {busy && !info && <Status>Loading clients…</Status>}
    {!detail && <>
      <header className="page-heading">
        <div><h1>Clients</h1><p>Open a client to review campaigns, reuse a brief or share a shortlist.</p></div>
        {signed ? <button className="solid-btn" onClick={() => setModal("New client")}><Plus /> New client</button>
          : <a href="/sign-in" className="solid-btn">Sign in to add clients</a>}
      </header>
      <div className="client-cards">
        {clients.map(item => <a key={item.id} className="paper client-card" href={"/clients?client=" + item.id}>
          <span className="monogram">{item.name.split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase()}</span>
          <div><strong>{item.name}</strong><small>{item.board_count} {Number(item.board_count) === 1 ? "campaign" : "campaigns"}</small></div><ChevronRight />
        </a>)}
        {demo && <a className="paper client-card example-card" href={"/clients?example=" + ananya.id}>
          <span className="monogram">AR</span><div><strong>Ananya Rao</strong><small>Demo client · Dentist in Pune</small></div><ChevronRight />
        </a>}
      </div>
      <details className="example-list paper" open={!signed || query.has("examples")}>
        <summary>Explore example campaigns</summary>
        {samples.map(sample => <a key={sample.id} href={"/clients?example=" + sample.id}>
          <ProjectMark name={sample.name} />{sample.name}<ArrowUpRight /></a>)}
      </details>
    </>}
    {detail && info && <>
      <div className="split client-context">
        {shareKey ? <strong>{info.name}</strong> : <a className="back-link" href="/clients"><ArrowLeft /> Clients</a>}
        <div className="inline-tools">
          {info.boards.length > 1 && <select disabled={busy} aria-label="Switch campaign" value={board?.id || ""} onChange={e => selectBoard(e.target.value)}>
            {info.boards.map(b => <option key={b.id} value={b.id}>{b.product} · {dateTime(b.created_at)}</option>)}
          </select>}
          {clientId && <>
            {unassigned.length > 0 && <button className="quiet-btn" onClick={() => setModal("Add existing campaign")}>Add existing</button>}
            <a className="quiet-btn" href={"/workspace?client=" + clientId}><Plus /> New campaign</a>
          </>}
          {exampleId && !shareKey && <a className="quiet-btn" href={"/workspace?edit=1&brief=" + exampleId}>Use this brief <ArrowUpRight /></a>}
        </div>
      </div>
      {board ? <Board key={board.id} board={board} client={info.name} readOnly={!clientId}
        actions={clientId && <button className="soft-btn" onClick={() => setModal("Share client workspace")}><Link2 /> Share</button>} />
        : !busy && <section className="paper blank"><UserRound /><h2>{info.name}</h2><p>No campaigns yet.</p>
          {clientId && <a href={"/workspace?client=" + clientId} className="solid-btn">Create first brief <Plus /></a>}</section>}
    </>}
    {modal && <Modal title={modal} onClose={closeModal}>
      {modal === "New client" ? <form onSubmit={create}>
        <label htmlFor="client-name">Client name</label>
        <input id="client-name" required maxLength={80} value={name} onChange={e => setName(e.target.value)} />
        <button className="solid-btn full-width" type="submit" disabled={writeBusy || !name.trim()}>Create client</button>
      </form> : modal === "Add existing campaign" ? <form onSubmit={attach}>
        <label>Personal campaign<select name="board" required defaultValue="">
          <option value="">Choose a campaign</option>
          {unassigned.map(item => <option key={item.id} value={item.id}>{item.product} · {dateTime(item.created_at)}</option>)}
        </select></label>
        {link && <p className="hint">This campaign will be visible on the active client link.</p>}
        <button className="solid-btn full-width" disabled={writeBusy}>Add to {info.name}</button>
      </form> : <>
        <p>Anyone with this link can view and copy all current and future campaigns for <b>{info.name}</b>. Feedback notes stay private.</p>
        {link ? <>
          <label htmlFor="review-link">Read-only link</label>
          <input id="review-link" readOnly value={link} onFocus={e => e.target.select()} />
          <div className="run-actions">
            <CopyButton className="solid-btn" text={link} label="Copy link" />
            <button className="quiet-btn" disabled={writeBusy} onClick={() => share(false)}>Revoke link</button>
          </div>
        </> : <button className="solid-btn full-width" disabled={writeBusy} onClick={() => share(true)}>Create review link</button>}
        <Status>{notice}</Status>
      </>}
      <Status error>{error}</Status>
    </Modal>}
  </main>;
}
