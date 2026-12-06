// Decisions: every run as a tree, with right-angled branches and the titles in one lined-up
// column. Each run's claims sit under it. Opening a run shows where it came from, what came next,
// and its claims, where they are added to, linked to evidence and answered for.
import * as B from "./lib/backend.js";
import { decisionMap } from "./lib/cycle.js";
import { evidenceOf, claimBody, wireClaims } from "./claims.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 ? `${+d[2]} ${MONTHS[+d[1] - 1]}` : ""; };
const OUTCOME = { held: "Held", partly: "Partly held", overturned: "Overturned" };
const BASIS = { own: "checked myself", relied: "relied on", agent: "first suggested by AI" };
const KIND = { note: "Note", dataset: "Dataset", figure: "Figure", reading: "Reading", advice: "Advice", paper: "Paper" };
const MISSING = { "nothing linked that it rests on": "No evidence linked", "not yet in your own words": "Not in your words", "who you are relying on": "Source not named" };
const QSTATUS = ["open", "pursuing", "parked", "yielded", "dropped"];
// Open questions: the ones still in play, the same ones the tree places.
export const openQuestions = (qs) => (qs || []).filter((q) => ["open", "pursuing"].includes(q.status || "open"));

// Who drove a run: "yours" or "assisted". Runs carry no such field yet, so every run is "yours"
// until a driven_by field exists; then the tree, the legend and the count light up from here.
export function drivenBy(run) {
  return run && run.driven_by === "assisted" ? "assisted" : "yours";
}

// The runs in tree order: each root, then its children depth first, oldest first.
export function treeOrder(runs) {
  const byId = new Map(runs.map((r) => [r.id, r]));
  const out = [], seen = new Set();
  const walk = (r, depth) => {
    if (!r || seen.has(r.id)) return;
    seen.add(r.id); out.push({ run: r, depth });
    for (const k of r.children || []) walk(byId.get(k), depth + 1);
  };
  for (const r of runs) if (!r.parent || !byId.has(r.parent)) walk(r, 0);
  for (const r of runs) walk(r, 0); // anything left in a loop of parent links
  return out;
}

export const outcomeOf = (r) => r.verdict ? OUTCOME[r.verdict] : r.read ? "No outcome yet" : "Running";

// The neutral tag in front of a claim: whose result it is.
export function claimTag(c) {
  if (c.basis === "relied") return String(c.relied_on || "").trim() || "Relied on";
  if (c.basis === "agent") return "AI";
  return "Ours";
}

export function badgeOf(c) {
  if (c.status === "withdrawn") return { cls: "gone", text: "Withdrawn" };
  if (c.answerable) return { cls: "ok", text: "Answerable" };
  const m = (c.missing || [])[0] || "";
  return { cls: "thin", text: MISSING[m] || (m.charAt(0).toUpperCase() + m.slice(1)) };
}

let S = null;
// One observer for the tree's branches, disconnected when the dialog closes.
let ro = null, raf = 0;

export async function openMap(projectId, { openEntry, ai, ask, hereId, show } = {}) {
  const modal = document.getElementById("modal");
  modal.classList.add("wide");
  const body = $("#modal-body");
  body.innerHTML = `<h2>Decisions</h2><p class="small muted">Loading</p>`;
  if (!modal.open) modal.showModal();
  if (!modal.dataset.dcClose) { modal.dataset.dcClose = "1"; modal.addEventListener("close", () => { if (ro) ro.disconnect(); cancelAnimationFrame(raf); }); }
  S = { pid: projectId, own: null, hereId: hereId ?? null, openEntry, ai, ask, body, show: show || null, node: null, opened: new Set(), adding: false };
  try {
    if (S.pid == null) S.pid = ((await B.api("/projects"))[0] || {}).id;
    await load();
    draw();
  } catch (e) {
    body.innerHTML = `<h2>Decisions</h2><div class="err">${esc(e.message)}</div>`;
  }
}

