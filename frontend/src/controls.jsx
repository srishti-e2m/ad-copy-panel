import { useEffect, useRef, useState } from "react";
import { Bike, BriefcaseBusiness, CalendarDays, Check, Copy, Folder, Leaf, ShoppingBag, X } from "lucide-react";

export function ProjectMark({ name = "" }) {
  const options = [
    [/chairside|clinic|dental/i, CalendarDays, "mint"], [/tote|market/i, ShoppingBag, "peach"],
    [/folio|design/i, BriefcaseBusiness, "lilac"], [/tea|ginger/i, Leaf, "sand"],
    [/cycle|cycling|circlestep/i, Bike, "sky"],
  ];
  const [, Icon, style] = options.find(([regex]) => regex.test(name)) ?? [null, Folder, "mint"];
  return <span className={"project-mark " + style}><Icon size={21} aria-hidden /></span>;
}

export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog className="panel-dialog" ref={ref} aria-label={title} onCancel={onClose}
    onClick={e => { if (e.target === ref.current) onClose(); }}>
    <section>
      <div className="split"><h2>{title}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X /></button></div>
      {children}
    </section>
  </dialog>;
}

export function CopyButton({ text, label, className = "soft-btn" }) {
  const [state, setState] = useState("");
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setState(""), 1800);
    } catch {
      setState("manual");
    }
  }
  const copied = state === "copied";
  return <>
    <button type="button" className={className} title={label} aria-label={label} onClick={copy}>
      {copied ? <Check /> : <Copy />}<span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
    {state === "manual" && <Modal title="Copy manually" onClose={() => setState("")}>
      <p>Clipboard access is unavailable. Select the text and copy it.</p>
      <textarea aria-label={label} readOnly value={text} rows={5} onFocus={event => event.target.select()} />
    </Modal>}
  </>;
}

export function Mode({ mode }) {
  return <span className={"run-tag " + mode}>{mode === "ai" ? "AI" : "Demo"}</span>;
}

export function productName(text) {
  return text.split(/, | — /)[0] || text;
}

export function dateTime(value) {
  return new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function campaignUrl(item) {
  return item.client_id ? "/clients?client=" + item.client_id + "&brief=" + item.id : "/workspace?brief=" + item.id;
}
