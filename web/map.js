// The decision map: every run as a branch of one tree, with outcomes, claims and open questions on
// it, and the selected run's timeline opening under the tree. Built from the existing routes.
import * as B from "./lib/backend.js";
import { decisionMap, layoutTree } from "./lib/cycle.js";
import { openClaims } from "./claims.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 ? `${+d[2]} ${MONTHS[+d[1] - 1]}` : ""; };
const cut = (t, n) => { t = String(t || ""); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
const OUTCOME = { held: "held", partly: "partly held", overturned: "overturned" };
// Only these reach a class name; anything else an import carries reads as "own".
const KIND = (c) => ({ own: "own", relied: "relied", agent: "agent" })[c.basis] || "own";
const BASIS = (c) => c.basis === "relied" ? `relying on ${c.relied_on || "someone"}` : c.basis === "agent" ? "first suggested by AI" : "yours";
const REDUCED = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Grid sizes in SVG units. Labels sit to the right of each node, markers under the label.
const RUN = { col: 196, row: 76, left: 40, top: 40, title: 24 };
const PIECE = { col: 260, row: 118, left: 60, top: 32 };

let S = null;

export async function openMap(projectId, { openEntry, ai, ask, hereId } = {}) {
  // A map opened before keeps its resize watcher until it is let go here.
  if (S && S.ro) { S.ro.disconnect(); S.ro = null; }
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
    S = { pid, map, byId: new Map(map.runs.map((r) => [r.id, r])), view: "here", sel: map.here, piece: null,
      hist: new Map(), ev: null, cam: null, openEntry, ai, ask, body };
    draw();
  } catch (e) {
    body.innerHTML = `<h2>Decision map</h2><div class="err">${esc(e.message)}</div>`;
  }
}

// ---------- drawing ----------

function draw() {
  const { body, map } = S;
  if (!map.runs.length) {
    body.innerHTML = `<h2>Decision map</h2><p class="small muted">No entries yet. Each entry, and each one started from it, shows here as a branch.</p>`;
    return;
  }
  body.innerHTML = `<h2>Decision map</h2>
    <div class="map">
      <div class="map-bar">
        <div class="chips map-views" role="tablist">${[["here", "Here"], ["project", "Project"]].map(([k, l]) =>
          `<button class="chip fz-tab ${S.view === k ? "on" : ""}" role="tab" aria-selected="${S.view === k}" data-view="${k}">${l}</button>`).join("")}</div>
        <span class="map-zoom">
          <button class="icon" data-zoom="out" aria-label="Zoom out" title="Zoom out"><i data-lucide="minus"></i></button>
          <button class="icon" data-zoom="in" aria-label="Zoom in" title="Zoom in"><i data-lucide="plus"></i></button>
          <button class="icon" data-zoom="fit" aria-label="Fit to view" title="Fit to view"><i data-lucide="scan"></i></button>
        </span>
      </div>
      <div class="map-frame"><svg class="map-svg" role="group" aria-label="${S.view === "here" ? "Runs as a tree" : "Folders as a tree"}">${S.view === "here" ? runTree() : pieceTree()}</svg></div>
      <div class="map-open" id="map-open"></div>
      ${S.view === "here" ? lists() : ""}
      ${key()}
    </div>`;
  wire();
  drawOpen();
  if (window.BenchShell) window.BenchShell.paintIcons(body);
}

const runXY = (p) => ({ x: RUN.left + p.x * RUN.col, y: RUN.top + p.y * RUN.row });
const pieceXY = (p) => ({ x: PIECE.left + p.x * PIECE.col, y: PIECE.top + p.y * PIECE.row });

// Elbow branches: a stem down from the parent, a bar across its children, a drop to each child.
function elbows(items, at, down, up) {
  let d = "";
  for (const it of items) {
    const ks = items.filter((k) => k.parent === it.id);
    if (!ks.length) continue;
    const p = at(it.id), mid = p.y + down + (at(ks[0].id).y - up - p.y - down) / 2;
    const xs = ks.map((k) => at(k.id).x);
    d += `M${p.x} ${p.y + down} V${mid} M${Math.min(p.x, ...xs)} ${mid} H${Math.max(p.x, ...xs)} `;
    for (const k of ks) d += `M${at(k.id).x} ${mid} V${at(k.id).y - up} `;
  }
  return d ? `<path class="map-branch" d="${d}"/>` : "";
}