async function load() {
  const pid = S.pid;
  const [experiments, folders, claims, questions, contacts] = await Promise.all([
    B.api(`/projects/${pid}/experiments`), B.api(`/projects/${pid}/folders`), B.api(`/projects/${pid}/claims`),
    B.api(`/projects/${pid}/questions`), B.api(`/projects/${pid}/contacts`).catch(() => []),
  ]);
  const map = decisionMap({ experiments, folders, claims, questions }, S.hereId);
  const exps = new Map(experiments.map((e) => [e.id, e]));
  Object.assign(S, {
    map, claims, questions, contacts, byId: new Map(map.runs.map((r) => [r.id, r])),
    claimById: new Map(claims.map((c) => [c.id, c])),
    driver: new Map(map.runs.map((r) => [r.id, drivenBy(exps.get(r.id))])),
    hasDriver: experiments.some((e) => e.driven_by != null),
  });
}

const reload = async () => { await load(); draw(); };

// The example project, for a look at a full tree: loaded once, opened here and left with Back.
async function toggleExample() {
  if (S.own != null) { Object.assign(S, { pid: S.own, own: null, hereId: S.ownHere, node: null, show: null }); return reload(); }
  let ex = (await B.api("/projects")).find((p) => p.example);
  if (!ex) { await B.loadExample(); ex = (await B.api("/projects")).find((p) => p.example); }
  if (!ex) return;
  Object.assign(S, { own: S.pid, ownHere: S.hereId, pid: ex.id, hereId: null, node: null, show: null });
  return reload();
}
const draw = () => (S.node != null && S.byId.has(S.node) ? drawNode() : drawTree());
const dot = (id) => `<span class="dc-dot dc-${S.driver.get(id) || "yours"}" aria-hidden="true"></span>`;
const liveClaims = (r) => r.claims.map((n) => S.claimById.get(S.map.claims[n - 1].id)).filter(Boolean);

// ---------- the tree ----------

function drawTree() {
  const { body, map } = S;
  const exBtn = S.own != null ? `<button class="quiet sm" id="dc-ex">Back</button>`
    : map.runs.length < 3 ? `<button class="quiet sm" id="dc-ex">See example</button>` : "";
  const head = (extra = "") => `<div class="bn-head dc-head"><h2>${S.own != null ? "Example" : "Decisions"}</h2>${extra}${exBtn}</div>`;
  const wireEx = () => { const b = $("#dc-ex", body); if (b) b.onclick = () => { b.disabled = true; toggleExample().catch((e) => { b.disabled = false; alert(e.message); }); }; };
  if (!map.runs.length) { body.innerHTML = `<div class="dc">${head()}<p class="small muted">No entries yet.</p></div>`; wireEx(); return; }
  const rows = treeOrder(map.runs);
  const yours = rows.filter((x) => S.driver.get(x.run.id) === "yours").length;
  const live = S.claims.filter((c) => c.status !== "withdrawn");
  const openQs = openQuestions(S.questions).length;
  body.innerHTML = `<div class="dc">
    ${head(S.hasDriver ? `<span class="dc-count">${yours} yours · ${rows.length - yours} assisted</span>` : "")}
    ${S.hasDriver ? `<div class="dc-legend"><span><span class="dc-dot dc-yours"></span>Yours</span><span><span class="dc-dot dc-assisted"></span>Agentic assistance</span></div>` : ""}
    <div class="dc-tree">
      <svg class="dc-wires" aria-hidden="true"></svg>
      <ol class="dc-runs">${rows.map(({ run: r, depth }) => {
        const here = r.id === map.here;
        return `<li class="dc-run${r.verdict === "overturned" ? " over" : ""}${here ? " here" : ""}" data-run="${r.id}" data-depth="${depth}">
          <button class="dc-open" data-node="${r.id}">
            <span class="dc-title">${esc(r.title)}</span><span class="dc-date">${here ? "Now" : esc(day(r.date))}</span>
            <span class="dc-out">${esc(outcomeOf(r))}</span>
          </button>
          ${r.claims.length ? `<ul class="dc-cl">${liveClaims(r).map((c) => `<li><span class="chip mini">${esc(claimTag(c))}</span><span>${esc(c.text)}</span></li>`).join("")}</ul>` : ""}
        </li>`;
      }).join("")}</ol>
    </div>
    <div class="dc-counts">
      <button class="quiet sm" id="dc-claims" aria-expanded="${S.show === "claims"}">${live.length} ${live.length === 1 ? "claim" : "claims"}</button>
      <button class="quiet sm dc-qcount" id="dc-qs" aria-expanded="${S.show === "questions"}">${openQs} open ${openQs === 1 ? "question" : "questions"}</button>
    </div>
    ${S.show === "claims" ? allClaims() : S.show === "questions" ? allQuestions() : ""}
  </div>`;
  body.querySelectorAll("[data-node]").forEach((b) => b.onclick = () => openNode(+b.dataset.node));
  $("#dc-claims", body).onclick = () => { S.show = S.show === "claims" ? null : "claims"; S.adding = false; draw(); };
  $("#dc-qs", body).onclick = () => { S.show = S.show === "questions" ? null : "questions"; S.adding = false; draw(); };
  if (S.show === "claims") wireList(body, null);
  if (S.show === "questions") wireQuestions(body);
  wireEx();
  wires();
}

