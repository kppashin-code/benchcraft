import * as PF from "./lib/platform.js";
import * as B from "./lib/backend.js";
import * as Dfiles from "./lib/datafiles.js";
import { showTodos } from "./todo.js";
import { showFreezer } from "./freezer.js";
import { openSlides } from "./slides.js";
import { showToday } from "./today.js";
import { showLab } from "./lab.js";
import * as Claims from "./claims.js";
import { showProtocols } from "./protocols.js";
import { showWeek } from "./week.js";
import { renderRunSheet, wireRunSheet } from "./runsheet.js";
import { renderDiagnosis, wireDiagnosis, echoOf, ECHO_FLAG } from "./diagnose.js";
import { showRecord } from "./record.js";
import { startMemo, recording } from "./recorder.js";
const { renderClaimsCard, wireClaims, evidenceOf } = Claims;

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ul = (items, cls) =>
  `<ul class="ev ${cls}">${(items || []).map(i => `<li>${esc(i)}</li>`).join("")}</ul>`;
const pad2 = (n) => String(n).padStart(2, "0");
const SPIN = `<span class="spin"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6" opacity=".25"/>
  <path d="M8 2a6 6 0 0 1 6 6"/></svg></span>`;
const LOCK_OPEN = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"
  stroke-linecap="round"><rect x="3" y="7.5" width="10" height="7" rx="1.6"/>
  <path d="M5.6 7.5V5a2.4 2.4 0 0 1 4.8-.3"/></svg>`;
const LOCK_SHUT = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"
  stroke-linecap="round"><rect x="3" y="7.5" width="10" height="7" rx="1.6"/>
  <path d="M5.6 7.5V5a2.4 2.4 0 0 1 4.8 0v2.5"/></svg>`;
const TRASH = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"
  stroke-linecap="round"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.6 9.5h6.8L12 4"/></svg>`;
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The outcome of a run as a mark: worked, partly, did not work, or not marked yet. Shape as well as colour.
const STATUS_LABEL = { worked: "Worked", partly: "Partly worked", failed: "Did not work", "": "Not marked yet" };
function statusIcon(st, cause) {
  const box = (inner) => `<svg class="st" viewBox="0 0 14 14" aria-hidden="true">${inner}</svg>`;
  if (st === "worked") return box(`<circle cx="7" cy="7" r="6" fill="var(--eucalyptus)"/><path d="M4.3 7.2l1.8 1.8 3.6-3.8" fill="none" stroke="var(--canvas)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (st === "partly") return box(`<circle cx="7" cy="7" r="5.3" fill="none" stroke="var(--amber)" stroke-width="1.5"/><path d="M7 1.7a5.3 5.3 0 0 1 0 10.6z" fill="var(--amber)"/>`);
  if (st === "failed") return box(cause
    ? `<circle cx="7" cy="7" r="6" fill="var(--rust)"/><circle cx="7" cy="7" r="2.2" fill="var(--canvas)"/>`
    : `<circle cx="7" cy="7" r="6" fill="var(--rust)"/><path d="M4.9 4.9l4.2 4.2M9.1 4.9l-4.2 4.2" stroke="var(--canvas)" stroke-width="1.6" stroke-linecap="round"/>`);
  return box(`<circle cx="7" cy="7" r="5.3" fill="none" stroke="var(--rule-strong)" stroke-width="1.4" stroke-dasharray="2.2 2"/>`);
}
const PI = (d) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const PICON = {
  outcome: PI(`<circle cx="8" cy="8" r="5.6"/><path d="M8 2.4v11.2"/>`),
  started: PI(`<rect x="2" y="3" width="12" height="11" rx="1.6"/><path d="M2 6.5h12M5.5 1.8v2.4M10.5 1.8v2.4"/>`),
  protocol: PI(`<path d="M4 2.2h8v11.6H4z"/><path d="M6 5h4M6 7.5h4M6 10h2.4"/>`),
  motivation: PI(`<circle cx="8" cy="8" r="5.6"/><path d="M6.4 6.3a1.7 1.7 0 1 1 2.3 1.6c-.5.2-.7.6-.7 1.1v.4M8 11.2h.01"/>`),
  folder: PI(`<path d="M2 4.2a1 1 0 0 1 1-1h3l1.4 1.6H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/>`),
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDate = (iso) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 ? `${+d[2]} ${MONTHS[+d[1] - 1]}` : ""; };
const longDate = (iso) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 ? `${+d[2]} ${MONTHS[+d[1] - 1]} ${d[0]}` : ""; };

const MIC = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><rect x="5.6" y="1.8" width="4.8" height="8" rx="2.4"/><path d="M3.4 7.6a4.6 4.6 0 0 0 9.2 0M8 12.2v2"/></svg>`;

// Starts a memo filed against the entry open now, even if you move on while it records.
function recordMemo() {
  if (!EXP || recording()) return;
  const into = { id: EXP.id, title: EXP.title };
  document.querySelectorAll("[data-rec]").forEach(b => { b.disabled = true; });
  startMemo({
    where: into.title,
    save: async (file, seconds) => {
      const out = await B.uploadRecording(into.id, file, { duration_s: seconds });
      if (EXP && EXP.id === into.id) { EXP = out.experiment; if (PAGE === "notebook") render(); if (TAB === "voice") renderRail(); }
      reloadLog();
    },
    onEnd: () => document.querySelectorAll("[data-rec]").forEach(b => { b.disabled = false; }),
  }).finally(() => { if (!recording()) document.querySelectorAll("[data-rec]").forEach(b => { b.disabled = false; }); });
}

function withHighlights(text) {
  const hs = ((EXP && EXP.highlights) || []).map(h => h.body)
    .filter(Boolean).sort((a, b) => b.length - a.length);
  let out = esc(text);
  for (const h of hs) {
    out = out.replace(new RegExp(rx(esc(h)), "gi"), m => `<mark>${m}</mark>`);
  }
  return out;
}

let PROJECT = null, EXP = null, CTX = [], TAB = "ref";
let AI = false;
let GLOSS = [], MATCHES = [], CONNS = [], FOLDERS = [], LOG = [];
let TSTATUS = { ready: false, missing: [] };
let ZSTATUS = { ready: false }, ZCOLLS = [], ZITEMS = [], ZALL = {};
let ZFILTER = { coll: "", engaged: true };
let UPLOADED = [];
let LIT = { query: "", results: [], used: "", dropped: [], preprints: false, reviews: false, ran: false };
let SUGG = { context_keys: [], context_values: {}, terms: [] };
let POLL = null;
const readPref = (k) => { try { return localStorage.getItem("bc." + k) === "1"; } catch { return false; } };
let PREFS = { guided: readPref("guided") };
function setPref(k, v) { PREFS[k] = v; try { localStorage.setItem("bc." + k, v ? "1" : "0"); } catch { /* storage blocked */ } }
let PEN = { open: false, colour: "#021C45", size: 2.2, erase: false, strokes: [] };
const INK_COLOURS = ["#021C45", "#1a56b8", "#a23b2c", "#24664f"];

function strokeToPath(st) {
  const pts = st.points;
  if (!pts.length) return "";
  if (pts.length === 1) {
    const [x, y] = pts[0];
    return `M${x} ${y} L${x + 0.1} ${y}`;
  }
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q${pts[i][0]} ${pts[i][1]} ${mx} ${my}`;
  }
  const last = pts[pts.length - 1];
  d += ` L${last[0]} ${last[1]}`;
  return d;
}

function meanPressure(st) {
  const ps = st.points.map(p => p[2]).filter(v => v > 0);
  return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0.5;
}

function inkSvg(rec) {
  const strokes = typeof rec.strokes === "string" ? JSON.parse(rec.strokes) : rec.strokes;
  return `<svg viewBox="0 0 ${rec.width} ${rec.height}" xmlns="http://www.w3.org/2000/svg">
    ${strokes.map(st => `<path d="${strokeToPath(st)}" fill="none" stroke="${esc(st.colour)}"
      stroke-width="${(st.size * (0.4 + meanPressure(st) * 1.2)).toFixed(2)}"
      stroke-linecap="round" stroke-linejoin="round"/>`).join("")}
  </svg>`;
}



async function api(path, method = "GET", body) {
  return B.api(path, method, body);
}

// The viewer has no prompt(), so short questions are asked in a small dialog.
function askText(question) {
  const dlg = $("#askdlg");
  $("#ask-q").textContent = question;
  $("#ask-a").value = "";
  dlg.showModal();
  $("#ask-a").focus();
  return new Promise((resolve) => {
    const done = (v) => { dlg.close(); resolve(v); };
    $("#ask-ok").onclick = () => done($("#ask-a").value.trim() || null);
    $("#ask-cancel").onclick = () => done(null);
    $("#ask-a").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); done($("#ask-a").value.trim() || null); } };
    dlg.oncancel = () => resolve(null);
  });
}

async function boot() {
  let projects = await api("/projects");
  if (!projects.length) {
    projects = [await api("/projects", "POST", { name: "Untitled project", description: "" })];
  }
  PROJECT = projects[0];
  const settings = await api("/settings");
  AI = !!settings.ai;
  if (!settings.onboarded) setTimeout(() => welcome(settings), 400);
  paintAi();
  TEMPLATES = await api("/templates");
  TSTATUS = await api("/transcription/status");
  ZSTATUS = await api("/zotero/status");
  if (ZSTATUS.ready) {
    try {
      for (const it of await api("/zotero/items")) ZALL[it.key] = it;
    } catch (e) { ZSTATUS = { ready: false, detail: e.message }; }
  }
  await loadReagents();
  await refreshList();
}

async function refreshList(selectId) {
  [LOG, FOLDERS, SUGG] = await Promise.all([
    api(`/projects/${PROJECT.id}/experiments`),
    api(`/projects/${PROJECT.id}/folders`),
    api(`/projects/${PROJECT.id}/suggestions`),
  ]);
  renderLog();
  const target = selectId || (EXP && EXP.id) || (LOG[0] && LOG[0].id);
  if (target) await openExperiment(target);
  else { renderNewExperiment(); renderRail(); renderStages(); }
}

function renderLog() {
  if (PROJECT) $("#proj-name").textContent = PROJECT.name;
  const groups = new Map([[null, []]]);
  FOLDERS.forEach(f => groups.set(f.id, []));
  LOG.forEach(e => groups.get(groups.has(e.folder_id) ? e.folder_id : null).push(e));

  const item = (e) => {
    const st = (e.outcome || {}).status || "";
    return `<div class="log-item ${EXP && e.id === EXP.id ? "on" : ""}" draggable="true" data-id="${e.id}" title="${esc(STATUS_LABEL[st])}">
      ${statusIcon(st, !!e.cause)}<span class="t">${esc(e.title)}</span><span class="d">${shortDate(e.created_at)}</span>
      <button class="trash" data-delexp="${e.id}" title="Delete this entry">${TRASH}</button>
    </div>`;
  };

  let html = "";
  for (const f of FOLDERS) {
    const items = groups.get(f.id) || [];
    html += `<div class="drop-zone" data-folder="${f.id}">
      <div class="folder-head">${PICON.folder}<span>${esc(f.name)}</span><span class="fh-n">${items.length}</span>
        <button class="link" data-delf="${f.id}">remove</button></div>
      ${items.length ? items.map(item).join("") : `<div class="empty-runs">Drag a run here.</div>`}
    </div>`;
  }
  const loose = groups.get(null) || [];
  if (FOLDERS.length || loose.length) {
    html += `<div class="drop-zone" data-folder="">
      ${FOLDERS.length ? `<div class="folder-head">${PICON.folder}<span>Not in a series</span><span class="fh-n">${loose.length}</span></div>` : ""}
      ${loose.length ? loose.map(item).join("") : `<div class="empty-runs">Nothing loose.</div>`}
    </div>`;
  }
  $("#log").innerHTML = html || `<div class="empty-runs">No runs yet. Start one with New entry.
    <div class="drop" id="import-drop" style="margin-top:12px">Bring in my old notebook<br>
      <span class="tiny">drop benchcraft-export.json here, or click to choose</span></div>
    <input type="file" id="import-file" accept="application/json,.json" style="display:none">
    <div class="err tiny" id="import-err"></div></div>`;
  const idrop = $("#import-drop");
  if (idrop) {
    const ifile = $("#import-file");
    const run = async (f) => {
      idrop.innerHTML = `${SPIN} bringing it in`;
      try {
        const out = await B.importOldNotebook(JSON.parse(await f.text()));
        const projects = await api("/projects");
        PROJECT = projects.find((p) => p.imported) || projects[0];
        EXP = null;
        await refreshList();
        paintChain();
        if (out.papers_without_files) {
          $("#modal-body").innerHTML = `<h2>Your notebook is back</h2><p class="small">${out.experiments} entries in
            ${out.folders} folders. ${out.papers_without_files} uploaded file${out.papers_without_files > 1 ? "s" : ""} came across as a
            record only; drop the PDF or data file in again to attach it.</p>`;
          modal.showModal();
        }
      } catch (e) {
        idrop.innerHTML = "Bring in my old notebook";
        $("#import-err").textContent = e.message;
      }
    };
    idrop.onclick = () => ifile.click();
    idrop.ondragover = (e) => { e.preventDefault(); idrop.classList.add("over"); };
    idrop.ondragleave = () => idrop.classList.remove("over");
    idrop.ondrop = (e) => { e.preventDefault(); if (e.dataTransfer.files[0]) run(e.dataTransfer.files[0]); };
    ifile.onchange = () => ifile.files[0] && run(ifile.files[0]);
  }

  $("#log").querySelectorAll(".log-item[data-id]").forEach(el =>
    el.onclick = async (ev) => {
      if (ev.target.closest(".trash")) return;
      closeSide();
      if (PAGE !== "notebook") await setPage("notebook");
      await openExperiment(+el.dataset.id);
      if (NARROW.matches) showPane("center");
    });
  $("#log").querySelectorAll("[data-delexp]").forEach(el => el.onclick = async (ev) => {
    ev.stopPropagation();
    confirmDeleteExperiment(+el.dataset.delexp);
  });
  $("#log").querySelectorAll("[data-delf]").forEach(el => el.onclick = async (ev) => {
    ev.stopPropagation();
    await api(`/folders/${el.dataset.delf}`, "DELETE");
    await refreshList();
  });

  let dragId = null;
  $("#log").querySelectorAll(".log-item[data-id]").forEach(el => {
    el.ondragstart = (ev) => {
      dragId = +el.dataset.id;
      el.classList.add("dragging");
      ev.dataTransfer.effectAllowed = "move";
      ev.dataTransfer.setData("text/plain", String(dragId));
    };
    el.ondragend = () => {
      dragId = null;
      el.classList.remove("dragging");
      $("#log").querySelectorAll(".drop-zone").forEach(z => z.classList.remove("over"));
    };
  });
  $("#log").querySelectorAll(".drop-zone").forEach(zone => {
    zone.ondragover = (ev) => { ev.preventDefault(); zone.classList.add("over"); };
    zone.ondragleave = () => zone.classList.remove("over");
    zone.ondrop = async (ev) => {
      ev.preventDefault();
      zone.classList.remove("over");
      const id = dragId || +ev.dataTransfer.getData("text/plain");
      if (!id) return;
      const fid = zone.dataset.folder ? +zone.dataset.folder : null;
      await api(`/experiments/${id}/folder`, "PUT", { folder_id: fid });
      LOG = await api(`/projects/${PROJECT.id}/experiments`);
      FOLDERS = await api(`/projects/${PROJECT.id}/folders`);
      renderLog();
    };
  });
}

// The top bar says where you are: the series and the run, with its outcome mark.
function renderStages() {
  $("#stages").innerHTML = "";
  if (PAGE !== "notebook") return;
  if (!EXP) { $("#now-title").innerHTML = `<b>Notebook</b>`; return; }
  const f = FOLDERS.find(x => x.id === EXP.folder_id);
  $("#now-title").innerHTML = `${f ? `<span>${esc(f.name)}</span><span class="sep">/</span>` : ""}<span class="cst">${statusIcon((EXP.outcome || {}).status || "", !!EXP.cause)}</span><b>${esc(EXP.title)}</b>`;
}
const PAGE_NAME = { today: "Today", protocols: "Protocols", todo: "To-do", week: "The week", claims: "Where I stand", record: "Track record", bench: "Bench", freezer: "Freezer and cell lines", lab: "Training, bookings and rota" };

// The sidebar is a drawer on narrow screens.
function closeSide() { $("#app").classList.remove("side-open"); $("#scrim").hidden = true; }
$("#btn-side").onclick = () => { $("#app").classList.add("side-open"); $("#scrim").hidden = false; };
$("#scrim").onclick = closeSide;

// The side panel can be put away, to write across the full width.
{
  let off = false;
  try { off = localStorage.getItem("bc.rail") === "off"; } catch { /* storage blocked */ }
  const paint = () => { $(".wrap").classList.toggle("no-rail", off); $("#btn-inspector").setAttribute("aria-pressed", String(!off)); };
  $("#btn-inspector").onclick = () => { off = !off; try { localStorage.setItem("bc.rail", off ? "off" : "on"); } catch { /* storage blocked */ } paint(); };
  paint();
}

async function openExperiment(id) {
  if (POLL) { clearInterval(POLL); POLL = null; }
  [EXP, CONTACTS, QUESTIONS] = await Promise.all([api(`/experiments/${id}`), api(`/projects/${PROJECT.id}/contacts`), api(`/projects/${PROJECT.id}/questions`)]);
  PROTO = EXP.protocol_id ? await api(`/protocols/${EXP.protocol_id}`).catch(() => null) : null;
  if ((EXP.recordings || []).some(r => r.transcript_state === "running")) pollTranscripts();
  document.querySelectorAll(".log-item[data-id]").forEach(el =>
    el.classList.toggle("on", +el.dataset.id === id));
  render();
  renderStages();
  refreshRailData();
}

// The shelf, kept to hand for the note picker and the low-stock count.
async function loadReagents() {
  REAGENTS = await api(`/projects/${PROJECT.id}/reagents`);
  const low = REAGENTS.filter(r => r.status !== "ok").length;
  const b = $("#btn-bench");
  let badge = b.querySelector(".lowbadge");
  $("#btn-more").classList.toggle("dot", !!low);
  if (!low) { if (badge) badge.remove(); return; }
  if (!badge) { badge = document.createElement("span"); badge.className = "lowbadge"; b.appendChild(badge); }
  badge.textContent = `${low} low`;
}

async function refreshRailData() {
  [GLOSS, CONNS] = await Promise.all([
    api(`/projects/${PROJECT.id}/glossary`),
    api(`/projects/${PROJECT.id}/connectors`),
  ]);
  MATCHES = EXP ? await api(`/projects/${PROJECT.id}/glossary/matches/${EXP.id}`) : [];
  renderRail();
}

async function reloadLog() {
  LOG = await api(`/projects/${PROJECT.id}/experiments`);
  renderLog();
}

// The open entry's actions live in the top bar, like any document's.
const TI = (d) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
function paintTopActs() {
  const folder = EXP && FOLDERS.find(f => f.id === EXP.folder_id);
  $("#top-acts").innerHTML = PAGE === "notebook" && EXP ? `
    <button class="tb" id="btn-history" title="Everything that happened to this entry">${TI(`<circle cx="8" cy="8" r="5.6"/><path d="M8 4.8V8l2 1.3"/>`)}<span>History</span></button>
    <button class="tb" id="btn-share" title="Save this entry to Google Drive as a document to share">${TI(`<path d="M8 10V2.5M5 5.2L8 2.3l3 2.9"/><path d="M3 9v3.6a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V9"/>`)}<span>Share</span></button>
    <button class="tb" id="btn-astra" title="Export ${folder ? "this series" : "the project"} for ASTRA: astra.yaml, one universe per run, and the run table">${TI(`<path d="M4 2h5.2L12.5 5.3V14H4z"/><path d="M9 2v3.4h3.5M6 9h4M6 11.4h2.6"/>`)}<span>ASTRA</span></button>` : "";
}