function marks(x, y, r) {
  const cs = r.claims.map((n) => S.map.claims[n - 1]);
  let out = "", at = x;
  for (const c of cs) {
    out += `<g class="map-mk ${KIND(c)}"><rect x="${at}" y="${y}" width="16" height="16" rx="3"/><text x="${at + 8}" y="${y + 11.5}">${c.n}</text></g>`;
    at += 20;
  }
  for (const n of r.questions) {
    out += `<g class="map-q"><rect x="${at}" y="${y}" width="24" height="16" rx="3"/><text x="${at + 12}" y="${y + 11.5}">Q${n}</text></g>`;
    at += 28;
  }
  return out;
}

function runTree() {
  const { pos, width, depth } = layoutTree(S.map.runs);
  const at = (id) => runXY(pos[id]);
  const rootQs = S.map.questions.filter((q) => q.root);
  const shift = rootQs.length ? 30 : 0;
  const atS = (id) => { const p = at(id); return { x: p.x, y: p.y + shift }; };
  let s = "";
  if (rootQs.length) {
    let x = RUN.left - 12;
    for (const q of rootQs) { s += `<g class="map-q"><rect x="${x}" y="6" width="24" height="16" rx="3"/><text x="${x + 12}" y="17.5">Q${q.n}</text><title>${esc(q.text)}</title></g>`; x += 28; }
    s += `<text class="map-sub" x="${x + 4}" y="18">not tied to a run</text>`;
  }
  s += elbows(S.map.runs, atS, 7, 7);
  for (const r of S.map.runs) {
    const { x, y } = atS(r.id);
    const here = r.id === S.map.here, sel = r.id === S.sel;
    const sub = `${day(r.date)}${r.ended ? " · ended" : ""}${here ? " · you are here" : ""}`;
    s += `<g class="map-node${sel ? " sel" : ""}" data-run="${r.id}" tabindex="0" role="button"
        aria-label="${esc(r.title)}, ${esc(r.verdict ? OUTCOME[r.verdict] : "no outcome yet")}${here ? ", you are here" : ""}" aria-pressed="${sel}">
      <rect class="map-hit" x="${x - 16}" y="${y - 16}" width="${RUN.col - 14}" height="${r.claims.length || r.questions.length ? 60 : 40}" rx="6"/>
      ${here ? `<circle class="map-here" cx="${x}" cy="${y}" r="11"/>` : ""}
      <circle class="map-dot ${r.verdict ? `v-${r.verdict}` : "v-none"}" cx="${x}" cy="${y}" r="${r.verdict ? 6 : 5.5}"/>
      ${r.ended ? `<line class="map-end" x1="${x - 7}" y1="${y + 12}" x2="${x + 7}" y2="${y + 12}"/>` : ""}
      <text class="map-label" x="${x + 16}" y="${y - 1}">${esc(cut(r.title, RUN.title))}</text>
      <text class="map-sub" x="${x + 16}" y="${y + 13}">${esc(sub)}</text>
      ${marks(x + 16, y + 20, r)}
      <title>${esc(r.title)}</title></g>`;
  }
  S.content = { w: RUN.left + Math.max(width - 1, 0) * RUN.col + RUN.col, h: RUN.top + shift + Math.max(depth - 1, 0) * RUN.row + 64 };
  S.at = atS;
  return s;
}

