const $ = id => document.getElementById(id);
const fields = ["product", "audience", "rules"];
const mode = { current: "demo" };
let apiBase = "";
let examples = [];
let board = null;
let starredOnly = false;
let busy = false;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function status(id, message = "", kind = "") {
  const node = $(id);
  node.textContent = message;
  node.className = ["status", kind].filter(Boolean).join(" ");
  node.hidden = !message;
}

async function request(path, options = {}) {
  const { body, ...rest } = options;
  const response = await fetch(apiBase + path, {
    ...rest,
    ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
  });
  if (!response.ok) {
    const { detail } = await response.json().catch(() => ({}));
    throw new Error(typeof detail === "string" ? detail : "Request failed (" + response.status + "). Check the values and try again.");
  }
  return response;
}

async function json(path, options) {
  return (await request(path, options)).json();
}

function fill(brief) {
  for (const field of fields) $(field).value = brief[field] ?? "";
}

function selectBoard(data, remember = false) {
  board = data;
  starredOnly = false;
  if (remember) {
    const url = new URL(location.href);
    url.searchParams.set("brief", data.id);
    url.hash = "";
    history.replaceState(null, "", url);
  }
  status("board-error");
  render();
}

function renderRows() {
  const active = document.activeElement.dataset.starId;
  const starred = board.headlines.filter(row => row.starred);
  $("star-count").textContent = starred.length;
  $("favorites").setAttribute("aria-pressed", String(starredOnly));
  $("all").setAttribute("aria-pressed", String(!starredOnly));
  $("rows").replaceChildren();
  $("no-stars").hidden = !starredOnly || starred.length > 0;
  for (const row of starredOnly ? starred : board.headlines) {
    const tr = element("tr");
    const copy = element("td");
    copy.append(element("strong", row.text), element("small", row.count + " / 30 characters"));
    tr.append(copy);
    for (const role of ["customer", "brand"]) {
      const review = row[role];
      const cell = element("td");
      const flag = review.compliant === false;
      const score = element("span", review.score + "/10" + (flag ? " · Rule flagged" : ""),
                            "score" + (flag ? " flag" : role === "brand" ? " brand" : ""));
      cell.append(score, element("p", review.reason));
      tr.append(cell);
    }
    const star = element("button", row.starred ? "★" : "☆", "star");
    star.type = "button";
    star.dataset.starId = row.id;
    star.setAttribute("aria-pressed", String(row.starred));
    star.setAttribute("aria-label", "Star " + row.text);
    star.addEventListener("click", async () => {
      const currentBoard = board;
      star.disabled = true;
      status("board-error");
      try {
        const saved = await json("/api/briefs/" + currentBoard.id + "/headlines/" + row.id + "/star",
                                 { method: "PATCH", body: { starred: !row.starred } });
        row.starred = saved.starred;
        if (board === currentBoard) renderRows();
      } catch (error) {
        if (board === currentBoard) status("board-error", error.message, "error");
      } finally {
        star.disabled = false;
      }
    });
    const cell = element("td");
    cell.append(star);
    tr.append(cell);
    $("rows").append(tr);
  }
  if (active) {
    const replacement = [...$("rows").querySelectorAll("button")].find(button => button.dataset.starId === active);
    (replacement ?? $("favorites")).focus();
  }
}

function render() {
  $("empty").hidden = true;
  $("results").hidden = false;
  $("board-meta").textContent = board.headlines.length + " validated headlines · " +
    (board.mode === "ai" ? "AI agent reviews" :
      board.seed_key ? "Sample reviews" : "Template reviews · Check custom brand rules manually");
  const byId = new Map(board.headlines.map(row => [row.id, row]));
  $("picks").replaceChildren(...board.shortlist.map(pick => {
    const item = element("li");
    const content = element("div");
    content.append(element("strong", byId.get(pick.id).text), element("p", pick.reason));
    item.append(element("span", String(pick.rank), "rank"), content);
    return item;
  }));
  $("rejected-count").textContent = "(" + board.rejected.length + ")";
  $("description-count").textContent = "(" + board.descriptions.length + ")";
  $("rejected").replaceChildren(...board.rejected.map(item =>
    element("li", item.text + " — " + item.count + "/" + item.limit + ". " + item.reason)));
  if (!board.rejected.length) $("rejected").append(element("li", "All submitted drafts passed the character check."));
  $("descriptions").replaceChildren(...board.descriptions.map(item => element("li", item.text + " · " + item.count + "/90")));
  renderRows();
}