function render() {
  paintTopActs();
  const c = EXP.commitments[EXP.commitments.length - 1] || null;
  const ch = c && c.challenges[c.challenges.length - 1] || null;
  const resp = ch && ch.responses[ch.responses.length - 1] || null;

  const folder = FOLDERS.find(f => f.id === EXP.folder_id);
  $("#main").innerHTML = `
    <div class="card entry-head">
      ${folder ? `<div class="eh-series">${esc(folder.name)}</div>` : ""}
      <h2>${esc(EXP.title)}</h2>
      <dl class="props">
        <dt>${PICON.outcome}Outcome</dt>
        <dd><button class="spill" id="go-outcome">${statusIcon((EXP.outcome || {}).status || "", !!EXP.cause)}${esc(STATUS_LABEL[(EXP.outcome || {}).status || ""])}${EXP.cause ? `, cause found` : ""}</button></dd>
        <dt>${PICON.started}Started</dt><dd class="pchip">${longDate(EXP.created_at)}</dd>
        ${PROTO ? `<dt>${PICON.protocol}Protocol</dt><dd class="pchip"><button class="link" data-goproto>${esc(PROTO.name)}</button>${EXP.protocol_version ? `<span class="muted">version ${esc(EXP.protocol_version)}</span>` : ""}</dd>` : ""}
        <dt>${PICON.motivation}Motivation</dt>
        <dd class="mv"><textarea id="mv-text" rows="1" placeholder="Why run this, and what question it answers">${esc(EXP.question || "")}</textarea></dd>
      </dl>
      <div class="tiny muted" id="share-msg">${EXP.shared_doc ? `<a href="${esc(EXP.shared_doc)}" target="_blank" rel="noopener">last shared ${esc((EXP.shared_at || "").slice(0, 10))}</a>` : ""}</div>
    </div>
    ${renderRunSheet(EXP, { values: SUGG.context_values || {}, runs: LOG.filter(e => e.id !== EXP.id && Object.keys(e.context || {}).length).slice(0, 30) })}
    <div class="card">

      ${EXP.notes.some(n => n.source === "protocol") ? `
        <h3>Protocol${EXP.protocol_version ? ` <span class="pill">v${esc(EXP.protocol_version)}</span>` : ""}</h3>
        ${PROTO ? `<div class="tiny muted" style="margin-top:-6px">${esc(PROTO.name)}, from the library${PROTO.version > (EXP.protocol_version || PROTO.version) ? `, which is now at v${PROTO.version}` : ""}.
          <button class="link" data-goproto>open it</button></div>
          ${PROTO.safety ? `<div class="proto-safety"><span class="mv-l">Hazards and PPE</span> ${esc(PROTO.safety)}</div>` : ""}` : ""}
        <p class="tiny muted" style="margin-top:-6px">Annotate any line with what you actually
        did. Do not do 10 min, do 5.</p>
        <div style="margin-top:8px">
          ${EXP.notes.filter(n => n.source === "protocol").map(n => `
            <div class="step">
              <div class="ctx" style="margin:0">${withHighlights(n.body)}
                <button class="link" data-annot="${n.id}">annotate</button></div>
              ${(n.annotations || []).map(a => `<div class="stepnote">${esc(a.body)}
                <button class="link" data-delannot="${a.id}">remove</button></div>`).join("")}
            </div>`).join("")}
        </div>` : ""}
      <h3 style="${EXP.notes.some(n => n.source === "protocol") ? "margin-top:20px" : ""}">Bench notes</h3>
      ${EXP.notes.filter(n => n.source !== "protocol").length
        ? EXP.notes.filter(n => n.source !== "protocol").map(n => `
            <div class="notes-row small">
              <div>${withHighlights(n.body)}
                <span class="muted tiny">${n.source === "voice" ? "dictated, " : ""}${n.created_at.slice(0, 10)}</span>
                ${(n.used || []).length ? `<div class="usechips">${n.used.map(u => `<span class="usechip" title="${u.counted ? "taken off the shelf" : "logged; the units do not match the bottle, so stock was not changed"}">&minus;${u.amount} ${esc(u.unit)} ${esc(u.name)}</span>`).join("")}</div>` : ""}
              </div>
              <button class="trash" data-delnote="${n.id}" title="Delete this note">${TRASH}</button>
            </div>`).join("")
        : `<div class="small muted">The things that decide whether it worked and never reach
           the spreadsheet. Consistency of a gel, a line that looked unhappy, beads sitting low.</div>`}
      <div class="row" style="margin-top:10px">
        <input id="note" placeholder="Add an observation" list="note-terms">
        ${REAGENTS.length ? `<select id="note-reagent" class="reagent-pick" aria-label="Add a reagent you used">
          <option value="">+ reagent</option>
          ${REAGENTS.map(r => `<option value="${r.id}">${esc(r.name)}${r.amount_left != null ? ` (${r.amount_left}${esc(r.unit || "")} left)` : ""}</option>`).join("")}
        </select>` : ""}
        <datalist id="note-terms">
          ${SUGG.terms.map(t => `<option value="${esc(t)}"></option>`).join("")}
        </datalist>
        <button class="ghost sm" id="btn-note">Add</button>
        <button class="ghost sm rec-btn" data-rec ${recording() ? "disabled" : ""} title="Record a voice memo into this entry">${MIC}${recording() ? "Recording" : "Record"}</button>
      </div>
    </div>
    ${renderDiagnosis(EXP, { ai: AI })}
    ${renderDatasets()}
    ${renderReagentsUsed()}
    ${(EXP.cell_events || []).length ? `<div class="card"><h3>Cell lines</h3>
      ${EXP.cell_events.map(e => `<div class="small" style="margin-bottom:5px"><strong>${esc(e.line_name)}</strong>
        ${esc(e.type)}${e.passage ? `, P${esc(e.passage)}` : ""}${e.note ? `, ${esc(e.note)}` : ""}
        <span class="muted tiny">${esc(e.date || e.created_at.slice(0, 10))}</span></div>`).join("")}</div>` : ""}
    ${renderAdvice()}
    ${renderFigures()}
    ${renderInk()}
    ${renderLinkedPapers()}
    ${renderConnectorOutput()}
    ${renderReading(c)}
    ${c ? renderResolution(c, resp) : ""}
    ${renderClaimsCard(EXP, { ai: AI, evidence: evidenceOf(EXP, ZALL), contacts: CONTACTS, questions: QUESTIONS })}
    ${renderSecondOpinion()}
  `;
  wire(c, ch);
}

function renderCommitment(c) {
  return `<div class="commitcard">
    <div class="hd">
      <span class="l">My reading</span>
      <span class="p">${c.locked_at.slice(0, 10)}</span>
    </div>
    <dl style="margin:0">
      ${c.aim ? `<dt>Aim</dt><dd>${esc(c.aim)}</dd>` : ""}
      ${c.expected ? `<dt>Expected</dt><dd>${esc(c.expected)}</dd>` : ""}
      <dt>Results</dt><dd>${withHighlights(c.observed)}</dd>
      <dt>Conclusion</dt><dd style="font-size:15.5px">${withHighlights(c.interpretation)}</dd>
      ${c.disconfirming ? `<dt>Would change your mind</dt><dd>${esc(c.disconfirming)}</dd>` : ""}
      ${c.surprise ? `<dt>What surprised me</dt><dd>${esc(c.surprise)}</dd>` : ""}
      ${c.particular ? `<dt>Particular to this run</dt><dd>${esc(c.particular)}</dd>` : ""}
      ${c.proposed_next ? `<dt>Next steps</dt><dd>${esc(c.proposed_next)}</dd>` : ""}
    </dl>
    ${(c.echo || 0) >= ECHO_FLAG ? `<div class="tiny echo-note">Saved knowing about ${Math.round(c.echo * 100)}% of its wording matched the agent's.</div>` : ""}
    <div class="tiny muted" style="margin-top:16px">
      Saved ${c.locked_at.replace("T", " ").slice(0, 16)}, kept as written.
      <button class="link" data-claimfrom="reading" data-cid="${c.id}">stand behind this as a claim</button>
    </div>
  </div>`;
}

function renderDatasets() {
  const ds = EXP.datasets || [];
  if (!ds.length) return "";
  return `<div class="card">
    <h3>Data from this run</h3>
    ${ds.map(d => `<div class="ds">
      <div class="t" data-opends="${d.id}">${esc(d.label || d.filename)}</div>
      <div class="m">${esc(d.kind)}${d.n_rows != null
        ? `, ${d.n_rows} rows x ${d.n_cols} cols` : ""}</div>
    </div>`).join("")}
  </div>`;
}

// Advice from anyone, weighed by its reasons rather than by who gave it.
const SOURCE_LABEL = { supervisor: "supervisor", peer: "peer", paper: "paper", protocol: "protocol", model: "model", other: "other" };
function renderAdvice() {
  const list = EXP.advice || [];
  const opt = (a, v, l) => `<button class="wt ${a.stance === v ? "on" : ""}" data-adv="${a.id}" data-stance="${v}">${l}</button>`;
  return `<div class="card">
    <h3>Advice</h3>
    <p class="tiny muted" style="margin-top:-6px">From a supervisor, a colleague, a paper, a protocol or a model. Weigh each one on its reasons.</p>
    ${list.map(a => `<div class="adv">
      <div class="row" style="gap:8px;flex-wrap:wrap"><span class="pill">${esc(SOURCE_LABEL[a.source_type] || a.source_type)}</span>${a.source_name ? `<span class="small"><strong>${esc(a.source_name)}</strong></span>` : ""}
        <span class="tiny muted">${a.created_at.slice(0, 10)}</span><span style="flex:1"></span><button class="link" data-advrm="${a.id}">remove</button></div>
      <div style="margin-top:4px">${esc(a.said)}</div>
      ${a.their_reason ? `<div class="small muted">Their reason: ${esc(a.their_reason)}</div>` : `<div class="tiny muted">No reason given with it.</div>`}
      <div class="weigh">
        <div class="row" style="gap:6px;flex-wrap:wrap">${opt(a, "moves", "This moves me")}${opt(a, "not", "This does not")}${opt(a, "unsure", "Not sure yet")}</div>
        <input class="weigh-why" data-advwhy="${a.id}" placeholder="because…" value="${esc(a.my_reason || "")}">
      </div></div>`).join("")}
    <details ${list.length ? "" : "open"}><summary class="small">Add advice</summary>
      <div class="ctx-row" style="grid-template-columns:1fr 2fr;margin-top:8px">
        <select id="adv-src">${Object.entries(SOURCE_LABEL).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
        <input id="adv-who" placeholder="who or which paper">
      </div>
      <textarea id="adv-said" rows="2" placeholder="what they suggested"></textarea>
      <input id="adv-why" placeholder="the reason they gave, if any" style="margin-top:5px">
      <button class="ghost sm" id="adv-add" style="margin-top:8px">Add</button>
      <div class="err tiny" id="adv-err"></div>
    </details>
  </div>`;
}

// Figures pulled from GitHub through the helper on this Mac.
function renderFigures() {
  const figs = EXP.figures || [];
  return `<div class="card">
    <div class="row" style="justify-content:space-between"><h3 style="margin:0">Figures</h3>
      <button class="ghost sm" id="fig-add">+ From GitHub</button></div>
    ${figs.length ? `<div class="figs">${figs.map(f => `<figure class="fig">
      <img src="${esc(B.figureUrl(f))}" alt="${esc(f.caption)}" loading="lazy">
      <figcaption><input data-figcap="${f.id}" value="${esc(f.caption)}" aria-label="Caption">
        <div class="tiny muted">${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.repo.split("/")[1])}/${esc(f.path)}</a>` : esc(f.path)}
        <button class="link" data-figrm="${f.id}">remove</button></div></figcaption></figure>`).join("")}</div>`
      : `<p class="tiny muted" style="margin-top:6px">Plots and images from your repos, kept with this entry and ready for slides.</p>`}
  </div>`;
}

async function pickFigure() {
  modal.classList.add("wide");
  $("#modal-body").innerHTML = `<h2>Figures from GitHub</h2><p class="small muted">${SPIN} loading your repositories</p>`;
  modal.showModal();
  let repos;
  try { repos = await api("/github/repos"); }
  catch (e) { $("#modal-body").innerHTML = `<h2>Figures from GitHub</h2><div class="err">${esc(e.message)}</div>`; return; }
  $("#modal-body").innerHTML = `<h2>Figures from GitHub</h2>
    <div class="row" style="flex-wrap:wrap">
      <select id="gh-repo" style="flex:1;min-width:180px">${repos.map(r => `<option value="${esc(r.full_name)}">${esc(r.name)}${r.private ? " (private)" : ""}</option>`).join("")}</select>
      <input id="gh-filter" placeholder="filter, e.g. figures/ or umap" style="flex:1;min-width:180px">
    </div>
    <div class="err" id="gh-err"></div>
    <div id="gh-list" style="margin-top:12px"></div>`;
  let figs = [];
  const draw = () => {
    const q = $("#gh-filter").value.toLowerCase();
    const shown = figs.filter(f => f.path.toLowerCase().includes(q)).slice(0, 200);
    $("#gh-list").innerHTML = shown.length ? `<div class="gh-files">${shown.map(f => `<button class="gh-file" data-path="${esc(f.path)}">
      <span>${esc(f.path)}</span><span class="tiny muted">${Math.max(1, Math.round(f.size / 1024))} kB</span></button>`).join("")}</div>`
      : `<p class="small muted">No images${q ? " match" : " in this repository"}.</p>`;
    $("#gh-list").querySelectorAll("[data-path]").forEach(b => b.onclick = async () => {
      b.disabled = true; b.querySelector("span").textContent = "attaching…";
      try { EXP = await api(`/experiments/${EXP.id}/figures`, "POST", { repo: $("#gh-repo").value, path: b.dataset.path }); modal.close(); render(); }
      catch (e) { b.disabled = false; b.querySelector("span").textContent = b.dataset.path; $("#gh-err").textContent = e.message; }
    });
  };
  const load = async () => {
    $("#gh-list").innerHTML = `<span class="small muted">${SPIN} reading the repository</span>`;
    try { figs = (await api(`/github/figures?repo=${encodeURIComponent($("#gh-repo").value)}`)).figures || []; draw(); }
    catch (e) { $("#gh-list").innerHTML = ""; $("#gh-err").textContent = e.message; }
  };
  $("#gh-repo").onchange = load;
  $("#gh-filter").oninput = draw;
  load();
}

function renderReagentsUsed() {
  const rs = EXP.reagents || [];
  if (!rs.length) return "";
  return `<div class="card">
    <h3>What went into this</h3>
    <p class="tiny muted" style="margin-top:-6px">Recorded so that when something goes wrong six
    weeks from now you can see exactly which lot you used.</p>
    ${rs.map(u => `<div class="small" style="margin-bottom:6px">
      <strong>${esc(u.name)}</strong>${u.lot ? `, lot ${esc(u.lot)}` : ""}${
      u.concentration ? `, ${esc(u.concentration)}` : ""}${
      u.amount ? `, used ${u.amount}${esc(u.unit || "")}` : ""}
      ${u.note ? `<span class="muted">, ${esc(u.note)}</span>` : ""}
      ${u.supplier ? `<div class="tiny muted">${esc(u.supplier)} ${esc(u.catalogue)}${
        u.location ? `, ${esc(u.location)}` : ""}</div>` : ""}
    </div>`).join("")}
  </div>`;
}

function renderInk() {
  const notes = EXP.ink || [];
  if (!PEN.open && !notes.length) return "";
  return `
    ${PEN.open ? `<div class="card penpad">
      <h3>Written by hand</h3>
      <p class="tiny muted" style="margin-top:-6px">Save as many as you like, they stack up below.
      For when you are gloved, or on an iPad.
      Pressure sensitive if you are using a stylus. Saved as strokes, so it stays sharp at any size.</p>
      <canvas id="pad"></canvas>
      <div class="pentools">
        ${INK_COLOURS.map(c => `<button class="swatch ${PEN.colour === c && !PEN.erase ? "on" : ""}"
          data-colour="${c}" style="background:${c}"></button>`).join("")}
        <button class="ghost sm ${PEN.erase ? "on" : ""}" id="pen-erase">${
          PEN.erase ? "Erasing" : "Erase"}</button>
        <button class="ghost sm" id="pen-undo">Undo</button>
        <button class="ghost sm" id="pen-clear">Clear</button>
        <span style="flex:1"></span>
        <button id="pen-save">Save note</button>
      </div>
      <div class="err tiny" id="pen-err"></div>
    </div>` : ""}
    ${notes.length ? `<div class="card">
      <h3>Handwritten notes</h3>
      ${notes.map(n => `<div class="inknote">
        <button class="link rm" data-rmink="${n.id}">remove</button>
        ${inkSvg(n)}
        <div class="tiny muted" style="padding:2px 4px 0">${n.created_at.slice(0, 10)}</div>
      </div>`).join("")}
    </div>` : ""}`;
}

function wirePad() {
  const cv = $("#pad");
  if (!cv) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = cv.getBoundingClientRect();
  cv.width = Math.round(rect.width * dpr);
  cv.height = Math.round(rect.height * dpr);
  const ctx = cv.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const redraw = () => {
    ctx.clearRect(0, 0, rect.width, rect.height);
    for (const st of PEN.strokes) {
      ctx.strokeStyle = st.colour;
      ctx.lineWidth = st.size * (0.4 + meanPressure(st) * 1.2);
      ctx.beginPath();
      const pts = st.points;
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    }
  };
  redraw();

  let drawing = false, cur = null;
  const pos = (e) => {
    const r = cv.getBoundingClientRect();
    return [+(e.clientX - r.left).toFixed(1), +(e.clientY - r.top).toFixed(1),
            +(e.pressure > 0 ? e.pressure : 0.5).toFixed(2)];
  };

  cv.onpointerdown = (e) => {
    cv.setPointerCapture(e.pointerId);
    const p = pos(e);
    if (PEN.erase) {
      const before = PEN.strokes.length;
      PEN.strokes = PEN.strokes.filter(st =>
        !st.points.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 14));
      if (PEN.strokes.length !== before) redraw();
      return;
    }
    drawing = true;
    cur = { colour: PEN.colour, size: PEN.size, points: [p] };
    PEN.strokes.push(cur);
  };
  cv.onpointermove = (e) => {
    if (!drawing || !cur) return;
    const p = pos(e);
    const last = cur.points[cur.points.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.2) return;
    cur.points.push(p);
    ctx.strokeStyle = cur.colour;
    ctx.lineWidth = cur.size * (0.4 + p[2] * 1.2);
    ctx.beginPath();
    ctx.moveTo(last[0], last[1]);
    ctx.lineTo(p[0], p[1]);
    ctx.stroke();
  };
  const stop = () => { drawing = false; cur = null; };
  cv.onpointerup = stop;
  cv.onpointercancel = stop;
  cv.onpointerleave = stop;

  $("#main").querySelectorAll("[data-colour]").forEach(b => b.onclick = () => {
    PEN.colour = b.dataset.colour; PEN.erase = false; render();
  });
  $("#pen-erase").onclick = () => { PEN.erase = !PEN.erase; render(); };
  $("#pen-undo").onclick = () => { PEN.strokes.pop(); render(); };
  $("#pen-clear").onclick = () => { PEN.strokes = []; render(); };
  $("#pen-save").onclick = async () => {
    if (!PEN.strokes.length) { $("#pen-err").textContent = "Nothing written yet."; return; }
    try {
      EXP = await api(`/experiments/${EXP.id}/ink`, "POST",
        { strokes: PEN.strokes, width: Math.round(rect.width), height: Math.round(rect.height) });
      PEN.strokes = [];
      render();
      const err = $("#pen-err");
      if (err) {
        err.style.color = "var(--ok-ink)";
        err.textContent = `Saved. The pad is clear, keep writing if you want another.`;
      }
    } catch (e) { $("#pen-err").textContent = e.message; }
  };
}

function renderLinkedPapers() {
  const ps = EXP.papers || [];
  if (!ps.length) return "";
  return `<div class="card">
    <h3>Papers behind this experiment</h3>
    <p class="tiny muted" style="margin-top:-6px">Your own reading, from your Zotero library.
    Attached for your reference, not passed to the challenge.</p>
    ${ps.map(p => {
      const it = ZALL[p.zotero_key];
      return `<div class="paper">
        <div class="pt" data-openc="${esc(p.zotero_key)}">${esc(it ? it.title : p.zotero_key)}</div>
        ${it ? `<div class="pm">${esc(it.authors.join(", "))}${it.more_authors ? " et al." : ""}
          ${it.date ? `, ${esc(it.date)}` : ""}</div>` : ""}
      </div>`;
    }).join("")}
  </div>`;
}