function pieceTree() {
  const pieces = S.map.pieces;
  const { pos, width, depth } = layoutTree(pieces);
  const half = (p) => Math.min(18 + p.runs.length * 5, 56);
  const at = (id) => pieceXY(pos[id]);
  const base = (id) => { const p = at(id); return { x: p.x, y: p.y }; };
  let s = "";
  // Branches leave from a wedge's base and arrive at a wedge's tip.
  let d = "";
  for (const p of pieces) {
    const ks = pieces.filter((k) => k.parent === p.id);
    if (!ks.length) continue;
    const a = at(p.id), mid = a.y + 52 + (at(ks[0].id).y - a.y - 52) / 2;
    const xs = ks.map((k) => at(k.id).x);
    d += `M${a.x} ${a.y + 52} V${mid} M${Math.min(a.x, ...xs)} ${mid} H${Math.max(a.x, ...xs)} `;
    for (const k of ks) d += `M${at(k.id).x} ${mid} V${at(k.id).y} `;
  }
  if (d) s += `<path class="map-branch" d="${d}"/>`;
  const herePiece = S.map.piece_of[S.map.here];
  for (const p of pieces) {
    const { x, y } = base(p.id), w = half(p), sel = p.id === S.piece;
    const claims = new Set(p.runs.flatMap((id) => S.byId.get(id).claims)).size;
    const sub = `${p.runs.length} run${p.runs.length === 1 ? "" : "s"} · ${day(p.from)}${p.to !== p.from ? `–${day(p.to)}` : ""}${claims ? ` · ${claims} claim${claims === 1 ? "" : "s"}` : ""}${p.ended ? " · all ended" : ""}`;
    s += `<g class="map-piece${sel ? " sel" : ""}" data-piece="${p.id}" tabindex="0" role="button" aria-label="${esc(p.name)}, ${esc(sub)}" aria-pressed="${sel}">
      <rect class="map-hit" x="${x - w - 8}" y="${y - 8}" width="${w + PIECE.col - 40}" height="68" rx="6"/>
      <path class="map-wedge" d="M${x} ${y} L${x - w} ${y + 52} L${x + w} ${y + 52} Z"/>
      ${p.id === herePiece ? `<circle class="map-here" cx="${x}" cy="${y + 36}" r="7"/>` : ""}
      <text class="map-label" x="${x + w + 12}" y="${y + 14}">${esc(cut(p.name, 26))}</text>
      <text class="map-sub" x="${x + w + 12}" y="${y + 28}">${esc(sub)}${p.id === herePiece ? " · you are here" : ""}</text>
      ${p.verdicts.slice(0, 14).map((v, i) => `<circle class="map-dot ${v ? `v-${v}` : "v-none"}" cx="${x + w + 16 + i * 11}" cy="${y + 42}" r="${v ? 4 : 3.5}"/>`).join("")}
      <title>${esc(p.name)}</title></g>`;
  }
  S.content = { w: PIECE.left + Math.max(width - 1, 0) * PIECE.col + PIECE.col, h: PIECE.top + Math.max(depth - 1, 0) * PIECE.row + 76 };
  S.at = (id) => { const a = at(id); return { x: a.x, y: a.y + 26 }; };
  return s;
}

function lists() {
  const cs = S.map.claims, qs = S.map.questions;
  const runs = (ids) => ids.length ? ` · ${ids.length === 1 ? "1 run" : `${ids.length} runs`}` : " · not placed on a run";
  return `<div class="map-lists">
    <div><div class="map-h"><span>Claims</span><button class="quiet sm" id="map-claims">All claims</button></div>
      ${cs.map((c) => `<button class="map-row" data-focus="${c.runs[0] || ""}" ${c.runs.length ? "" : "disabled"}>
        <span class="map-tag ${KIND(c)}">${c.n}</span><span>${esc(c.text)}<span class="muted"> · ${esc(BASIS(c))}${runs(c.runs)}</span></span></button>`).join("")
        || `<p class="tiny muted">No claims yet.</p>`}</div>
    <div><div class="map-h"><span>Open questions</span></div>
      ${qs.map((q) => `<button class="map-row" data-focus="${q.runs[0] || ""}" ${q.runs.length ? "" : "disabled"}>
        <span class="map-tag q">Q${q.n}</span><span>${esc(q.text)}<span class="muted"> · ${esc(q.status)}${q.root ? " · not tied to a run" : ""}</span></span></button>`).join("")
        || `<p class="tiny muted">No open questions.</p>`}</div>
  </div>`;
}

const key = () => `<div class="map-key tiny muted">
  <span><i class="map-kd v-held"></i>held</span><span><i class="map-kd v-partly"></i>partly</span><span><i class="map-kd v-overturned"></i>overturned</span>
  <span><i class="map-kd v-none"></i>no outcome</span><span><i class="map-kend"></i>ended</span><span><i class="map-khere"></i>you are here</span>
  <span><i class="map-ktag"></i>claim</span><span><i class="map-ktag q"></i>open question</span></div>`;

// ---------- the panel under the tree ----------

const ICON = { entry: "flag", note: "notebook-pen", removed: "eraser", reading: "lock", advice: "user", stock: "flask-conical", data: "chart-column" };
const chipOf = (e) => {
  if (e.kind === "opinion") return e.what === "second opinion" ? ["sparkles", "ai"] : ["scale", ""];
  if (e.kind === "reading" && e.what.startsWith("outcome")) return ["scale", ""];
  return [ICON[e.kind] || "circle", e.kind === "advice" ? "third" : ""];
};

