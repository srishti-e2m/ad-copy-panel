import { useEffect, useState } from "react";
import { BadgeCheck, ChevronRight, Download, FileText, Info, PencilLine, Search, ShieldCheck, Star, UserRound } from "lucide-react";
import { sessionToken } from "./api";
import { CharacterCheck, ExportForm, Feedback, StarButton, Status } from "./actions";
import { CopyButton, Modal, Mode, productName } from "./controls";
import { defaults, filterRows, overall, ReviewFilters } from "./review-filters";

function Review({ title, icon, review }) {
  return <div className="review-note">
    <div>{icon}<b>{title}</b><strong>{review.score}/10</strong></div>
    <p>{review.reason}</p>
  </div>;
}

function Preview({ board, row, pick, canReview, update }) {
  const [asset, setAsset] = useState(0);
  const description = row.description || board.descriptions[asset]?.text;
  const count = row.description_count || board.descriptions[asset]?.count;
  const flagged = row.brand.compliant === false;
  return <section className="paper preview enter" aria-label="Ad preview">
    <div className="preview-heading split">
      <h2><Search /> Ad preview</h2>
      <span title="Headline and description character counts">Headline {row.count}/30 · Description {count}/90</span>
    </div>
    <div className="ad-example" aria-live="polite">
      <div className="ad-brand"><span aria-hidden>{board.product[0].toUpperCase()}</span>{productName(board.product)}</div>
      <h3>{row.text}</h3>
      <p>{description}</p>
    </div>
    {!row.description && <label>Saved campaign description<select value={asset} onChange={e => setAsset(Number(e.target.value))}>
      {board.descriptions.map((item,i) => <option key={i} value={i}>{item.text}</option>)}
    </select></label>}
    {flagged ? <p className="error">Brand rule flagged. Review the issue below before using this draft.</p> :
      <>
        <CopyButton key={asset} className="solid-btn full-width" label="Copy headline & description" text={row.text + "\n" + description} />
        <div className="copy-options">
          <CopyButton label="Copy headline" text={row.text} />
          <CopyButton key={asset} label="Copy description" text={description} />
        </div>
      </>}
    {row.brand.compliant == null && <p className="hint">This sample uses templates. Check your brand rules before publishing.</p>}
    <div className="reason-block">
      {pick && <div className="moderator-note"><h3><BadgeCheck /> Why it ranked #{pick.rank}</h3><p>{pick.reason}</p></div>}
      <Review title="Customer" icon={<UserRound />} review={row.customer} />
      <Review title="Brand manager" icon={<ShieldCheck />} review={row.brand} />
    </div>
    {canReview && <Feedback boardId={board.id} row={row} update={update} />}
  </section>;
}

function BriefDetails({ board, readOnly }) {
  return <>
    <dl className="brief-facts">{[["Product",board.product],["Audience",board.audience],["Brand rules",board.rules]].map(([title,text]) =>
      <div key={title}><dt>{title}</dt><dd>{text}</dd></div>)}</dl>
    {!readOnly && <CharacterCheck />}
    <details className="asset-check">
      <summary>Rejected drafts ({board.rejected.length})</summary>
      {board.rejected.length ? <ul>{board.rejected.map((item,i) => <li key={i}>
        <b>{item.kind ?? (item.limit === 90 ? "Description" : "Headline")}</b> · {item.count}/{item.limit}
        <p>{item.text} — {item.reason}</p></li>)}</ul> : <p>No length or formatting issues.</p>}
    </details>
  </>;
}

export function Board({ board, readOnly = false, client, onStarCount, actions }) {
  const [compact, setCompact] = useState(() => matchMedia("(max-width:800px)").matches);
  useEffect(() => {
    const media = matchMedia("(max-width:800px)");
    const resize = () => setCompact(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const [headlines, setHeadlines] = useState(board.headlines);
  const [filters, setFilters] = useState(defaults);
  const [error, setError] = useState("");
  const [modal, setModal] = useState("");
  const [selection, setSelection] = useState(board.shortlist[0].id);
  const ranks = new Map(board.shortlist.map(p => [p.id,p.rank]));
  const rows = filterRows(headlines, filters, ranks);
  const selected = rows.find(row => row.id === selection) ?? rows[0];
  const pick = board.shortlist.find(p => p.id === selected?.id);
  const canReview = Boolean(board.client_id && !readOnly && sessionToken());
  const legacy = board.ranking_method !== "overall_v1";
  const editUrl = "/workspace?edit=1&brief=" + board.id + (board.client_id ? "&client=" + board.client_id : "");
  function update(id, values) {
    setHeadlines(current => current.map(row => row.id === id ? { ...row, ...values } : row));
  }
  function onStar(id, headline, starred) {
    update(headline, { starred });
    onStarCount?.(id, starred ? 1 : -1);
  }
  const detail = selected && <Preview key={selected.id} board={board} row={selected} pick={pick} canReview={canReview} update={update} />;
  return <>
    <header className="page-heading campaign-title">
      <div><div className="title-with-mode"><h1>{productName(board.product)}</h1><Mode mode={board.mode} /></div>
        <p>{client && client !== productName(board.product) && <>{client} · </>}Google Search · {headlines.length} headlines · 5 shortlisted</p>
      </div>
      <div className="inline-tools">
        <button type="button" className="soft-btn" onClick={() => setModal("Brief & checks")}><FileText /> {readOnly ? "View brief" : "Brief & checks"}</button>
        {!readOnly && <a href={editUrl} className="soft-btn"><PencilLine /> Edit brief</a>}
        {actions}
        {!readOnly && <button className="solid-btn" onClick={() => setModal("Export shortlist")}><Download /> Export CSV</button>}
      </div>
    </header>
    <ReviewFilters filters={filters} onChange={values => {setFilters(values);setSelection(null);}}
      rows={headlines} shown={rows.length} canReview={canReview} />
    <Status kind="error" message={error} />
    <div className="review-layout">
      <section className="choice-list" aria-label="Headline board">
        <div className="split list-info">
          <h2>{filters.view === "shortlisted" ? "Final shortlist" : "Headline board"}</h2>
          <button className="quiet-btn" onClick={() => setModal("How ranking works")}><Info /> How scores work</button>
        </div>
        {!board.headlines[0].description && !readOnly && <p className="hint">This campaign uses shared descriptions. Choose <a href={editUrl}>Edit brief</a> and rerun it to write a description for each headline.</p>}
        {legacy && <p className="hint">Earlier campaign · Original picks preserved. Scores are for comparison.</p>}
        {rows.map(row => {
          const active = selected.id === row.id;
          const rank = ranks.get(row.id);
          return <div key={row.id} className={active ? "choice active" : "choice"}>
            <div className="choice-main">
              <button type="button" className="choose" aria-pressed={active} aria-label={"Preview " + row.text} onClick={event => {
                  const current = event.currentTarget;
                  setSelection(row.id);
                  if (compact) requestAnimationFrame(() => current.scrollIntoView({block:"start"}));
                }}>
                <span className={rank ? "pick-number" : "pick-number draft"}>{rank ? "#" + rank : "–"}</span>
                <span className="choice-copy">
                  <strong>{row.text}</strong>
                  <span className="score-strip"><span>Customer <b>{row.customer.score}/10</b></span>
                    <span>Brand <b>{row.brand.score}/10</b></span>
                    {row.brand.compliant === false && <em>Flagged</em>}
                    {row.feedback && <em className="verdict">{row.feedback.verdict}</em>}
                  </span>
                </span>
                <span className="grade"><small>Overall</small><b>{overall(row).toFixed(1)}<small>/10</small></b></span>
              </button>
              {readOnly ? <span className="read-mark">{row.starred ? <Star fill="currentColor" /> : <ChevronRight />}</span>
                : <StarButton row={row} boardId={board.id} onChange={onStar} onError={setError} />}
            </div>
            {active && compact && <div className="mobile-preview">{detail}</div>}
          </div>;
        })}
        {!rows.length && <div className="paper blank">
          <h3>{filters.view === "starred" ? "No matching favourites" : "No matching headlines"}</h3>
          <p>{filters.view === "starred" && !readOnly ? "Star a headline to keep it here." : "Try another view or change the filters."}</p>
          <button className="soft-btn" onClick={() => setFilters({...defaults,view:"all"})}>Show all headlines</button>
        </div>}
        {rows.length > 0 && <p className="hint">Select a headline to preview its description and both reviews.</p>}
      </section>
      {!compact && <aside className="desktop-preview">{detail}</aside>}
    </div>
    {modal && <Modal title={modal} onClose={() => setModal("")}>
      {modal === "Brief & checks" ? <BriefDetails board={board} readOnly={readOnly} /> :
        modal === "Export shortlist" ? <ExportForm board={board} /> :
          <div className="score-help"><strong>Overall = (Customer + Brand) ÷ 2</strong>
            <p>A customer score of 9 and brand score of 8 give 8.5 out of 10.</p>
            {legacy ? <p>This board was saved before ranking by overall score. Its original picks remain unchanged.</p>
              : board.mode === "ai" ? <p>The moderator can only choose brand-approved ads. Higher scores come first. The moderator breaks ties for specificity and variety.</p>
                : <p>These are sample reviews. Higher scores come first. Ties favour a new angle, then the earlier draft.</p>}
            <p>Stars and filters leave the ranking unchanged. Scores reflect reviewer judgement. Check real clicks in Google Ads.</p>
          </div>}
    </Modal>}
  </>;
}