function renderConnectorOutput() {
  if (!EXP.connector_calls || !EXP.connector_calls.length) return "";
  return EXP.connector_calls.filter(cc => cc.ok).map(cc => `
    <div class="third-block">
      <div class="who">${esc(cc.connector_name)}, your tool, not Benchcraft's</div>
      <div class="tiny muted" style="margin-bottom:7px">You asked: ${esc(cc.request)}</div>
      <div class="verbatim">${esc(cc.response)}</div>
      <div class="tiny muted" style="margin-top:7px">
        Kept out of your commitment and out of the challenge. It is here to read, not to fold in.
      </div>
    </div>`).join("");
}

function renderCommitForm() {
  return `<div class="card">
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <h3 style="margin:0">${EXP.commitments.length ? "A new reading" : "My reading"}</h3>
      <div class="row" style="gap:14px">
        <label class="tiny" style="margin:0;font-weight:400;white-space:nowrap">
          <input type="checkbox" id="opt-guided" ${PREFS.guided ? "checked" : ""}
            style="width:auto"> prompts</label>
      </div>
    </div>
    <p class="small muted" style="margin-top:6px">
      Write it however you write. Each reading is kept as written, so a new one sits beside the old.</p>

    ${PREFS.guided ? `
      <label>What did you expect?
        <span class="hint">Before you ran it. Say it even if it turned out wrong.</span></label>
      <textarea id="f-expected" rows="2"></textarea>
      <label>What did you actually observe?
        <span class="hint">The observation, not yet the reading of it.</span></label>
      <textarea id="f-observed" rows="3"></textarea>
      <label>What do you think happened?</label>
      <textarea id="f-interpretation" rows="3"></textarea>
      <label>What result would change your mind?
        <span class="hint">If you cannot name one, you are not holding a hypothesis yet.</span></label>
      <textarea id="f-disconfirming" rows="2"></textarea>
      <label>What should the next experiment be? <span class="hint">Optional.</span></label>
      <textarea id="f-next" rows="2"></textarea>`
    : `
      <label>Results</label>
      <textarea id="f-observed" rows="4" placeholder="what you saw, before what it means"></textarea>
      <label>Conclusion</label>
      <textarea id="f-interpretation" rows="3" placeholder="what you make of it"></textarea>
      <label>Next steps <span class="hint">Optional.</span></label>
      <textarea id="f-next" rows="2" placeholder="what you will do next, and why that"></textarea>`}

    <label>What surprised me <span class="hint">Optional. Where it went against what you expected.</span></label>
    <textarea id="f-surprise" rows="2"></textarea>
    <label>What is particular about this run <span class="hint">Optional. Where the protocol or the usual rule did not quite fit.</span></label>
    <textarea id="f-particular" rows="2"></textarea>

    <div style="margin-top:16px"><button id="btn-lock">Save this reading</button></div>
    <div class="echo-warn" id="echo-warn" hidden></div>
    <div class="err" id="lock-err"></div>
  </div>`;
}

// The optional reading: the latest in full, earlier ones folded, and a form for a new one.
function renderReading(c) {
  const earlier = EXP.commitments.slice(0, -1).reverse();
  return `${c ? renderCommitment(c) : ""}
    ${earlier.length ? `<details class="card"><summary class="small">Earlier readings (${earlier.length})</summary>
      ${earlier.map(renderCommitment).join("")}</details>` : ""}
    <details class="card reading-form" ${c ? "" : "open"}>
      <summary class="small">${c ? "Write a new reading" : "Write down your reading"}</summary>
      ${renderCommitForm().replace(/^<div class="card">/, "<div>")}
    </details>`;
}

// Second opinions on this entry, newest last, with the button to ask for another.
function renderSecondOpinion() {
  const early = (EXP.early_challenges || []).map(ch => ({ ch, c: null, resp: null }));
  const linked = EXP.commitments.flatMap(c => c.challenges.map(ch => ({ ch, c, resp: ch.responses[ch.responses.length - 1] || null })));
  const all = [...early, ...linked].sort((a, b) => (a.ch.created_at < b.ch.created_at ? -1 : 1));
  if (!AI && !all.length) return "";
  return `${all.map(({ ch, c, resp }) => c ? renderChallenge(ch, c, resp) : renderOpinionOnly(ch)).join("")}
    ${AI ? `<div class="card"><div class="row" style="flex-wrap:wrap">
      <button class="ai" id="btn-second">Get a second opinion</button>
      <span class="tiny muted" style="flex:1;min-width:200px">Reads this entry as it stands${EXP.commitments.length ? ", then compares with your latest reading" : ""}.</span></div>
      ${EXP.question ? "" : `<div class="tiny" style="color:var(--amber);margin-top:6px">This entry has no motivation yet, so an opinion on it has nothing to answer to. <button class="link" id="btn-addq">add it</button></div>`}
      <div class="err" id="second-err"></div></div>` : ""}`;
}

// Under each possibility: does it move you, and why. Neither answer counts for more than the reason.
function weighBox(ch, i) {
  const w = [...(ch.weighs || [])].reverse().find(x => x.index === i);
  const opt = (v, l) => `<button class="wt ${w && w.stance === v ? "on" : ""}" data-weigh="${ch.id}" data-i="${i}" data-stance="${v}">${l}</button>`;
  return `<div class="weigh">
    <div class="row" style="gap:6px;flex-wrap:wrap">${opt("moves", "This moves me")}${opt("not", "This does not")}${opt("unsure", "Not sure yet")}
      ${w && w.stance === "moves" ? `<button class="link" data-claimfrom="opinion" data-ch="${ch.id}" data-i="${i}">make it a claim</button>` : ""}</div>
    <input class="weigh-why" data-why="${ch.id}:${i}" placeholder="because…" value="${esc(w ? w.reason : "")}">
    ${w && w.stance !== "unsure" && (w.reason || "").trim().split(/\s+/).filter(Boolean).length < 4 ? `<div class="tiny" style="color:var(--amber)">Say why, in a few words. The reason is the part worth keeping.</div>` : ""}
  </div>`;
}

// The model answering for what it said last time, so it cannot quietly change its mind.
function sinceLast(b) {
  return (b.since_last_time || []).length ? `<div class="hypo since"><div class="n">Since its last opinion</div>${ul(b.since_last_time, "q")}</div>` : "";
}

