import { useEffect, useState } from "react";
import { json, sessionToken } from "./api";

const query = new URLSearchParams(location.search);
const clientId = location.pathname.startsWith("/client-review") ? null : query.get("client");
const exampleId = query.get("example");
const shareKey = location.pathname.startsWith("/client-review") && new URLSearchParams(location.hash.slice(1)).get("share");

function Status({ children, error }) {
  return children ? <p className={error ? "error" : "status"} role={error ? "alert" : "status"}>{children}</p> : null;
}

function BoardList({ boards, selected, select }) {
  return boards.length ? <ul className="saved-boards client-board-list">
    {boards.map(board => <li key={board.id}>
      <button type="button" aria-pressed={selected === board.id} onClick={() => select(board.id)}>
        <strong>{board.product}</strong><small>{board.created_at && new Date(board.created_at).toLocaleString()}
          {board.mode && ` · ${board.mode === "ai" ? "AI reviews" : "Template reviews"}`}
          {board.saved_count !== undefined && ` · ${board.saved_count} starred`}</small>
      </button>
    </li>)}
  </ul> : <p className="fineprint">No campaign boards yet.</p>;
}

export function Clients({ renderBoard }) {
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
        if (shareKey) {
          const data = await json("/api/shared-client", { method: "POST", body: { key: shareKey } });
          setInfo(data);
          if (data.boards[0]) setBoard(await fetchBoard(data.boards[0].id));
        } else if (clientId) {
          const data = await json(`/api/clients/${encodeURIComponent(clientId)}`);
          setInfo(data);
          if (data.boards[0]) setBoard(await fetchBoard(data.boards[0].id));
          setUnassigned((await json("/api/auth/boards")).filter(item => !item.client_id));
        } else {
          const available = await json("/api/examples");
          setSamples(available);
          if (exampleId) {
            const sample = available.find(item => item.id === exampleId);
            if (!sample) throw new Error("Example client not found.");
            setInfo({ name: sample.name, boards: [sample] });
            setBoard(await fetchBoard(sample.id));
          } else if (sessionToken()) {
            setClients(await json("/api/clients"));
          }
        }
      } catch (problem) {
        setError(problem.message);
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
  const newBrief = clientId ? `/workspace?client=${clientId}${board ? `&brief=${board.id}` : ""}` : "";
  return <main className="shell inner-page enter client-page" id="main-content">
    <p className="eyebrow">{shareKey ? "CLIENT REVIEW" : "CLIENTS"}</p>
    <h1>{detail ? info?.name ?? "Client workspace" : "Client workspaces"}</h1>
    <Status error>{error}</Status>
    {busy && <Status>Loading client boards…</Status>}
    {!detail && <>
      <section className="surface account-content">
        <h2>Your clients</h2>
        {sessionToken() ? <>
          <form className="new-client" onSubmit={create}>
            <label htmlFor="client-name">Client name</label>
            <div><input id="client-name" required maxLength={80} value={name} onChange={event => setName(event.target.value)} />
              <button className="secondary" type="submit" disabled={writeBusy}>Create client</button></div>
          </form>
          <ul className="saved-boards">{clients.map(client => <li key={client.id}>
            <a href={`/clients?client=${client.id}`}><strong>{client.name}</strong><small>{client.board_count} boards ↗</small></a>
          </li>)}</ul>
        </> : <p>Sign in to create a private workspace and save feedback. <a href="/sign-in">Sign in</a></p>}
      </section>
      <section className="surface account-content"><h2>Fictional examples</h2>
        <ul className="saved-boards">{samples.map(sample => <li key={sample.id}>
          <a href={`/clients?example=${sample.id}`}><strong>{sample.name}</strong><small>Example board ↗</small></a>
        </li>)}</ul>
      </section>
    </>}
    {detail && info && <div className="workspace client-workspace">
      <aside className="sidebar">
        <section className="surface form-panel"><h2>Campaign boards</h2>
          {clientId && <a className="action action-dark" href={newBrief}>{board ? "Use brief in workspace" : "Create first brief"} ↗</a>}
          {unassigned.length > 0 && <form onSubmit={attach}>
            <label>Existing private board<select name="board" required defaultValue="">
              <option value="">Choose an unassigned board</option>
              {unassigned.map(item => <option key={item.id} value={item.id}>{item.product} · {new Date(item.created_at).toLocaleString()}</option>)}
            </select></label>
            {link && <p className="fineprint">Adding this board makes it visible to anyone with the client link.</p>}
            <button className="secondary" disabled={writeBusy}>Add to this client</button>
          </form>}
          <fieldset className="client-history" disabled={busy}>
            <legend className="sr-only">Select a board</legend>
            <BoardList boards={info.boards} selected={board?.id} select={selectBoard} />
          </fieldset>
        </section>
        {board && <section className="surface form-panel brief-summary">
          <h2>Campaign brief</h2><dl><dt>Product</dt><dd>{board.product}</dd><dt>Audience</dt><dd>{board.audience}</dd>
            <dt>Brand rules</dt><dd>{board.rules}</dd></dl>
        </section>}
        {clientId && <section className="surface form-panel"><h2>Client review link</h2>
          <p className="fineprint">Anyone with this link can view all current and future boards for this client. Feedback notes and editing stay private.</p>
          {link ? <>
            <label htmlFor="review-link">Read-only link</label><input id="review-link" readOnly value={link} onFocus={event => event.target.select()} />
            <div className="check-actions">
              <button className="secondary" type="button" disabled={writeBusy}
                onClick={() => navigator.clipboard.writeText(link).then(() => setNotice("Link copied.")).catch(() => setNotice("Select the link and copy it manually."))}>Copy link</button>
              <button className="text-button" type="button" disabled={writeBusy} onClick={() => share(false)}>Revoke link</button>
            </div>
          </> : <button className="secondary share-action" type="button" disabled={writeBusy} onClick={() => share(true)}>Create review link</button>}
          <Status>{notice}</Status>
        </section>}
      </aside>
      <section className="board" aria-label="Client board">{board && renderBoard(board, !clientId || Boolean(shareKey), (id, delta) =>
          setInfo(current => ({ ...current, boards: current.boards.map(item =>
            item.id === id ? { ...item, saved_count: item.saved_count + delta } : item) })))}</section>
    </div>}
  </main>;
}