async function drawOpen() {
  const box = $("#map-open", S.body);
  if (!box) return;
  if (S.view === "project") {
    const p = S.map.pieces.find((x) => x.id === S.piece);
    if (!p) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = `<div class="map-oh"><b>${esc(p.name)}</b><span class="tiny muted">${p.runs.length} run${p.runs.length === 1 ? "" : "s"} · ${day(p.from)}${p.to !== p.from ? `–${day(p.to)}` : ""}</span></div>
      <div class="map-runs">${p.runs.map((id) => S.byId.get(id)).map((r) => `<button class="map-run" data-go="${r.id}">
        <i class="map-kd ${r.verdict ? `v-${r.verdict}` : "v-none"}"></i><span><span class="map-rt">${esc(r.title)}</span>
        <span class="tiny muted">${esc(r.verdict ? OUTCOME[r.verdict] : "no outcome yet")}${r.ended ? " · ended" : r.children.length ? ` · led to ${r.children.length} run${r.children.length === 1 ? "" : "s"}` : ""}</span></span></button>`).join("")}</div>`;
    box.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => { S.view = "here"; S.sel = +b.dataset.go; S.cam = null; S.ev = null; S.moved = false; draw(); });
    notch();
    return;
  }
  const r = S.byId.get(S.sel);
  if (!r) { box.hidden = true; return; }
  box.hidden = false;
  const meta = [r.folder, day(r.date), r.verdict ? OUTCOME[r.verdict] : r.read ? "no outcome yet" : "no reading yet", r.ended ? "ended" : ""].filter(Boolean).join(" · ");
  box.innerHTML = `<div class="map-oh"><b>${esc(r.title)}</b><span class="tiny muted">${esc(meta)}</span>
      ${S.openEntry ? `<button class="ghost sm" id="map-entry">Open entry</button>` : ""}</div>
    <div class="map-tl"><p class="tiny muted">Loading the timeline</p></div>`;
  if ($("#map-entry", box)) $("#map-entry", box).onclick = () => { document.getElementById("modal").close(); S.openEntry(r.id); };
  notch();
  let rows = S.hist.get(r.id);
  if (!rows) {
    try { rows = await B.api(`/experiments/${r.id}/history`); S.hist.set(r.id, rows); }
    catch (e) { $(".map-tl", box).innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
  }
  if (S.sel !== r.id || !box.isConnected) return;
  if (S.ev == null || S.ev >= rows.length) S.ev = rows.length - 1;
  timeline(box, rows);
}

function timeline(box, rows) {
  const tl = $(".map-tl", box);
  if (!rows.length) { tl.innerHTML = `<p class="tiny muted">Nothing recorded yet.</p>`; return; }
  const ms = (e) => Date.parse(e.at) || 0;
  let strip = "";
  rows.forEach((e, i) => {
    if (i && ms(e) - ms(rows[i - 1]) > 2 * 864e5) strip += `<span class="map-gap" aria-hidden="true"></span>`;
    const [ic, cls] = chipOf(e);
    strip += `<button class="map-chip ${cls}${i === S.ev ? " sel" : ""}" data-ev="${i}" aria-label="${esc(e.what)}, ${day(e.at)}" aria-pressed="${i === S.ev}" title="${esc(e.what)} · ${day(e.at)}"><i data-lucide="${ic}"></i></button>`;
  });
  const dates = [...new Set([rows[0], rows[Math.floor((rows.length - 1) / 2)], rows[rows.length - 1]].map((e) => day(e.at)))];
  const e = rows[S.ev], [, cls] = chipOf(e);
  tl.innerHTML = `<div class="map-strip-row">
      <button class="icon" data-step="first" aria-label="First event" title="First event"><i data-lucide="chevrons-left"></i></button>
      <button class="icon" data-step="prev" aria-label="Previous event" title="Previous event"><i data-lucide="chevron-left"></i></button>
      <div class="map-strip" tabindex="0" aria-label="Timeline, ${rows.length} events">${strip}<span class="map-head" aria-hidden="true"></span></div>
      <button class="icon" data-step="next" aria-label="Next event" title="Next event"><i data-lucide="chevron-right"></i></button>
      <button class="icon" data-step="last" aria-label="Last event" title="Last event"><i data-lucide="chevrons-right"></i></button>
    </div>
    <div class="map-dates tiny muted">${dates.map((d) => `<span>${d}</span>`).join("")}</div>
    <div class="map-ev ${cls}"><div class="tiny muted">${esc(e.what)} · ${day(e.at)} · ${S.ev + 1} of ${rows.length}</div>${e.detail ? `<p class="small">${esc(cut(e.detail, 600))}</p>` : ""}</div>`;
  const go = (i) => { S.ev = Math.max(0, Math.min(rows.length - 1, i)); timeline(box, rows); const st = $(".map-strip", box); st && st.focus({ preventScroll: true }); };
  tl.querySelectorAll("[data-ev]").forEach((b) => b.onclick = () => go(+b.dataset.ev));
  tl.querySelectorAll("[data-step]").forEach((b) => b.onclick = () => go({ first: 0, prev: S.ev - 1, next: S.ev + 1, last: rows.length - 1 }[b.dataset.step]));
  $(".map-strip", tl).onkeydown = (k) => {
    const to = { ArrowLeft: S.ev - 1, ArrowRight: S.ev + 1, Home: 0, End: rows.length - 1 }[k.key];
    if (to !== undefined) { k.preventDefault(); go(to); }
  };
  if (window.BenchShell) window.BenchShell.paintIcons(tl);
  const st = $(".map-strip", tl), chip = $(".map-chip.sel", tl), head = $(".map-head", tl);
  head.style.left = `${chip.offsetLeft + chip.offsetWidth / 2}px`;
  if (chip.offsetLeft < st.scrollLeft || chip.offsetLeft + chip.offsetWidth > st.scrollLeft + st.clientWidth) st.scrollLeft = chip.offsetLeft - st.clientWidth / 2;
}