function renderOpinionOnly(ch) {
  const b = ch.blind;
  return `<div class="sect-label">Second opinion &middot; ${ch.created_at.slice(0, 10)}</div>
    ${b.explanations.map((e, i) => `<div class="hypo">
      <div class="n">Possibility ${pad2(i + 1)} &middot; ${esc(e.kind)}</div>
      <div class="body"><strong>${esc(e.label)}.</strong> ${esc(e.statement)}</div>
      ${ul(e.supports, "pro")}${ul(e.contradicts, "con")}
      <div class="kill">Ruled out by: ${esc(e.would_rule_out)}</div>${weighBox(ch, i)}</div>`).join("")}
${sinceLast(b)}${(b.questions_for_you || []).length ? `<div class="hypo qs"><div class="n">Questions for you</div>${ul(b.questions_for_you, "q")}
      <div class="tiny muted" style="margin-top:6px">Worth answering in your notes or your next reading. They test your reasons; they do not have answers attached.</div></div>` : ""}
    <div class="hypo"><div class="n">What would distinguish these?</div>
      <div class="body">${esc(b.discriminating_experiment.description)}</div>
      <div class="small muted" style="margin-top:7px">${esc(b.discriminating_experiment.reads_out)}</div>
      ${(b.missing_controls || []).length ? `<div class="sub">Controls missing from the record</div>${ul(b.missing_controls, "con")}` : ""}
      ${(b.record_is_silent_on || []).length ? `<div class="sub">Your record didn't say</div>${ul(b.record_is_silent_on, "con")}` : ""}
    </div>`;
}

function renderChallenge(ch, c, resp) {
  const latest = EXP.commitments.length && c === EXP.commitments[EXP.commitments.length - 1] && ch === c.challenges[c.challenges.length - 1];
  const b = ch.blind, d = ch.divergence;
  return `
  <div class="sect-label">Second opinion &middot; ${ch.created_at.slice(0, 10)}</div>
  ${b.explanations.map((e, i) => `
    <div class="hypo">
      <div class="n">Possibility ${pad2(i + 1)} &middot; ${esc(e.kind)}</div>
      <div class="body"><strong>${esc(e.label)}.</strong> ${esc(e.statement)}</div>
      ${ul(e.supports, "pro")}${ul(e.contradicts, "con")}
      <div class="kill">Ruled out by: ${esc(e.would_rule_out)}</div>
      ${weighBox(ch, i)}
    </div>`).join("")}

  ${sinceLast(b)}${(b.questions_for_you || []).length ? `<div class="hypo qs"><div class="n">Questions for you</div>${ul(b.questions_for_you, "q")}
      <div class="tiny muted" style="margin-top:6px">Worth answering in your notes or your next reading. They test your reasons; they do not have answers attached.</div></div>` : ""}
  <div class="hypo">
    <div class="n">What would distinguish these?</div>
    <div class="body">${esc(b.discriminating_experiment.description)}
      <span class="chip mini" style="margin-left:6px">${esc(b.discriminating_experiment.cost)}</span></div>
    <div class="small muted" style="margin-top:7px">${esc(b.discriminating_experiment.reads_out)}</div>
    <div class="sub">Confounders this design allows</div>
    ${(b.confounders || []).map(x =>
      `<div class="small" style="margin-bottom:5px"><strong>${esc(x.name)}</strong>: ${esc(x.why)}</div>`).join("")}
    <div class="sub">Controls missing from the record</div>
    ${ul(b.missing_controls, "con")}
    ${(b.record_is_silent_on || []).length ? `<div class="sub">Your record didn't say</div>
      ${ul(b.record_is_silent_on, "con")}` : ""}
  </div>

  ${d ? `<div class="ai-block" style="border-left-color:var(--navy);background:var(--sunk)">
    <div class="who" style="color:var(--navy)">Where you and it diverge</div>
    <div class="small"><strong>Your reading maps to:</strong> ${esc(d.matches)}</div>
    ${(d.they_saw_that_you_missed || []).length ? `
      <div class="sub" style="color:var(--navy);border-top-color:var(--rule)">You saw what it did not</div>
      ${ul(d.they_saw_that_you_missed, "pro")}` : ""}
    ${(d.you_raised_that_they_did_not_address || []).length ? `
      <div class="sub" style="color:var(--navy);border-top-color:var(--rule)">It raised what you did not address</div>
      ${ul(d.you_raised_that_they_did_not_address, "con")}` : ""}
    <div class="sub" style="color:var(--navy);border-top-color:var(--rule)">Strongest alternative you left unexamined</div>
    <div class="small">${esc(d.strongest_unexamined_alternative)}</div>
    <div class="small muted" style="margin-top:4px"><em>To put it down:</em> ${esc(d.how_to_dismiss_it)}</div>
  </div>` : ""}

  ${resp ? `<div class="locked">
      <div class="stamp">You ${esc(resp.stance)} your position</div>
      <div>${esc(resp.reasoning)}</div>
      ${resp.chosen_next ? `<div style="font-weight:600;font-size:12.5px;margin-top:9px">Next</div>
        <div>${esc(resp.chosen_next)}</div>` : ""}
    </div>
    <div class="card"><button class="ghost sm" id="btn-branch">Create the next experiment from this decision</button></div>`
  : !latest ? "" : `<div class="card">
      <h3>Your take</h3>
      <p class="small muted" style="margin-top:-4px">Optional. Keeping your reading is as good an answer as changing it.</p>
      <label>Where do you land?</label>
      <select id="r-stance">
        <option value="held">I hold my interpretation</option>
        <option value="revised">I revise it in part</option>
        <option value="overturned">I abandon it</option>
      </select>
      <label>Why? <span class="hint">Argue with it. If you are changing your mind, say what
        specifically moved you rather than that it sounded convincing.</span></label>
      <textarea id="r-reasoning" rows="3"></textarea>
      <label>What are you doing next, and why that?</label>
      <textarea id="r-next" rows="2"></textarea>
      <div style="margin-top:15px"><button id="btn-respond">Record decision</button></div>
      <div class="err" id="r-err"></div>
    </div>`}`;
}

async function confirmDeleteExperiment(id) {
  const p = await api(`/experiments/${id}/deletion_preview`);
  const rows = [
    [p.commitments, "locked commitment", "locked commitments"],
    [p.challenges, "challenge", "challenges"],
    [p.resolutions, "recorded outcome", "recorded outcomes"],
    [p.notes, "bench note", "bench notes"],
    [p.recordings, "voice memo", "voice memos"],
    [p.ink, "handwritten note", "handwritten notes"],
    [p.highlights, "highlight", "highlights"],
    [p.papers, "attached paper", "attached papers"],
  ].filter(r => r[0] > 0);

  $("#modal-body").innerHTML = `
    <h2 style="font-size:20px">Delete "${esc(p.title)}"?</h2>
    ${rows.length ? `<p class="small muted">This also deletes, permanently:</p>
      <ul class="ev con">${rows.map(r =>
        `<li>${r[0]} ${r[0] === 1 ? r[1] : r[2]}</li>`).join("")}</ul>`
      : `<p class="small muted">This entry has nothing recorded against it yet.</p>`}
    ${p.commitments ? `<p class="small" style="margin-top:12px;color:var(--rust)">
      A locked commitment cannot be recreated. It was your view at a moment that has passed,
      and deleting it removes that call from your calibration for good.</p>` : ""}
    ${p.children.length ? `<p class="small muted" style="margin-top:12px">
      ${p.children.length} later experiment${p.children.length > 1 ? "s" : ""} branched from this
      one and will be kept, but will lose the link back:
      ${p.children.map(t => esc(t)).join(", ")}.</p>` : ""}
    <div class="row" style="margin-top:18px">
      <button class="ghost" data-close>Keep it</button>
      <button id="do-delete" style="background:var(--rust);border-color:var(--rust);color:var(--on-ink)">Delete permanently</button>
    </div>`;
  modal.showModal();
  $("#do-delete").onclick = async () => {
    await api(`/experiments/${id}`, "DELETE");
    modal.close();
    if (EXP && EXP.id === id) EXP = null;
    await refreshList();
  };
}

function renderResolution(c, resp) {
  const r = c.resolution;
  const settled = r && r.verdict !== "unresolved";
  if (settled) {
    const words = { held: "held up", partly: "partly held up", overturned: "was overturned" };
    return `<div class="locked">
      <div class="stamp">How it turned out</div>
      <div>Your interpretation ${esc(words[r.verdict] || r.verdict)}.</div>
      ${r.notes ? `<div class="small muted" style="margin-top:6px">${esc(r.notes)}</div>` : ""}
      <div class="tiny muted" style="margin-top:8px">Recorded ${r.created_at.slice(0, 10)}.</div>
    </div>`;
  }
  const days = (Date.now() - Date.parse(c.locked_at)) / 86400000;
  if (!resp && !r && days < 3) return "";
  return `<div class="card">
    <h3>How did it turn out?</h3>
    <p class="small muted" style="margin-top:-4px">Come back to this when you know, which may be
    weeks. This is what turns a claim into a record of whether it held.
    ${r ? "You marked this unresolved before." : ""}</p>
    <label>Verdict</label>
    <select id="v-verdict">
      <option value="held">My interpretation held</option>
      <option value="partly">It partly held</option>
      <option value="overturned">It was overturned</option>
      <option value="unresolved" ${r ? "selected" : ""}>Still don't know</option>
    </select>
    <label>What settled it? <span class="hint">Optional, but your future self will want it.</span></label>
    <textarea id="v-notes" rows="2">${r ? esc(r.notes) : ""}</textarea>
    <div style="margin-top:14px"><button id="btn-verdict">Record outcome</button></div>
    <div class="err" id="v-err"></div>
  </div>`;
}

function renderRail() {
  if (TAB === "calc") return drawCalc();
  if (TAB === "ref") return renderRefRail();
  if (TAB === "voice") return renderVoiceRail();
  if (TAB === "papers") return renderPapersRail();
  if (TAB === "data") return renderDataRail();
  return renderConnRail();
}

const DATA_KINDS = ["qpcr", "rheology", "imaging", "sequencing", "flow", "other"];

function renderDataRail() {
  const ds = (EXP && EXP.datasets) || [];
  $("#rail").innerHTML = `<div class="ref-body">
    <h3>Data on this entry</h3>
    <p class="tiny muted" style="margin-top:-5px">Files are kept privately with your copy of
    Benchcraft. Nothing is sent to a model unless you ask for it explicitly.</p>
    <select id="ds-kind" style="margin-bottom:6px">
      ${DATA_KINDS.map(k => `<option value="${k}">${k}</option>`).join("")}
    </select>
    <div class="drop" id="ds-drop">Drop a file here, or click to choose<br>
      <span class="tiny">csv, tsv, txt, xlsx, json, images, pdf. up to 20 MB</span></div>
    <input type="file" id="ds-file" style="display:none">
    <div class="err tiny" id="ds-err"></div>
    <div style="margin-top:12px">
      ${ds.length ? ds.map(d => `
        <div class="ds">
          <div class="row" style="align-items:flex-start">
            <div class="t" data-ds="${d.id}" style="flex:1">${esc(d.label || d.filename)}</div>
            <button class="trash" data-delds="${d.id}">${TRASH}</button>
          </div>
          <div class="m">${esc(d.kind)}${d.n_rows != null
            ? `, ${d.n_rows} rows x ${d.n_cols} cols` : ""}, ${(d.size_bytes / 1024).toFixed(0)} kB</div>
          <div class="tiny" style="margin-top:3px">${d.drive_url ? `<a href="${esc(d.drive_url)}" target="_blank" rel="noopener">in Drive</a>`
            : d.asset_id ? `<button class="link" data-todrive="${d.id}">save to Drive</button>` : ""}</div>
        </div>`).join("") : `<div class="small muted">Nothing attached yet.</div>`}
    </div>
    <button class="ghost sm" id="ds-all" style="margin-top:14px;width:100%">
      Compare across the project</button>
    <div style="margin-top:20px;padding-top:14px;border-top:1px solid var(--rule)">
      <h3>From Google Drive</h3>
      <p class="tiny muted" style="margin-top:-5px">CSVs and Sheets from your Drive, attached to this entry. Wet or dry lab, the file stays in Drive.</p>
      <div class="row"><input id="dr-q" placeholder="search your Drive" style="flex:1"><button class="ghost sm" id="dr-go">Search</button></div>
      <div class="err tiny" id="dr-err"></div>
      <div id="dr-out" style="margin-top:8px"></div>
    </div>
  </div>`;

  const drop = $("#ds-drop"), file = $("#ds-file");
  const send = async (f) => {
    if (!EXP) { $("#ds-err").textContent = "Open an entry first."; return; }
    $("#ds-err").textContent = "";
    drop.textContent = "reading";
    let out;
    try { out = await B.uploadDataset(EXP.id, f, $("#ds-kind").value); }
    catch (e) { $("#ds-err").textContent = e.message || "Upload failed"; }
    drop.innerHTML = `Drop a file here, or click to choose<br>
      <span class="tiny">csv, tsv, txt, xlsx, json, images, pdf. up to 20 MB</span>`;
    if (!out) return;
    EXP = out.experiment;
    render(); renderRail();
  };
  drop.onclick = () => file.click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault(); drop.classList.remove("over");
    if (e.dataTransfer.files[0]) send(e.dataTransfer.files[0]);
  };
  file.onchange = () => file.files[0] && send(file.files[0]);
  $("#rail").querySelectorAll("[data-ds]").forEach(el =>
    el.onclick = () => openDataset(+el.dataset.ds));
  $("#rail").querySelectorAll("[data-delds]").forEach(el => el.onclick = async () => {
    EXP = await api(`/datasets/${el.dataset.delds}`, "DELETE");
    render(); renderRail();
  });
  $("#ds-all").onclick = openDataView;
  $("#rail").querySelectorAll("[data-todrive]").forEach(el => el.onclick = async () => {
    el.textContent = "saving…";
    try { await api(`/datasets/${el.dataset.todrive}/to_drive`, "POST"); EXP = await api(`/experiments/${EXP.id}`); renderRail(); }
    catch (e) { el.textContent = "save to Drive"; $("#ds-err").textContent = e.message; }
  });
  const drSearch = async () => {
    $("#dr-err").textContent = "";
    $("#dr-out").innerHTML = `<span class="tiny muted">${SPIN} searching</span>`;
    try {
      const files = await api(`/drive/search?q=${encodeURIComponent($("#dr-q").value)}`);
      $("#dr-out").innerHTML = files.length ? files.map(f => `<div class="paper">
        <div class="pt">${esc(f.title)}</div>
        <div class="pm">${f.mimeType.includes("spreadsheet") ? "Sheet" : "file"}${f.modifiedTime ? `, ${f.modifiedTime.slice(0, 10)}` : ""}
          ${EXP ? ` <button class="link" data-attach="${esc(f.id)}">attach here</button>` : ""}</div></div>`).join("")
        : `<span class="small muted">Nothing found.</span>`;
      $("#dr-out").querySelectorAll("[data-attach]").forEach(b => b.onclick = async () => {
        const f = files.find(x => x.id === b.dataset.attach);
        b.textContent = "reading…";
        try { EXP = (await api(`/experiments/${EXP.id}/datasets/drive`, "POST", { fileId: f.id, title: f.title, mimeType: f.mimeType, viewUrl: f.viewUrl, kind: $("#ds-kind").value })).experiment; render(); renderRail(); }
        catch (e) { b.textContent = "attach here"; $("#dr-err").textContent = e.message; }
      });
    } catch (e) { $("#dr-out").innerHTML = ""; $("#dr-err").textContent = e.message; }
  };
  $("#dr-go").onclick = drSearch;
  $("#dr-q").onkeydown = (e) => { if (e.key === "Enter") drSearch(); };
}

async function openDataset(id) {
  const d = await api(`/datasets/${id}`);
  modal.classList.add("wide");
  $("#modal-body").innerHTML = `
    <h2 style="font-size:19px">${esc(d.label || d.filename)}</h2>
    <div class="small muted">${esc(d.kind)}, ${esc(d.filename)}, ${(d.size_bytes / 1024).toFixed(0)} kB
      ${d.n_rows != null ? `, ${d.n_rows} rows x ${d.n_cols} columns` : ""}</div>
    <div class="tiny">${d.drive_url ? `<a href="${esc(d.drive_url)}" target="_blank" rel="noopener">open in Google Drive</a>` : `<button class="link" id="ds-dl">download the original</button>`}
      <span class="muted" id="ds-dl-msg"></span></div>

    ${d.columns.length ? `<h3 style="margin-top:20px">Columns</h3>
      <div class="dscroll"><table class="dtable">
        <tr><th>column</th><th>n</th><th>mean</th><th>sd</th><th>range</th><th>values</th></tr>
        ${d.columns.map(c => `<tr>
          <td>${esc(c.name)}</td><td>${c.n}</td>
          <td>${c.numeric ? c.mean : ""}</td>
          <td>${c.numeric && c.sd != null ? c.sd : ""}</td>
          <td>${c.numeric ? `${c.min} to ${c.max}` : ""}</td>
          <td>${c.numeric ? "" : esc((c.examples || []).join(", "))}</td>
        </tr>`).join("")}
      </table></div>` : ""}

    ${d.preview.header.length ? `<h3 style="margin-top:20px">First rows</h3>
      <div class="dscroll"><table class="dtable">
        <tr>${d.preview.header.map(h => `<th>${esc(h)}</th>`).join("")}</tr>
        ${d.preview.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}
      </table></div>` : ""}
    <p class="tiny muted" style="margin-top:14px">Benchcraft reads the shape of this file so you
    can see it. It does not interpret it, and no model has seen it.</p>`;
  modal.showModal();
  if ($("#ds-dl")) $("#ds-dl").onclick = async () => {
    try { await B.download(B.datasetRecord(d.id)); } catch (e) { $("#ds-dl-msg").textContent = e.message; }
  };
}

async function openDataView() {
  const all = await api(`/projects/${PROJECT.id}/datasets`);
  const byKind = {};
  all.forEach(d => (byKind[d.kind] ||= []).push(d));
  modal.classList.add("wide");
  $("#modal-body").innerHTML = `
    <h2>Data across the project</h2>
    <p class="small muted">Every file, independent of where it sits in the log, so you can line
    up the same measurement across runs.</p>
    ${all.length ? Object.entries(byKind).map(([kind, list]) => `
      <h3 style="margin-top:20px">${esc(kind)}</h3>
      <div class="dscroll"><table class="dtable">
        <tr><th>file</th><th>entry</th><th>folder</th><th>rows</th><th>numeric columns</th><th>when</th></tr>
        ${list.map(d => `<tr>
          <td><button class="link" data-open-ds="${d.id}">${esc(d.label || d.filename)}</button></td>
          <td>${esc(d.experiment_title || "unattached")}</td>
          <td>${esc(d.folder_name || "")}</td>
          <td>${d.n_rows != null ? d.n_rows : ""}</td>
          <td>${esc(d.columns.filter(c => c.numeric).map(c => c.name).join(", "))}</td>
          <td>${d.created_at.slice(0, 10)}</td>
        </tr>`).join("")}
      </table></div>`).join("")
      : `<div class="small muted">No data attached anywhere yet.</div>`}`;
  modal.showModal();
  $("#modal-body").querySelectorAll("[data-open-ds]").forEach(el =>
    el.onclick = () => openDataset(+el.dataset.openDs));
}

function renderRefRail() {
  const committed = EXP && EXP.commitments.length;
  const shown = MATCHES;
  $("#rail").innerHTML = `
    <div class="ref-intro">
      <div class="d">Definitions only. What a term denotes, never what your result means.
      That part stays yours.</div>
    </div>

    <div class="ref-body">
      <div class="ref-count">${shown.length} term${shown.length === 1 ? "" : "s"} recognised</div>
      <div class="chips">
        ${shown.map(g => `<span class="chip" data-term="${esc(g.term)}">${esc(g.term)}</span>`).join("")}
      </div>
      <div id="def-detail" style="margin-top:16px"></div>
      ${(EXP && EXP.highlights || []).length ? `
        <div style="margin-top:18px">
          <h3>Highlighted</h3>
          ${EXP.highlights.map(h => `<div class="hl-row">
            <mark style="flex:1">${esc(h.body)}</mark>
            <button class="link" data-unmark="${h.id}">remove</button>
          </div>`).join("")}
        </div>` : ""}
      <div class="tiny muted" style="margin-top:18px;padding-top:14px;border-top:1px solid var(--rule)">
        Select any word in the middle pane to define it in the context of this experiment.
      </div>
      ${AI ? `<button class="ghost sm" id="g-detect" style="margin-top:10px;width:100%">Scan this record for terms</button>` : ""}
      <div class="err tiny" id="g-err"></div>
      <div style="margin-top:16px">
        <h3>Add your own</h3>
        <input id="g-term" placeholder="term" style="margin-bottom:5px">
        <textarea id="g-plain" rows="2" placeholder="plain-language definition"></textarea>
        <button class="ghost sm" id="g-add" style="margin-top:6px;width:100%">Add</button>
      </div>
      ${GLOSS.length > shown.length ? `<div class="tiny muted" style="margin-top:14px">
        ${GLOSS.length - shown.length} more in the project glossary, not mentioned here.</div>` : ""}
    </div>`;

  $("#rail").querySelectorAll("[data-term]").forEach(el => el.onclick = () => {
    $("#rail").querySelectorAll(".chip[data-term]").forEach(x => x.classList.remove("on"));
    el.classList.add("on");
    showDef(MATCHES.find(g => g.term === el.dataset.term)
         || GLOSS.find(g => g.term === el.dataset.term));
  });
  $("#rail").querySelectorAll("[data-unmark]").forEach(el => el.onclick = async () => {
    EXP = await api(`/highlights/${el.dataset.unmark}`, "DELETE");
    render(); renderRail();
  });
  if ($("#g-detect")) $("#g-detect").onclick = async (e) => {
    const b = e.target;
    b.disabled = true; b.innerHTML = `${SPIN} reading`;
    try {
      GLOSS = await api(`/projects/${PROJECT.id}/glossary/detect`, "POST");
      MATCHES = await api(`/projects/${PROJECT.id}/glossary/matches/${EXP.id}`);
      renderRail();
    } catch (err) {
      b.disabled = false; b.textContent = "Scan this record for terms";
      $("#g-err").textContent = err.message;
    }
  };
  $("#g-add").onclick = async () => {
    const term = $("#g-term").value.trim(), plain = $("#g-plain").value.trim();
    if (!term || !plain) return;
    GLOSS = await api(`/projects/${PROJECT.id}/glossary`, "POST", { term, plain });
    MATCHES = await api(`/projects/${PROJECT.id}/glossary/matches/${EXP.id}`);
    renderRail();
  };
}

function showDef(g) {
  if (!g) return;
  $("#def-detail").innerHTML = `<div class="def">
    <div class="w">${esc(g.term)}<span class="src-tag">${esc(g.source)}</span></div>
    <div class="d">${esc(g.plain)}</div>
    <button class="link" style="margin-top:6px" data-del="${g.id}">remove</button>
  </div>`;
  const del = $("#def-detail").querySelector("[data-del]");
  if (del) del.onclick = async () => {
    GLOSS = await api(`/glossary/${del.dataset.del}`, "DELETE");
    MATCHES = MATCHES.filter(m => m.id !== +del.dataset.del);
    renderRail();
  };
}

let SELTERM = "";
document.addEventListener("mouseup", (e) => {
  if (e.target.closest && e.target.closest("#selpop")) return;
  const sel = window.getSelection();
  const text = (sel ? sel.toString() : "").trim();
  const node = sel && sel.anchorNode;
  const inMain = node && $("#main").contains(node.nodeType === 1 ? node : node.parentNode);
  const words = text.split(/\s+/).length;
  if (!text || !inMain || words > 5 || text.length < 2 || text.length > 80) {
    $("#selpop").style.display = "none";
    return;
  }
  SELTERM = text;
  const r = sel.getRangeAt(0).getBoundingClientRect();
  const pop = $("#selpop");
  pop.querySelector('[data-act="define"]').hidden = !AI;
  pop.style.display = "block";
  pop.style.left = `${window.scrollX + r.left + r.width / 2 - pop.offsetWidth / 2}px`;
  pop.style.top = `${window.scrollY + r.top - pop.offsetHeight - 8}px`;
});

$("#selpop").querySelectorAll("[data-act]").forEach(btn => btn.onclick = async (ev) => {
  ev.stopPropagation();
  const pop = $("#selpop");
  const term = SELTERM;
  const act = btn.dataset.act;
  const label = btn.textContent;
  btn.textContent = "";
  try {
    if (act === "mark") {
      EXP = await api(`/experiments/${EXP.id}/highlights`, "POST", { body: term });
      render();
      if (TAB === "ref") renderRail();
    } else {
      const entry = await api(`/projects/${PROJECT.id}/glossary/define`, "POST",
        { term, experiment_id: EXP ? EXP.id : null });
      GLOSS = await api(`/projects/${PROJECT.id}/glossary`);
      MATCHES = await api(`/projects/${PROJECT.id}/glossary/matches/${EXP.id}`);
      TAB = "ref";
      document.querySelectorAll(".tab").forEach(x =>
        x.classList.toggle("on", x.dataset.tab === "ref"));
      renderRail();
      showDef(entry);
    }
  } catch (err) {
    if ($("#def-detail")) $("#def-detail").innerHTML = `<div class="err">${esc(err.message)}</div>`;
  }
  btn.textContent = label;
  pop.style.display = "none";
  window.getSelection().removeAllRanges();
});

function renderVoiceRail() {
  const recs = (EXP && EXP.recordings) || [];
  $("#rail").innerHTML = `<div class="ref-body">
    <h3>Voice memos</h3>
    <p class="tiny muted" style="margin-top:-5px">
      Transcribed <strong>verbatim</strong> and stored as your words. Benchcraft does not
      summarise a voice note, ever. A summary of a hunch is someone else's hunch.</p>
    ${EXP ? `<button class="rec-big" data-rec ${recording() ? "disabled" : ""}>${MIC}<span>${recording() ? "Recording…" : "Record a memo"}</span></button>` : ""}
    ${TSTATUS.ready
      ? `<div class="tiny muted">Runs locally on this Mac: ${esc(TSTATUS.engine)}. Audio never leaves the machine.</div>`
      : `<div class="tiny muted">${(TSTATUS.missing || []).map(m => esc(m)).join("<br>")}</div>`}
    <div class="drop" id="drop" style="margin-top:11px">
      or drop a file you recorded elsewhere<br>
      <span class="tiny">mp3 &middot; m4a &middot; wav &middot; aac &middot; ogg &middot; flac</span>
    </div>
    <input type="file" id="file" accept="audio/*,video/mp4,video/quicktime" style="display:none">
    <div class="err tiny" id="v-err"></div>
    <div style="margin-top:13px">
      ${recs.length ? recs.map(r => `
        <div class="rec">
          <div class="row" style="align-items:flex-start">
            <div class="small" style="font-weight:500;flex:1">${esc(r.filename)}</div>
            <button class="trash" data-delrec="${r.id}" title="Delete this recording">${TRASH}</button>
          </div>
          <div class="tiny muted">${r.duration_s ? `${r.duration_s}s, ` : ""}${r.created_at.slice(0, 10)}</div>
          <audio controls preload="none" src="${B.recordingUrl(r)}"></audio>
          ${r.transcript
            ? `<div class="verbatim">${esc(r.transcript)}</div>
               <div class="tiny muted" style="margin-top:5px">${esc(r.transcript_engine)}</div>
               <div class="row" style="margin-top:7px">
                 <button class="ghost sm" data-note="${r.id}">Add to bench notes</button>
                 <button class="link" data-edit="${r.id}">edit</button>
               </div>`
            : r.transcript_state === "running"
            ? `<div class="tiny muted" style="margin-top:7px">
                 ${SPIN} transcribing on this Mac${
                   r.duration_s ? `, about ${Math.max(3, Math.round(r.duration_s / 2))}s` : ""}.
                 You can keep working.</div>`
            : `<div class="row" style="margin-top:7px">
                 <button class="ghost sm" data-tr="${r.id}" ${TSTATUS.ready ? "" : "disabled"}>${
                   r.transcript_state === "failed" ? "Try again" : "Transcribe"}</button>
                 <button class="link" data-edit="${r.id}">type it myself</button>
               </div>
               ${r.transcript_error ? `<div class="err tiny">${esc(r.transcript_error)}</div>` : ""}`}
        </div>`).join("")
        : `<div class="small muted">Nothing recorded for this experiment.</div>`}
    </div></div>`;

  $("#rail").querySelectorAll("[data-rec]").forEach(b => b.onclick = recordMemo);
  const drop = $("#drop"), file = $("#file");
  drop.onclick = () => file.click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault(); drop.classList.remove("over");
    if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]);
  };
  file.onchange = () => file.files[0] && upload(file.files[0]);

  $("#rail").querySelectorAll("[data-delrec]").forEach(el => el.onclick = async () => {
    EXP = await api(`/recordings/${el.dataset.delrec}`, "DELETE");
    render(); renderRail(); reloadLog();
  });
  $("#rail").querySelectorAll("[data-tr]").forEach(el => el.onclick = async () => {
    el.disabled = true;
    try {
      EXP = await api(`/recordings/${el.dataset.tr}/transcribe`, "POST");
      renderRail();
      pollTranscripts();
    } catch (err) {
      $("#v-err").textContent = err.message;
      el.disabled = false; el.textContent = "Transcribe";
    }
  });
  $("#rail").querySelectorAll("[data-note]").forEach(el => el.onclick = async () => {
    const rec = recs.find(r => r.id === +el.dataset.note);
    EXP = await api(`/experiments/${EXP.id}/notes`, "POST",
      { body: rec.transcript, source: "voice", recording_id: rec.id });
    render(); renderRail();
  });
  $("#rail").querySelectorAll("[data-edit]").forEach(el => el.onclick = () => {
    const rec = recs.find(r => r.id === +el.dataset.edit);
    $("#modal-body").innerHTML = `<h2>Transcript</h2>
      <p class="small muted">Your words. Correct anything the machine misheard.</p>
      <textarea id="t-edit" rows="10">${esc(rec.transcript)}</textarea>
      <div style="margin-top:12px"><button id="t-save">Save</button></div>`;
    modal.showModal();
    $("#t-save").onclick = async () => {
      EXP = await api(`/recordings/${rec.id}/transcript`, "PUT",
        { transcript: $("#t-edit").value });
      modal.close(); render(); renderRail();
    };
  });
}

function pollTranscripts() {
  if (POLL) return;
  POLL = setInterval(async () => {
    if (!EXP) return;
    const fresh = await api(`/experiments/${EXP.id}`);
    const running = (fresh.recordings || []).some(r => r.transcript_state === "running");
    EXP = fresh;
    if (TAB === "voice") renderRail();
    if (!running) {
      clearInterval(POLL);
      POLL = null;
      render();
      if (TAB === "voice") renderRail();
    }
  }, 2000);
}

async function upload(f) {
  $("#v-err").textContent = "";
  let out;
  try { out = await B.uploadRecording(EXP.id, f); }
  catch (e) { $("#v-err").textContent = e.message || "Upload failed"; return; }
  EXP = out.experiment;
  render(); renderRail(); reloadLog();
}

async function loadPapers() {
  if (!ZSTATUS.ready) return renderRail();
  const q = new URLSearchParams();
  if (ZFILTER.coll) q.set("collection", ZFILTER.coll);
  if (ZFILTER.engaged) q.set("engaged_only", "true");
  [ZCOLLS, ZITEMS] = await Promise.all([
    ZCOLLS.length ? Promise.resolve(ZCOLLS) : api("/zotero/collections"),
    api(`/zotero/items?${q}`),
  ]);
  UPLOADED = await api(`/projects/${PROJECT.id}/papers/uploaded`);
  renderRail();
}

function uploadBlock() {
  return `
    <h3 style="margin-top:20px">Your own PDFs</h3>
    <p class="tiny muted" style="margin-top:-5px">No reference manager needed. Title, authors,
    year and DOI are read out of the file where the PDF carries them.</p>
    <div class="drop" id="pdf-drop">Drop a PDF here, or click to choose</div>
    <input type="file" id="pdf-file" accept="application/pdf" style="display:none">
    <div class="err tiny" id="pdf-err"></div>
    <div style="margin-top:10px">
      ${UPLOADED.map(it => `
        <div class="paper">
          <div class="row" style="align-items:flex-start">
            <div class="pt" data-open="${esc(it.key)}" style="flex:1">${esc(it.title)}</div>
            <button class="trash" data-delup="${it.key.split(":")[1]}">${TRASH}</button>
          </div>
          <div class="pm">${esc(it.authors.join(", "))}${it.date ? `, ${esc(it.date)}` : ""}</div>
          <div style="margin-top:6px">
            <span class="pill">pdf</span>
            ${it.has_digest ? `<span class="pill on">digest</span>` : ""}
            ${it.has_my_note ? `<span class="pill mine">my note</span>` : ""}
          </div>
        </div>`).join("") || `<div class="small muted">Nothing uploaded yet.</div>`}
    </div>`;
}

function wireUpload() {
  const drop = $("#pdf-drop"), file = $("#pdf-file");
  if (!drop) return;
  const send = async (f) => {
    $("#pdf-err").textContent = "";
    drop.textContent = "reading";
    let ok = true;
    try { await B.uploadPaper(PROJECT.id, f); }
    catch (e) { ok = false; $("#pdf-err").textContent = e.message || "Upload failed"; }
    drop.textContent = "Drop a PDF here, or click to choose";
    if (!ok) return;
    UPLOADED = await api(`/projects/${PROJECT.id}/papers/uploaded`);
    renderRail();
  };
  drop.onclick = () => file.click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault(); drop.classList.remove("over");
    if (e.dataTransfer.files[0]) send(e.dataTransfer.files[0]);
  };
  file.onchange = () => file.files[0] && send(file.files[0]);
  $("#rail").querySelectorAll("[data-delup]").forEach(el => el.onclick = async () => {
    UPLOADED = await api(`/uploaded_papers/${el.dataset.delup}`, "DELETE");
    renderRail();
  });
  $("#rail").querySelectorAll("[data-open]").forEach(el =>
    el.onclick = () => openPaper(el.dataset.open));
}

function renderPapersRail() {
  if (!ZSTATUS.ready) {
    $("#rail").innerHTML = `<div class="ref-body">
      ${uploadBlock()}
      <div style="margin-top:22px;padding-top:16px;border-top:1px solid var(--rule)">
        <h3>Zotero</h3>
        <div class="tiny muted">${esc(ZSTATUS.detail || "No Zotero library found.")}
        If you use Zotero, Benchcraft reads it straight off disk through a helper on your Mac.
        Nothing is uploaded.</div>
      </div></div>`;
    wireUpload();
    return;
  }
  const linked = new Set((EXP && EXP.papers || []).map(p => p.zotero_key));
  $("#rail").innerHTML = `<div class="ref-body">
    <h3>From your library</h3>
    <p class="tiny muted" style="margin-top:-5px">Your own reading, available before you commit.
    These are the papers that got you here, so they belong to your judgement, not the AI's.</p>
    <select id="z-coll" style="margin-bottom:6px">
      <option value="">All ${ZSTATUS.items} items</option>
      ${ZCOLLS.map(c => `<option value="${esc(c.key)}" ${ZFILTER.coll === c.key ? "selected" : ""}>
        ${esc(c.name)} (${c.n})</option>`).join("")}
    </select>
    <label style="margin:0 0 8px;font-weight:400;font-size:12px">
      <input type="checkbox" id="z-eng" ${ZFILTER.engaged ? "checked" : ""} style="width:auto">
      only what I've tagged or annotated</label>
    <div>
      ${ZITEMS.length ? ZITEMS.map(it => `
        <div class="paper">
          <div class="pt" data-open="${esc(it.key)}">${esc(it.title)}</div>
          <div class="pm">${esc(it.authors.join(", "))}${it.more_authors ? " et al." : ""}
            ${it.date ? `, ${esc(it.date)}` : ""}${it.journal ? `, ${esc(it.journal)}` : ""}</div>
          <div style="margin-top:6px">
            ${it.has_pdf ? `<span class="pill">pdf</span>` : ""}
            ${it.tags.length ? `<span class="pill">${it.tags.length} tags</span>` : ""}
            ${it.has_digest ? `<span class="pill on">digest</span>` : ""}
            ${it.has_my_note ? `<span class="pill mine">my note</span>` : ""}
            ${EXP ? `<button class="link" data-link="${esc(it.key)}">${
              linked.has(it.key) ? "unlink" : "attach"}</button>` : ""}
          </div>
        </div>`).join("") : `<div class="small muted">Nothing matches.</div>`}
    </div>
    <div class="err tiny" id="z-err"></div>
    ${uploadBlock()}

    <div style="margin-top:22px;padding-top:16px;border-top:1px solid var(--rule)">
      <h3>From the field</h3>
      <p class="tiny muted" style="margin-top:-5px">How other people have handled this. Europe PMC,
      peer reviewed by default, searched from your Mac alongside your own Zotero library. Your own
      query, so nothing about your experiment is sent unless you put it there.</p>
      <textarea id="lit-q" rows="2" placeholder="search terms">${esc(LIT.query)}</textarea>
      <label style="margin:7px 0 3px;font-weight:400;font-size:12px">
        <input type="checkbox" id="lit-pp" ${LIT.preprints ? "checked" : ""} style="width:auto">
        include preprints</label>
      <label style="margin:0 0 7px;font-weight:400;font-size:12px">
        <input type="checkbox" id="lit-rev" ${LIT.reviews ? "checked" : ""} style="width:auto">
        reviews only</label>
      <div class="row">
        <button class="ghost sm" id="lit-suggest" style="flex:1">Suggest from record</button>
        <button class="sm" id="lit-go" style="flex:1">Search</button>
      </div>
      <div class="err tiny" id="lit-err"></div>
      ${LIT.dropped.length ? `<div class="tiny muted" style="margin-top:8px">
        Nothing matched all your terms, so it dropped
        ${LIT.dropped.map(d => `<strong>${esc(d)}</strong>`).join(", ")} and searched
        <code>${esc(LIT.used)}</code>.</div>` : ""}
      ${(LIT.library || []).length ? `<h3 style="margin-top:14px">Already in your library</h3>
        ${LIT.library.map(it => `<div class="paper">
          <div class="pt" data-open="${esc(it.key)}">${esc(it.title)}</div>
          <div class="pm">${esc((it.authors || []).join(", "))}${it.date ? `, ${esc(it.date)}` : ""}</div>
        </div>`).join("")}
        <h3 style="margin-top:14px">From the field</h3>` : ""}
      <div style="margin-top:10px">
        ${LIT.results.length ? LIT.results.map(r => `
          <div class="paper">
            <a class="pt" href="${esc(r.url)}" target="_blank" rel="noopener"
               style="text-decoration:none;display:block">${esc(r.title)}</a>
            <div class="pm">${esc(r.authors.join(", "))}${r.more_authors ? " et al." : ""}
              ${r.journal ? `, ${esc(r.journal)}` : ""}${r.year ? `, ${esc(r.year)}` : ""}</div>
            <div style="margin-top:6px">
              <span class="pill ${r.kind === "preprint" ? "" : "on"}">${esc(r.kind)}</span>
              ${r.cited_by ? `<span class="pill">${r.cited_by} cites</span>` : ""}
              ${r.open_access ? `<span class="pill">open</span>` : ""}
              ${r.in_my_library ? `<span class="pill mine">in my library</span>` : ""}
            </div>
          </div>`).join("")
          : LIT.ran ? `<div class="small muted">Nothing found. Try fewer terms.</div>` : ""}
      </div>
    </div></div>`;

  wireUpload();
  $("#z-coll").onchange = (e) => { ZFILTER.coll = e.target.value; loadPapers(); };
  $("#z-eng").onchange = (e) => { ZFILTER.engaged = e.target.checked; loadPapers(); };
  $("#rail").querySelectorAll("[data-open]").forEach(el =>
    el.onclick = () => openPaper(el.dataset.open));
  $("#rail").querySelectorAll("[data-link]").forEach(el => el.onclick = async () => {
    const k = el.dataset.link;
    EXP = linked.has(k)
      ? await api(`/experiments/${EXP.id}/papers/${k}`, "DELETE")
      : await api(`/experiments/${EXP.id}/papers`, "POST", { zotero_key: k });
    render(); renderRail();
  });

  const q = $("#lit-q");
  q.oninput = () => LIT.query = q.value;
  $("#lit-pp").onchange = (e) => LIT.preprints = e.target.checked;
  $("#lit-rev").onchange = (e) => LIT.reviews = e.target.checked;
  $("#lit-suggest").onclick = async () => {
    if (!EXP) return;
    const out = await api(`/experiments/${EXP.id}/literature/suggest`);
    LIT.query = out.query;
    q.value = out.query;
  };
  $("#lit-go").onclick = async (e) => {
    const b = e.target;
    if (!LIT.query.trim()) { $("#lit-err").textContent = "Type something to search for."; return; }
    b.disabled = true; b.innerHTML = SPIN;
    try {
      const out = await api("/literature/search", "POST", {
        query: LIT.query, include_preprints: LIT.preprints, reviews_only: LIT.reviews,
      });
      LIT.results = out.results;
      LIT.library = out.library_matches || [];
      LIT.used = out.query_used;
      LIT.dropped = out.dropped;
      LIT.ran = true;
      renderRail();
    } catch (err) {
      b.disabled = false; b.textContent = "Search";
      $("#lit-err").textContent = err.message;
    }
  };
}

async function openPaper(key) {
  $("#modal-body").innerHTML = `<p class="small muted">${SPIN} loading</p>`;
  modal.showModal();
  drawPaper(await api(`/papers/${key}`));
}

function drawPaper(p) {
  const it = p.item, d = p.digest;
  $("#modal-body").innerHTML = `
    <h2 style="font-size:19px">${esc(it.title)}</h2>
    <div class="small muted">${esc(it.authors.join(", "))}${it.more_authors ? " et al." : ""}
      ${it.date ? `, ${esc(it.date)}` : ""}${it.journal ? `, ${esc(it.journal)}` : ""}</div>
    ${it.source === "upload" && it.url ? `<div class="tiny"><a href="${esc(it.url)}"
      target="_blank" rel="noopener">open the pdf</a></div>` : ""}
    ${it.doi ? `<div class="tiny"><a href="https://doi.org/${esc(it.doi)}" target="_blank"
      rel="noopener">doi.org/${esc(it.doi)}</a></div>` : ""}
    ${it.tags.length ? `<div class="chips">${it.tags.map(t =>
      `<span class="chip mini">${esc(t)}</span>`).join("")}</div>` : ""}

    <h3 style="margin-top:20px">My note</h3>
    <p class="tiny muted" style="margin-top:-6px">Yours. Written after you read it, not instead
    of reading it.</p>
    <textarea id="p-note" rows="4" placeholder="What did you take from this?">${esc(p.my_note)}</textarea>
    <button class="ghost sm" id="p-save" style="margin-top:6px">Save note</button>
    <span class="tiny muted" id="p-saved" style="margin-left:8px"></span>

    <h3 style="margin-top:22px">What this paper did</h3>
    ${d ? `
      <div class="ai-block">
        <div class="who">Digest, ${esc(d.source)}</div>
        <div class="small">${esc(d.main_claim)}</div>
        ${d.experiments.length ? `<div class="sub">Experiments</div>${ul(d.experiments, "pro")}` : ""}
        ${d.methods.length ? `<div class="sub">Methods</div>${ul(d.methods, "pro")}` : ""}
        ${d.limitations.length ? `<div class="sub">Limitations the authors state</div>
          ${ul(d.limitations, "con")}` : ""}
        <div class="tiny muted" style="margin-top:12px">Describes what the authors did and claim.
        It will not tell you what this means for your experiment. That reading is yours.</div>
      </div>
      <button class="ghost sm" id="p-redigest">Regenerate</button>`
    : !AI ? `<div class="small muted">Turn on agentic help in the header to have this paper digested.</div>`
    : `<div class="gate">
        <button class="ai" id="p-digest">Digest this paper</button>
        <div class="tiny" style="margin-top:10px;max-width:46ch;margin-inline:auto">
          Main claim, the experiments actually run, and methods with the numbers.
          ${it.has_pdf ? "Reads the stored PDF." : "No PDF stored, so it will work from the abstract only."}
        </div>
      </div>`}
    ${it.abstract ? `<h3 style="margin-top:20px">Abstract</h3>
      <div class="small muted">${esc(it.abstract)}</div>` : ""}
    <div class="err" id="p-err"></div>`;

  $("#p-save").onclick = async () => {
    const out = await api(`/papers/${it.key}/note`, "PUT", { body: $("#p-note").value });
    $("#p-saved").textContent = "saved";
    ZITEMS = ZITEMS.map(x => x.key === it.key ? { ...x, has_my_note: !!out.my_note } : x);
  };
  const dig = $("#p-digest") || $("#p-redigest");
  if (dig) dig.onclick = async () => {
    dig.disabled = true;
    dig.innerHTML = `${SPIN} reading`;
    try {
      const out = await api(`/papers/${it.key}/digest`, "POST");
      ZITEMS = ZITEMS.map(x => x.key === it.key ? { ...x, has_digest: true } : x);
      drawPaper(out); renderRail();
    } catch (e) {
      dig.disabled = false; dig.textContent = "Digest this paper";
      $("#p-err").textContent = e.message;
    }
  };
}

function renderConnRail() {
  $("#rail").innerHTML = `<div class="ref-body">
    <h3>Your tools</h3>
    <p class="tiny muted" style="margin-top:-5px">Accounts and agents you bring. Their output is
    shown as a third voice, attributed and separate, never merged into your commitment and never
    fed to the challenger.</p>
    ${CONNS.length ? CONNS.map(c => `
      <div class="conn">
        <div class="small" style="font-weight:600">${esc(c.name)}</div>
        <div class="tiny muted">${esc(c.endpoint || "no endpoint set")}${c.key_env ? `, ${esc(c.key_env)}` : ""}</div>
        ${c.note ? `<div class="tiny muted" style="margin-top:4px">${esc(c.note)}</div>` : ""}
        <div class="row" style="margin-top:7px">
          ${c.enabled && c.endpoint
            ? `<button class="ghost sm" data-ask="${c.id}">Ask it</button>`
            : `<span class="tiny muted">off</span>`}
          <button class="link" data-rm="${c.id}">remove</button>
        </div>
      </div>`).join("") : `<div class="small muted">None connected.</div>`}
    <div class="err tiny" id="c-err"></div>
    <div style="margin-top:14px">
      <h3>Connect one</h3>
      <input id="c-name" placeholder="name" style="margin-bottom:5px">
      <input id="c-endpoint" placeholder="https://... endpoint" style="margin-bottom:5px">
      <input id="c-key" placeholder="env var holding the key (optional)" style="margin-bottom:5px">
      <label style="margin:6px 0 4px"><input type="checkbox" id="c-on" style="width:auto"> enabled</label>
      <button class="ghost sm" id="c-add" style="width:100%">Add</button>
    </div>
    <div style="margin-top:14px"><h3>Suggested</h3>
      <div id="c-sugg" class="tiny muted"></div></div></div>`;

  api("/connectors/suggested").then(s => {
    $("#c-sugg").innerHTML = s.map((x, i) => `
      <div style="margin-bottom:8px">
        <button class="link" data-pre="${i}">${esc(x.name)}</button>
        <div>${esc(x.note)}</div>
      </div>`).join("");
    $("#c-sugg").querySelectorAll("[data-pre]").forEach(el => el.onclick = () => {
      const x = s[+el.dataset.pre];
      $("#c-name").value = x.name; $("#c-key").value = x.key_env;
    });
  });

  $("#c-add").onclick = async () => {
    const name = $("#c-name").value.trim();
    if (!name) return;
    CONNS = await api(`/projects/${PROJECT.id}/connectors`, "POST", {
      name, endpoint: $("#c-endpoint").value.trim(), key_env: $("#c-key").value.trim(),
      enabled: $("#c-on").checked,
    });
    renderRail();
  };
  $("#rail").querySelectorAll("[data-rm]").forEach(el => el.onclick = async () => {
    CONNS = await api(`/connectors/${el.dataset.rm}`, "DELETE");
    renderRail();
  });
  $("#rail").querySelectorAll("[data-ask]").forEach(el => el.onclick = async () => {
    const q = await askText("What do you want to ask it?");
    if (!q) return;
    el.disabled = true;
    try {
      EXP = await api(`/connectors/${el.dataset.ask}/call`, "POST",
        { experiment_id: EXP.id, question: q });
      render(); renderRail();
    } catch (err) { $("#c-err").textContent = err.message; el.disabled = false; }
  });
}

function wire(c, ch) {
  wirePad();
  $("#main").querySelectorAll("[data-rmink]").forEach(el => el.onclick = async () => {
    EXP = await api(`/ink/${el.dataset.rmink}`, "DELETE");
    render();
  });
  $("#main").querySelectorAll("[data-openc]").forEach(el =>
    el.onclick = () => openPaper(el.dataset.openc));

  const og = $("#opt-guided");
  if (og) og.onchange = (e) => { setPref("guided", e.target.checked); render(); };
  wireRunSheet($("#main"), EXP, {
    save: async (body, { rerender } = {}) => {
      if (Object.keys(body).length) EXP = await api(`/experiments/${EXP.id}/runsheet`, "PUT", body);
      if (rerender) render();
    },
    copyFrom: async (id) => {
      const src = await api(`/experiments/${id}`);
      const keep = Object.fromEntries(Object.entries(EXP.context || {}).filter(([, v]) => String(v).trim()));
      EXP = await api(`/experiments/${EXP.id}/runsheet`, "PUT", { context: { ...src.context, ...keep }, ...(EXP.plate || !src.plate ? {} : { plate: src.plate }) });
      render();
    },
    download: (name, text, type) => B.saveText(name, text, type),
  });
  wireDiagnosis($("#main"), EXP, { api, ai: AI, done: async (fresh) => { EXP = fresh; render(); reloadLog(); } });
  const mv = $("#mv-text");
  if (mv) {
    const fit = () => { if (!mv.offsetParent) return; mv.style.height = "auto"; mv.style.height = mv.scrollHeight + "px"; };
    fit(); mv.oninput = fit;
    mv.onchange = async () => { EXP = await api(`/experiments/${EXP.id}/runsheet`, "PUT", { question: mv.value }); };
  }
  $("#main").querySelectorAll("[data-goproto]").forEach(gp => gp.onclick = () => { try { localStorage.setItem(`bc.protocols.open.${PROJECT.id}`, String(PROTO.id)); } catch { /* storage blocked */ } setPage("protocols"); });
  const go = $("#go-outcome");
  if (go) go.onclick = () => $("#diagnosis").scrollIntoView({ behavior: "smooth", block: "start" });
  const ax = $("#btn-astra");
  if (ax) ax.onclick = () => exportAstra(EXP.folder_id);

  $("#main").querySelectorAll("[data-opends]").forEach(el =>
    el.onclick = () => openDataset(+el.dataset.opends));
  $("#main").querySelectorAll("[data-annot]").forEach(el => el.onclick = async () => {
    const body = await askText("What did you actually do on this step?");
    if (!body) return;
    EXP = await api(`/notes/${el.dataset.annot}/annotations`, "POST", { body });
    render();
  });
  $("#main").querySelectorAll("[data-delannot]").forEach(el => el.onclick = async () => {
    EXP = await api(`/annotations/${el.dataset.delannot}`, "DELETE");
    render();
  });
  $("#main").querySelectorAll("[data-delnote]").forEach(el => el.onclick = async () => {
    EXP = await api(`/notes/${el.dataset.delnote}`, "DELETE");
    render(); refreshRailData();
  });

  const pick = $("#note-reagent");
  if (pick) pick.onchange = () => {
    const r = REAGENTS.find(x => x.id === +pick.value);
    pick.value = "";
    if (!r) return;
    const box = $("#note");
    const lead = box.value && !/\s$/.test(box.value) ? " " : "";
    const unit = r.unit || "mL";
    box.value += `${lead}used  ${unit} of ${r.name}`;
    const at = box.value.length - (` ${unit} of ${r.name}`).length;
    box.focus();
    box.setSelectionRange(at, at);
  };

  $("#main").querySelectorAll("[data-rec]").forEach(b => b.onclick = recordMemo);
  const note = $("#btn-note");
  if (note) note.onclick = async () => {
    const body = $("#note").value.trim();
    if (!body) return;
    EXP = await api(`/experiments/${EXP.id}/notes`, "POST", { body });
    await loadReagents();
    render(); refreshRailData();
  };

  const lock = $("#btn-lock");
  if (lock) lock.onclick = (async () => {
    const val = (id) => { const el = $(id); return el ? el.value.trim() : ""; };
    // The notebook notices when your own reading is mostly the agent's wording, and says so once.
    const ec = echoOf(EXP, [val("#f-observed"), val("#f-interpretation"), val("#f-next")].join(" "));
    if (ec >= ECHO_FLAG && !lock.dataset.sure) {
      const w = $("#echo-warn");
      w.hidden = false;
      w.innerHTML = `About ${Math.round(ec * 100)}% of this reading uses the agent's wording. That is fine if you checked it yourself, but say it your way if you can: the reading is the part that has to be yours.`;
      lock.dataset.sure = "1"; lock.textContent = "Save it as it is";
      return;
    }
    try {
      lock.disabled = true;
      const out = await api(`/experiments/${EXP.id}/commitments`, "POST", {
        echo: ec,
        aim: val("#f-aim"),
        expected: val("#f-expected"),
        observed: val("#f-observed"),
        interpretation: val("#f-interpretation"),
        confidence: null,
        disconfirming: val("#f-disconfirming"),
        proposed_next: val("#f-next"),
        surprise: val("#f-surprise"),
        particular: val("#f-particular"),
      });
      EXP = out.experiment;
      render(); renderStages(); renderRail(); reloadLog(); paintChain();
    } catch (e) { lock.disabled = false; $("#lock-err").textContent = e.message; }
  });

  const advAdd = $("#adv-add");
  if (advAdd) advAdd.onclick = async () => {
    try {
      EXP = await api(`/experiments/${EXP.id}/advice`, "POST", { source_type: $("#adv-src").value, source_name: $("#adv-who").value, said: $("#adv-said").value, their_reason: $("#adv-why").value });
      render();
    } catch (e) { $("#adv-err").textContent = e.message; }
  };
  $("#main").querySelectorAll("[data-adv]").forEach(b => b.onclick = async () => {
    const why = $(`[data-advwhy="${b.dataset.adv}"]`);
    EXP = await api(`/advice/${b.dataset.adv}`, "PUT", { stance: b.dataset.stance, my_reason: why ? why.value : "" }); render();
  });
  $("#main").querySelectorAll("[data-advwhy]").forEach(inp => inp.onchange = async () => { EXP = await api(`/advice/${inp.dataset.advwhy}`, "PUT", { my_reason: inp.value }); });
  $("#main").querySelectorAll("[data-advrm]").forEach(b => b.onclick = async () => {
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "click again"; return; }
    EXP = await api(`/advice/${b.dataset.advrm}`, "DELETE"); render();
  });

  const figAdd = $("#fig-add");
  if (figAdd) figAdd.onclick = pickFigure;
  $("#main").querySelectorAll("[data-figcap]").forEach(el => el.onchange = async () => { EXP = await api(`/figures/${el.dataset.figcap}`, "PUT", { caption: el.value }); });
  $("#main").querySelectorAll("[data-figrm]").forEach(el => el.onclick = async () => {
    if (!el.dataset.sure) { el.dataset.sure = "1"; el.textContent = "click again to remove"; return; }
    EXP = await api(`/figures/${el.dataset.figrm}`, "DELETE"); render();
  });

  const weigh = async (chId, i, stance) => {
    const why = $(`[data-why="${chId}:${i}"]`);
    try { EXP = await api(`/challenges/${chId}/weigh`, "POST", { index: i, stance, reason: why ? why.value : "" }); render(); }
    catch (e) { const err = $("#second-err"); if (err) err.textContent = e.message; }
  };
  $("#main").querySelectorAll("[data-weigh]").forEach(b => b.onclick = () => weigh(+b.dataset.weigh, +b.dataset.i, b.dataset.stance));
  $("#main").querySelectorAll("[data-why]").forEach(inp => inp.onchange = () => {
    const [chId, i] = inp.dataset.why.split(":").map(Number);
    const on = $(`[data-weigh="${chId}"][data-i="${i}"].on`);
    weigh(chId, i, on ? on.dataset.stance : "unsure");
  });

  const hist = $("#btn-history");
  if (hist) hist.onclick = openHistory;

  const cc = $("#claims-card");
  const reopen = async () => { EXP = await api(`/experiments/${EXP.id}`); render(); };
  if (cc) wireClaims(cc, { pid: PROJECT.id, experimentId: EXP.id, ask: askText, contacts: CONTACTS, done: reopen });
  $("#main").querySelectorAll("[data-claimfrom]").forEach(b => b.onclick = async () => {
    try {
      if (b.dataset.claimfrom === "reading") {
        const r = EXP.commitments.find(x => x.id === +b.dataset.cid);
        await api(`/projects/${PROJECT.id}/claims`, "POST", { experiment_id: EXP.id, text: r.interpretation, basis: "own", rests_on: [{ k: "reading", id: String(r.id), label: `reading ${r.locked_at.slice(0, 10)}` }] });
      } else {
        const ch = [...(EXP.early_challenges || []), ...EXP.commitments.flatMap(x => x.challenges)].find(x => x.id === +b.dataset.ch);
        const x = ch.blind.explanations[+b.dataset.i];
        await api(`/projects/${PROJECT.id}/claims`, "POST", { experiment_id: EXP.id, text: x.statement, basis: "agent", rests_on: [{ k: "opinion", id: `${ch.id}.${b.dataset.i}`, label: x.label }], from: { challenge_id: ch.id, index: +b.dataset.i } });
      }
      await reopen();
      $("#claims-card").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) { const err = $("#cl-add-err"); if (err) err.textContent = e.message; }
  });
  const addq = $("#btn-addq");
  if (addq) addq.onclick = async () => {
    const q = await askText("Why run this, and what question does it answer?");
    if (q) { EXP = await api(`/experiments/${EXP.id}/question`, "PUT", { question: q }); render(); }
  };

  const share = $("#btn-share");
  if (share) share.onclick = async () => {
    const label = share.querySelector("span"), was = label.textContent;
    share.disabled = true; label.textContent = "Sharing…";
    try {
      const out = await api(`/experiments/${EXP.id}/share`, "POST");
      $("#share-msg").innerHTML = out.url ? `<a href="${esc(out.url)}" target="_blank" rel="noopener">Open the Google Doc</a>, then share it from Drive.` : "Saved to your Drive.";
      EXP = await api(`/experiments/${EXP.id}`);
    } catch (e) { $("#share-msg").textContent = e.message; }
    share.disabled = false; label.textContent = was;
  };

  const second = $("#btn-second");
  if (second) second.onclick = async () => {
    second.disabled = true;
    second.innerHTML = `${SPIN} reading this entry`;
    const latest = EXP.commitments[EXP.commitments.length - 1];
    try {
      EXP = latest && !latest.challenges.length
        ? await api(`/commitments/${latest.id}/challenge`, "POST")
        : await api(`/experiments/${EXP.id}/challenge`, "POST");
      render(); paintChain();
    } catch (e) {
      second.disabled = false; second.textContent = "Get a second opinion";
      $("#second-err").textContent = e.message;
    }
  };

  const btnR = $("#btn-respond");
  if (btnR) btnR.onclick = async () => {
    try {
      btnR.disabled = true;
      EXP = await api(`/challenges/${ch.id}/response`, "POST", {
        stance: $("#r-stance").value,
        reasoning: $("#r-reasoning").value.trim(),
        confidence_after: null,
        chosen_next: $("#r-next").value.trim(),
      });
      render(); renderStages(); reloadLog();
    } catch (e) { btnR.disabled = false; $("#r-err").textContent = e.message; }
  };

  const verdict = $("#btn-verdict");
  if (verdict) verdict.onclick = async () => {
    try {
      verdict.disabled = true;
      EXP = await api(`/commitments/${c.id}/resolution`, "POST", {
        verdict: $("#v-verdict").value,
        notes: $("#v-notes").value.trim(),
      });
      render(); reloadLog();
    } catch (e) { verdict.disabled = false; $("#v-err").textContent = e.message; }
  };

  const branch = $("#btn-branch");
  if (branch) branch.onclick = () => renderNewExperiment(EXP.id);
}