// The branches: drawn after layout, from where each title actually sits.
function wires() {
  const tree = $(".dc-tree", S.body);
  if (!tree) return;
  const svg = $(".dc-wires", tree), list = $(".dc-runs", tree);
  const items = [...list.children];
  const maxDepth = Math.max(0, ...items.map((li) => +li.dataset.depth));
  const narrow = tree.clientWidth < 560;
  const step = maxDepth ? Math.max(6, Math.min(20, Math.floor(Math.min(150, tree.clientWidth * (narrow ? 0.16 : 0.25)) / maxDepth))) : 20;
  const gutter = 16 + maxDepth * step + (narrow ? 14 : 28);
  tree.style.setProperty("--dc-gutter", `${gutter}px`);
  const at = new Map(items.map((li) => {
    const t = $(".dc-title", li);
    return [+li.dataset.run, { x: 16 + +li.dataset.depth * step, y: t.offsetTop - list.offsetTop + 10, li }];
  }));
  const out = [];
  // Farthest child first, so nearer siblings draw on top.
  const kids = [...at.entries()].filter(([id]) => { const p = S.byId.get(id).parent; return p && at.has(p); })
    .sort((a, b) => b[1].y - a[1].y);
  // No branches yet: a plain list, no dots.
  if (!kids.length) { tree.style.setProperty("--dc-gutter", "16px"); svg.setAttribute("width", 0); svg.innerHTML = ""; return; }
  for (const [id, c] of kids) {
    const p = at.get(S.byId.get(id).parent);
    out.push(`<path class="dc-line" d="M${p.x} ${p.y} V${c.y}"/><path class="dc-elbow dc-${S.driver.get(id)}" d="M${p.x} ${c.y} H${c.x}"/>`);
  }
  for (const [id, c] of at) {
    const d = S.driver.get(id);
    out.push(`<path class="dc-leader" d="M${c.x + 9} ${c.y} H${gutter - 10}"/>`);
    if (c.li.classList.contains("here")) out.push(`<circle class="dc-ring dc-${d}" cx="${c.x}" cy="${c.y}" r="8"/>`);
    out.push(`<circle class="dc-node dc-${d}" cx="${c.x}" cy="${c.y}" r="5"/>`);
  }
  svg.setAttribute("width", gutter);
  svg.setAttribute("height", list.offsetHeight);
  svg.innerHTML = out.join("");
  if (!ro) {
    ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { if (S && S.body.isConnected && $(".dc-tree", S.body)) wires(); });
    });
  }
  ro.disconnect();
  ro.observe(list);
}

// ---------- one run ----------

async function openNode(id) {
  S.node = id; S.adding = false; S.opened = new Set(); S.evidence = null;
  drawNode();
  try {
    S.evidence = evidenceOf(await B.api(`/experiments/${id}`));
    if (S.node === id) drawNode();
  } catch { /* linking then offers only what is already linked */ }
}