async function openBoard(id, remember = false) {
  const data = await json("/api/briefs/" + encodeURIComponent(id));
  fill(data);
  selectBoard(data, remember);
}

async function initialize() {
  $("reconnect").hidden = true;
  status("connection-error");
  $("mode").textContent = "Connecting";
  try {
    const config = await fetch("config.json").then(response => response.ok ? response.json() : {});
    apiBase = (config.apiBase ?? "").replace(/\/$/, "");
    const [health, samples] = await Promise.all([json("/api/health"), json("/api/examples")]);
    mode.current = health.mode;
    $("mode").textContent = health.mode === "ai" ? "AI panel" : "Demo mode";
    examples = samples;
    $("examples").replaceChildren(new Option("Custom brief", ""), ...samples.map(sample => new Option(sample.name, sample.id)));
    const candidate = new URLSearchParams(location.search).get("brief") ?? "";
    const saved = /^[a-f0-9-]{36}$/i.test(candidate) ? candidate : null;
    if (saved) {
      try {
        await openBoard(saved);
      } catch (error) {
        status("run-status", error.message, "error");
      }
    }
    if (!board && samples.length) {
      await openBoard(samples[0].id);
      $("examples").value = samples[0].id;
    } else if (saved && samples.some(sample => sample.id === saved)) {
      $("examples").value = saved;
    }
    $("run").disabled = false;
  } catch (error) {
    $("mode").textContent = "Offline";
    status("connection-error", "Could not connect to the panel. " + error.message, "error");
    $("reconnect").hidden = false;
  }
}

$("reconnect").addEventListener("click", initialize);
$("examples").addEventListener("change", () => {
  if (busy) return;
  const sample = examples.find(item => item.id === $("examples").value);
  fill(sample ?? {});
});
$("brief-form").addEventListener("input", () => { $("examples").value = ""; });
$("brief-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (busy) return;
  const body = Object.fromEntries(fields.map(field => [field, $(field).value.trim()]));
  if (Object.values(body).some(value => !value)) {
    status("run-status", "Fill in all three brief fields.", "error");
    return;
  }
  busy = true;
  const controls = ["run", "examples", ...fields].map($);
  controls.forEach(control => { control.disabled = true; });
  status("run-status", mode.current === "ai" ? "Writing, scoring and selecting headlines…" : "Running the demo panel…");
  try {
    const result = await json("/api/briefs", { method: "POST", body });
    selectBoard(result, true);
    status("run-status", "Board ready. 15 headlines reviewed and 5 shortlisted.", "success");
  } catch (error) {
    status("run-status", error.message, "error");
  } finally {
    busy = false;
    controls.forEach(control => { control.disabled = false; });
  }
});

$("all").addEventListener("click", () => { starredOnly = false; renderRows(); });
$("favorites").addEventListener("click", () => { starredOnly = true; renderRows(); });

async function checkHeadline() {
  try {
    const result = await json("/api/check", { method: "POST", body: { text: $("check-text").value } });
    status("check-result",
           (result.accepted ? "Accepted" : "Rejected") + " · " + result.count + "/" + result.limit + " characters" +
           (result.reason ? ". " + result.reason : "."), result.accepted ? "success" : "error");
  } catch (error) {
    status("check-result", error.message, "error");
  }
}

$("check-form").addEventListener("submit", event => { event.preventDefault(); void checkHeadline(); });
$("long-example").addEventListener("click", () => {
  $("check-text").value = "Plan Better Campaigns With Our Headline Writing Panel";
  void checkHeadline();
});

$("export-form").addEventListener("submit", async event => {
  event.preventDefault();
  status("export-status");
  const params = new URLSearchParams(new FormData(event.currentTarget));
  try {
    const response = await request("/api/briefs/" + board.id + "/export.csv?" + params);
    const url = URL.createObjectURL(await response.blob());
    const link = element("a");
    link.href = url;
    link.download = "ad-copy-shortlist.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status("export-status", "CSV downloaded.", "success");
  } catch (error) {
    status("export-status", error.message, "error");
  }
});

void initialize();