let CTX_TPL = "blank";

function renderNewExperiment(parentId) {
  CTX_TPL = "blank";
  CTX = [["", ""]];
  const valueListId = (i) => `vals-${i}`;
  const rows = () => CTX.map((_, i) => {
    const vals = SUGG.context_values[CTX[i][0]] || [];
    return `<div class="ctx-row">
      <input placeholder="variable" value="${esc(CTX[i][0])}" data-k="${i}" list="ctx-keys">
      <input placeholder="value" value="${esc(CTX[i][1])}" data-v="${i}"
        list="${valueListId(i)}" ${vals.length ? `title="you have used: ${esc(vals.slice(0,4).join(", "))}"` : ""}>
      <datalist id="${valueListId(i)}">
        ${vals.map(v => `<option value="${esc(v)}"></option>`).join("")}
      </datalist>
      <button class="ghost sm" data-x="${i}">&times;</button>
    </div>`;
  }).join("");

  $("#main").innerHTML = `<div class="card">
    <h2>${parentId ? "Next experiment" : "New experiment"}</h2>
    <h3 style="margin-top:16px">Start from</h3>
    <p class="tiny muted" style="margin-top:-6px">Sets up the context fields people in that
    line of work actually record. Change any of them after.</p>
    <div id="tpl-list"></div>
    ${parentId ? `<div class="small muted">Linked in the decision graph as the step you chose
      after the previous one.</div>` : ""}
    <label>Title</label><input id="n-title">
    <label>Motivation
      <span class="hint">Why run this, and what question it answers. The question, not the technique.</span></label>
    <textarea id="n-question" rows="2"></textarea>
    ${FOLDERS.length ? `<label>Folder</label>
      <select id="n-folder"><option value="">Unfiled</option>
        ${FOLDERS.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}
      </select>` : ""}
    <label>Anything else to record now
      <span class="hint">The run sheet on the entry covers cell line, passage, seeding, medium, lot and the plate.
      Add anything else here: every variable is one you can compare later.</span></label>
    <datalist id="ctx-keys">
      ${SUGG.context_keys.map(k => `<option value="${esc(k)}"></option>`).join("")}
    </datalist>
    <div id="ctx">${rows()}</div>
    ${SUGG.context_keys.length ? `<div class="tiny muted" style="margin-top:4px">
      Variables and values you have used before will complete as you type.</div>` : ""}
    <button class="ghost sm" id="ctx-add">+ variable</button>
    <div style="margin-top:16px"><button id="n-save">Create</button></div>
    <div class="err" id="n-err"></div>
  </div>`;

  const drawTemplates = () => {
    $("#tpl-list").innerHTML = TEMPLATES.map(t => `
      <div class="tpl ${t.id === (CTX_TPL || "blank") ? "on" : ""}" data-tpl="${t.id}">
        <div class="n">${esc(t.name)}</div>
        <div class="w">${esc(t.who)}</div>
        ${t.caution ? `<div class="tiny" style="color:var(--amber);margin-top:3px">${esc(t.caution)}</div>` : ""}
      </div>`).join("");
    $("#tpl-list").querySelectorAll("[data-tpl]").forEach(el => el.onclick = () => {
      CTX_TPL = el.dataset.tpl;
      const t = TEMPLATES.find(x => x.id === CTX_TPL);
      CTX = Object.entries(t.context);
      if (!CTX.length) CTX = [["", ""]];
      $("#ctx").innerHTML = rows();
      drawTemplates();
      bind();
    });
  };

  const bind = () => {
    $("#ctx").querySelectorAll("[data-k]").forEach(el =>
      el.oninput = () => {
        const i = +el.dataset.k;
        const was = CTX[i][0];
        CTX[i][0] = el.value;
        const vals = SUGG.context_values[el.value] || [];
        if (was !== el.value && vals.length === 1 && !CTX[i][1]) {
          CTX[i][1] = vals[0];
          const vEl = $("#ctx").querySelector(`[data-v="${i}"]`);
          if (vEl) vEl.value = vals[0];
        }
        const dl = document.getElementById(`vals-${i}`);
        if (dl) dl.innerHTML = vals.map(v => `<option value="${esc(v)}"></option>`).join("");
      });
    $("#ctx").querySelectorAll("[data-v]").forEach(el =>
      el.oninput = () => CTX[+el.dataset.v][1] = el.value);
    $("#ctx").querySelectorAll("[data-x]").forEach(el =>
      el.onclick = () => { CTX.splice(+el.dataset.x, 1); $("#ctx").innerHTML = rows(); bind(); });
  };
  drawTemplates();
  bind();
  $("#ctx-add").onclick = () => { CTX.push(["", ""]); $("#ctx").innerHTML = rows(); bind(); };
  $("#n-save").onclick = async () => {
    const title = $("#n-title").value.trim();
    if (!title) { $("#n-err").textContent = "A title, at least."; return; }
    const fsel = $("#n-folder");
    const created = await api(`/projects/${PROJECT.id}/experiments`, "POST", {
      title, question: $("#n-question").value.trim(),
      context: Object.fromEntries(CTX.filter(([k, v]) => k.trim() && v.trim())),
      parent_experiment_id: parentId || null,
      folder_id: fsel && fsel.value ? +fsel.value : null,
      mode: "notebook",
      template: CTX_TPL,
    });
    EXP = created;
    await refreshList(created.id);
  };
}