function claimRows(list, evidence) {
  return list.map((c) => {
    const b = badgeOf(c), open = S.opened.has(c.id);
    const owed = (c.challenges || []).some((x) => !x.answer);
    const meta = [claimTag(c), BASIS[c.basis] || "", owed ? "answer owed" : ""].filter(Boolean).join(" · ");
    return `<div class="dc-claim${c.status === "withdrawn" ? " withdrawn" : ""}" data-claim="${c.id}">
      <button class="bn-row dc-claim-row" data-toggle="${c.id}" aria-expanded="${open}">
        <span class="dc-claim-main"><span class="cl-text">${esc(c.text)}</span><span class="dc-meta">${esc(meta)}</span></span>
        <span class="cl-badge ${b.cls}">${esc(b.text)}</span>
        ${(c.rests_on || []).length ? `<span class="chips dc-ev">${c.rests_on.map((r) => `<span class="chip mini"><span class="dc-k">${esc(KIND[r.k] || r.k)}</span>${esc(r.label || r.id)}</span>`).join("")}</span>` : ""}
      </button>
      ${open ? `<div class="dc-work">${claimBody(c, { ai: S.ai, evidence, contacts: S.contacts, questions: S.questions, open: true })}</div>` : ""}
      <div class="err tiny cl-err"></div>
    </div>`;
  }).join("");
}

function addForm(label) {
  return S.adding ? `<div class="fz-panel dc-add">
      <textarea id="cl-new" rows="2" aria-label="${label}"></textarea>
      <div class="row cl-acts"><button class="sm" id="cl-add">Add</button><button class="quiet sm" id="cl-cancel">Cancel</button></div>
      <div class="err tiny" id="cl-add-err"></div></div>` : "";
}

function drawNode() {
  const { body } = S;
  const r = S.byId.get(S.node);
  const from = r.parent && S.byId.get(r.parent);
  const next = r.children.map((k) => S.byId.get(k)).filter(Boolean);
  const tile = (k, runs) => `<div class="dc-tile"><span class="dc-k">${k}</span>${runs.length
    ? runs.map((x) => `<button class="dc-tile-run" data-node="${x.id}">${S.hasDriver ? dot(x.id) : ""}${esc(x.title)}</button>`).join("")
    : `<span class="dc-none">None</span>`}</div>`;
  const list = [...liveClaims(r), ...S.claims.filter((c) => c.status === "withdrawn" && c.experiment_id === r.id)];
  const who = S.hasDriver ? (S.driver.get(r.id) === "assisted" ? "Agentic assistance" : "Yours") : "";
  body.innerHTML = `<div class="dc">
    <nav class="dc-crumb"><button class="link" id="dc-back">Decisions</button><span aria-hidden="true">/</span><span>${esc(r.title)}</span></nav>
    <div class="bn-head dc-node-head">
      <div><h2>${S.hasDriver ? dot(r.id) : ""}${esc(r.title)}</h2>
        <div class="dc-meta">${esc([outcomeOf(r), r.id === S.map.here ? "Now" : day(r.date), who].filter(Boolean).join(" · "))}</div></div>
      ${S.own != null ? "" : `<button class="ghost sm" id="dc-entry">Open entry</button>`}
    </div>
    <div class="dc-tiles">${tile("From", from ? [from] : [])}${tile("Next", next)}</div>
    <div class="bn-head dc-sub"><h3>Claims</h3><button class="quiet sm" id="dc-add">Add claim</button></div>
    ${addForm("New claim")}
    ${list.length ? `<div class="bn-list">${claimRows(list, S.evidence)}</div>` : `<p class="small muted">No claims yet.</p>`}
  </div>`;
  $("#dc-back", body).onclick = () => { S.node = null; draw(); };
  if ($("#dc-entry", body)) $("#dc-entry", body).onclick = () => {
    if (!S.openEntry) return;
    document.getElementById("modal").close();
    S.openEntry(r.id);
  };
  body.querySelectorAll("[data-node]").forEach((b) => b.onclick = () => openNode(+b.dataset.node));
  wireList(body, r.id);
}

