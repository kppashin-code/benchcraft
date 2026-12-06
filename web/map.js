// The decision map: one column from the first run to where you are now. Each row is a run, its
// outcome and what came next. Runs that branched off fold to one line under the run they left.
import * as B from "./lib/backend.js";
import { decisionMap } from "./lib/cycle.js";
import { openClaims } from "./claims.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 ? `${+d[2]} ${MONTHS[+d[1] - 1]}` : ""; };
const OUTCOME = { held: "Held", partly: "Partly held", overturned: "Overturned" };

let S = null;

export async function openMap(projectId, { openEntry, ai, ask, hereId } = {}) {
  const modal = document.getElementById("modal");
  modal.classList.add("wide");
  const body = $("#modal-body");
  body.innerHTML = `<h2>Decision map</h2><p class="small muted">Loading</p>`;
  if (!modal.open) modal.showModal();
  try {
    const pid = projectId ?? ((await B.api("/projects"))[0] || {}).id;
    const [experiments, folders, claims, questions] = await Promise.all([
      B.api(`/projects/${pid}/experiments`), B.api(`/projects/${pid}/folders`), B.api(`/projects/${pid}/claims`), B.api(`/projects/${pid}/questions`),
    ]);
    const map = decisionMap({ experiments, folders, claims, questions }, hereId ?? null);
    S = { pid, map, byId: new Map(map.runs.map((r) => [r.id, r])), here: map.here, openEntry, ai, ask, body, qs: false };
    draw();
  } catch (e) {
    body.innerHTML = `<h2>Decision map</h2><div class="err">${esc(e.message)}</div>`;
  }
}

// The run to follow down from a run: the child on the way to "here", else the latest child.
function path() {
  const chain = [];
  const seen = new Set();
  for (let r = S.byId.get(S.here); r && !seen.has(r.id); r = r.parent && S.byId.get(r.parent)) { seen.add(r.id); chain.unshift(r); }
  // Carry on below "here" when it has children, following the newest.
  for (let r = chain[chain.length - 1]; r && r.children.length;) {
    const next = S.byId.get(r.children[r.children.length - 1]);
    if (!next || seen.has(next.id)) break;
    seen.add(next.id); chain.push(next); r = next;
  }
  return chain;
}

function row(r, next, isHere) {
  const out = r.verdict ? OUTCOME[r.verdict] : r.read ? "No outcome yet" : "Running";
  const line = next ? `${out} · then ${next.title}` : out;
  const off = r.children.filter((k) => !next || k !== next.id).map((k) => S.byId.get(k)).filter(Boolean);
  return `<li class="dm-row${isHere ? " here" : ""}">
    <span class="dm-dot" aria-hidden="true"></span>
    <button class="dm-open" data-open="${r.id}">
      <span class="dm-date">${isHere ? "Now" : esc(day(r.date))}</span>
      <span class="dm-title">${esc(r.title)}</span>
      <span class="dm-line">${esc(line)}</span>
    </button>
    ${off.length ? `<details class="dm-fold"><summary>${off.length} ${off.length === 1 ? "branch" : "branches"} not taken</summary>
      ${off.map((k) => `<button class="dm-alt" data-follow="${k.id}">${esc(k.title)}<span>${esc(day(k.date))}</span></button>`).join("")}</details>` : ""}
  </li>`;
}

function draw() {
  const { body, map } = S;
  if (!map.runs.length) {
    body.innerHTML = `<h2>Decision map</h2><p class="small muted">No entries yet.</p>`;
    return;
  }
  const chain = path();

  const top = chain[0];
  const others = map.runs.filter((r) => !r.parent && r.id !== top.id);
  const hereIdx = chain.findIndex((r) => r.id === map.here);
  body.innerHTML = `<div class="dm">
    <h2>Decision map</h2>
    <ol class="dm-list">${chain.map((r, i) => row(r, chain[i + 1], i === hereIdx)).join("")}</ol>
    ${others.length ? `<details class="dm-fold dm-others"><summary>${others.length} other ${others.length === 1 ? "line" : "lines"}</summary>
      ${others.map((r) => `<button class="dm-alt" data-follow="${r.id}">${esc(r.title)}<span>${esc(day(r.date))}</span></button>`).join("")}</details>` : ""}
    <div class="dm-counts">
      <button class="dm-count" id="dm-claims"><b>${map.claims.length}</b>Claims</button>
      <button class="dm-count" id="dm-qs" aria-expanded="${S.qs}"><b>${map.questions.length}</b>Open questions</button>
    </div>
    ${S.qs ? `<ul class="dm-qs">${map.questions.map((q) => `<li>${esc(q.text)}</li>`).join("") || `<li class="muted">None</li>`}</ul>` : ""}
  </div>`;
  body.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => {
    if (!S.openEntry) return;
    document.getElementById("modal").close();
    S.openEntry(+b.dataset.open);
  });
  // Following a branch makes its newest run the end of the column.
  body.querySelectorAll("[data-follow]").forEach((b) => b.onclick = () => {
    let r = S.byId.get(+b.dataset.follow);
    const seen = new Set();
    while (r && r.children.length && !seen.has(r.id)) { seen.add(r.id); r = S.byId.get(r.children[r.children.length - 1]); }
    S.here = r ? r.id : +b.dataset.follow;
    draw();
  });
  $("#dm-claims", body).onclick = () => openClaims(S.pid, { ai: S.ai, ask: S.ask, openEntry: S.openEntry });
  $("#dm-qs", body).onclick = () => { S.qs = !S.qs; draw(); };
}