// ---------- camera: zoom and pan by changing the SVG viewBox ----------

function frameSize() { const f = $(".map-frame", S.body); return { W: f.clientWidth || 640, H: f.clientHeight || 320 }; }
const fitScale = () => { const { W, H } = frameSize(); return Math.min(1, W / (S.content.w + 20), H / (S.content.h + 20)); };

function defaultCam() {
  const { W, H } = frameSize();
  if (S.view === "project") { const k = fitScale(); return { cx: S.content.w / 2, cy: S.content.h / 2, k }; }
  const p = S.at(S.sel ?? S.map.here);
  // Zoomed in on the selected run: its parent above it, its children below. A tree that fits is shown whole.
  if (S.content.w <= W && S.content.h <= H) return { cx: S.content.w / 2, cy: S.content.h / 2, k: 1 };
  // Start the view just above a row, so no row is cut in half: two rows above the run when they fit.
  const above = Math.min(Math.floor((p.y - RUN.top) / RUN.row), Math.max(0, Math.floor((H - 70) / RUN.row) - 2), 2);
  const top = Math.min(p.y - above * RUN.row - 28, Math.max(0, S.content.h - H));
  return { cx: Math.min(Math.max(p.x + RUN.col / 2 - 20, W / 2), Math.max(S.content.w - W / 2, W / 2)), cy: Math.max(top, 0) + H / 2, k: 1 };
}

function applyCam() {
  const svg = $(".map-svg", S.body);
  if (!svg) return;
  const { W, H } = frameSize(), c = S.cam, w = W / c.k, h = H / c.k;
  svg.setAttribute("viewBox", `${c.cx - w / 2} ${c.cy - h / 2} ${w} ${h}`);
  notch();
}