// The claim rows, Add claim and every action inside an opened claim.
function wireList(root, experimentId) {
  const add = $("#dc-add", root);
  if (add) add.onclick = () => { S.adding = !S.adding; draw(); if (S.adding) $("#cl-new", S.body).focus(); };
  const cancel = $("#cl-cancel", root);
  if (cancel) cancel.onclick = () => { S.adding = false; draw(); };
  root.querySelectorAll("[data-toggle]").forEach((b) => b.onclick = () => {
    const id = +b.dataset.toggle;
    S.opened.has(id) ? S.opened.delete(id) : S.opened.add(id);
    draw();
  });
  wireClaims(root, { pid: S.pid, experimentId, ask: S.ask, contacts: S.contacts, done: () => { S.adding = false; return reload(); } });
}

// ---------- every claim, and the questions, from the counts under the tree ----------

function allClaims() {
  const live = S.claims.filter((c) => c.status !== "withdrawn"), gone = S.claims.filter((c) => c.status === "withdrawn");
  const list = [...live, ...gone];
  return `<div class="dc-all">
    <div class="bn-head dc-sub"><h3>Claims</h3><button class="quiet sm" id="dc-add">Add claim</button></div>
    ${addForm("New claim")}
    ${list.length ? `<div class="bn-list">${claimRows(list, null)}</div>` : `<p class="small muted">No claims yet.</p>`}
  </div>`;
}

function allQuestions() {
  const qs = openQuestions(S.questions);
  return `<div class="dc-all">
    <div class="bn-head dc-sub"><h3>Open questions</h3><button class="quiet sm" id="dc-qadd">Add question</button></div>
    ${S.adding ? `<div class="fz-panel dc-add"><input id="q-text" aria-label="Question"><input id="q-why" aria-label="Why it matters" placeholder="Why it matters">
      <div class="row cl-acts"><button class="sm" id="q-add">Add</button><button class="quiet sm" id="q-cancel">Cancel</button></div></div>` : ""}
    ${qs.length ? `<div class="bn-list">${qs.map((q) => `<div class="bn-row dc-q" data-q="${q.id}">
        <span class="dc-claim-main"><span>${esc(q.text)}</span>${q.yielded ? `<span class="dc-meta">${esc(q.yielded)}</span>` : q.why ? `<span class="dc-meta">${esc(q.why)}</span>` : ""}</span>
        <select class="q-st" aria-label="Status">${QSTATUS.map((s) => `<option value="${s}" ${s === (q.status || "open") ? "selected" : ""}>${s[0].toUpperCase() + s.slice(1)}</option>`).join("")}</select>
      </div>`).join("")}</div>` : `<p class="small muted">None open.</p>`}
    <div class="err" id="dc-q-err"></div>
  </div>`;
}

function wireQuestions(root) {
  const err = (e) => { $("#dc-q-err", root).textContent = e.message; };
  $("#dc-qadd", root).onclick = () => { S.adding = !S.adding; draw(); if (S.adding) $("#q-text", S.body).focus(); };
  if ($("#q-add", root)) {
    $("#q-add", root).onclick = () => B.api(`/projects/${S.pid}/questions`, "POST", { text: $("#q-text", root).value, why: $("#q-why", root).value, status: "open" })
      .then(() => { S.adding = false; return reload(); }, err);
    $("#q-cancel", root).onclick = () => { S.adding = false; draw(); };
  }
  root.querySelectorAll("[data-q]").forEach((row) => {
    $(".q-st", row).onchange = async (e) => {
      const body = { status: e.target.value };
      if (body.status === "yielded" && S.ask) {
        const t = await S.ask("What did following this question give you?");
        if (t == null) { e.target.value = S.questions.find((q) => String(q.id) === row.dataset.q)?.status || "open"; return; }
        if (t) body.yielded = t;
      }
      B.api(`/questions/${row.dataset.q}`, "PUT", body).then(reload, err);
    };
  });
}
