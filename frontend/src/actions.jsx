import { useState } from "react";
import { Star, MessageSquareText } from "lucide-react";
import { json, request } from "./api";

const overLimit = "Plan Better Campaigns With Our Headline Writing Panel";

export function Status({ message, kind = "" }) {
  return message ? <p className={`status ${kind}`} role={kind === "error" ? "alert" : "status"}>{message}</p> : null;
}

export function CharacterCheck() {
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

export function ExportForm({ board }) {
  const [status, setStatus] = useState(null);
  async function download(event) {
    event.preventDefault();
    setStatus(null);
    const params = new URLSearchParams(new FormData(event.currentTarget));
    try {
      const response = await request(`/api/briefs/${board.id}/export.csv?${params}`);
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

  return <>
    <p className="hint">Download one responsive search ad for Google Ads Editor. Includes all five shortlisted headlines and {board.descriptions.length} descriptions. Google may combine the assets in different ways.</p>
    <details className="asset-check"><summary>Review included copy</summary>
      <ol>{board.shortlist.map(p => <li key={p.id}>{board.headlines.find(r => r.id === p.id).text}</li>)}</ol>
      <ul>{board.descriptions.map(d => <li key={d.text}>{d.text}</li>)}</ul>
    </details>
    <form onSubmit={download}>
      <label htmlFor="campaign">Campaign name</label><input id="campaign" name="campaign" defaultValue={board.product.split(", ")[0].slice(0,200)} maxLength={200} required />
      <label htmlFor="ad-group">Ad group</label><input id="ad-group" name="ad_group" maxLength={200} required />
      <label htmlFor="final-url">Final URL</label>
      <input id="final-url" name="final_url" type="url" placeholder="https://example.com" required />
      <button className="solid-btn full-width" type="submit">Download CSV</button>
      {status && <Status {...status} />}
    </form>
  </>;
}

export function StarButton({ boardId, row, onChange, onError }) {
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

  return <button type="button" className="icon-btn save-star" aria-pressed={row.starred}
    aria-label={`Star ${row.text}`} disabled={pending} onClick={toggle}><Star fill={row.starred ? "currentColor" : "none"} /></button>;
}

export function Feedback({ boardId, row, update }) {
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
    <summary><MessageSquareText /> {row.feedback ? `Feedback · ${row.feedback.verdict}` : "Add feedback"}</summary>
    <p className="hint">Private to you. Gemini uses up to eight notes or starred ideas for this client’s next brief, with notes first.</p>
    <form onSubmit={save} onChange={() => setMessage("")}>
      <label>Direction<select name="verdict" defaultValue={row.feedback?.verdict ?? "keep"}>
        <option value="keep">Keep</option><option value="revise">Revise</option><option value="avoid">Avoid</option>
      </select></label>
      <label>Note for writer<textarea name="note" maxLength={240} defaultValue={row.feedback?.note} /></label>
      <button className="secondary" disabled={pending}>Save feedback</button>
      <span className="hint" role="status">{message}</span>
    </form>
  </details>;
}