function moveCam(to) {
  const from = S.cam;
  S.moved = true;
  if (!from || REDUCED()) { S.cam = to; applyCam(); return; }
  const t0 = performance.now(), ease = (t) => 1 - Math.pow(1 - t, 3);
  const step = (now) => {
    const t = Math.min(1, (now - t0) / 180), e = ease(t);
    S.cam = { cx: from.cx + (to.cx - from.cx) * e, cy: from.cy + (to.cy - from.cy) * e, k: from.k + (to.k - from.k) * e };
    applyCam();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Point the panel's notch at the selected run or folder.
function notch() {
  const box = $("#map-open", S.body), svg = $(".map-svg", S.body);
  if (!box || !svg || !S.cam) return;
  const id = S.view === "here" ? S.sel : S.piece;
  if (id == null) return;
  const { W } = frameSize(), vb = svg.viewBox.baseVal, p = S.at(id);
  const x = (p.x - vb.x) * (W / vb.width);
  box.style.setProperty("--at", `${Math.max(18, Math.min(W - 18, x))}px`);
}

function focusRun(id, { keepCam } = {}) {
  S.sel = id; S.ev = null;
  S.body.querySelectorAll(".map-node").forEach((g) => { const on = +g.dataset.run === id; g.classList.toggle("sel", on); g.setAttribute("aria-pressed", on); });
  if (!keepCam) {
    const { W, H } = frameSize(), p = S.at(id), w = W / S.cam.k, h = H / S.cam.k;
    const vx = S.cam.cx - w / 2, vy = S.cam.cy - h / 2;
    if (p.x < vx + 20 || p.x + RUN.col - 20 > vx + w || p.y < vy + 20 || p.y > vy + h - 40) moveCam({ ...S.cam, cx: p.x + RUN.col / 2 - 20, cy: p.y + 10 });
  }
  drawOpen();
}

function wire() {
  const body = S.body;
  S.cam = S.cam || defaultCam();
  applyCam();
  body.querySelectorAll("[data-view]").forEach((b) => b.onclick = () => {
    if (S.view === b.dataset.view) return;
    S.view = b.dataset.view; S.cam = null; S.ev = null; S.moved = false;
    if (S.view === "project") S.piece = S.piece ?? S.map.piece_of[S.sel];
    draw();
  });
  body.querySelectorAll("[data-zoom]").forEach((b) => b.onclick = () => {
    const z = b.dataset.zoom;
    if (z === "fit") { const k = fitScale(); moveCam({ cx: S.content.w / 2, cy: S.content.h / 2, k }); return; }
    moveCam({ ...S.cam, k: Math.max(0.3, Math.min(2.5, S.cam.k * (z === "in" ? 1.25 : 0.8))) });
  });
  const pick = (g) => {
    if (g.dataset.run) focusRun(+g.dataset.run, { keepCam: true });
    else { S.piece = +g.dataset.piece; body.querySelectorAll(".map-piece").forEach((x) => { const on = x === g; x.classList.toggle("sel", on); x.setAttribute("aria-pressed", on); }); drawOpen(); }
  };
  body.querySelectorAll(".map-node, .map-piece").forEach((g) => {
    g.onclick = () => { if (!S.dragged) pick(g); };
    g.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(g); return; }
      if (!g.dataset.run) return;
      const r = S.byId.get(+g.dataset.run), sibs = r.parent ? S.byId.get(r.parent).children : S.map.runs.filter((x) => !x.parent).map((x) => x.id);
      const to = { ArrowUp: r.parent, ArrowDown: r.children[0], ArrowLeft: sibs[sibs.indexOf(r.id) - 1], ArrowRight: sibs[sibs.indexOf(r.id) + 1] }[e.key];
      if (to) { e.preventDefault(); focusRun(to); $(`.map-node[data-run="${to}"]`, body).focus(); }
    };
  });
  body.querySelectorAll(".map-row[data-focus]").forEach((b) => b.onclick = () => { if (b.dataset.focus) focusRun(+b.dataset.focus); });
  const all = $("#map-claims", body);
  if (all) all.onclick = () => openClaims(S.pid, { ai: S.ai, ask: S.ask, openEntry: S.openEntry });

  // Drag the background to pan.
  const svg = $(".map-svg", body);
  svg.onpointerdown = (e) => {
    if (e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY, cx: S.cam.cx, cy: S.cam.cy };
    S.dragged = false;
    const move = (m) => {
      const dx = m.clientX - start.x, dy = m.clientY - start.y;
      if (!S.dragged && Math.hypot(dx, dy) < 4) return;
      if (!S.dragged) { S.dragged = true; svg.setPointerCapture(e.pointerId); svg.classList.add("panning"); }
      S.moved = true;
      S.cam = { ...S.cam, cx: start.cx - dx / S.cam.k, cy: start.cy - dy / S.cam.k };
      applyCam();
    };
    const up = () => { svg.removeEventListener("pointermove", move); svg.classList.remove("panning"); setTimeout(() => { S.dragged = false; }, 0); };
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerup", up, { once: true });
    svg.addEventListener("pointercancel", up, { once: true });
  };

  if (S.ro) S.ro.disconnect();
  // Until the researcher pans or zooms, a resize keeps the default framing.
  S.ro = new ResizeObserver(() => { if (!$(".map-svg", body)) { S.ro.disconnect(); return; } if (!S.moved) S.cam = defaultCam(); applyCam(); });
  S.ro.observe($(".map-frame", body));
}