document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
  TAB = t.dataset.tab;
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("on", x === t));
  if (TAB === "papers" && ZSTATUS.ready && !ZITEMS.length) loadPapers();
  else renderRail();
});

$("#btn-new").onclick = () => renderNewExperiment();

$("#btn-pen").onclick = () => {
  if (!EXP) return;
  PEN.open = !PEN.open;
  $("#btn-pen").classList.toggle("on", PEN.open);
  render();
  if (PEN.open) $("#pad").scrollIntoView({ behavior: "smooth", block: "center" });
};

$("#btn-folder").onclick = async () => {
  const name = await askText("Folder name, for example a protocol you run repeatedly:");
  if (!name) return;
  FOLDERS = await api(`/projects/${PROJECT.id}/folders`, "POST", { name });
  renderLog();
};

$("#btn-brief").onclick = async () => {
  $("#modal-body").innerHTML = `<h2>Supervisor brief</h2>
    <p class="small muted">${SPIN} Assembling from your record</p>`;
  modal.showModal();
  try {
    const { markdown } = await api(`/projects/${PROJECT.id}/brief`);
    $("#modal-body").innerHTML = `<h2>Supervisor brief</h2>
      <p class="small muted">Compiled from what you wrote. No claim here is new.</p>
      <div class="brief">${esc(markdown).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</div>
      <div class="row" style="margin-top:14px;flex-wrap:wrap">
        <button id="brief-drive">Save to Google Drive</button>
        <button class="ghost" id="brief-slides">Make slides</button>
        <span class="tiny muted" id="brief-msg"></span>
      </div>`;
    $("#brief-drive").onclick = async () => {
      $("#brief-msg").textContent = "Saving…";
      try {
        const out = await api(`/projects/${PROJECT.id}/brief/to_drive`, "POST", { markdown });
        $("#brief-msg").innerHTML = out.url ? `Saved. <a href="${esc(out.url)}" target="_blank" rel="noopener">Open in Google Docs</a>` : "Saved to your Drive.";
      } catch (e) { $("#brief-msg").textContent = e.message; }
    };
    $("#brief-slides").onclick = () => openSlides(PROJECT, EXP, FOLDERS, AI);
  } catch (e) {
    $("#modal-body").innerHTML = `<h2>Supervisor brief</h2><div class="err">${esc(e.message)}</div>`;
  }
};

$("#btn-graph").onclick = async () => {
  const [g, cal] = await Promise.all([
    api(`/projects/${PROJECT.id}/graph`),
    api(`/projects/${PROJECT.id}/calibration`),
  ]);
  const byParent = {};
  g.nodes.forEach(n => (byParent[n.parent || 0] ||= []).push(n));
  const draw = (pid, depth) => (byParent[pid] || []).map(n => {
    return `<div style="margin-left:${depth * 20}px;padding:7px 0;${depth ? "border-left:1px solid var(--rule);padding-left:13px" : ""}">
      <strong>${esc(n.title)}</strong>
      ${n.stance ? ` <span class="chip mini">${esc(n.stance)}</span>` : ""}
      ${!n.challenged ? ` <span class="chip mini">unchallenged</span>` : ""}
    </div>${draw(n.id, depth + 1)}`;
  }).join("");

  const stances = Object.entries(cal.stance_counts || {});
  const pending = g.awaiting_verdict || [];
  $("#modal-body").innerHTML = `<h2>Decision graph</h2>
    <p class="small muted">Every branch is a question you chose to follow, and the ones beside it
    that you did not.</p>
    ${draw(0, 0) || "<div class='small muted'>No experiments yet.</div>"}
    <p class="small" style="margin-top:20px">How often you, and the agent, named what actually went wrong is on the
      <button class="link" id="g-record">track record</button> page.</p>
    ${stances.length ? `<h3 style="margin-top:18px">After a second opinion</h3>
      <div class="small">${stances.map(([s, n]) => `${s}: ${n}`).join(", ")}
      <span class="muted">Never moving is stubbornness; always moving is deference.</span></div>` : ""}
    ${pending.length ? `<h3 style="margin-top:22px">Awaiting a verdict</h3>
      <p class="tiny muted" style="margin-top:-6px">Readings whose outcome you have not recorded yet.</p>
      ${pending.map(x => `<div class="small" style="padding:4px 0">
        <button class="link" data-goto="${x.commitment_id}">${esc(x.title)}</button>
      </div>`).join("")}` : ""}`;
  $("#g-record").onclick = () => { modal.close(); setPage("record"); };
  $("#modal-body").querySelectorAll("[data-goto]").forEach(el => el.onclick = async () => {
    const node = g.nodes.find(n => n.commitment_id === +el.dataset.goto);
    modal.close();
    if (node) await openExperiment(node.id);
  });
  modal.showModal();
};

let REAGENTS = [], PROTO = null;
let CONTACTS = [], QUESTIONS = [];

function pctLeft(r) {
  if (!r.amount_total || r.amount_left == null) return null;
  return Math.max(0, Math.min(100, Math.round(100 * r.amount_left / r.amount_total)));
}

// The bench is a page. It also knows where the lab really orders and keeps things,
// so Benchcraft points at those systems instead of pretending to replace them.
let BROOT = null, LINKS = {};
const linkFor = (kind, q) => {
  const l = LINKS[kind];
  if (!l || !l.url) return "";
  return l.url.includes("{q}") ? l.url.replace("{q}", encodeURIComponent(q || "")) : l.url;
};

async function openBench(root) {
  if (root) BROOT = root;
  REAGENTS = await api(`/projects/${PROJECT.id}/reagents`);
  const restock = await api(`/projects/${PROJECT.id}/restock`);
  LINKS = (await api("/settings")).links || {};
  const order = LINKS.order && LINKS.order.url ? LINKS.order : null;
  BROOT.innerHTML = `<div class="td-wrap">
    <h1 class="td-h">The bench</h1>
    <p class="small muted" style="margin-top:-6px">What you have, what is in it, where you left it, and how much is
    left. Low stock is arithmetic, not a guess.</p>

    <div class="bn-links">
      ${["order", "inventory"].map(k => {
        const l = LINKS[k];
        const name = k === "order" ? "Orders go through" : "Stock and cells are tracked in";
        return `<div class="bn-link"><span class="tiny muted">${name}</span>
          ${l && l.url ? `<a href="${esc(linkFor(k, ""))}" target="_blank" rel="noopener">${esc(l.name || l.url)}</a>` : `<span class="tiny muted">not set</span>`}
          <button class="link" data-setlink="${k}">${l && l.url ? "change" : "set"}</button></div>`;
      }).join("")}
      <button class="ghost sm" id="bn-import">Import a stock list</button>
    </div>
    <div id="bn-panel"></div>

    ${restock.length ? `<div class="card" style="background:var(--amber-soft);border-color:var(--amber-line);margin-top:14px">
      <h3 style="color:var(--amber)">To reorder</h3>
      ${restock.map(r => `<div class="small" style="margin-bottom:5px">
        <strong>${esc(r.name)}</strong>
        ${r.status === "out" ? "is out" : `is down to ${r.amount_left}${esc(r.unit)}`}
        ${r.percent_left != null ? `<span class="muted">(${r.percent_left}%)</span>` : ""}
        ${r.supplier ? `<span class="muted">, ${esc(r.supplier)} ${esc(r.catalogue)}</span>` : ""}
        ${order ? ` <a class="tiny" href="${esc(linkFor("order", r.catalogue || r.name))}" target="_blank" rel="noopener">find in ${esc(order.name || "ordering")}</a>` : ""}
      </div>`).join("")}
      <button class="ghost sm" id="copy-restock" style="margin-top:8px">Copy as a list</button>
      <span class="tiny muted" id="copied" style="margin-left:8px"></span>
    </div>` : ""}

    <div class="shelf" style="margin-top:16px">
      ${REAGENTS.map(r => {
        const p = pctLeft(r);
        return `<div class="vial ${r.status}" data-reagent="${r.id}" tabindex="0">
          ${r.status !== "ok" ? `<div class="flag">${r.status === "out" ? "out" : "low"}</div>` : ""}
          ${p != null ? `<div class="fill" style="height:${p}%"></div>` : ""}
          <div class="nm">${esc(r.name)}</div>
          <div class="sub">${esc(r.supplier || r.kind)}${r.lot ? `, lot ${esc(r.lot)}` : ""}</div>
          <div class="amt">${r.amount_left != null
            ? `${r.amount_left}${esc(r.unit)}${r.amount_total ? ` of ${r.amount_total}` : ""}`
            : `<span class="muted">no amount tracked</span>`}</div>
          ${r.location ? `<div class="loc">${esc(r.location)}</div>` : ""}
        </div>`;
      }).join("")}
      <div class="vial" id="add-reagent" tabindex="0" style="border-style:dashed;justify-content:center;
        align-items:center;color:var(--ink-3)">+ Add something</div>
    </div></div>`;

  const copy = $("#copy-restock");
  if (copy) copy.onclick = async () => {
    const text = restock.map(r =>
      `${r.name}${r.lot ? ` (lot ${r.lot})` : ""}: ${r.status === "out" ? "out" : `${r.amount_left}${r.unit} left`}`
      + `${r.supplier ? `, ${r.supplier} ${r.catalogue}` : ""}`).join("\n");
    try { await navigator.clipboard.writeText(text); $("#copied").textContent = "copied"; }
    catch { $("#copied").textContent = "copy did not work here; select the list by hand"; }
  };
  BROOT.querySelectorAll("[data-reagent]").forEach(el => {
    el.onclick = () => openReagent(+el.dataset.reagent);
    el.onkeydown = (e) => { if (e.key === "Enter") openReagent(+el.dataset.reagent); };
  });
  $("#add-reagent").onclick = () => reagentForm(null);
  BROOT.querySelectorAll("[data-setlink]").forEach(b => b.onclick = () => linkForm(b.dataset.setlink));
  $("#bn-import").onclick = importForm;
}

function linkForm(kind) {
  const l = LINKS[kind] || {};
  $("#bn-panel").innerHTML = `<div class="bn-panel">
    <h3>${kind === "order" ? "Where the lab orders" : "Where the lab tracks stock and cells"}</h3>
    <p class="tiny muted" style="margin-top:-6px">${kind === "order"
      ? "Cluster Market, Quartzy, a university purchasing page: whatever your lab uses."
      : "LabCup, a LIMS, a shared sheet: whatever your lab uses."} Put <code>{q}</code> in the address where a search term goes, and each item links straight to it.</p>
    <div class="ctx-row" style="grid-template-columns:1fr 2fr">
      <input id="bl-name" placeholder="name" value="${esc(l.name || "")}">
      <input id="bl-url" placeholder="https://... with {q} for the search term" value="${esc(l.url || "")}">
    </div>
    <div class="row" style="margin-top:8px"><button class="sm" id="bl-save">Save</button><button class="link" id="bl-x">cancel</button></div>
    <div class="err tiny" id="bl-err"></div></div>`;
  $("#bl-x").onclick = () => { $("#bn-panel").innerHTML = ""; };
  $("#bl-save").onclick = async () => {
    const url = $("#bl-url").value.trim();
    if (url && !/^https:\/\//.test(url)) { $("#bl-err").textContent = "Use an https:// address."; return; }
    await api("/settings", "PUT", { links: { ...LINKS, [kind]: { name: $("#bl-name").value.trim(), url } } });
    openBench();
  };
}

// A CSV exported from LabCup, Quartzy or a shared sheet, mapped column by column.
const STOCK_FIELDS = [
  ["name", "Name", /^(name|item|product|reagent|description|item name|product name)$/i],
  ["supplier", "Supplier", /^(supplier|vendor|manufacturer|company|brand)$/i],
  ["catalogue", "Catalogue no.", /^(cat(alog(ue)?)?\s*(no\.?|number|#)?|catalog(ue)?|product (code|number)|sku|ref)$/i],
  ["lot", "Lot", /^(lot|lot\s*(no\.?|number|#)|batch)$/i],
  ["amount_left", "Amount", /^(amount|quantity|qty|volume|amount left|remaining)$/i],
  ["unit", "Unit", /^(unit|units|uom)$/i],
  ["location", "Location", /^(location|storage|where|shelf|freezer|room)$/i],
];
function importForm() {
  $("#bn-panel").innerHTML = `<div class="bn-panel">
    <h3>Import a stock list</h3>
    <p class="tiny muted" style="margin-top:-6px">A CSV export from LabCup, Quartzy or your own sheet. You check the columns before anything is added.</p>
    <input type="file" id="bi-file" accept=".csv,.tsv,.txt,text/csv">
    <div id="bi-map"></div><div class="err tiny" id="bi-err"></div></div>`;
  $("#bi-file").onchange = async () => {
    const f = $("#bi-file").files[0];
    if (!f) return;
    const rows = Dfiles.parse(await f.text());
    if (rows.length < 2) { $("#bi-err").textContent = "That file has no rows under a header."; return; }
    const head = rows[0].map(h => h.trim());
    const guess = (re) => head.findIndex(h => re.test(h));
    $("#bi-map").innerHTML = `<div class="calc-grid" style="margin-top:10px">${STOCK_FIELDS.map(([k, l, re]) => `<div>
      <label style="margin:0 0 4px">${l}</label><select data-map="${k}"><option value="-1">not in this file</option>
      ${head.map((h, i) => `<option value="${i}" ${guess(re) === i ? "selected" : ""}>${esc(h)}</option>`).join("")}</select></div>`).join("")}</div>
      <p class="tiny muted">${rows.length - 1} rows. Items whose name matches something already on the bench are skipped.</p>
      <button class="sm" id="bi-go">Add to the bench</button> <span class="tiny muted" id="bi-msg"></span>`;
    $("#bi-go").onclick = async () => {
      const map = Object.fromEntries([...$("#bi-map").querySelectorAll("[data-map]")].map(s => [s.dataset.map, +s.value]));
      if (map.name < 0) { $("#bi-err").textContent = "Pick the column that holds the name."; return; }
      const have = new Set(REAGENTS.map(r => r.name.toLowerCase()));
      let n = 0;
      $("#bi-go").disabled = true;
      for (const row of rows.slice(1)) {
        const v = (k) => map[k] >= 0 ? String(row[map[k]] ?? "").trim() : "";
        const name = v("name");
        if (!name || have.has(name.toLowerCase())) continue;
        const amt = parseFloat(v("amount_left"));
        await api(`/projects/${PROJECT.id}/reagents`, "POST", {
          name, kind: "reagent", supplier: v("supplier"), catalogue: v("catalogue"), lot: v("lot"),
          unit: v("unit"), amount_total: Number.isFinite(amt) ? amt : null, amount_left: Number.isFinite(amt) ? amt : null, location: v("location"),
        });
        have.add(name.toLowerCase()); n += 1;
        $("#bi-msg").textContent = `${n} added`;
      }
      await loadReagents();
      openBench();
    };
  };
}

async function openReagent(id) {
  const r = await api(`/reagents/${id}`);
  const p = pctLeft(r);
  const order = LINKS.order && LINKS.order.url ? LINKS.order : null;
  const inv = LINKS.inventory && LINKS.inventory.url ? LINKS.inventory : null;
  BROOT.innerHTML = `<div class="td-wrap">
    <button class="link" id="back-bench">back to the bench</button>
    <h1 class="td-h" style="margin-top:8px">${esc(r.name)}</h1>
    <div class="small muted">${esc(r.kind)}${r.status !== "ok"
      ? ` <span class="pill ${r.status === "out" ? "" : "on"}">${r.status}</span>` : ""}
      ${order ? ` <a class="tiny" href="${esc(linkFor("order", r.catalogue || r.name))}" target="_blank" rel="noopener">reorder in ${esc(order.name || "ordering")}</a>` : ""}
      ${inv ? ` <a class="tiny" href="${esc(linkFor("inventory", r.catalogue || r.name))}" target="_blank" rel="noopener">find in ${esc(inv.name || "inventory")}</a>` : ""}</div>

    <dl class="kv" style="margin-top:16px">
      ${r.supplier ? `<dt>Supplier</dt><dd>${esc(r.supplier)} ${esc(r.catalogue)}</dd>` : ""}
      ${r.lot ? `<dt>Lot</dt><dd>${esc(r.lot)}</dd>` : ""}
      ${r.concentration ? `<dt>Concentration</dt><dd>${esc(r.concentration)}</dd>` : ""}
      ${r.amount_left != null ? `<dt>Left</dt><dd>${r.amount_left}${esc(r.unit)}${
        r.amount_total ? ` of ${r.amount_total}${esc(r.unit)}` : ""}${
        p != null ? ` <span class="muted">(${p}%)</span>` : ""}</dd>` : ""}
      ${r.location ? `<dt>Where</dt><dd>${esc(r.location)}</dd>` : ""}
      ${r.opened_at ? `<dt>Opened</dt><dd>${esc(r.opened_at)}</dd>` : ""}
      ${r.expires_at ? `<dt>Expires</dt><dd>${esc(r.expires_at)}</dd>` : ""}
    </dl>
    ${r.notes ? `<p class="small" style="margin-top:14px">${esc(r.notes)}</p>` : ""}

    ${r.components.length ? `<h3 style="margin-top:22px">What is in it</h3>
      <dl class="kv">${r.components.map(c => `
        <dt style="text-transform:none;font-weight:400;font-size:13px;color:var(--ink)">
          ${esc(c.name)}</dt>
        <dd>${esc(c.final_conc)}
          ${c.source_name ? `<span class="muted">from ${esc(c.source_name)}${
            c.source_lot ? `, lot ${esc(c.source_lot)}` : ""}</span>` : ""}
          <button class="link" data-delcomp="${c.id}">remove</button></dd>`).join("")}</dl>`
      : ""}
    <div class="row" style="margin-top:10px;flex-wrap:wrap">
      <input id="comp-name" placeholder="component" style="flex:2;min-width:140px">
      <input id="comp-conc" placeholder="final conc." style="flex:1;min-width:100px">
      <select id="comp-src" style="flex:1.4;min-width:120px">
        <option value="">made from</option>
        ${REAGENTS.filter(x => x.id !== r.id).map(x =>
          `<option value="${x.id}">${esc(x.name)}</option>`).join("")}
      </select>
      <button class="ghost sm" id="comp-add">Add</button>
    </div>

    ${r.used_in.length ? `<div class="small muted" style="margin-top:12px">
      Goes into: ${r.used_in.map(u => esc(u.name)).join(", ")}.</div>` : ""}

    <h3 style="margin-top:24px">Used in</h3>
    ${r.uses.length ? r.uses.map(u => `<div class="small" style="margin-bottom:5px">
      ${u.experiment_title ? `<strong>${esc(u.experiment_title)}</strong>` : "<em>no entry</em>"}
      ${u.amount ? `, ${u.amount}${esc(r.unit)}` : ""}
      ${u.note ? `, ${esc(u.note)}` : ""}
      <span class="muted tiny">${u.created_at.slice(0, 10)}</span>
      <button class="link" data-deluse="${u.id}">undo</button>
    </div>`).join("") : `<div class="small muted">Not logged against anything yet.</div>`}

    <div class="row" style="margin-top:12px;flex-wrap:wrap">
      <input id="use-amt" type="number" step="any" placeholder="amount" style="flex:1;min-width:90px">
      <input id="use-note" placeholder="what for" style="flex:2;min-width:140px">
      <button class="ghost sm" id="use-add">Log use${fromEntry() ? " there" : ""}</button>
    </div>
    ${fromEntry() ? `<div class="tiny muted" style="margin-top:5px">Logs against
      <strong>${esc(EXP.title)}</strong> and subtracts from stock.</div>` : ""}

    <div class="row" style="margin-top:22px">
      <button class="ghost sm" id="edit-reagent">Edit details</button>
      <button class="ghost sm" id="archive-reagent">Archive</button>
    </div>
    <div class="err" id="r-err"></div></div>`;

  $("#back-bench").onclick = () => openBench();
  $("#comp-add").onclick = async () => {
    const name = $("#comp-name").value.trim();
    if (!name) return;
    await api(`/reagents/${id}/components`, "POST", {
      name, final_conc: $("#comp-conc").value.trim(),
      source_reagent_id: $("#comp-src").value ? +$("#comp-src").value : null,
    });
    openReagent(id);
  };
  BROOT.querySelectorAll("[data-delcomp]").forEach(el => el.onclick = async () => {
    await api(`/components/${el.dataset.delcomp}`, "DELETE"); openReagent(id);
  });
  $("#use-add").onclick = async () => {
    const amt = $("#use-amt").value;
    const into = fromEntry();
    await api(`/reagents/${id}/use`, "POST", {
      experiment_id: into ? into.id : null,
      amount: amt ? +amt : null, note: $("#use-note").value.trim(),
    });
    if (into) EXP = await api(`/experiments/${into.id}`);
    openReagent(id);
  };
  BROOT.querySelectorAll("[data-deluse]").forEach(el => el.onclick = async () => {
    await api(`/uses/${el.dataset.deluse}`, "DELETE");
    if (EXP) EXP = await api(`/experiments/${EXP.id}`);
    openReagent(id);
  });
  $("#edit-reagent").onclick = () => reagentForm(r);
  $("#archive-reagent").onclick = async () => {
    await api(`/reagents/${id}`, "DELETE"); openBench();
  };
}

function reagentForm(r) {
  const v = (k, d = "") => esc(r && r[k] != null ? r[k] : d);
  BROOT.innerHTML = `<div class="td-wrap" style="max-width:820px">
    <button class="link" id="back-bench2">back to the bench</button>
    <h1 class="td-h" style="margin-top:8px">${r ? "Edit" : "Add"}</h1>
    <label>Name</label><input id="f-name" value="${v("name")}">
    <div class="ctx-row" style="grid-template-columns:1fr 1fr">
      <div><label>Supplier</label><input id="f-supplier" value="${v("supplier")}"></div>
      <div><label>Catalogue</label><input id="f-cat" value="${v("catalogue")}"></div>
    </div>
    <div class="ctx-row" style="grid-template-columns:1fr 1fr">
      <div><label>Lot</label><input id="f-lot" value="${v("lot")}"></div>
      <div><label>Concentration</label><input id="f-conc" value="${v("concentration")}"></div>
    </div>
    <div class="ctx-row" style="grid-template-columns:repeat(auto-fill,minmax(120px,1fr))">
      <div><label>Total</label><input id="f-total" type="number" step="any" value="${v("amount_total")}"></div>
      <div><label>Left</label><input id="f-left" type="number" step="any" value="${v("amount_left")}"></div>
      <div><label>Unit</label><input id="f-unit" value="${v("unit")}"></div>
      <div><label>Warn at</label><input id="f-low" type="number" step="any" value="${v("low_at")}"></div>
    </div>
    <label>Where you left it <span class="hint">Be specific. Shelf 3 of the minus 20, box B3.</span></label>
    <input id="f-loc" value="${v("location")}">
    <div class="ctx-row" style="grid-template-columns:1fr 1fr">
      <div><label>Opened</label><input id="f-opened" type="date" value="${v("opened_at")}"></div>
      <div><label>Expires</label><input id="f-exp" type="date" value="${v("expires_at")}"></div>
    </div>
    <label>Notes</label><textarea id="f-notes" rows="2">${v("notes")}</textarea>
    <div style="margin-top:16px"><button id="f-save">Save</button></div>
    <div class="err" id="f-err"></div></div>`;
  $("#back-bench2").onclick = () => openBench();
  $("#f-save").onclick = async () => {
    const num = (id) => $(id).value === "" ? null : +$(id).value;
    const body = {
      name: $("#f-name").value.trim(), kind: (r && r.kind) || "reagent",
      supplier: $("#f-supplier").value.trim(), catalogue: $("#f-cat").value.trim(),
      lot: $("#f-lot").value.trim(), concentration: $("#f-conc").value.trim(),
      unit: $("#f-unit").value.trim(), amount_total: num("#f-total"),
      amount_left: num("#f-left"), low_at: num("#f-low"),
      location: $("#f-loc").value.trim(), opened_at: $("#f-opened").value,
      expires_at: $("#f-exp").value, notes: $("#f-notes").value.trim(),
    };
    if (!body.name) { $("#f-err").textContent = "A name, at least."; return; }
    try {
      if (r) await api(`/reagents/${r.id}`, "PUT", body);
      else await api(`/projects/${PROJECT.id}/reagents`, "POST", body);
      await loadReagents();
      openBench();
    } catch (e) { $("#f-err").textContent = e.message; }
  };
}

$("#btn-slides").onclick = () => openSlides(PROJECT, TODO_ON ? null : EXP, FOLDERS, AI);
modal.addEventListener("close", () => {
  if (PROJECT) loadReagents();
  modal.classList.remove("wide");
  if (EXP && !TODO_ON && $("#main .card")) {
    const typing = document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName) && $("#main").contains(document.activeElement);
    const hasDraft = [...$("#main").querySelectorAll("textarea")].some(t => t.value.trim());
    if (!typing && !hasDraft) render();
  }
});

let TEMPLATES = [], CALC = { kind: "dilution", result: null };

const CALC_FORMS = {
  dilution: { label: "Dilution, C1V1 = C2V2", fields: [
    ["c1", "stock conc.", "number", 1], ["c1_unit", "", "molar", "M"],
    ["c2", "target conc.", "number", 100], ["c2_unit", "", "molar", "mM"],
    ["v2", "final volume", "number", 50], ["v2_unit", "", "volume", "mL"]] },
  molarity: { label: "Mass for a molarity", fields: [
    ["mw", "MW (g/mol)", "number", 294.19],
    ["molarity", "concentration", "number", 100], ["m_unit", "", "molar", "mM"],
    ["volume", "volume", "number", 50], ["v_unit", "", "volume", "mL"]] },
  percent: { label: "Percent solution, w/v", fields: [
    ["percent", "percent", "number", 2],
    ["volume", "volume", "number", 50], ["v_unit", "", "volume", "mL"]] },
  serial: { label: "Serial dilution", fields: [
    ["start", "starting conc.", "number", 1], ["unit", "", "molar", "mM"],
    ["fold", "fold per step", "number", 10], ["steps", "steps", "number", 5]] },
  count: { label: "Cell count", fields: [
    ["cells", "live cells counted", "number", 200], ["squares", "large squares", "number", 4],
    ["dilution", "dilution factor", "number", 2], ["viability_dead", "dead cells (optional)", "number", ""]] },
  seeding: { label: "Cell seeding", fields: [
    ["count", "cells per mL counted", "number", 1000000], ["want", "cells wanted per well", "number", 10000],
    ["wells", "wells", "number", 24], ["well_ul", "volume per well (uL)", "number", 100], ["extra", "spare (%)", "number", 10]] },
  rcf: { label: "rpm to x g", fields: [
    ["rpm", "rpm", "number", 3000], ["radius_mm", "rotor radius (mm)", "number", 95]] },
  rpm: { label: "x g to rpm", fields: [
    ["rcf", "x g", "number", 300], ["radius_mm", "rotor radius (mm)", "number", 95]] },
};
const MOLAR_UNITS = ["M", "mM", "uM", "nM", "pM"];
const VOL_UNITS = ["L", "mL", "uL", "nL"];

// The calculator sits in the rail beside the entry, not in a pop-out over it.
async function openCalc() {
  if (PAGE !== "notebook") await setPage("notebook");
  TAB = "calc";
  document.querySelectorAll(".tab[data-tab]").forEach(x => x.classList.toggle("on", x.dataset.tab === "calc"));
  renderRail();
  if (NARROW.matches) showPane("right");
}

function drawCalc() {
  const form = CALC_FORMS[CALC.kind];
  const field = ([key, label, type, dflt]) => {
    if (type === "molar" || type === "volume") {
      const opts = type === "molar" ? MOLAR_UNITS : VOL_UNITS;
      return `<div><label style="margin:0 0 4px">${esc(label || "unit")}</label>
        <select data-arg="${key}">${opts.map(u =>
          `<option ${u === dflt ? "selected" : ""}>${u}</option>`).join("")}</select></div>`;
    }
    return `<div><label style="margin:0 0 4px">${esc(label)}</label>
      <input data-arg="${key}" type="${type}" step="any" value="${esc(dflt)}"></div>`;
  };

  $("#rail").innerHTML = `<div class="ref-body">
    <h3>Calculator</h3>
    <p class="tiny muted" style="margin-top:-5px">Your arithmetic, shown in full. Nothing here calls a model, so it
    cannot be confidently wrong.</p>
    <div class="chips" style="margin-bottom:14px">
      ${Object.entries(CALC_FORMS).map(([k, f]) =>
        `<span class="chip ${k === CALC.kind ? "on" : ""}" data-kind="${k}">${esc(f.label)}</span>`).join("")}
    </div>
    <div class="calc-grid">${form.fields.map(field).join("")}</div>
    <div style="margin-top:14px"><button id="calc-go">Work it out</button></div>
    <div class="err" id="calc-err"></div>
    ${CALC.result ? `<div class="calc-out">
      <div class="ans">${esc(CALC.result.answer)}</div>
      <div class="frm">${esc(CALC.result.formula)}</div>
      <div class="stp">${CALC.result.steps.map(esc).join("<br>")}</div>
      ${CALC.kind === "count" && CALC.result.value ? `<button class="ghost sm" id="calc-toseed" style="margin-top:12px">Seed from this count</button>` : ""}
      ${EXP ? `<button class="ghost sm" id="calc-save" style="margin-top:12px">
        Save into this entry</button>
        <span class="tiny muted" id="calc-saved" style="margin-left:8px"></span>` : ""}
    </div>` : ""}</div>`;

  $("#rail").querySelectorAll("[data-kind]").forEach(el => el.onclick = () => {
    CALC.kind = el.dataset.kind; CALC.result = null; drawCalc();
  });
  const toSeed = $("#calc-toseed");
  if (toSeed) toSeed.onclick = () => {
    CALC_FORMS.seeding.fields[0][3] = Math.round(CALC.result.value);
    CALC.kind = "seeding"; CALC.result = null; drawCalc();
  };
  $("#calc-go").onclick = async () => {
    const args = {};
    $("#rail").querySelectorAll("[data-arg]").forEach(el => {
      if (el.type === "number" && el.value === "") return;
      args[el.dataset.arg] = el.type === "number" ? +el.value : el.value;
      const f = CALC_FORMS[CALC.kind].fields.find(x => x[0] === el.dataset.arg);
      if (f) f[3] = el.value;
    });
    try {
      CALC.result = await api("/calc", "POST", { kind: CALC.kind, args });
      drawCalc();
    } catch (e) { $("#calc-err").textContent = e.message; }
  };
  const save = $("#calc-save");
  if (save) save.onclick = async () => {
    const r = CALC.result;
    EXP = await api(`/experiments/${EXP.id}/notes`, "POST", {
      body: `${r.answer}. ${r.formula}. ${r.steps.join("; ")}`,
      source: "calculation",
    });
    render();
    $("#calc-saved").textContent = "saved into your bench notes";
  };
}

$("#btn-calc").onclick = openCalc;

const NARROW = window.matchMedia("(max-width: 1080px)");
function showPane(which) {
  document.querySelectorAll(".wrap .pane").forEach(p =>
    p.classList.toggle("showing", !NARROW.matches || p.classList.contains(which)));
  document.querySelectorAll("#panebar .tab").forEach(t =>
    t.classList.toggle("on", t.dataset.pane === which));
  // Text areas sized while their pane was hidden have no height yet.
  document.querySelectorAll("#main .rs-v, #mv-text").forEach(el => { el.style.height = "auto"; if (el.scrollHeight) el.style.height = el.scrollHeight + "px"; });
}
document.querySelectorAll("#panebar .tab").forEach(t =>
  t.onclick = () => showPane(t.dataset.pane));
NARROW.addEventListener("change", () => { closeSide(); showPane("center"); });
if (NARROW.matches) showPane("center");

// Everything that happened to this entry, oldest first, including what was removed.
async function openHistory() {
  modal.classList.remove("wide");
  const rows = await api(`/experiments/${EXP.id}/history`);
  $("#modal-body").innerHTML = `<h2>History</h2><p class="small muted">${esc(EXP.title)}. Every note, reading, opinion and file, with what was removed and when. Nothing here can be edited.</p>
    <div class="hist">${rows.map(r => `<div class="hrow ${r.kind}"><span class="hdate">${esc(r.at.slice(0, 16).replace("T", " "))}</span>
      <span class="hwhat">${esc(r.what)}</span>${r.detail ? `<span class="hdetail">${esc(r.detail.slice(0, 220))}</span>` : ""}</div>`).join("")}</div>`;
  modal.showModal();
}

// Search the whole notebook; entries open in place, other things open their tool.
function openSearch() {
  modal.classList.remove("wide");
  $("#modal-body").innerHTML = `<h2>Search</h2>
    <input id="sr-q" placeholder="a line, a lot number, a phrase from a note" autocomplete="off">
    <div id="sr-out" class="sr-out"></div>`;
  modal.showModal();
  const q = $("#sr-q");
  let t = null;
  q.oninput = () => { clearTimeout(t); t = setTimeout(run, 150); };
  q.focus();
  async function run() {
    const res = await api(`/projects/${PROJECT.id}/search?q=${encodeURIComponent(q.value)}`);
    $("#sr-out").innerHTML = q.value.trim().length < 2 ? "" : res.length ? res.map((r, i) => `<button class="sr" data-i="${i}">
      <span class="pill">${esc(r.kind)}</span><span class="sr-t">${esc(r.title)}</span><span class="sr-s">${esc(r.snippet)}</span></button>`).join("")
      : `<p class="small muted">Nothing matches.</p>`;
    $("#sr-out").querySelectorAll("[data-i]").forEach(b => b.onclick = async () => {
      const r = res[+b.dataset.i];
      modal.close();
      if (r.experiment_id) { await setPage("notebook"); await openExperiment(r.experiment_id); return; }
      if (r.tool === "bench") return setPage("bench");
      if (r.tool === "freezer") return setPage("freezer");
      if (r.tool === "todo") return setPage("todo");
      if (r.tool === "glossary") { TAB = "ref"; renderRail(); }
    });
  }
}
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (!modal.open) openSearch(); }
});

// A series of runs, or the whole project, as an ASTRA analysis: each run sheet variable a decision,
// each run a universe file, each cause found a finding. Passes Lightcone's astra validator.
async function exportAstra(folderId) {
  try {
    await B.saveAstra(await api(`/projects/${PROJECT.id}/astra${folderId ? `?folder=${folderId}` : ""}`));
  } catch (e) {
    $("#modal-body").innerHTML = `<h2>ASTRA export</h2><div class="err">${esc(e.message)}</div>`;
    modal.showModal();
  }
}

// A short first-run setup: who you are, what you want to get better at, and how much help you want.
const GOALS = [
  ["confounders", "Spotting confounders and missing controls"],
  ["calibration", "Working out what went wrong when a run fails"],
  ["record", "Keeping a record someone could follow"],
  ["weighing", "Weighing advice on its reasons"],
  ["writing", "Turning work into writing and slides"],
  ["standing", "Being able to answer for what I claim"],
];
function welcome(settings) {
  const pr = settings.profile || {};
  modal.classList.remove("wide");
  $("#modal-body").innerHTML = `<h2>Welcome to Benchcraft</h2>
    <p class="small muted">A notebook for wet and dry lab work that helps you think, not just record. A few questions so it fits how you work. You can change any of this later.</p>
    <div class="ctx-row" style="grid-template-columns:1fr 1fr 1fr">
      <div><label>You are</label><select id="w-role">${["PhD student", "Postdoc", "Research technician", "PI", "Undergraduate", "Other"].map(r => `<option ${pr.role === r ? "selected" : ""}>${r}</option>`).join("")}</select></div>
      <div><label>Your work is</label><select id="w-lab">${["wet lab", "dry lab", "both"].map(r => `<option ${pr.lab === r ? "selected" : ""}>${r}</option>`).join("")}</select></div>
      <div><label>Years in research</label><input id="w-years" type="number" min="0" value="${esc(pr.years ?? "")}"></div>
    </div>
    <label>What you are working on <span class="hint">A line is plenty.</span></label><input id="w-what" value="${esc(pr.what || "")}">
    <label>What you want to get better at</label>
    <div class="goals">${GOALS.map(([k, l]) => `<label class="row" style="margin:3px 0;font-weight:400"><input type="checkbox" data-goal="${k}" ${(pr.goals || []).includes(k) ? "checked" : ""} style="width:auto"> ${l}</label>`).join("")}</div>
    <label>How you like to write things down</label>
    <label class="row" style="margin:3px 0;font-weight:400"><input type="checkbox" id="w-guided" ${PREFS.guided ? "checked" : ""} style="width:auto"> Prompt me with questions when I write a reading</label>
    <label class="row" style="margin:3px 0;font-weight:400"><input type="checkbox" id="w-ai" ${AI ? "checked" : ""} style="width:auto"> Turn on agentic help: second opinions, definitions, digests, briefs and slides</label>
    <div class="row" style="margin-top:16px;flex-wrap:wrap">
      <button id="w-go">Start my notebook</button>
      <button class="ghost" id="w-example">Start, and add an example project to explore</button>
    </div>
    <div class="err" id="w-err"></div>`;
  modal.showModal();
  const save = async () => {
    const profile = { role: $("#w-role").value, lab: $("#w-lab").value, years: $("#w-years").value, what: $("#w-what").value.trim(),
      goals: [...document.querySelectorAll("[data-goal]")].filter(x => x.checked).map(x => x.dataset.goal) };
    setPref("guided", $("#w-guided").checked);
    AI = $("#w-ai").checked;
    await api("/settings", "PUT", { profile, onboarded: true, ai: AI });
    paintAi();
  };
  $("#w-go").onclick = async () => { await save(); modal.close(); if (EXP) render(); };
  $("#w-example").onclick = async () => {
    $("#w-example").disabled = true;
    try {
      await save();
      await B.loadExample();
      const projects = await api("/projects");
      PROJECT = projects.find(p => p.example) || projects[0];
      EXP = null; modal.close(); await refreshList();
    } catch (e) { $("#w-example").disabled = false; $("#w-err").textContent = e.message; }
  };
}

// Agentic help is opt-in; when it is on, nothing waits for a locked view.
function paintAi() {
  const b = $("#btn-ai");
  b.classList.toggle("ai-on", AI);
  b.setAttribute("aria-pressed", String(AI));
  b.title = AI ? `The agent (${PF.agentLabel()}) is on: second opinions, suspects, definitions and digests. Its words show in violet.` : "The agent is off. Everything else works without it.";
  $("#btn-brief").hidden = !AI;
}
$("#btn-ai").onclick = async () => {
  if (!AI && !PF.agentReady()) { openConnections(); return; }
  AI = !!(await api("/settings", "PUT", { ai: !AI })).ai;
  paintAi();
  if (PAGE !== "notebook") { setPage(PAGE); return; }
  if (EXP) render();
  renderRail();
};

document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-close]");
  if (c) c.closest("dialog").close();
});

// Connections: which agent answers, and what Benchcraft can reach. Keys stay in this browser.
function openConnections() {
  const c = PF.agentConfig();
  const kinds = Object.entries(PF.AGENT_KINDS).filter(([k]) => k !== "claude" || PF.inClaude());
  const draw = (cfg) => {
    const k = cfg.kind;
    $("#modal-body").innerHTML = `<h2>Connections</h2>
      <p class="small muted">Benchcraft works on its own. An agent is optional, and any of these can be the one that gives second opinions, suspects, definitions and digests. Whichever it is, its name is kept on everything it writes.</p>
      <div class="cx-sec"><h3>Agent</h3>
        <div class="cx-row"><label for="cx-kind">Answers from</label>
          <select id="cx-kind">${kinds.map(([v, l]) => `<option value="${v}" ${v === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
        ${k === "openai" || k === "ollama" ? `<div class="cx-row"><label for="cx-base">Address</label><input id="cx-base" value="${esc(cfg.base || "")}" placeholder="https://…/v1"></div>` : ""}
        ${k === "anthropic" || k === "openai" || k === "ollama" ? `<div class="cx-row"><label for="cx-model">Model</label><input id="cx-model" value="${esc(cfg.model || "")}" placeholder="model name"></div>` : ""}
        ${k === "anthropic" || k === "openai" ? `<div class="cx-row"><label for="cx-key">API key</label><input id="cx-key" type="password" autocomplete="off" value="${esc(cfg.key || "")}" placeholder="kept in this browser only"></div>` : ""}
        ${k === "ollama" ? `<p class="tiny muted" style="margin-top:8px">Runs on this computer; nothing leaves it. If Benchcraft is served from somewhere other than localhost, start Ollama with OLLAMA_ORIGINS set to that address.</p>` : ""}
        ${k === "claude" ? `<p class="tiny muted" style="margin-top:8px">Uses the Claude account Benchcraft is open in, on that account's own plan.</p>` : ""}
        ${k === "none" ? `<p class="tiny muted" style="margin-top:8px">The notebook, protocols, claims, freezer and lab pages all work without an agent.</p>` : ""}
        <div class="row" style="margin-top:12px;gap:10px;flex-wrap:wrap">
          <button id="cx-save">Save</button>${k !== "none" ? `<button class="ghost" id="cx-test">Test it</button>` : ""}<span class="tiny" id="cx-msg"></span></div>
      </div>
      <div class="cx-sec"><h3>Storage</h3>
        <p class="small">${PF.inClaude() ? "Your Claude account's private storage for this page." : "This browser only. Another browser or computer starts empty."}</p></div>
      <div class="cx-sec"><h3>Google Drive, Gmail, Google Calendar</h3>
        <p class="small">${PF.inClaude() ? "Through the connectors on your Claude account." : "Available when Benchcraft is open inside Claude, through that account's connectors. A calendar .ics file works anywhere."}</p></div>`;
    const read = () => ({ kind: $("#cx-kind").value, ...(cfg.kind === $("#cx-kind").value ? { base: $("#cx-base")?.value.trim(), model: $("#cx-model")?.value.trim(), key: $("#cx-key")?.value.trim() } : {}) });
    $("#cx-kind").onchange = () => { const v = $("#cx-kind").value; draw(v === PF.agentConfig().kind ? PF.agentConfig() : PF.agentDefaults(v)); };
    $("#cx-save").onclick = async () => {
      const next = Object.fromEntries(Object.entries(read()).filter(([, v]) => v !== undefined && v !== ""));
      PF.setAgentConfig(next);
      const ready = PF.agentReady();
      if (AI !== ready) AI = !!(await api("/settings", "PUT", { ai: ready })).ai;
      paintAi();
      $("#cx-msg").textContent = ready ? `Saved. The agent is ${PF.agentLabel()}.` : next.kind === "none" ? "Saved. No agent." : "Saved, but something is missing above.";
      if (PAGE !== "notebook") setPage(PAGE); else { if (EXP) render(); renderRail(); }
    };
    const t = $("#cx-test");
    if (t) t.onclick = async () => {
      PF.setAgentConfig(Object.fromEntries(Object.entries(read()).filter(([, v]) => v !== undefined && v !== "")));
      $("#cx-msg").className = "tiny"; $("#cx-msg").textContent = "asking…";
      try { const out = await PF.complete('Reply with this JSON object and nothing else: {"ok": true}'); $("#cx-msg").className = "tiny cx-ok"; $("#cx-msg").textContent = out && out.ok ? `Answered: ${PF.agentLabel()}.` : "It answered, but not with what was asked."; }
      catch (e) { $("#cx-msg").className = "tiny cx-bad"; $("#cx-msg").textContent = `No answer (${e.code || e.message}).`; }
    };
  };
  draw(c);
  $("#modal").showModal();
}
$("#btn-connections").onclick = openConnections;

// The More menu: everything that is not a page of its own.
{
  const btn = $("#btn-more"), menu = $("#more-menu");
  const set = (open) => { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
  btn.addEventListener("click", (e) => { e.stopPropagation(); set(menu.hidden); });
  menu.addEventListener("click", (e) => { if (e.target.closest(".mi")) set(false); });
  document.addEventListener("click", (e) => { if (!menu.hidden && !e.target.closest(".more")) set(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { set(false); btn.focus(); } });
}

// Shows whether the locked record still checks out, link by link.
async function paintChain() {
  const el = $("#chain");
  const broken = await B.chainCheck();
  el.classList.toggle("broken", !!broken);
  el.textContent = broken ? `record altered at #${broken.at.seq}` : "";
  el.title = broken ? broken.why : "";
  const m = B.status();
  $("#where").textContent = m.mode === "local" ? "saved in this browser only" : m.error ? `sync problem: ${m.error}` : m.full ? "storage list is full" : "";
}

// Everything except the notebook is a page of its own and takes the whole width;
// the notebook comes back as it was left. Nothing important lives in a pop-out.
let TODO_ON = false, PAGE = "notebook", PREV = "notebook";
const PAGE_BTN = {
  notebook: "#pg-notebook", today: "#pg-today", protocols: "#pg-protocols", todo: "#btn-todo",
  bench: "#btn-bench", freezer: "#btn-freezer", lab: "#btn-lab", claims: "#btn-claims", week: "#btn-week", record: "#btn-record",
};
const toEntry = async (id) => { await setPage("notebook"); await openExperiment(id); };
// The entry you came from, when you came straight from it; tools log against it.
const fromEntry = () => (PREV === "notebook" && EXP ? EXP : null);
const PAGES = {
  today: (root) => showToday(root, PROJECT.id, toEntry, (tool) => tool === "record" ? setPage("record") : tool.startsWith("claims")
    ? setPage("claims", tool === "claims-questions" ? "questions" : undefined)
    : setPage("lab", tool === "lab-bookings" ? "bookings" : undefined)),
  todo: (root) => showTodos(root, PROJECT.id, toEntry),
  protocols: (root) => showProtocols(root, PROJECT.id, { openEntry: toEntry, ai: AI }),
  bench: (root) => openBench(root),
  freezer: (root, arg) => showFreezer(root, PROJECT.id, fromEntry(), async () => { if (EXP) EXP = await api(`/experiments/${EXP.id}`); }, arg),
  lab: (root, arg) => showLab(root, PROJECT.id, fromEntry(), arg),
  claims: (root, arg) => Claims.showClaims
    ? Claims.showClaims(root, PROJECT.id, { ai: AI, ask: askText, openEntry: toEntry, tab: arg })
    : Claims.openClaims(PROJECT.id, { ai: AI, ask: askText, openEntry: toEntry, tab: arg }),
  week: (root) => showWeek(root, PROJECT.id, { openEntry: toEntry, ai: AI }),
  record: (root) => showRecord(root, PROJECT.id, { openEntry: toEntry, ai: AI }),
};
async function setPage(page, arg) {
  if (page !== PAGE) PREV = PAGE;
  PAGE = page;
  TODO_ON = page !== "notebook";
  $("#todoview").hidden = !TODO_ON;
  $(".wrap").hidden = TODO_ON;
  $("#panebar").classList.toggle("off", TODO_ON);
  $("#stages").hidden = TODO_ON;
  for (const [p, sel] of Object.entries(PAGE_BTN)) {
    const el = $(sel);
    if (!el) continue;
    el.classList.toggle("on", p === page);
    el.toggleAttribute("aria-current", p === page);
  }
  $("#btn-pen").hidden = TODO_ON;
  $("#btn-inspector").hidden = TODO_ON;
  closeSide();
  if (!TODO_ON) { if (EXP) render(); renderStages(); return; }
  $("#now-title").innerHTML = `<b>${esc(PAGE_NAME[page] || page)}</b>`;
  paintTopActs();
  const root = $("#todoview");
  root.scrollTop = 0;
  await PAGES[page](root, arg);
}
const setTodo = (on) => setPage(on ? "todo" : "notebook");
$("#btn-todo").onclick = () => setPage("todo");
$("#pg-notebook").onclick = () => setPage("notebook");
$("#pg-today").onclick = () => setPage("today");
$("#pg-protocols").onclick = () => setPage("protocols");
$("#btn-lab").onclick = () => setPage("lab");
$("#btn-claims").onclick = () => setPage("claims");
$("#btn-search").onclick = openSearch;
$("#btn-week").onclick = () => setPage("week");
$("#btn-record").onclick = () => setPage("record");
$("#btn-bench").onclick = () => setPage("bench");
$("#btn-freezer").onclick = () => setPage("freezer");

B.init().then(async () => {
  paintChain();
  await boot();
  const h = location.hash.slice(1);
  if (h && PAGES[h]) setPage(h);
});
