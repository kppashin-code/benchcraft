import * as B from "./lib/backend.js";
import * as platform from "./lib/platform.js";
import { showTodos } from "./todo.js";
import { openFreezer } from "./freezer.js";
import { openSlides } from "./slides.js";
import { showToday } from "./today.js";
import { planInput as voicePlanInput, checkPlan as checkVoicePlan, looksLikeAddress, STATUS_NAME, vocabularyInput, checkTerms, vocabularyLine, signature } from "./lib/voice.js";
import { openLab } from "./lab.js";
import { loadRecords, runSave, undoSave, describeAction, confirmChanges } from "./capture.js";
import { renderClaimsCard, wireClaims, evidenceOf, openClaims } from "./claims.js";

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
let GLOSS = [], MATCHES = [], FOLDERS = [], LOG = [];
let TSTATUS = { ready: false, missing: [] };
let ZSTATUS = { ready: false }, ZCOLLS = [], ZITEMS = [], ZALL = {};
let ZFILTER = { coll: "", engaged: true };
let UPLOADED = [];
let LIT = { query: "", results: [], used: "", dropped: [], preprints: false, reviews: false, ran: false };
let SUGG = { context_keys: [], context_values: {}, terms: [] };
const readPref = (k) => { try { return localStorage.getItem("bc." + k) === "1"; } catch { return false; } };
let PREFS = { guided: readPref("guided"), confidence: readPref("confidence") };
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
  AI = !!settings.ai && platform.modelLinked();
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
  checkAiReady();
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
  const groups = new Map([[null, []]]);
  FOLDERS.forEach(f => groups.set(f.id, []));
  LOG.forEach(e => groups.get(groups.has(e.folder_id) ? e.folder_id : null).push(e));

  const item = (e) => {
    return `<div class="log-item ${EXP && e.id === EXP.id ? "on" : ""}"
      draggable="true" data-id="${e.id}">
      <div class="t">${esc(e.title)}</div>
      <div class="log-meta">
        <span class="date">${e.created_at.slice(0, 10)}</span>
        ${e.commitment_count ? `<span class="date">reading</span>` : ""}
        ${e.recording_count ? `<span class="date">${e.recording_count} voice</span>` : ""}
      </div>
      <button class="trash" data-delexp="${e.id}" title="Delete this entry">${TRASH}</button>
    </div>`;
  };

  let html = "";
  for (const f of FOLDERS) {
    const items = groups.get(f.id) || [];
    html += `<div class="drop-zone" data-folder="${f.id}">
      <div class="folder-head"><span>${esc(f.name)}</span>
        <button class="link" data-delf="${f.id}">remove</button></div>
      ${items.length ? items.map(item).join("")
        : `<div class="drop-empty"></div>`}
    </div>`;
  }
  const loose = groups.get(null) || [];
  if (FOLDERS.length || loose.length) {
    html += `<div class="drop-zone" data-folder="">
      ${FOLDERS.length ? `<div class="folder-head"><span>Unfiled</span></div>` : ""}
      ${loose.length ? loose.map(item).join("")
        : `<div style="padding:10px 16px" class="tiny muted">Nothing unfiled.</div>`}
    </div>`;
  }
  $("#log").innerHTML = html || `<div style="padding:16px" class="small muted">Nothing yet.
    <div class="drop" id="import-drop" style="margin-top:12px">Bring in my old notebook<br>
      <span class="tiny">benchcraft-export.json</span></div>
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
          modal.showAsDialog();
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
    el.onclick = (ev) => {
      if (ev.target.closest(".trash")) return;
      if (PAGE !== "notebook") setPage("notebook");
      openExperiment(+el.dataset.id);
    });
  $("#log").querySelectorAll("[data-delexp]").forEach(el => el.onclick = async (ev) => {
    ev.stopPropagation();
    confirmDeleteExperiment(+el.dataset.delexp);
  });
  $("#log").querySelectorAll("[data-delf]").forEach(el => el.onclick = async (ev) => {
    ev.stopPropagation();
    confirmRemoveFolder(+el.dataset.delf);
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

function renderStages() {
  $("#now-title").textContent = EXP ? EXP.title : "";
  $("#stages").innerHTML = "";
}

// Scrolls only the entry pane. scrollIntoView also scrolls hidden-overflow ancestors in the app's
// WebKit view, which left the entry blank.
function scrollMainTo(el, where = "center") {
  const m = $("#main");
  if (!m || !el) return;
  const r = el.getBoundingClientRect(), mr = m.getBoundingClientRect();
  const off = where === "center" ? Math.max(16, (mr.height - r.height) / 2) : 16;
  m.scrollTo({ top: Math.max(0, m.scrollTop + r.top - mr.top - off), behavior: "smooth" });
}

async function openExperiment(id) {
  const other = !EXP || EXP.id !== id;
  if (other) ETAB = "overview";
  [EXP, CONTACTS, QUESTIONS] = await Promise.all([api(`/experiments/${id}`), api(`/projects/${PROJECT.id}/contacts`), api(`/projects/${PROJECT.id}/questions`)]);
  document.querySelectorAll(".log-item[data-id]").forEach(el =>
    el.classList.toggle("on", +el.dataset.id === id));
  render();
  if (other) $("#main").scrollTop = 0;
  renderStages();
  refreshRailData();
}

// The shelf, kept to hand for the note picker and the low-stock count.
async function loadReagents() {
  REAGENTS = await api(`/projects/${PROJECT.id}/reagents`);
  const low = REAGENTS.filter(r => r.status !== "ok").length;
  const b = $("#btn-bench");
  let badge = b.querySelector(".lowbadge");
  if (!low) { if (badge) badge.remove(); return; }
  if (!badge) { badge = document.createElement("span"); badge.className = "lowbadge"; b.appendChild(badge); }
  badge.textContent = `${low} low`;
}

async function refreshRailData() {
  GLOSS = await api(`/projects/${PROJECT.id}/glossary`);
  MATCHES = EXP ? await api(`/projects/${PROJECT.id}/glossary/matches/${EXP.id}`) : [];
  renderRail();
}

async function reloadLog() {
  LOG = await api(`/projects/${PROJECT.id}/experiments`);
  renderLog();
}

// The entry page: a summary line, tabs, and one tab's content at a time. Every tab is rendered and the
// others hidden, so their controls stay wired and switching tabs is instant.
const ETABS = [["overview", "Overview"], ["notes", "Notes"], ["advice", "Advice"], ["figures", "Figures"], ["reading", "Reading"], ["claims", "Claims"]];
let ETAB = "overview";
const benchNotes = () => EXP.notes.filter(n => n.source !== "protocol");
const shortDate = (iso) => { const d = new Date(String(iso || "").slice(0, 10) + "T12:00"); return isNaN(d) ? "" : d.toLocaleDateString([], { day: "numeric", month: "short" }); };

function entryHead(c) {
  const notes = benchNotes().length, adv = (EXP.advice || []).length;
  const figs = (EXP.figures || []).length + (EXP.datasets || []).length, claims = (EXP.claims || []).length;
  const count = { notes, advice: adv, figures: figs, claims };
  const sum = [c ? "Reading saved" : "Running", notes ? `${notes} note${notes === 1 ? "" : "s"}` : "", adv ? `${adv} advice` : "",
    EXP.created_at ? `started ${shortDate(EXP.created_at)}` : ""].filter(Boolean).join(" · ");
  return `<div class="entry-head">
    <div class="eh-top">
      <div class="eh-title"><h2>${esc(EXP.title)}</h2><div class="eh-sum">${sum}</div></div>
      <div class="entry-acts"><div class="row"><button class="ghost sm" id="btn-history">History</button><button class="ghost sm" id="btn-share">Share to Drive</button><button class="sm" id="btn-addnote">+ Add note</button></div>
        <div class="tiny muted" id="share-msg">${EXP.shared_doc ? `<a href="${esc(EXP.shared_doc)}" target="_blank" rel="noopener">last shared ${esc((EXP.shared_at || "").slice(0, 10))}</a>` : ""}</div></div>
    </div>
    <div class="set-tabs etabs" role="tablist">${ETABS.map(([id, l]) => `<button role="tab" data-etab-go="${id}" aria-selected="${ETAB === id}" class="${ETAB === id ? "on" : ""}">${l}${count[id] ? ` <span class="etab-n">${count[id]}</span>` : ""}</button>`).join("")}</div>
  </div>`;
}

// What the next useful step is, so the overview always offers one thing to do.
function nextStep(c) {
  if (!benchNotes().length) return ["Write your first bench note", "Add note", "notes"];
  if (!c) return ["Write down your reading", "Start", "reading"];
  const asked = (EXP.early_challenges || []).length + EXP.commitments.reduce((n, x) => n + x.challenges.length, 0);
  if (AI && !asked) return ["Get a second opinion on your reading", "Open", "reading"];
  if (!(EXP.claims || []).length) return ["Turn what you found into a claim", "Add claim", "claims"];
  return ["Add what happened next", "Add note", "notes"];
}

function renderOverview(c) {
  const ctx = Object.entries(EXP.context || {});
  const last = benchNotes().slice(-1)[0];
  const adv = (EXP.advice || []).slice(-1)[0];
  const [step, label, tab] = nextStep(c);
  const tile = (title, body, go) => `<div class="ov-tile"><div class="ov-k">${title}</div>${body}${go ? `<div class="ov-go">${go}</div>` : ""}</div>`;
  return `${EXP.question || ctx.length ? `<div class="ov-q">
      ${EXP.question ? `<div class="qline"><b>Q:</b> ${esc(EXP.question)}</div>` : ""}
      ${ctx.length ? `<div class="ctx">${ctx.map(([k, v]) => `<b>${esc(k)}:</b> ${esc(v)}`).join("&nbsp;&nbsp; ")}</div>` : ""}</div>` : ""}
    <div class="ov-grid">
      ${tile("Latest note", last ? `<div class="ov-v">${withHighlights(last.body)}</div><div class="ov-d">${shortDate(last.created_at)}${last.source === "voice" ? " · dictated" : ""}</div>` : `<div class="ov-v muted">None yet</div>`,
        `<button class="link" data-etab-go="notes">All notes</button>`)}
      ${tile("Next step", `<div class="ov-v">${step}</div>`, `<button class="ghost sm" data-etab-go="${tab}" data-etab-focus="1">${label}</button>`)}
      ${adv ? tile("Latest advice", `<div class="ov-v"><span class="pill">${esc(SOURCE_LABEL[adv.source_type] || adv.source_type)}</span> ${esc(adv.said)}</div>`, `<button class="link" data-etab-go="advice">All advice</button>`) : ""}
      ${c ? tile("My reading", `<div class="ov-v">${esc((c.interpretation || "").slice(0, 220))}${(c.interpretation || "").length > 220 ? "…" : ""}</div><div class="ov-d">${shortDate(c.locked_at)}</div>`, `<button class="link" data-etab-go="reading">Open</button>`) : ""}
    </div>`;
}

// Switches tab in place, without a re-render, and can put the cursor in that tab's first field.
function showEntryTab(id, focus = false) {
  ETAB = id;
  $("#main").querySelectorAll("[data-etab]").forEach(el => { el.hidden = el.dataset.etab !== id; });
  $("#main").querySelectorAll(".etabs [data-etab-go]").forEach(b => { b.classList.toggle("on", b.dataset.etabGo === id); b.setAttribute("aria-selected", String(b.dataset.etabGo === id)); });
  $("#main").scrollTop = 0;
  if (!focus) return;
  const box = $(`[data-etab="${id}"]`);
  const closed = box.querySelector("details:not([open])");
  if (closed && !box.querySelector("details[open]")) closed.open = true;
  const f = id === "notes" ? $("#note") : box.querySelector("details[open] textarea, details[open] input:not([type=checkbox]), textarea, input:not([type=checkbox])");
  f?.focus();
}

function wireEntryHead() {
  $("#main").querySelectorAll("[data-etab-go]").forEach(b => b.onclick = () => showEntryTab(b.dataset.etabGo, !!b.dataset.etabFocus));
  $("#btn-addnote").onclick = () => showEntryTab("notes", true);
}

function render() {
  const c = EXP.commitments[EXP.commitments.length - 1] || null;
  const ch = c && c.challenges[c.challenges.length - 1] || null;
  const resp = ch && ch.responses[ch.responses.length - 1] || null;
  const sec = (id, html) => `<section class="etab" data-etab="${id}" ${ETAB === id ? "" : "hidden"}>${html}</section>`;
  $("#main").innerHTML = `
    ${entryHead(c)}
    ${sec("overview", renderOverview(c))}
    ${sec("notes", `<div class="card">
      ${EXP.notes.some(n => n.source === "protocol") ? `
        <h3>Protocol</h3>
        <div style="margin-top:8px">
          ${EXP.notes.filter(n => n.source === "protocol").map(n => `
            <div class="step">
              <div class="ctx" style="margin:0">${withHighlights(n.body)}
                <button class="link" data-annot="${n.id}">annotate</button></div>
              ${(n.annotations || []).map(a => `<div class="stepnote">${esc(a.body)}
                <button class="link" data-delannot="${a.id}">remove</button></div>`).join("")}
            </div>`).join("")}
        </div>` : ""}
      <h3 ${EXP.notes.some(n => n.source === "protocol") ? `style="margin-top:20px"` : ""}>Bench notes</h3>
      ${EXP.notes.filter(n => n.source !== "protocol").length
        ? EXP.notes.filter(n => n.source !== "protocol").map(n => `
            <div class="notes-row small">
              <div>${withHighlights(n.body)}
                <span class="muted tiny">${n.source === "voice" ? "dictated, " : ""}${n.created_at.slice(0, 10)}</span>
                ${(n.used || []).length ? `<div class="usechips">${n.used.map(u => `<span class="usechip" title="${u.counted ? "taken off the shelf" : "logged; the units do not match the bottle, so stock was not changed"}">&minus;${u.amount} ${esc(u.unit)} ${esc(u.name)}</span>`).join("")}</div>` : ""}
              </div>
              <button class="trash" data-delnote="${n.id}" title="Delete this note">${TRASH}</button>
            </div>`).join("")
        : `<div class="small muted">None yet.</div>`}
      <div class="row" style="margin-top:10px">
        <input id="note" placeholder="Add an observation" list="note-terms">
        ${REAGENTS.length ? `<select id="note-reagent" class="reagent-pick" aria-label="Add a reagent you used">
          <option value="">+ reagent</option>
          ${REAGENTS.map(r => `<option value="${r.id}">${esc(r.name)}${r.amount_left != null ? ` (${r.amount_left}${esc(r.unit || "")} left)` : ""}</option>`).join("")}
        </select>` : ""}
        <datalist id="note-terms">
          ${SUGG.terms.map(t => `<option value="${esc(t)}"></option>`).join("")}
        </datalist>
        <button class="ghost" id="btn-note">Add</button>
      </div>
      ${memoList()}
    </div>
    ${renderInk()}
    ${renderReagentsUsed()}
    ${(EXP.cell_events || []).length ? `<div class="card"><h3>Cell lines</h3>
      ${EXP.cell_events.map(e => `<div class="small" style="margin-bottom:5px"><strong>${esc(e.line_name)}</strong>
        ${esc(e.type)}${e.passage ? `, P${esc(e.passage)}` : ""}${e.note ? `, ${esc(e.note)}` : ""}
        <span class="muted tiny">${esc(e.date || e.created_at.slice(0, 10))}</span></div>`).join("")}</div>` : ""}`)}
    ${sec("advice", renderAdvice())}
    ${sec("figures", `${renderFigures()}${renderDatasets()}${renderLinkedPapers()}`)}
    ${sec("reading", `${renderReading(c)}${c ? renderResolution(c, resp) : ""}${renderSecondOpinion()}`)}
    ${sec("claims", renderClaimsCard(EXP, { ai: AI, evidence: evidenceOf(EXP, ZALL), contacts: CONTACTS, questions: QUESTIONS }))}
  `;
  wireEntryHead();
  wire(c, ch);
}

function renderCommitment(c) {
  return `<div class="commitcard">
    <div class="hd">
      <span class="l">My reading</span>
      <span class="p">${c.locked_at.slice(0, 10)}</span>
    </div>
    <div style="font-size:15.5px;line-height:1.6">${withHighlights(c.interpretation)}</div>
    ${c.confidence != null ? `<div class="meter">
      <div class="bar"><div class="fill" style="width:${c.confidence}%"></div></div>
      <div class="v">${c.confidence}% confidence</div>
    </div>` : ""}
    <dl style="margin:0">
      ${c.aim ? `<dt>Aim</dt><dd>${esc(c.aim)}</dd>` : ""}
      ${c.expected ? `<dt>Expected</dt><dd>${esc(c.expected)}</dd>` : ""}
      <dt>Observed</dt><dd>${withHighlights(c.observed)}</dd>
      ${c.disconfirming ? `<dt>Would change your mind</dt><dd>${esc(c.disconfirming)}</dd>` : ""}
      ${c.surprise ? `<dt>What surprised me</dt><dd>${esc(c.surprise)}</dd>` : ""}
      ${c.particular ? `<dt>Particular to this run</dt><dd>${esc(c.particular)}</dd>` : ""}
      ${c.proposed_next ? `<dt>Next experiment you proposed</dt><dd>${esc(c.proposed_next)}</dd>` : ""}
    </dl>
    <div class="tiny muted" style="margin-top:16px">
      Saved ${c.locked_at.replace("T", " ").slice(0, 16)}.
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
      <div class="adv-form">
        <select id="adv-src">${Object.entries(SOURCE_LABEL).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>
        <input id="adv-who" placeholder="who or which paper">
        <textarea id="adv-said" rows="2" placeholder="what they suggested"></textarea>
        <input id="adv-why" placeholder="the reason they gave, if any">
        <button class="ghost sm" id="adv-add">Add</button>
      </div>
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
      : `<p class="tiny muted" style="margin-top:6px">None yet.</p>`}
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
      <canvas id="pad"></canvas>
      <div class="pentools">
        ${INK_COLOURS.map(c => `<button class="swatch ${PEN.colour === c && !PEN.erase ? "on" : ""}"
          data-colour="${c}" style="background:${c}"></button>`).join("")}
        <button class="ghost ${PEN.erase ? "on" : ""}" id="pen-erase">${
          PEN.erase ? "Erasing" : "Erase"}</button>
        <button class="ghost" id="pen-undo">Undo</button>
        <button class="ghost" id="pen-clear">Clear</button>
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
        err.textContent = `Saved.`;
      }
    } catch (e) { $("#pen-err").textContent = e.message; }
  };
}

function renderLinkedPapers() {
  const ps = EXP.papers || [];
  if (!ps.length) return "";
  return `<div class="card">
    <h3>Papers behind this experiment</h3>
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

function renderCommitForm() {
  return `<div class="card">
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <h3 style="margin:0">${EXP.commitments.length ? "A new reading" : "My reading"}</h3>
      <div class="row" style="gap:14px">
        <label class="tiny" style="margin:0;font-weight:400;white-space:nowrap">
          <input type="checkbox" id="opt-guided" ${PREFS.guided ? "checked" : ""}
            style="width:auto"> prompts</label>
        <label class="tiny" style="margin:0;font-weight:400;white-space:nowrap">
          <input type="checkbox" id="opt-conf" ${PREFS.confidence ? "checked" : ""}
            style="width:auto"> confidence</label>
      </div>
    </div>

    ${PREFS.guided ? `
      <label>What did you expect?</label>
      <textarea id="f-expected" rows="2"></textarea>
      <label>What did you actually observe?</label>
      <textarea id="f-observed" rows="3"></textarea>
      <label>What do you think happened?</label>
      <textarea id="f-interpretation" rows="3"></textarea>
      <label>What result would change your mind?</label>
      <textarea id="f-disconfirming" rows="2"></textarea>
      <label>What should the next experiment be? <span class="hint">Optional.</span></label>
      <textarea id="f-next" rows="2"></textarea>`
    : `
      <label>Aim</label>
      <textarea id="f-aim" rows="2" placeholder="what this run was for"></textarea>
      <label>What happened</label>
      <textarea id="f-observed" rows="4" placeholder="what you saw"></textarea>
      <label>Conclusions</label>
      <textarea id="f-interpretation" rows="4" placeholder="what you make of it"></textarea>`}

    <label>What surprised me <span class="hint">Optional.</span></label>
    <textarea id="f-surprise" rows="2"></textarea>
    <label>What is particular about this run <span class="hint">Optional.</span></label>
    <textarea id="f-particular" rows="2"></textarea>

    ${PREFS.confidence ? `
      <label>How confident are you? <span id="conflabel" class="conf">60</span>/100</label>
      <input type="range" id="f-confidence" min="0" max="100" value="60" style="padding:0">` : ""}

    <div class="form-acts"><button id="btn-lock">Save this reading</button></div>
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
      <button class="ai" id="btn-second">Get a second opinion</button></div>
      ${EXP.question ? "" : `<div class="tiny" style="color:var(--amber);margin-top:6px">This entry has no question yet. <button class="link" id="btn-addq">add the question</button></div>`}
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
    ${w && w.stance !== "unsure" && (w.reason || "").trim().split(/\s+/).filter(Boolean).length < 4 ? `<div class="tiny" style="color:var(--amber)">Say why, in a few words.</div>` : ""}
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
${sinceLast(b)}${(b.questions_for_you || []).length ? `<div class="hypo qs"><div class="n">Questions for you</div>${ul(b.questions_for_you, "q")}</div>` : ""}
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

  ${sinceLast(b)}${(b.questions_for_you || []).length ? `<div class="hypo qs"><div class="n">Questions for you</div>${ul(b.questions_for_you, "q")}</div>` : ""}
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
    ${c.confidence != null && d.confidence_note ? `
      <div class="sub" style="color:var(--navy);border-top-color:var(--rule)">On your stated confidence of ${c.confidence}</div>
      <div class="small">${esc(d.confidence_note)}</div>` : ""}
  </div>` : ""}

  ${resp ? `<div class="locked">
      <div class="stamp">You ${esc(resp.stance)} your position${
        c.confidence != null && resp.confidence_after != null
          ? `. Confidence ${c.confidence} to ${resp.confidence_after}` : ""}</div>
      <div>${esc(resp.reasoning)}</div>
      ${resp.chosen_next ? `<div style="font-weight:600;font-size:12.5px;margin-top:9px">Next</div>
        <div>${esc(resp.chosen_next)}</div>` : ""}
    </div>
    <div class="card"><button class="ghost sm" id="btn-branch">Create the next experiment from this decision</button></div>`
  : !latest ? "" : `<div class="card">
      <h3>Your take</h3>
      <label>Where do you land?</label>
      <select id="r-stance">
        <option value="held">I hold my interpretation</option>
        <option value="revised">I revise it in part</option>
        <option value="overturned">I abandon it</option>
      </select>
      <label>Why?</label>
      <textarea id="r-reasoning" rows="3"></textarea>
      ${c.confidence != null ? `
        <label>Confidence now: <span id="r-conflabel" class="conf">${c.confidence}</span>/100</label>
        <input type="range" id="r-confidence" min="0" max="100" value="${c.confidence}" style="padding:0">` : ""}
      <label>What are you doing next, and why that?</label>
      <textarea id="r-next" rows="2"></textarea>
      <div class="form-acts"><button id="btn-respond">Record decision</button></div>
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
    <h2>Delete "${esc(p.title)}"?</h2>
    ${rows.length ? `<p class="small muted">This also deletes, permanently:</p>
      <ul class="ev con">${rows.map(r =>
        `<li>${r[0]} ${r[0] === 1 ? r[1] : r[2]}</li>`).join("")}</ul>`
      : `<p class="small muted">This entry has nothing recorded against it yet.</p>`}
    ${p.commitments ? `<p class="small" style="margin-top:12px;color:var(--rust)">
      A locked commitment cannot be recreated, and deleting it removes that call from your calibration.</p>` : ""}
    ${p.children.length ? `<p class="small muted" style="margin-top:12px">
      ${p.children.length} later experiment${p.children.length > 1 ? "s" : ""} branched from this
      one and will be kept, but will lose the link back:
      ${p.children.map(t => esc(t)).join(", ")}.</p>` : ""}
    <div class="row dlg-acts">
      <button class="ghost" data-close>Keep it</button>
      <button id="do-delete" style="background:var(--rust);border-color:var(--rust);color:var(--on-ink)">Delete permanently</button>
    </div>`;
  modal.showAsDialog();
  $("#do-delete").onclick = async () => {
    await api(`/experiments/${id}`, "DELETE");
    modal.close();
    if (EXP && EXP.id === id) EXP = null;
    await refreshList();
  };
}

// A folder only groups entries: removing it keeps every entry, unfiled.
function confirmRemoveFolder(id) {
  const f = FOLDERS.find(x => x.id === id);
  if (!f) return;
  const n = LOG.filter(e => e.folder_id === id).length;
  $("#modal-body").innerHTML = `
    <h2>Remove "${esc(f.name)}"?</h2>
    <p class="small muted">${n ? `Its ${n} ${n === 1 ? "entry stays" : "entries stay"}, unfiled.` : "It is empty."}</p>
    <div class="row dlg-acts">
      <button class="ghost" data-close>Keep it</button>
      <button id="do-remove">Remove</button>
    </div>`;
  modal.showAsDialog();
  $("#do-remove").onclick = async () => {
    await api(`/folders/${id}`, "DELETE");
    modal.close();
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
      <div>Your interpretation ${esc(words[r.verdict] || r.verdict)}.${
        c.confidence != null ? ` You were ${c.confidence}/100 confident.` : ""}</div>
      ${r.notes ? `<div class="small muted" style="margin-top:6px">${esc(r.notes)}</div>` : ""}
      <div class="tiny muted" style="margin-top:8px">Recorded ${r.created_at.slice(0, 10)}.</div>
    </div>`;
  }
  const days = (Date.now() - Date.parse(c.locked_at)) / 86400000;
  if (!resp && !r && days < 3) return "";
  return `<div class="card">
    <h3>How did it turn out?</h3>
    ${r ? `<p class="small muted" style="margin-top:-4px">You marked this unresolved before.</p>` : ""}
    <label>Verdict</label>
    <select id="v-verdict">
      <option value="held">My interpretation held</option>
      <option value="partly">It partly held</option>
      <option value="overturned">It was overturned</option>
      <option value="unresolved" ${r ? "selected" : ""}>Still don't know</option>
    </select>
    <label>What settled it? <span class="hint">Optional.</span></label>
    <textarea id="v-notes" rows="2">${r ? esc(r.notes) : ""}</textarea>
    <div class="form-acts"><button id="btn-verdict">Record outcome</button></div>
    <div class="err" id="v-err"></div>
  </div>`;
}

function renderRail() {
  if (TAB === "ref") return renderRefRail();
  if (TAB === "papers") return renderPapersRail();
  return renderDataRail();
}

const DATA_KINDS = ["qpcr", "rheology", "imaging", "sequencing", "flow", "other"];

function renderDataRail() {
  const ds = (EXP && EXP.datasets) || [];
  $("#rail").innerHTML = `<div class="ref-body">
    <h3>Data on this entry</h3>
    <div class="rail-form">
      <select id="ds-kind">
        ${DATA_KINDS.map(k => `<option value="${k}">${k}</option>`).join("")}
      </select>
      <div class="drop" id="ds-drop">Drop a file here, or click to choose<br>
        <span class="tiny">csv, tsv, txt, xlsx, json, images, pdf. up to 20 MB</span></div>
    </div>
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
    <button class="ghost" id="ds-all" style="margin-top:14px;width:100%">
      Compare across the project</button>
    <div style="margin-top:20px;padding-top:14px;border-top:1px solid var(--rule)">
      <h3>From Google Drive</h3>
      <div class="row"><input id="dr-q" placeholder="search your Drive"><button class="ghost" id="dr-go">Search</button></div>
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
      </table></div>` : ""}`;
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
      ${AI ? `<button class="ghost" id="g-detect" style="margin-top:18px;width:100%">Scan this record for terms</button>` : ""}
      <div class="err tiny" id="g-err"></div>
      <div style="margin-top:16px">
        <h3>Add your own</h3>
        <div class="rail-form">
          <input id="g-term" placeholder="term">
          <textarea id="g-plain" rows="2" placeholder="plain-language definition"></textarea>
          <button class="ghost" id="g-add">Add</button>
        </div>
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

// ---------- voice: say anything, from any page ----------
// A clip is transcribed word for word on this computer. With agentic assistance on, the chosen AI turns it into
// actions that run here, each with Undo; an email waits for Send. With agents off, or when it is
// only dictation, it is kept as a memo in the last entry that was open.
// REC: { phase: "asking" | "live", eid, title, mr, stream, chunks, start, timer, an, levels }.
let REC = null, MIC_ERR = "";
const TRANSCRIBING = new Set(); // recording ids being transcribed in this window
let PLAYER = null, PLAYING = null;
// What was said and what it did, newest first, kept in this browser only.
const VLOG_KEY = "bc.voiceLog";
let VLOG = [];
try { VLOG = JSON.parse(localStorage.getItem(VLOG_KEY) || "[]").filter(r => r.state === "done" || r.state === "failed"); } catch { VLOG = []; }
const saveVlog = () => { try { localStorage.setItem(VLOG_KEY, JSON.stringify(VLOG.slice(0, 30))); } catch { /* private window */ } };

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function memoTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}

function memoText(r) {
  if (TRANSCRIBING.has(r.id)) return `<span class="v-quiet">${SPIN} Transcribing</span>`;
  if (r.transcript) return esc(r.transcript);
  if (r.transcript_state === "failed") return `<span class="v-quiet" title="${esc(r.transcript_error || "")}">Not transcribed</span> <button class="link" data-tr="${r.id}">Try again</button>`;
  return TSTATUS.ready
    ? `<button class="link" data-tr="${r.id}">Transcribe</button>`
    : `<span class="v-quiet">No transcript</span>`;
}

const VKIND = {
  memo: ["mic", "Memo in"], new_entry: ["notebook-pen", "New entry"], note: ["text", "Note in"],
  open_entry: ["arrow-up-right", "Opened"], entry_question: ["circle-help", "Question for"], new_folder: ["folder-plus", "New folder"], entry_folder: ["folder-input", "Moved"],
  todo: ["list-todo", "To-do"], todo_status: ["list-checks", "To-do"], todo_edit: ["pencil", "To-do changed"], todo_trash: ["trash-2", "To-do deleted"], save: ["check", ""], email: ["mail", "Email to"], command: ["arrow-up-right", "Opened"], answer: ["message-square", "Answer"],
};
const dueLabel = (d) => { const t = new Date(d + "T12:00"); return isNaN(t) ? d : t.toLocaleDateString([], { weekday: "long", day: "numeric", month: "short" }); };

function voiceAction(q, a, i) {
  const [ic, kind] = a.type === "save" && a.icon ? [a.icon, ""] : VKIND[a.type] || ["circle", ""];
  const undone = a.state === "undone", done = a.state === "done" || a.state === "sent";
  const b = (act, label, primary = false) => `<button class="${primary ? "" : "ghost "}sm" data-va="${act}" data-q="${q.id}" data-i="${i}">${label}</button>`;
  let k = kind, v = "", acts = "";
  if (a.type === "memo") {
    if (a.state === "pick") {
      k = "File in";
      v = `<select class="va-pick" data-q="${q.id}" data-i="${i}">${LOG.slice(0, 40).map(e => `<option value="${e.id}">${esc(e.title)}</option>`).join("")}</select>`;
      acts = LOG.length ? b("keep", "Save", true) : b("keepnew", "New entry", true);
    } else { k = `Memo in`; v = esc(a.title); acts = undone ? "" : b("play", PLAYING === a.rid ? "Pause" : "Play") + b("undo", "Undo"); }
  }
  if (a.type === "new_entry") { v = esc(a.title); acts = undone ? "" : b("open", "Open") + b("undo", "Undo"); }
  if (a.type === "note") { k = `Note in ${esc(a.entryTitle || "")}`; v = esc(a.text); acts = undone ? "" : b("open", "Open") + b("undo", "Undo"); }
  if (a.type === "todo") { k = a.due ? `To-do · ${esc(dueLabel(a.due))}` : "To-do"; v = esc(a.title); acts = undone ? "" : b("undo", "Undo"); }
  if (a.type === "todo_status") { k = `Marked ${STATUS_NAME[a.status]}`; v = esc(a.title || ""); acts = undone ? "" : b("undo", "Undo"); }
  if (a.type === "todo_edit") { v = esc(a.title || a.was?.title || "") + (a.due !== undefined ? ` · ${a.due ? esc(dueLabel(a.due)) : "no date"}` : ""); acts = undone ? "" : b("undo", "Undo"); }
  if (a.type === "todo_trash") { v = esc(a.title || ""); acts = undone ? "" : b("undo", "Undo"); }
  if (a.type === "save") { k = esc(a.head || ""); v = esc((a.rows || []).map(([k, x], j) => (j ? `${k} ${x}` : x)).join(" · ")); acts = undone || !a.undo ? "" : b("undo", "Undo"); }
  if (a.type === "open_entry") { v = esc(a.entryTitle || ""); acts = b("open", "Open"); }
  if (a.type === "entry_question") { k = `Question for ${esc(a.entryTitle || "")}`; v = esc(a.text); acts = undone ? "" : b("open", "Open") + b("undo", "Undo"); }
  if (a.type === "new_folder") { v = esc(a.name); acts = undone ? "" : b("undo", "Undo"); }
  if (a.type === "entry_folder") { k = a.folderName ? `Moved to ${esc(a.folderName)}` : "Moved out of its folder"; v = esc(a.entryTitle || ""); acts = undone ? "" : b("open", "Open") + b("undo", "Undo"); }
  if (a.type === "email") {
    k = `Email to ${esc(a.to || "?")}`; v = esc(a.subject || a.body.slice(0, 80));
    acts = a.state === "sent" ? "" : a.state === "sending" ? `<span class="v-quiet">${SPIN}</span>` : b("edit", "Edit") + b("send", "Send", true);
  }
  if (a.type === "command") { v = esc(a.title || a.id); acts = b("run", "Open"); }
  if (a.type === "answer") { k = kind; v = esc(a.text); }
  const state = undone ? "Undone" : a.state === "sent" ? "Sent" : "";
  return `<div class="va-row${undone ? " undone" : ""}">
    <div class="va-ic${done ? " done" : ""}"><i data-lucide="${ic}"></i></div>
    <div class="va-t"><div class="va-k">${k}${state ? ` · ${state}` : ""}</div><div class="va-v${a.type === "answer" || a.type === "note" ? " wrap" : ""}">${v}</div>
      ${a.err ? `<div class="err">${esc(a.err)}</div>` : ""}</div>
    <div class="va-a">${acts}</div>
  </div>`;
}

function voiceRequest(q) {
  const busy = q.state === "transcribing" ? "Transcribing" : q.state === "planning" ? "Planning" : q.state === "confirming" ? "Waiting for a yes" : "";
  return `<div class="va-req">
    ${q.said ? `<div class="va-heard">“${esc(q.said)}”</div>` : ""}
    <div class="va-when">${busy ? `${SPIN} ${busy}` : memoTime(q.at)}</div>
    ${q.err ? `<div class="err">${esc(q.err)}</div>` : ""}
    ${(q.actions || []).map((a, i) => voiceAction(q, a, i)).join("")}
  </div>`;
}

// The Capture page: the record button and a box for typed requests, then every request, newest first.
function renderVoicePage() {
  if (PAGE !== "voice") return;
  const live = REC?.phase === "live", asking = REC?.phase === "asking";
  const root = $("#todoview");
  const draft = $("#v-ask")?.value || "", typing = document.activeElement?.id === "v-ask";
  root.innerHTML = `<div class="td-wrap voice-page" id="voice">
    <h2 class="td-h">Capture</h2>
    <div class="v-rec">
      <button class="v-btn${live ? " on" : ""}" id="v-rec" title="${live ? "Stop" : "Record"}  R" aria-label="${live ? "Stop" : "Record"}"${asking ? " disabled" : ""}>
        <i data-lucide="${live ? "square" : "mic"}"></i></button>
      <div class="v-label" id="v-label">${live ? clock((Date.now() - REC.start) / 1000) : asking ? `${SPIN} Waiting for microphone` : "Record"}</div>
      ${live ? `<div class="v-lvl" id="v-lvl" aria-hidden="true">${"<i></i>".repeat(LEVELS)}</div>` : ""}
    </div>
    <div class="err" id="v-err">${esc(MIC_ERR)}</div>
    <form class="v-type" id="v-type"><input id="v-ask" aria-label="Request" placeholder="Log 50 µL of trypsin against today's passage" autocomplete="off">
      <button class="ghost icon" aria-label="Send"><i data-lucide="arrow-up"></i></button></form>
    <div class="va-list">${VLOG.map(voiceRequest).join("")}</div>
  </div>`;
  window.BenchShell?.paintIcons(root);
  $("#v-rec").onclick = toggleRecording;
  $("#v-ask").value = draft;
  if (typing) $("#v-ask").focus();
  $("#v-type").onsubmit = (e) => { e.preventDefault(); const t = $("#v-ask").value; if (!t.trim()) return; $("#v-ask").value = ""; typed(t); };
  const box = $("#voice");
  box.ondragover = (e) => { e.preventDefault(); box.classList.add("over"); };
  box.ondragleave = () => box.classList.remove("over");
  box.ondrop = (e) => {
    e.preventDefault(); box.classList.remove("over");
    if (e.dataTransfer.files[0]) heard(e.dataTransfer.files[0], null, EXP ? { id: EXP.id, title: EXP.title } : null);
  };
  box.querySelectorAll("[data-va]").forEach(el => el.onclick = () => voiceAct(el.dataset.va, el.dataset.q, +el.dataset.i));
}

// The memos of the entry that is open, under its bench notes.
function memoList() {
  const recs = ((EXP && EXP.recordings) || []).slice().sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
  if (!recs.length) return "";
  return `<h3 style="margin-top:20px">Voice memos</h3><div class="v-list" id="memos">${recs.map(r => `
      <div class="v-row" data-id="${r.id}">
        <button class="v-play" data-play="${r.id}" aria-label="${PLAYING === r.id ? "Pause" : "Play"}"><i data-lucide="${PLAYING === r.id ? "pause" : "play"}"></i></button>
        <div class="v-text"${r.transcript ? ` data-edit="${r.id}"` : ""}>${memoText(r)}</div>
        <div class="v-time">${memoTime(r.created_at)}</div>
        <div class="v-acts">
          ${r.transcript ? `<button class="icon-btn" data-note="${r.id}" title="Add to bench notes" aria-label="Add to bench notes"><i data-lucide="notebook-pen"></i></button>` : ""}
          ${r.transcript ? "" : `<button class="icon-btn" data-edit="${r.id}" title="Type transcript" aria-label="Type transcript"><i data-lucide="pencil"></i></button>`}
          <button class="icon-btn" data-delrec="${r.id}" title="Delete" aria-label="Delete">${TRASH}</button>
        </div>
      </div>`).join("")}</div>`;
}
function wireMemos() {
  const box = $("#memos");
  if (!box) return;
  const recs = (EXP && EXP.recordings) || [];
  const byId = (id) => recs.find(r => r.id === +id);
  box.querySelectorAll("[data-play]").forEach(el => el.onclick = () => playMemo(byId(el.dataset.play)));
  box.querySelectorAll("[data-tr]").forEach(el => el.onclick = () => transcribeMemo(byId(el.dataset.tr)));
  box.querySelectorAll("[data-delrec]").forEach(el => el.onclick = async () => {
    if (PLAYING === +el.dataset.delrec) PLAYER.pause();
    EXP = await api(`/recordings/${el.dataset.delrec}`, "DELETE");
    rerender(); reloadLog();
  });
  box.querySelectorAll("[data-note]").forEach(el => el.onclick = async () => {
    const rec = byId(el.dataset.note);
    EXP = await api(`/experiments/${EXP.id}/notes`, "POST", { body: rec.transcript, source: "voice", recording_id: rec.id });
    rerender();
  });
  box.querySelectorAll("[data-edit]").forEach(el => el.onclick = (e) => {
    if (e.target.closest("button.link")) return;
    const rec = byId(el.dataset.edit);
    $("#modal-body").innerHTML = `<h2>Transcript</h2>
      <textarea id="t-edit" rows="10">${esc(rec.transcript || "")}</textarea>
      <div class="row dlg-acts"><button class="ghost" data-close>Cancel</button><button id="t-save">Save</button></div>`;
    modal.showAsDialog();
    $("#t-edit").focus();
    $("#t-save").onclick = async () => {
      EXP = await api(`/recordings/${rec.id}/transcript`, "PUT", { transcript: $("#t-edit").value });
      modal.close(); rerender();
    };
  });
}

const LEVELS = 11;
const MIC_BLOCKED = "Microphone access is blocked. Allow Benchcraft in System Settings, Privacy & Security, Microphone.";

// The record button in the top bar: a microphone, a spinner while the microphone is asked for,
// and a red pill with the time while recording.
function paintRec() {
  const b = $("#btn-rec");
  if (b) {
    const live = REC?.phase === "live";
    b.classList.toggle("rec-live", live);
    b.title = `${live ? "Stop" : "Record"}  R`;
    b.setAttribute("aria-label", live ? "Stop recording" : "Record");
    b.innerHTML = live
      ? `<span class="rec-dot"></span><span id="rec-clock">${clock((Date.now() - REC.start) / 1000)}</span><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" rx="1.5"/></svg>`
      : REC ? SPIN : window.BenchShell?.icon("mic") || "";
  }
  renderVoicePage();
}

// Shows the Voice page, so a problem is seen wherever the recording was started.
async function showVoice() { if (PAGE !== "voice") await setPage("voice"); else renderVoicePage(); }
function micFail(msg) { REC = null; MIC_ERR = msg; paintRec(); showVoice(); }

async function toggleRecording() {
  if (REC?.phase === "live") { REC.mr.stop(); return; }
  if (REC) return;
  MIC_ERR = "";
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return micFail("This window can't record audio.");
  const rec = REC = { phase: "asking", eid: EXP?.id ?? null, title: EXP ? EXP.title || "Untitled" : "" };
  refreshVocabulary();
  paintRec();
  const slow = setTimeout(() => { if (REC === rec && rec.phase === "asking") { MIC_ERR = MIC_BLOCKED; showVoice(); } }, 8000);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { clearTimeout(slow); if (REC === rec) micFail(e?.name === "NotFoundError" ? "No microphone found." : MIC_BLOCKED); return; }
  clearTimeout(slow);
  if (REC !== rec) { stream.getTracks().forEach(t => t.stop()); return; }
  MIC_ERR = "";
  const mr = new MediaRecorder(stream);
  Object.assign(rec, { phase: "live", mr, stream, chunks: [], start: Date.now(), levels: Array(LEVELS).fill(0) });
  try {
    rec.ctx = new AudioContext();
    rec.an = rec.ctx.createAnalyser();
    rec.an.fftSize = 512;
    rec.ctx.createMediaStreamSource(stream).connect(rec.an);
  } catch { rec.an = null; }
  mr.ondataavailable = (e) => e.data.size && rec.chunks.push(e.data);
  mr.onstop = () => {
    stream.getTracks().forEach(t => t.stop());
    rec.ctx?.close().catch(() => {});
    clearInterval(rec.timer);
    REC = null;
    paintRec();
    const secs = Math.round((Date.now() - rec.start) / 1000);
    const type = (mr.mimeType || "audio/webm").split(";")[0];
    const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
    const stamp = new Date().toTimeString().slice(0, 5).replace(":", "");
    if (secs >= 1) heard(new File(rec.chunks, `memo-${stamp}.${ext}`, { type }), secs, rec.eid ? { id: rec.eid, title: rec.title } : null);
  };
  mr.start(250);
  const buf = new Uint8Array(512);
  rec.timer = setInterval(() => {
    if (REC !== rec) return;
    const t = clock((Date.now() - rec.start) / 1000);
    const l = $("#v-label"), c = $("#rec-clock");
    if (l) l.textContent = t;
    if (c) c.textContent = t;
    if (!rec.an) return;
    rec.an.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += (v - 128) * (v - 128);
    rec.levels.push(Math.min(1, Math.sqrt(sum / buf.length) / 40));
    rec.levels.shift();
    const bars = $("#v-lvl")?.children || [];
    for (let i = 0; i < bars.length; i++) bars[i].style.height = `${3 + Math.round(rec.levels[i] * 15)}px`;
  }, 100);
  paintRec();
}

$("#btn-rec").onclick = toggleRecording;
// ⌘⇧R (Ctrl+Shift+R) records or stops from anywhere, even while typing; R alone is in the palette list.
document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "r") {
    e.preventDefault(); e.stopImmediatePropagation(); toggleRecording();
  }
}, true);

const rerender = () => { if (EXP) render(); };
// Words the transcriber listens for: glossary terms, reagents and entry titles, with the AI's picks
// from the notebook first. The AI is asked at most once an hour, and only when the notebook changed.
const VTERMS_KEY = "bc.voiceTerms";
let VOCAB_RUN = null;
function refreshVocabulary() {
  if (VOCAB_RUN || !PROJECT) return VOCAB_RUN;
  VOCAB_RUN = (async () => {
    let gloss = [], shelf = [];
    try { gloss = (await api(`/projects/${PROJECT.id}/glossary`)).map(g => g.term); } catch { /* optional */ }
    try { shelf = (await api(`/projects/${PROJECT.id}/reagents`)).map(r => r.name); } catch { /* optional */ }
    const titles = LOG.map(e => e.title).filter(Boolean);
    const plain = [...gloss, ...shelf, ...titles];
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(VTERMS_KEY) || "{}"); } catch { saved = {}; }
    B.setVocabulary(vocabularyLine(saved.terms, plain));
    const material = [`Entries: ${titles.join("; ")}`, `Glossary: ${gloss.join("; ")}`, `Shelf: ${shelf.join("; ")}`,
      EXP ? `Open entry notes: ${(EXP.notes || []).map(n => n.body).join(" / ")}` : ""].join("\n");
    const sig = signature(material);
    const stale = saved.sig !== sig && Date.now() - (saved.at || 0) > 3600e3;
    if (AI && stale && plain.length) {
      try {
        const terms = checkTerms(await B.askJSON(vocabularyInput(material), (o) => Array.isArray(o?.terms) ? "" : "no terms"));
        saved = { sig, at: Date.now(), terms };
        try { localStorage.setItem(VTERMS_KEY, JSON.stringify(saved)); } catch { /* private window */ }
        B.setVocabulary(vocabularyLine(terms, plain));
      } catch { /* the plain list still helps */ }
    }
  })().finally(() => { VOCAB_RUN = null; });
  return VOCAB_RUN;
}

const vfind = (qid) => VLOG.find(q => String(q.id) === String(qid));
const vpaint = () => { saveVlog(); renderVoicePage(); };

// One clip, start to finish. `into` is the entry that was open when recording started.
async function heard(file, secs, into) {
  const q = { id: Date.now(), at: new Date().toISOString(), said: "", state: "transcribing", actions: [] };
  VLOG.unshift(q); vpaint();
  if (!TSTATUS.ready) {
    // No transcription here: the clip can only be kept as a memo, untranscribed.
    if (!into) { q.state = "failed"; q.err = "Turn on transcription in Settings, Connections, to speak requests."; return vfail(q); }
    try {
      const out = await B.uploadRecording(into.id, file, secs);
      q.actions = [{ type: "memo", eid: into.id, title: into.title, rid: out.recording_id, state: "done" }];
      q.state = "done";
      if (EXP && EXP.id === into.id) { EXP = out.experiment; rerender(); }
      reloadLog();
    } catch (e) { q.state = "failed"; q.err = e.message || "The memo could not be saved."; return vfail(q); }
    return vpaint();
  }
  let clip;
  try { clip = await B.transcribeClip(file); }
  catch (e) { q.state = "failed"; q.err = e.message; return vfail(q); }
  q.said = clip.text.trim();
  if (!q.said) { await B.dropClip(clip); q.state = "failed"; q.err = "Nothing was heard."; return vfail(q); }
  await handle(q, { clip, secs, into });
}

// A typed request: the same as a spoken one, without the audio.
async function typed(text) {
  const q = { id: Date.now(), at: new Date().toISOString(), said: text.trim(), typed: true, state: "planning", actions: [] };
  if (!q.said) return;
  VLOG.unshift(q); vpaint();
  await handle(q, {});
}

// What was said or typed becomes actions; anything that saves waits for a yes first.
async function handle(q, { clip, secs, into }) {
  let plan = { actions: [{ type: "memo" }], ctx: null };
  if (AI) {
    q.state = "planning"; vpaint();
    try { plan = await planVoice(q.said); }
    catch (e) { q.err = e.message; plan = { actions: [{ type: "memo" }], ctx: null }; }
    if (!plan.actions.length) plan.actions = [{ type: "answer", text: "Nothing to do for that." }];
  }
  if (plan.actions[0].type === "memo") {
    const target = into || (EXP ? { id: EXP.id, title: EXP.title } : null);
    if (clip) {
      if (target) await keepMemo(q, { type: "memo" }, target, clip, secs);
      else q.actions = [{ type: "memo", state: "pick", clip, secs }];
    } else if (target) {
      plan = { actions: [{ type: "note", entry: String(target.id), text: q.said }], ctx: { entries: [target] } };
    } else plan = { actions: [{ type: "answer", text: "Open an entry to keep this as a note." }], ctx: null };
  }
  if (plan.actions[0].type !== "memo") {
    if (clip) await B.dropClip(clip);
    const actions = await confirmWrites(q, plan, !!clip);
    for (const a of actions) q.actions.push(await runVoice(a, q, plan.ctx));
  }
  q.state = "done";
  vpaint();
  if (PAGE !== "voice" && q.actions.some(a => a.state === "draft" || a.state === "pick" || a.err)) showVoice();
}

const WRITES = new Set(["new_entry", "note", "entry_question", "new_folder", "entry_folder", "todo", "todo_status", "todo_edit", "todo_trash", "save"]);

// Shows what would be saved and waits for a yes, a no, or a spoken correction (planned again).
async function confirmWrites(q, plan, spoken) {
  for (let round = 0; round < 3; round++) {
    const writes = plan.actions.filter(a => WRITES.has(a.type));
    if (!writes.length) return plan.actions;
    const items = writes.map(a => describeAction(a, plan.ctx || {})).filter(Boolean);
    q.state = "confirming"; vpaint();
    const r = await confirmChanges({ said: q.said, items, listen: spoken && TSTATUS.ready, paint: (el) => window.BenchShell?.paintIcons(el) });
    if (r.answer === "yes") return plan.actions;
    if (r.answer === "no") return [...plan.actions.filter(a => !WRITES.has(a.type)), { type: "answer", text: "Not saved." }];
    q.said = `${q.said} … ${r.text}`;
    q.state = "planning"; vpaint();
    try { plan = await planVoice(q.said); }
    catch (e) { return [{ type: "answer", text: e.message }]; }
    if (!plan.actions.length || plan.actions[0].type === "memo") return [{ type: "answer", text: "Not saved." }];
  }
  return [{ type: "answer", text: "Not saved." }];
}
function vfail(q) { vpaint(); if (PAGE !== "voice") showVoice(); }

async function keepMemo(q, a, target, clip, secs) {
  try {
    const out = await B.attachClip(target.id, clip, secs);
    Object.assign(a, { eid: target.id, title: target.title, rid: out.recording_id, state: "done", err: "" });
    delete a.clip;
    if (EXP && EXP.id === target.id) { EXP = out.experiment; rerender(); }
    reloadLog();
  } catch (e) { a.err = e.message; }
  if (!q.actions.includes(a)) q.actions.push(a);
}

// What the AI makes of the words, checked against what is really here.
async function planVoice(said) {
  const ctx = {
    today: new Date().toLocaleDateString("en-CA") + ` (${new Date().toLocaleDateString("en-US", { weekday: "long" })})`,
    open: EXP ? { id: EXP.id, title: EXP.title } : null,
    entries: LOG.map(e => ({ id: e.id, title: e.title })),
    commands: COMMANDS.filter(c => !["voice.record", "go.voice"].includes(c.id)).map(c => ({ id: c.id, title: c.title })),
    folders: FOLDERS.map(f => ({ id: f.id, name: f.name })),
    todos: [], events: [], records: {},
  };
  // Open to-dos first, then recently finished ones, so "mark X done" and "reopen X" both resolve.
  try {
    const live = (await api("/todos")).filter(t => !t.trashed_at && t.kind_of !== "divider");
    ctx.todos = [...live.filter(t => t.status !== "done"), ...live.filter(t => t.status === "done").sort((x, y) => (x.updated_at < y.updated_at ? 1 : -1)).slice(0, 10)];
  } catch { /* optional */ }
  try { ctx.events = (await Promise.race([api("/calendar/day"), new Promise((_, no) => setTimeout(no, 4000))])).events || []; } catch { /* optional */ }
  try { ctx.records = await loadRecords(PROJECT.id); } catch { /* optional */ }
  const out = await B.askJSON(voicePlanInput(said, ctx), (o) => Array.isArray(o?.actions) ? "" : "no actions");
  return { actions: checkVoicePlan(out, ctx), ctx };
}

// The To-do page, redrawn when a spoken request changed a to-do while it is showing.
const redrawTodos = () => { if (PAGE === "todo") setPage("todo"); };

// Runs one checked action and returns its row. Everything here can be undone; email waits.
async function runVoice(a, q, ctx) {
  try {
    if (a.type === "save") return await runSave(a, ctx, PROJECT.id, EXP?.id);
    if (a.type === "new_entry") {
      const e = await api(`/projects/${PROJECT.id}/experiments`, "POST", { title: a.title, mode: "notebook" });
      q.made = e.id;
      reloadLog();
      return { ...a, eid: e.id, state: "done" };
    }
    if (a.type === "note") {
      const eid = a.entry === "new" ? q.made : +a.entry;
      const before = new Set(((await api(`/experiments/${eid}`)).notes || []).map(n => n.id));
      const e = await api(`/experiments/${eid}/notes`, "POST", { body: a.text, source: "voice" });
      const n = (e.notes || []).find(x => !before.has(x.id));
      if (EXP && EXP.id === eid) { EXP = e; rerender(); }
      return { type: "note", eid, nid: n?.id, entryTitle: e.title, text: a.text, state: "done" };
    }
    if (a.type === "todo") {
      const before = new Set((await api("/todos")).map(t => t.id));
      const list = await api("/todos", "POST", { title: a.title, due: a.due });
      const t = list.find(x => !before.has(x.id));
      redrawTodos();
      return { ...a, tid: t?.id, state: "done" };
    }
    if (a.type === "todo_status") {
      const t = (await api("/todos")).find(x => String(x.id) === a.id);
      if (!t) throw new Error("That to-do is gone.");
      await api(`/todos/${t.id}`, "PUT", { status: a.status });
      redrawTodos();
      return { ...a, tid: t.id, title: t.title, was: t.status, state: "done" };
    }
    if (a.type === "todo_edit") {
      const t = (await api("/todos")).find(x => String(x.id) === a.id);
      if (!t) throw new Error("That to-do is gone.");
      const f = {};
      if (a.title !== undefined) f.title = a.title;
      if (a.due !== undefined) f.due = a.due;
      await api(`/todos/${t.id}`, "PUT", f);
      redrawTodos();
      return { ...a, tid: t.id, was: { title: t.title, due: t.due }, state: "done" };
    }
    if (a.type === "todo_trash") {
      const t = (await api("/todos")).find(x => String(x.id) === a.id);
      if (!t) throw new Error("That to-do is gone.");
      await api(`/todos/${t.id}`, "PUT", { trashed: true });
      redrawTodos();
      return { ...a, tid: t.id, title: t.title, state: "done" };
    }
    const eidOf = (e) => (e === "new" ? q.made : +e);
    if (a.type === "open_entry") {
      const eid = eidOf(a.entry);
      await setPage("notebook"); await openExperiment(eid);
      return { ...a, eid, entryTitle: EXP?.title || "", state: "done" };
    }
    if (a.type === "entry_question") {
      const eid = eidOf(a.entry);
      const was = (await api(`/experiments/${eid}`)).question || "";
      const e = await api(`/experiments/${eid}/question`, "PUT", { question: a.text });
      if (EXP && EXP.id === eid) { EXP = e; rerender(); }
      return { ...a, eid, entryTitle: e.title, was, state: "done" };
    }
    if (a.type === "new_folder") {
      const before = new Set(FOLDERS.map(f => f.id));
      const list = await api(`/projects/${PROJECT.id}/folders`, "POST", { name: a.name });
      const f = list.find(x => !before.has(x.id));
      q.folder = f?.id;
      await reloadLog();
      return { ...a, fid: f?.id, state: "done" };
    }
    if (a.type === "entry_folder") {
      const eid = eidOf(a.entry);
      const fid = a.folder === "none" ? null : a.folder === "new" ? q.folder : +a.folder;
      const was = (await api(`/experiments/${eid}`)).folder_id ?? null;
      const e = await api(`/experiments/${eid}/folder`, "PUT", { folder_id: fid });
      if (EXP && EXP.id === eid) { EXP = e; rerender(); }
      await reloadLog();
      return { ...a, eid, entryTitle: e.title, folderName: FOLDERS.find(f => f.id === fid)?.name || "", was, state: "done" };
    }
    if (a.type === "email") return { ...a, state: "draft" };
    if (a.type === "command") {
      const c = COMMANDS.find(x => x.id === a.id);
      await c.run();
      return { type: "command", id: a.id, title: c.title, state: "done" };
    }
    if (a.type === "answer") return { ...a, state: "done" };
  } catch (e) { return { ...a, state: "failed", err: e.message }; }
  return { ...a, state: "failed", err: "Not something Benchcraft can do yet." };
}

async function voiceAct(act, qid, i) {
  const q = vfind(qid), a = q?.actions[i];
  if (!a) return;
  a.err = "";
  try {
    if (act === "undo") {
      if (a.type === "memo") { if (PLAYING === a.rid) PLAYER.pause(); const e = await api(`/recordings/${a.rid}`, "DELETE"); if (EXP && EXP.id === a.eid) { EXP = e; rerender(); } }
      if (a.type === "new_entry") { await api(`/experiments/${a.eid}`, "DELETE"); if (EXP && EXP.id === a.eid) { EXP = null; await refreshList(); } }
      if (a.type === "note") { const e = await api(`/notes/${a.nid}`, "DELETE"); if (EXP && EXP.id === a.eid) { EXP = e; rerender(); } }
      if (a.type === "todo") await api(`/todos/${a.tid}`, "DELETE");
      if (a.type === "todo_status") await api(`/todos/${a.tid}`, "PUT", { status: a.was });
      if (a.type === "todo_edit") await api(`/todos/${a.tid}`, "PUT", a.was);
      if (a.type === "todo_trash") await api(`/todos/${a.tid}`, "PUT", { trashed: false });
      if (a.type === "entry_question") { const e = await api(`/experiments/${a.eid}/question`, "PUT", { question: a.was }); if (EXP && EXP.id === a.eid) { EXP = e; rerender(); } }
      if (a.type === "entry_folder") { const e = await api(`/experiments/${a.eid}/folder`, "PUT", { folder_id: a.was }); if (EXP && EXP.id === a.eid) { EXP = e; rerender(); } }
      if (a.type === "new_folder" && a.fid) await api(`/folders/${a.fid}`, "DELETE");
      if (a.type === "save") await undoSave(a);
      if (a.type.startsWith("todo")) redrawTodos();
      a.state = "undone";
      reloadLog();
    }
    if (act === "open") { await setPage("notebook"); await openExperiment(a.eid); return; }
    if (act === "run") { await COMMANDS.find(x => x.id === a.id)?.run(); return; }
    if (act === "play") { playMemo({ id: a.rid }); return; }
    if (act === "keep" || act === "keepnew") {
      let target;
      if (act === "keepnew") {
        const e = await api(`/projects/${PROJECT.id}/experiments`, "POST", { title: `Voice memo ${new Date().toLocaleDateString()}`, mode: "notebook" });
        target = { id: e.id, title: e.title };
      } else {
        const id = +$(`.va-pick[data-q="${qid}"][data-i="${i}"]`).value;
        target = { id, title: (LOG.find(e => e.id === id) || {}).title || "" };
      }
      await keepMemo(q, a, target, a.clip, a.secs);
    }
    if (act === "edit") return editEmail(q, a);
    if (act === "send") return sendEmail(q, a);
  } catch (e) { a.err = e.message; }
  vpaint();
}

function editEmail(q, a) {
  $("#modal-body").innerHTML = `<h2>Email</h2>
    <label class="small muted" for="em-to">To</label><input id="em-to" value="${esc(a.to)}">
    <label class="small muted" for="em-sub">Subject</label><input id="em-sub" value="${esc(a.subject)}">
    <label class="small muted" for="em-body">Message</label><textarea id="em-body" rows="10">${esc(a.body)}</textarea>
    <div class="err" id="em-err"></div>
    <div class="row dlg-acts"><button class="ghost" data-close>Cancel</button><button class="ghost" id="em-save">Save</button><button id="em-send">Send</button></div>`;
  modal.showAsDialog();
  const take = () => { a.to = $("#em-to").value.trim(); a.subject = $("#em-sub").value.trim(); a.body = $("#em-body").value; saveVlog(); };
  $("#em-save").onclick = () => { take(); modal.close(); renderVoicePage(); };
  $("#em-send").onclick = async () => { take(); modal.close(); await sendEmail(q, a); };
  (a.to && looksLikeAddress(a.to) ? $("#em-body") : $("#em-to")).focus();
}

async function sendEmail(q, a) {
  if (!looksLikeAddress(a.to)) { a.err = "Add the email address, then Send."; vpaint(); return editEmail(q, a); }
  a.state = "sending"; a.err = ""; vpaint();
  try { await platform.google.send(a.to, a.subject, a.body); a.state = "sent"; }
  catch (e) {
    a.state = "draft";
    a.err = e.code === "not_configured" || e.code === "not_signed_in" || e.code === "offline"
      ? (e.detail || "Sign in with Google in Settings, Connections, then Send.")
      : (e.detail || e.message || "The email was not sent.");
  }
  vpaint();
}

async function transcribeMemo(rec) {
  if (!rec || TRANSCRIBING.has(rec.id)) return;
  TRANSCRIBING.add(rec.id);
  rerender();
  let fresh = null;
  try { fresh = await api(`/recordings/${rec.id}/transcribe`, "POST"); }
  catch (e) { MIC_ERR = e.message; }
  TRANSCRIBING.delete(rec.id);
  if (fresh && EXP && EXP.id === fresh.id) EXP = fresh;
  rerender();
}

function playMemo(rec) {
  if (!rec) return;
  if (!PLAYER) {
    PLAYER = new Audio();
    PLAYER.onended = PLAYER.onpause = () => { PLAYING = null; rerender(); renderVoicePage(); };
  }
  if (PLAYING === rec.id) { PLAYER.pause(); return; }
  PLAYER.src = B.recordingUrl(rec);
  PLAYER.play().then(() => { PLAYING = rec.id; rerender(); renderVoicePage(); })
    .catch(() => { MIC_ERR = "This memo could not be played."; renderVoicePage(); });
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
        <div class="tiny muted">${esc(ZSTATUS.detail || "No Zotero library found.")}</div>
      </div></div>`;
    wireUpload();
    return;
  }
  const linked = new Set((EXP && EXP.papers || []).map(p => p.zotero_key));
  $("#rail").innerHTML = `<div class="ref-body">
    <h3>From your library</h3>
    <div class="rail-form">
      <select id="z-coll">
        <option value="">All ${ZSTATUS.items} items</option>
        ${ZCOLLS.map(c => `<option value="${esc(c.key)}" ${ZFILTER.coll === c.key ? "selected" : ""}>
          ${esc(c.name)} (${c.n})</option>`).join("")}
      </select>
      <label><input type="checkbox" id="z-eng" ${ZFILTER.engaged ? "checked" : ""}>
        only what I've tagged or annotated</label>
    </div>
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
      <div class="rail-form">
        <textarea id="lit-q" rows="2" placeholder="search terms">${esc(LIT.query)}</textarea>
        <label><input type="checkbox" id="lit-pp" ${LIT.preprints ? "checked" : ""}>
          include preprints</label>
        <label><input type="checkbox" id="lit-rev" ${LIT.reviews ? "checked" : ""}>
          reviews only</label>
        <div class="row">
          <button class="ghost" id="lit-suggest" style="flex:1">Suggest from record</button>
          <button id="lit-go">Search</button>
        </div>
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
          : LIT.ran ? `<div class="small muted">Nothing found.</div>` : ""}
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
      </div>
      <button class="ghost sm" id="p-redigest">Regenerate</button>`
    : !AI ? `<div class="small muted">Agentic assistance is off.</div>`
    : `<div class="gate">
        <button class="ai" id="p-digest">Digest this paper</button>
        ${it.has_pdf ? "" : `<div class="tiny" style="margin-top:10px">No PDF stored; abstract only.</div>`}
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
  const oc = $("#opt-conf");
  if (oc) oc.onchange = (e) => { setPref("confidence", e.target.checked); render(); };

  const conf = $("#f-confidence");
  if (conf) conf.oninput = () => $("#conflabel").textContent = conf.value;
  const rconf = $("#r-confidence");
  if (rconf) rconf.oninput = () => $("#r-conflabel").textContent = rconf.value;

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

  wireMemos();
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
    try {
      lock.disabled = true;
      const val = (id) => { const el = $(id); return el ? el.value.trim() : ""; };
      const out = await api(`/experiments/${EXP.id}/commitments`, "POST", {
        aim: val("#f-aim"),
        expected: val("#f-expected"),
        observed: val("#f-observed"),
        interpretation: val("#f-interpretation"),
        confidence: $("#f-confidence") ? +$("#f-confidence").value : null,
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
      showEntryTab("claims");
    } catch (e) { const err = $("#cl-add-err"); if (err) err.textContent = e.message; }
  });
  const addq = $("#btn-addq");
  if (addq) addq.onclick = async () => {
    const q = await askText("What question is this entry asking?");
    if (q) { EXP = await api(`/experiments/${EXP.id}/question`, "PUT", { question: q }); render(); }
  };

  const share = $("#btn-share");
  if (share) share.onclick = async () => {
    share.disabled = true; share.textContent = "Sharing…";
    try {
      const out = await api(`/experiments/${EXP.id}/share`, "POST");
      $("#share-msg").innerHTML = out.url ? `<a href="${esc(out.url)}" target="_blank" rel="noopener">Open the Google Doc</a>` : "Saved to your Drive.";
      EXP = await api(`/experiments/${EXP.id}`);
    } catch (e) { $("#share-msg").textContent = e.message; }
    share.disabled = false; share.textContent = "Share to Drive";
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
        confidence_after: $("#r-confidence") ? +$("#r-confidence").value : null,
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
      <button class="ghost" data-x="${i}" aria-label="Remove">&times;</button>
    </div>`;
  }).join("");

  $("#main").innerHTML = `<div class="newexp">
    <h2>${parentId ? "Next experiment" : "New experiment"}</h2>
    <label for="n-tpl">Start from</label>
    <select id="n-tpl"></select>
    <div class="tiny" id="n-tpl-caution" style="color:var(--amber);margin-top:3px" hidden></div>
    <label>Title</label><input id="n-title">
    <label>What question is this asking?</label>
    <textarea id="n-question" rows="2"></textarea>
    ${FOLDERS.length ? `<label>Folder</label>
      <select id="n-folder"><option value="">Unfiled</option>
        ${FOLDERS.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}
      </select>` : ""}
    <label>Experimental context</label>
    <datalist id="ctx-keys">
      ${SUGG.context_keys.map(k => `<option value="${esc(k)}"></option>`).join("")}
    </datalist>
    <div id="ctx">${rows()}</div>
    <button class="ghost sm" id="ctx-add">+ variable</button>
    <div class="form-acts"><button id="n-save">Create</button></div>
    <div class="err" id="n-err"></div>
  </div>`;

  const drawTemplates = () => {
    const sel = $("#n-tpl");
    sel.innerHTML = TEMPLATES.map(t => `<option value="${t.id}" ${t.id === (CTX_TPL || "blank") ? "selected" : ""}>${esc(t.name)}</option>`).join("");
    const cur = TEMPLATES.find(x => x.id === (CTX_TPL || "blank"));
    $("#n-tpl-caution").textContent = cur?.caution || "";
    $("#n-tpl-caution").hidden = !cur?.caution;
    sel.onchange = () => {
      CTX_TPL = sel.value;
      const t = TEMPLATES.find(x => x.id === CTX_TPL);
      CTX = Object.entries(t.context);
      if (!CTX.length) CTX = [["", ""]];
      $("#ctx").innerHTML = rows();
      drawTemplates();
      bind();
    };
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

// New entry works from any page: it leaves a tool page or Today for the notebook first.
$("#btn-new").onclick = async () => {
  const tool = document.querySelector(".workspace > dialog.tool-page");
  if (tool?.open) tool.close();
  if (PAGE !== "notebook") await setPage("notebook");
  renderNewExperiment();
};

$("#btn-pen").onclick = () => {
  if (!EXP) return;
  PEN.open = !PEN.open;
  if (PEN.open) ETAB = "notes";
  $("#btn-pen").classList.toggle("on", PEN.open);
  render();
  if (PEN.open) scrollMainTo($("#pad"));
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
    const move = n.confidence_after != null && n.confidence_after !== n.confidence
      ? ` <span class="chip mini">${n.confidence} to ${n.confidence_after}</span>` : "";
    return `<div style="margin-left:${depth * 20}px;padding:7px 0;${depth ? "border-left:1px solid var(--rule);padding-left:13px" : ""}">
      <strong>${esc(n.title)}</strong>${n.confidence != null
        ? ` <span class="conf muted small">confidence ${n.confidence}</span>` : ""}${move}
      ${n.stance ? ` <span class="chip mini">${esc(n.stance)}</span>` : ""}
      ${!n.challenged ? ` <span class="chip mini">unchallenged</span>` : ""}
    </div>${draw(n.id, depth + 1)}`;
  }).join("");

  const stances = Object.entries(cal.stance_counts || {});
  const pending = g.awaiting_verdict || [];
  $("#modal-body").innerHTML = `<h2>Decision graph</h2>
    ${draw(0, 0) || "<div class='small muted'>No experiments yet.</div>"}
    <h3 style="margin-top:22px">Calibration</h3>
    ${cal.resolved_n
      ? `<div class="small">${cal.resolved_n} resolved call${cal.resolved_n > 1 ? "s" : ""}.
         Brier score <strong>${cal.brier_score}</strong></div>
         ${Object.entries(cal.buckets).map(([k, b]) =>
           `<div class="small">Said ${k}: right ${b.mean_actual}% of the time
            <span class="muted">(n=${b.n}, gap ${b.gap > 0 ? "+" : ""}${b.gap})</span></div>`).join("")}`
      : `<div class="small muted">Nothing resolved yet.</div>`}
    ${stances.length ? `<h3 style="margin-top:18px">After being challenged</h3>
      <div class="small">${stances.map(([s, n]) => `${s}: ${n}`).join(", ")}</div>` : ""}
    ${pending.length ? `<h3 style="margin-top:22px">Awaiting a verdict</h3>
      ${pending.map(x => `<div class="small" style="padding:4px 0">
        <button class="link" data-goto="${x.commitment_id}">${esc(x.title)}</button>
        <span class="muted">stated ${x.confidence}</span>
      </div>`).join("")}` : ""}`;
  $("#modal-body").querySelectorAll("[data-goto]").forEach(el => el.onclick = async () => {
    const node = g.nodes.find(n => n.commitment_id === +el.dataset.goto);
    modal.close();
    if (node) await openExperiment(node.id);
  });
  modal.showModal();
};

let REAGENTS = [];
let CONTACTS = [], QUESTIONS = [];

function pctLeft(r) {
  if (!r.amount_total || r.amount_left == null) return null;
  return Math.max(0, Math.min(100, Math.round(100 * r.amount_left / r.amount_total)));
}

async function openBench() {
  REAGENTS = await api(`/projects/${PROJECT.id}/reagents`);
  const restock = await api(`/projects/${PROJECT.id}/restock`);
  modal.classList.add("wide");
  $("#modal-body").innerHTML = `
    <h2>The bench</h2>

    ${restock.length ? `<div class="card" style="background:var(--amber-soft);border-color:var(--amber-line)">
      <h3 style="color:var(--amber)">Tell the lab manager</h3>
      ${restock.map(r => `<div class="small" style="margin-bottom:5px">
        <strong>${esc(r.name)}</strong>
        ${r.status === "out" ? "is out" : `is down to ${r.amount_left}${esc(r.unit)}`}
        ${r.percent_left != null ? `<span class="muted">(${r.percent_left}%)</span>` : ""}
        ${r.supplier ? `<span class="muted">, ${esc(r.supplier)} ${esc(r.catalogue)}</span>` : ""}
      </div>`).join("")}
      <button class="ghost sm" id="copy-restock" style="margin-top:8px">Copy as a list</button>
      <span class="tiny muted" id="copied" style="margin-left:8px"></span>
    </div>` : ""}

    <div class="shelf">
      ${REAGENTS.map(r => {
        const p = pctLeft(r);
        return `<div class="vial ${r.status}" data-reagent="${r.id}">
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
      <div class="vial" id="add-reagent" style="border-style:dashed;justify-content:center;
        align-items:center;color:var(--ink-3)">+ Add something</div>
    </div>`;
  modal.showModal();

  const copy = $("#copy-restock");
  if (copy) copy.onclick = async () => {
    const text = restock.map(r =>
      `${r.name}${r.lot ? ` (lot ${r.lot})` : ""}: ${r.status === "out" ? "out" : `${r.amount_left}${r.unit} left`}`
      + `${r.supplier ? `, ${r.supplier} ${r.catalogue}` : ""}`).join("\n");
    try { await navigator.clipboard.writeText(text); $("#copied").textContent = "copied"; }
    catch { $("#copied").textContent = "copy did not work here"; }
  };
  $("#modal-body").querySelectorAll("[data-reagent]").forEach(el =>
    el.onclick = () => openReagent(+el.dataset.reagent));
  $("#add-reagent").onclick = () => reagentForm(null);
}

async function openReagent(id) {
  const r = await api(`/reagents/${id}`);
  const p = pctLeft(r);
  modal.classList.add("wide");
  $("#modal-body").innerHTML = `
    <button class="link" id="back-bench">back to the bench</button>
    <h2 style="margin-top:8px">${esc(r.name)}</h2>
    <div class="small muted">${esc(r.kind)}${r.status !== "ok"
      ? ` <span class="pill ${r.status === "out" ? "" : "on"}">${r.status}</span>` : ""}</div>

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
    <div class="rg-line rg-comp">
      <input id="comp-name" placeholder="component">
      <input id="comp-conc" placeholder="final conc.">
      <select id="comp-src">
        <option value="">made from</option>
        ${REAGENTS.filter(x => x.id !== r.id).map(x =>
          `<option value="${x.id}">${esc(x.name)}</option>`).join("")}
      </select>
      <button class="ghost" id="comp-add">Add</button>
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

    <div class="rg-line rg-use">
      <input id="use-amt" type="number" step="any" placeholder="amount">
      <input id="use-note" placeholder="what for">
      <button class="ghost" id="use-add">Log use${EXP ? " here" : ""}</button>
    </div>

    <div class="row" style="margin-top:22px">
      <button class="ghost sm" id="edit-reagent">Edit details</button>
      <button class="ghost sm" id="archive-reagent">Archive</button>
    </div>
    <div class="err" id="r-err"></div>`;

  $("#back-bench").onclick = openBench;
  $("#comp-add").onclick = async () => {
    const name = $("#comp-name").value.trim();
    if (!name) return;
    await api(`/reagents/${id}/components`, "POST", {
      name, final_conc: $("#comp-conc").value.trim(),
      source_reagent_id: $("#comp-src").value ? +$("#comp-src").value : null,
    });
    openReagent(id);
  };
  $("#modal-body").querySelectorAll("[data-delcomp]").forEach(el => el.onclick = async () => {
    await api(`/components/${el.dataset.delcomp}`, "DELETE"); openReagent(id);
  });
  $("#use-add").onclick = async () => {
    const amt = $("#use-amt").value;
    await api(`/reagents/${id}/use`, "POST", {
      experiment_id: EXP ? EXP.id : null,
      amount: amt ? +amt : null, note: $("#use-note").value.trim(),
    });
    if (EXP) EXP = await api(`/experiments/${EXP.id}`);
    render();
    openReagent(id);
  };
  $("#modal-body").querySelectorAll("[data-deluse]").forEach(el => el.onclick = async () => {
    await api(`/uses/${el.dataset.deluse}`, "DELETE");
    if (EXP) { EXP = await api(`/experiments/${EXP.id}`); render(); }
    openReagent(id);
  });
  $("#edit-reagent").onclick = () => reagentForm(r);
  $("#archive-reagent").onclick = async () => {
    await api(`/reagents/${id}`, "DELETE"); openBench();
  };
}

function reagentForm(r) {
  const v = (k, d = "") => esc(r && r[k] != null ? r[k] : d);
  $("#modal-body").innerHTML = `
    <button class="link" id="back-bench2">back to the bench</button>
    <h2 style="margin-top:8px">${r ? "Edit" : "Add"}</h2>
    <label>Name</label><input id="f-name" value="${v("name")}">
    <div class="ctx-row rg-2">
      <div><label>Supplier</label><input id="f-supplier" value="${v("supplier")}"></div>
      <div><label>Catalogue</label><input id="f-cat" value="${v("catalogue")}"></div>
    </div>
    <div class="ctx-row rg-2">
      <div><label>Lot</label><input id="f-lot" value="${v("lot")}"></div>
      <div><label>Concentration</label><input id="f-conc" value="${v("concentration")}"></div>
    </div>
    <div class="ctx-row rg-4">
      <div><label>Total</label><input id="f-total" type="number" step="any" value="${v("amount_total")}"></div>
      <div><label>Left</label><input id="f-left" type="number" step="any" value="${v("amount_left")}"></div>
      <div><label>Unit</label><input id="f-unit" value="${v("unit")}"></div>
      <div><label>Warn at</label><input id="f-low" type="number" step="any" value="${v("low_at")}"></div>
    </div>
    <label>Where you left it</label>
    <input id="f-loc" value="${v("location")}">
    <div class="ctx-row rg-2">
      <div><label>Opened</label><input id="f-opened" type="date" value="${v("opened_at")}"></div>
      <div><label>Expires</label><input id="f-exp" type="date" value="${v("expires_at")}"></div>
    </div>
    <label>Notes</label><textarea id="f-notes" rows="2">${v("notes")}</textarea>
    <div class="form-acts"><button id="f-save">Save</button></div>
    <div class="err" id="f-err"></div>`;
  $("#back-bench2").onclick = openBench;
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
      openBench();
    } catch (e) { $("#f-err").textContent = e.message; }
  };
}

$("#btn-bench").onclick = openBench;
$("#btn-freezer").onclick = () => { modal.classList.add("wide"); openFreezer(PROJECT.id, TODO_ON ? null : EXP, async () => { if (EXP && !TODO_ON) { EXP = await api(`/experiments/${EXP.id}`); } }); };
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
  seeding: { label: "Cell seeding", fields: [
    ["density", "cells per unit", "number", 50000],
    ["area_or_volume", "amount", "number", 6], ["unit", "unit name", "text", "cm2"]] },
  rcf: { label: "rpm to x g", fields: [
    ["rpm", "rpm", "number", 3000], ["radius_mm", "rotor radius (mm)", "number", 95]] },
  rpm: { label: "x g to rpm", fields: [
    ["rcf", "x g", "number", 300], ["radius_mm", "rotor radius (mm)", "number", 95]] },
};
const MOLAR_UNITS = ["M", "mM", "uM", "nM", "pM"];
const VOL_UNITS = ["L", "mL", "uL", "nL"];

function openCalc() {
  modal.classList.remove("wide");
  drawCalc();
  modal.showModal();
}

function drawCalc() {
  const form = CALC_FORMS[CALC.kind];
  const field = ([key, label, type, dflt]) => {
    if (type === "molar" || type === "volume") {
      const opts = type === "molar" ? MOLAR_UNITS : VOL_UNITS;
      return `<div><label>${esc(label || "unit")}</label>
        <select data-arg="${key}">${opts.map(u =>
          `<option ${u === dflt ? "selected" : ""}>${u}</option>`).join("")}</select></div>`;
    }
    return `<div><label>${esc(label)}</label>
      <input data-arg="${key}" type="${type}" step="any" value="${esc(dflt)}"></div>`;
  };

  $("#modal-body").innerHTML = `
    <h2>Calculator</h2>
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
      ${EXP ? `<button class="ghost sm" id="calc-save" style="margin-top:12px">
        Save into this entry</button>
        <span class="tiny muted" id="calc-saved" style="margin-left:8px"></span>` : ""}
    </div>` : ""}`;

  $("#modal-body").querySelectorAll("[data-kind]").forEach(el => el.onclick = () => {
    CALC.kind = el.dataset.kind; CALC.result = null; drawCalc();
  });
  $("#calc-go").onclick = async () => {
    const args = {};
    $("#modal-body").querySelectorAll("[data-arg]").forEach(el => {
      args[el.dataset.arg] = el.type === "number" ? +el.value : el.value;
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
  document.querySelectorAll(".wrap .pane, .workspace > .pane.right").forEach(p =>
    p.classList.toggle("showing", !NARROW.matches || p.classList.contains(which)));
  document.querySelectorAll("#panebar .tab").forEach(t =>
    t.classList.toggle("on", t.dataset.pane === which));
}
document.querySelectorAll("#panebar .tab").forEach(t =>
  t.onclick = () => showPane(t.dataset.pane));
NARROW.addEventListener("change", () => showPane(NARROW.matches ? "center" : "left"));
if (NARROW.matches) showPane("center");

// Everything that happened to this entry, oldest first, including what was removed.
async function openHistory() {
  modal.classList.remove("wide");
  const rows = await api(`/experiments/${EXP.id}/history`);
  $("#modal-body").innerHTML = `<h2>History</h2><p class="small muted">${esc(EXP.title)}</p>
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
      if (r.tool === "bench") return openBench();
      if (r.tool === "freezer") return $("#btn-freezer").click();
      if (r.tool === "todo") return setPage("todo");
      if (r.tool === "glossary") { TAB = "ref"; renderRail(); }
    });
  }
}

// The week, compiled straight from the record, for supervision or your own Friday look back.
const WK_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WK_DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const wkDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const wkYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// "Mon 1 – Sun 7 Dec", "Mon 30 Nov – Sun 6 Dec", with the year only when it is not this one.
function weekRange(from, to) {
  const a = wkDate(from), b = wkDate(to), yr = b.getFullYear() !== new Date().getFullYear() ? ` ${b.getFullYear()}` : "";
  const left = `${WK_DAY[a.getDay()]} ${a.getDate()}${a.getMonth() !== b.getMonth() ? ` ${WK_MON[a.getMonth()]}` : ""}${a.getFullYear() !== b.getFullYear() ? ` ${a.getFullYear()}` : ""}`;
  return `${left} – ${WK_DAY[b.getDay()]} ${b.getDate()} ${WK_MON[b.getMonth()]}${yr}`;
}
const WK_VERDICT = { held: "mk", partly: "part", overturned: "bad" };
async function openWeek(end) {
  modal.classList.add("wide");
  const w = await api(`/projects/${PROJECT.id}/week${end ? `?end=${end}` : ""}`);
  const text = weekText(w);
  const go = (kind, id, label) => `<button class="link" data-wgo="${kind}" data-wid="${id ?? ""}">${esc(label || "untitled")}</button>`;
  const sections = [
    ["Entries", w.entries.map(e => `${go("exp", e.experiment_id, e.title)} <span class="muted">${esc([...new Set(e.did)].join(", "))}</span>`)],
    ["Readings", w.readings.map(r => `${go("exp", r.experiment_id, r.title)}: ${esc(r.interpretation)}`)],
    ["Results", w.outcomes.map(o => `${go("exp", o.experiment_id, o.title)} <span class="pill ${WK_VERDICT[o.verdict] || ""}">${esc(o.verdict)}</span>`)],
    ["Advice", w.advice.map(a => `${go("exp", a.experiment_id, a.title)}: ${esc(a.said)} <span class="muted">${esc([a.source === "model" ? "" : a.source_name || a.source, a.stance].filter(Boolean).join(", "))}</span>${a.source === "model" ? ` <span class="pill on">AI</span>` : ""}`)],
    ["Used", w.reagents.map(r => `${go("bench", "", r.name)}${r.amount ? `, ${+r.amount.toFixed(3)} ${esc(r.unit)}` : ""}`).concat(w.cells.map(c => `${go("freezer", "", c.line)} ${esc(c.type)}${c.passage ? ` P${esc(c.passage)}` : ""}`))],
    ["Done", w.done.map(d => go("todo", "", d))],
    ["Next", w.next.map(n => `${go("exp", n.experiment_id, n.title)}: ${esc(n.step)}`)],
  ];
  const full = new Set(["Next"]);
  const empty = sections.filter(([, xs]) => !xs.length).map(([t]) => t.toLowerCase());
  $("#modal-body").innerHTML = `<div class="wk-head"><h2>Week</h2><span class="wk-range">${esc(weekRange(w.from, w.to))}</span>
      <button class="icon" id="wk-prev" aria-label="Previous week" title="Previous week"><i data-lucide="chevron-left"></i></button><button class="icon" id="wk-next" aria-label="Next week" title="Next week"><i data-lucide="chevron-right"></i></button>
      <button class="ghost sm" id="wk-copy">Copy</button><button class="ghost sm" id="wk-drive">Save to Drive</button></div>
    <div class="week">
      <section class="full" id="wk-cal" hidden><h3>Calendar</h3><div class="wk-cal"></div></section>
      ${sections.filter(([, xs]) => xs.length).map(([t, xs]) => `<section${full.has(t) ? ` class="full"` : ""}><h3>${t}</h3><ul class="wk">${xs.map(x => `<li>${x}</li>`).join("")}</ul></section>`).join("")}
    </div>
    <p class="tiny muted wk-foot">${empty.length ? `Nothing this week: ${esc(empty.join(", "))}.` : ""} <span id="wk-msg"></span></p>`;
  window.BenchShell?.paintIcons($("#modal-body"));
  if (!modal.open) modal.showModal();
  const shift = (n) => { const d = wkDate(w.from); d.setDate(d.getDate() + n); return wkYmd(d); };
  $("#wk-prev").onclick = () => openWeek(shift(-7));
  $("#wk-next").onclick = () => openWeek(shift(7));
  $("#modal-body").querySelectorAll("[data-wgo]").forEach(b => b.onclick = async () => {
    const kind = b.dataset.wgo;
    modal.close();
    if (kind === "exp") { await setPage("notebook"); return openExperiment(+b.dataset.wid); }
    if (kind === "todo") return setPage("todo");
    if (kind === "bench") return openBench();
    if (kind === "freezer") return $("#btn-freezer").click();
  });
  $("#wk-copy").onclick = async () => { try { await navigator.clipboard.writeText(text); $("#wk-msg").textContent = "Copied"; } catch { $("#wk-msg").textContent = "Copy did not work here"; } };
  $("#wk-drive").onclick = async () => {
    $("#wk-msg").textContent = "Saving…";
    try { const out = await api(`/projects/${PROJECT.id}/brief/to_drive`, "POST", { markdown: text }); $("#wk-msg").innerHTML = out.url ? `<a href="${esc(out.url)}" target="_blank" rel="noopener">Open in Google Docs</a>` : "Saved"; }
    catch (e) { $("#wk-msg").textContent = e.message; }
  };
  // The calendar comes last and quietly: if no calendar is connected the box stays hidden.
  const days = Array.from({ length: 7 }, (_, i) => shift(i));
  const got = await Promise.all(days.map(d => api(`/calendar/day?date=${d}`).then(r => r.events || [], () => null)));
  const box = $("#wk-cal");
  if (!box || !box.isConnected || got.every(x => x === null) || !got.some(x => x && x.length)) return;
  const time = (e) => e.allDay ? "All day" : new Date(e.start).toTimeString().slice(0, 5);
  box.querySelector(".wk-cal").innerHTML = days.map((d, i) => { const dd = wkDate(d); return `<div class="wk-day"><b>${WK_DAY[dd.getDay()]} ${dd.getDate()}</b>${(got[i] || []).map(e => e.link ? `<a href="${esc(e.link)}" target="_blank" rel="noopener">${esc(time(e))} ${esc(e.title)}</a>` : `<span>${esc(time(e))} ${esc(e.title)}</span>`).join("")}</div>`; }).join("");
  box.hidden = false;
}
function weekText(w) {
  const L = [`# Week, ${weekRange(w.from, w.to)}`, ""];
  const part = (t, xs) => { if (xs.length) L.push(`## ${t}`, "", ...xs.map(x => `- ${x}`), ""); };
  part("Entries", w.entries.map(e => `${e.title} (${[...new Set(e.did)].join(", ")})`));
  part("Readings", w.readings.map(r => `${r.title}: ${r.interpretation}`));
  part("Results", w.outcomes.map(o => `${o.title}: ${o.verdict}`));
  part("Advice", w.advice.map(a => `${a.title}: ${a.said} (${[a.source === "model" ? "AI" : a.source_name || a.source, a.stance].filter(Boolean).join(", ")})`));
  part("Used", w.reagents.map(r => `${r.name}${r.amount ? `, ${+r.amount.toFixed(3)} ${r.unit}` : ""}`).concat(w.cells.map(c => `${c.line} ${c.type}${c.passage ? ` P${c.passage}` : ""}`)));
  part("Done", w.done);
  part("Next", w.next.map(n => `${n.title}: ${n.step}`));
  return L.join("\n");
}

// A short first-run setup: who you are, what you want to get better at, and how much help you want.
const GOALS = [
  ["confounders", "Spotting confounders"],
  ["calibration", "Knowing how sure to be"],
  ["record", "A record others can follow"],
  ["weighing", "Weighing advice"],
  ["writing", "Writing and slides"],
  ["standing", "Answering for claims"],
];
// First run: one big centred question at a time. Enter or Continue moves on; Back goes back.
function welcome(settings) {
  const pr = settings.profile || {};
  const st = { role: pr.role || "", lab: pr.lab || "", what: pr.what || "", goals: new Set(pr.goals || []), ai: AI };
  const steps = [
    { q: "What’s your role?", pick: "role", cols: 3,
      opts: [["PhD student", "PhD student"], ["Postdoc", "Postdoc"], ["Research technician", "Technician"], ["PI", "PI"], ["Undergraduate", "Undergraduate"], ["Other", "Other"]] },
    { q: "Where’s your bench?", pick: "lab", cols: 3, opts: [["wet lab", "Wet lab"], ["dry lab", "Dry lab"], ["both", "Both"]] },
    { q: "What are you working on?", text: true },
    { q: "What do you want to get better at?", many: true, cols: 2, opts: GOALS },
    { q: "Turn on AI help?", pick: "ai", cols: 2, opts: [[true, "Yes"], [false, "Not now"]] },
  ];
  let step = 0;
  let dlg = document.getElementById("ob");
  if (!dlg) {
    dlg = document.createElement("dialog");
    dlg.id = "ob"; dlg.setAttribute("aria-labelledby", "ob-q");
    document.body.appendChild(dlg);
    dlg.addEventListener("cancel", (e) => e.preventDefault());
  }
  const last = () => step === steps.length - 1;
  const chosen = (s, v) => s.many ? st.goals.has(v) : st[s.pick] === v;
  const ready = () => { const s = steps[step]; return !s.pick || st[s.pick] !== ""; };

  const paint = () => {
    const s = steps[step];
    const role = s.many ? "checkbox" : "radio";
    const body = s.text
      ? `<div class="ob-field"><input class="ob-text" id="ob-what" value="${esc(st.what)}" placeholder="CRISPR screen in primary T cells" autocomplete="off" spellcheck="false" aria-labelledby="ob-q"></div>`
      : `<div class="ob-opts" style="--cols:${s.cols}" role="${s.many ? "group" : "radiogroup"}" aria-labelledby="ob-q">${s.opts.map(([v, l], i) =>
          `<button type="button" class="ob-opt${chosen(s, v) ? " on" : ""}" role="${role}" aria-checked="${chosen(s, v)}" data-i="${i}">${esc(l)}</button>`).join("")}</div>`;
    dlg.innerHTML = `<div class="ob" tabindex="-1">
      <div class="ob-dots" aria-hidden="true">${steps.map((_, i) => `<i class="${i === step ? "on" : i < step ? "done" : ""}"></i>`).join("")}</div>
      <div class="ob-step">
        <h1 class="ob-q" id="ob-q">${s.q}</h1>
        ${body}
      </div>
      <div class="ob-nav">
        ${step ? `<button type="button" class="ghost" id="ob-back">Back</button>` : ""}
        <button type="button" id="ob-next" ${ready() ? "" : "disabled"}>${last() ? "Start" : "Continue"} <kbd>↵</kbd></button>
      </div>
      <div class="ob-foot">${last() ? `<button type="button" class="link" id="ob-example">Start with an example project</button>` : ""}</div>
      <div class="err" id="ob-err" role="alert"></div>
    </div>`;
    dlg.querySelectorAll(".ob-opt").forEach(b => b.onclick = () => {
      const v = s.opts[+b.dataset.i][0];
      if (s.many) { st.goals.has(v) ? st.goals.delete(v) : st.goals.add(v); }
      else st[s.pick] = v;
      dlg.querySelectorAll(".ob-opt").forEach(o => { const on = chosen(s, s.opts[+o.dataset.i][0]); o.classList.toggle("on", on); o.setAttribute("aria-checked", on); });
      $("#ob-next").disabled = !ready();
    });
    const what = $("#ob-what");
    if (what) what.oninput = () => { st.what = what.value; };
    if (step) $("#ob-back").onclick = () => go(-1);
    $("#ob-next").onclick = () => next();
    const ex = $("#ob-example");
    if (ex) ex.onclick = () => finish(true);
    (what || dlg.querySelector(".ob")).focus();
  };
  const go = (d) => { step = Math.max(0, Math.min(steps.length - 1, step + d)); paint(); };
  const next = () => { if (!ready()) return; if (last()) finish(false); else go(1); };

  dlg.onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t.id === "ob-back" || t.id === "ob-example") return;
    e.preventDefault();
    const s = steps[step];
    // Enter on an unpicked single choice picks it, then moves on.
    if (t.classList.contains("ob-opt") && s.pick && !chosen(s, s.opts[+t.dataset.i][0])) t.click();
    next();
  };

  let busy = false;
  async function finish(example) {
    if (busy) return;
    busy = true;
    dlg.querySelectorAll("button").forEach(b => b.disabled = true);
    try {
      const profile = { ...pr, role: st.role, lab: st.lab, what: st.what.trim(), goals: GOALS.map(g => g[0]).filter(k => st.goals.has(k)) };
      AI = st.ai === true;
      await api("/settings", "PUT", { profile, onboarded: true, ai: AI });
      paintAi();
      checkAiReady();
      if (example) {
        await B.loadExample();
        const projects = await api("/projects");
        PROJECT = projects.find(p => p.example) || projects[0];
        EXP = null;
        dlg.close(); await refreshList();
      } else {
        dlg.close(); if (EXP) render();
      }
    } catch (e) {
      busy = false;
      dlg.querySelectorAll("button").forEach(b => b.disabled = false);
      $("#ob-next").disabled = !ready();
      $("#ob-err").textContent = e.message;
    }
  }

  paint();
  if (!dlg.open) dlg.showModal();
}

// Agentic assistance is opt-in; when it is on, nothing waits for a locked view. It is on only while
// the source chosen under Settings, AI is linked and ready (a plan signed in, a key saved).
let AI_READY = null;
function paintAi() {
  const b = $("#btn-ai");
  b.disabled = !platform.modelLinked() || AI_READY === false;
  b.classList.toggle("ai-on", AI);
  b.setAttribute("aria-pressed", String(AI));
  b.title = AI ? "Agentic assistance is on" : "Agentic assistance is off";
  $("#btn-brief").hidden = !AI;
}
async function checkAiReady() {
  AI_READY = platform.modelLinked() && !!(await platform.aiStatus()).ready;
  const want = AI_READY && !!(await api("/settings")).ai;
  if (want !== AI) {
    AI = want;
    if (EXP) render();
    renderRail();
  }
  paintAi();
}
$("#btn-ai").onclick = async () => {
  if (!platform.modelLinked() || AI_READY === false) return;
  AI = !!(await api("/settings", "PUT", { ai: !AI })).ai;
  paintAi();
  if (EXP) render();
  renderRail();
};

document.addEventListener("click", (e) => {
  const c = e.target.closest("[data-close]");
  if (c) c.closest("dialog").close();
});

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

// Today and To-do take the whole width; the notebook comes back as it was left.
let TODO_ON = false, PAGE = "notebook";
async function setPage(page) {
  PAGE = page;
  TODO_ON = page !== "notebook";
  $("#todoview").hidden = !TODO_ON;
  $(".wrap").hidden = TODO_ON;
  $("#panebar").classList.toggle("off", TODO_ON);
  $("#stages").hidden = TODO_ON;
  $("#crumb-page").textContent = { notebook: "Notebook", today: "Today", todo: "To-do", voice: "Capture" }[page];
  $("#now-title").hidden = TODO_ON;
  document.body.dataset.page = page;
  for (const [id, p] of [["#pg-notebook", "notebook"], ["#pg-today", "today"], ["#btn-todo", "todo"], ["#pg-voice", "voice"]]) {
    $(id).classList.toggle("on", p === page);
    $(id).toggleAttribute("aria-current", p === page);
  }
  $("#btn-pen").hidden = TODO_ON;
  const toEntry = async (id) => { await setPage("notebook"); await openExperiment(id); };
  if (page === "todo") await showTodos($("#todoview"), PROJECT.id, toEntry);
  if (page === "voice") { renderVoicePage(); refreshVocabulary(); }
  if (page === "today") await showToday($("#todoview"), PROJECT.id, toEntry, (tool) => {
    if (tool === "todo") return setPage("todo");
    if (tool === "bench") return $("#btn-bench").click();
    if (tool === "freezer") return $("#btn-freezer").click();
    if (tool.startsWith("claims")) return openClaims(PROJECT.id, { ai: AI, ask: askText, openEntry: toEntry, tab: tool === "claims-questions" ? "questions" : "claims" });
    return openLab(PROJECT.id, null, tool === "lab-bookings" ? "bookings" : undefined);
  });
}
$("#btn-todo").onclick = () => setPage("todo");
$("#pg-notebook").onclick = () => setPage("notebook");
$("#pg-today").onclick = () => setPage("today");
$("#pg-voice").onclick = () => setPage("voice");
$("#btn-lab").onclick = () => openLab(PROJECT.id, TODO_ON ? null : EXP);
$("#btn-claims").onclick = () => openClaims(PROJECT.id, { ai: AI, ask: askText, openEntry: async (id) => { await setPage("notebook"); await openExperiment(id); } });
$("#btn-week").onclick = () => openWeek();

// Settings: what Benchcraft connects to, which AI answers, and how the app looks.
let SET_TAB = "connections", KEY_EDIT = "";
// The official Claude mark (Simple Icons, CC0), in Claude orange.
const CLAUDE_MARK = `<svg class="conn-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="#D97757" d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>`;
// The OpenAI mark (Simple Icons, CC0), in the text colour.
const OPENAI_MARK = `<svg class="conn-mark fg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>`;
// Google's four-colour G.
const GOOGLE_MARK = `<svg class="conn-mark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;
// The GitHub mark (Simple Icons, CC0), in the text colour.
const GITHUB_MARK = `<svg class="conn-mark fg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>`;
// The Zotero Z (Simple Icons, CC0), in Zotero red.
const ZOTERO_MARK = `<svg class="conn-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="#CC2936" d="M21.231 2.462 7.18 20.923h14.564V24H2.256v-2.462L16.308 3.076H2.975V0h18.256v2.462z"/></svg>`;
const MARKS = { claude: CLAUDE_MARK, openai: OPENAI_MARK, google: GOOGLE_MARK, github: GITHUB_MARK, zotero: ZOTERO_MARK };
// What "Unlink all" covers: the linkable rows of the Connections and AI sections.
const UNLINKABLE = ["github", "zotero", "api", "openai"];
const connRow = (id, icon, name) => `<div class="conn-row" data-conn="${id}">${MARKS[icon] || `<i data-lucide="${icon}"></i>`}<div class="conn-name">${name}</div><div class="conn-state">${SPIN}</div><div class="conn-act"></div></div>`;
// The AI section: the four sources a model call can use; the one picked answers (settings ai_source).
const AI_ROWS = [["claude", "claude", "Claude"], ["chatgpt", "openai", "ChatGPT"], ["api", "key-round", "Anthropic API key"], ["openai", "key-round", "OpenAI API key"]];
const CONN_ROWS = [["google", "google", "Google"], ["github", "github", "GitHub"], ["zotero", "zotero", "Zotero"]];
const aiRow = (id, icon, name) => connRow(id, icon, name).replace('class="conn-row"', 'class="conn-row pickable"')
  .replace(`data-conn="${id}">`, `data-conn="${id}"><button class="conn-pick" role="radio" aria-checked="false" tabindex="-1" aria-label="${name}"></button>`);
const KEY_SPEC = {
  api: { ok: /^sk-ant-/, hint: "sk-ant-…", label: "Anthropic API key", err: "Anthropic API keys start with sk-ant-." },
  openai: { ok: /^sk-(?!ant-)/, hint: "sk-…", label: "OpenAI API key", err: "OpenAI API keys start with sk-." },
  zotero: { ok: /^[A-Za-z0-9]+$/, hint: "Zotero API key", label: "Zotero API key", err: "Zotero API keys are letters and digits." },
};
// The three foldable sections; which are folded is remembered in this browser.
const FOLD_KEY = "benchcraft.settingsFolded";
const folded = () => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || "[]"); } catch { return []; } };
function setFolded(id, shut) {
  const list = folded().filter(x => x !== id);
  try { localStorage.setItem(FOLD_KEY, JSON.stringify(shut ? [...list, id] : list)); } catch { /* storage blocked */ }
}
const keyRow = (spec) => `<div class="row conn-key" id="set-key-row">
        <input id="set-key" type="password" autocomplete="off" spellcheck="false" placeholder="${spec.hint}" aria-label="${spec.label}">
        <button id="set-key-save">Save</button>
      </div>`;
const foldSec = (id, title, inner) => `<details class="set-fold" data-fold="${id}"${folded().includes(id) ? "" : " open"}>
      <summary><span>${title}</span><i data-lucide="chevron-down"></i></summary>
      ${inner}
    </details>`;
const unlinkAll = `<div class="conn-foot"><button class="quiet sm" id="set-unlink-all">Unlink all</button></div>`;

// Unlinking is a preference kept in settings; nothing is signed out and no key is deleted.
async function setUnlinked(list) {
  const unlinked = [...new Set(list)];
  const s = await api("/settings", "PUT", { unlinked });
  if (!platform.modelLinked() && AI) await api("/settings", "PUT", { ai: false });
  AI = AI && platform.modelLinked();
  if (platform.isUnlinked("zotero")) { ZSTATUS = { ready: false, unlinked: true, detail: "Zotero is unlinked." }; ZITEMS = []; }
  else if (ZSTATUS.unlinked) {
    ZSTATUS = await api("/zotero/status");
    if (ZSTATUS.ready) try { for (const it of await api("/zotero/items")) ZALL[it.key] = it; } catch { /* the papers tab says why */ }
  }
  paintAi();
  checkAiReady();
  if (EXP) render();
  renderRail();
  return s;
}
const unlinkedNow = async () => (await api("/settings")).unlinked || [];

// Settings > Theme: the mode, then the colour scheme; Custom shows its three picks.
function themeBody(theme) {
  const sh = window.BenchShell, scheme = sh?.scheme() || "", picks = sh?.custom() || {};
  const chip = (attr, v, l, on) => `<button class="chip ${on ? "on" : ""}" role="radio" aria-checked="${on}" ${attr}="${v}">${l}</button>`;
  return `<section class="set-sec">
      <h3>Mode</h3>
      <div class="row" role="radiogroup" aria-label="Mode">
        ${[["", "Match system"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) => chip("data-theme-pick", v, l, theme === v)).join("")}
      </div>
    </section>
    <section class="set-sec">
      <h3>Colours</h3>
      <div class="row" role="radiogroup" aria-label="Colours">
        ${(sh?.schemes || []).map(([v, l]) => chip("data-scheme-pick", v, l, scheme === v)).join("")}
      </div>
      ${scheme === "custom" ? `<div class="set-colours">
        ${[["bg", "Background"], ["fg", "Text"], ["accent", "Accent"]].map(([k, l]) => `<label><input type="color" data-custom="${k}" value="${esc(picks[k] || "")}"><span>${l}</span></label>`).join("")}
      </div>` : ""}
    </section>`;
}
function wireTheme() {
  const body = $("#modal-body"), sh = window.BenchShell;
  body.querySelectorAll("[data-theme-pick]").forEach(b => b.onclick = () => { sh?.setTheme(b.dataset.themePick); openSettings(); });
  body.querySelectorAll("[data-scheme-pick]").forEach(b => b.onclick = () => { sh?.setScheme(b.dataset.schemePick); openSettings(); });
  body.querySelectorAll("[data-custom]").forEach(inp => inp.oninput = () => sh?.setCustom({ [inp.dataset.custom]: inp.value }));
}

async function openSettings() {
  if (SET_TAB === "ai") SET_TAB = "connections";
  const theme = window.BenchShell?.theme() || "";
  const keys = { api: platform.apiKey("api"), openai: platform.apiKey("openai") };
  if (KEY_EDIT && keys[KEY_EDIT]) KEY_EDIT = "";
  const spec = KEY_SPEC[KEY_EDIT];
  const keyIn = (sec) => spec && (KEY_EDIT === "zotero" ? "conn" : "ai") === sec ? keyRow(spec) : "";
  const tabs = [["connections", "Connections"], ["theme", "Theme"]];
  const body = {
    connections: `${foldSec("conn", "Connections", `<div class="conn-list" id="set-conn">${CONN_ROWS.map(([id, icon, name]) => connRow(id, icon, name)).join("")}</div>${keyIn("conn")}`)}
    ${foldSec("ai", "AI", `<div class="conn-list" id="set-ai" role="radiogroup" aria-label="Model">${AI_ROWS.map(([id, icon, name]) => aiRow(id, icon, name)).join("")}</div>${keyIn("ai")}`)}
    ${foldSec("other", "Other", `<div class="conn-list" id="set-other">${connRow("voice", "mic", "Transcription")}</div>`)}
    ${unlinkAll}
    <div class="err" id="set-err"></div>`,
    theme: themeBody(theme),
  };
  $("#modal-body").innerHTML = `<h2>Settings</h2>
    <div class="set-tabs" role="tablist">${tabs.map(([id, l]) => `<button role="tab" aria-selected="${SET_TAB === id}" class="${SET_TAB === id ? "on" : ""}" data-set-tab="${id}">${l}</button>`).join("")}</div>
    ${body[SET_TAB]}`;
  if (!modal.open) modal.showModal();
  window.BenchShell?.paintIcons($("#modal-body"));
  $("#modal-body").querySelectorAll("[data-set-tab]").forEach(b => b.onclick = () => { SET_TAB = b.dataset.setTab; KEY_EDIT = ""; openSettings(); });
  if (SET_TAB === "theme") return wireTheme();
  $("#modal-body").querySelectorAll("[data-fold]").forEach(d => d.ontoggle = () => setFolded(d.dataset.fold, !d.open));
  const all = $("#set-unlink-all");
  const list = await unlinkedNow();
  const linked = UNLINKABLE.filter(id => !list.includes(id) && (!(id in keys) || keys[id]));
  all.disabled = !linked.length;
  all.onclick = async () => { await setUnlinked([...list, ...linked]); openSettings(); };
  wireKeyRow();
  paintAiSources(keys);
  paintConnections();
}

// One row's state and its control. act is one of ACTS or empty, so every row lines up; an
// array of acts gives two buttons and returns both.
const ACTS = {
  unlink: "Unlink", link: "Link", add: "Add", addkey: "Add key", signin: "Sign in", signout: "Sign out",
  remove: "Remove", copy: "Copy", turnon: "Turn on", cancel: "Cancel", download: "Download", setup: "Set up",
};
const QUIET_ACTS = ["unlink", "signout", "remove", "cancel"];
function connState(id, html, act = "") {
  const row = document.querySelector(`[data-conn="${id}"]`);
  if (!row) return null;
  row.querySelector(".conn-state").innerHTML = html;
  const acts = [act].flat().filter(a => ACTS[a]);
  row.querySelector(".conn-act").innerHTML = acts.map(a => `<button class="${QUIET_ACTS.includes(a) ? "quiet" : "ghost"} sm">${ACTS[a]}</button>`).join("");
  syncActs();
  const btns = [...row.querySelectorAll(".conn-act button")];
  return Array.isArray(act) ? btns : btns[0] || null;
}
// When any row holds two buttons, every list widens its button column, so all three sections line up.
function syncActs() {
  const lists = document.querySelectorAll("#modal-body .conn-list");
  const two = [...lists].some(l => [...l.querySelectorAll(".conn-act")].some(a => a.children.length > 1));
  lists.forEach(l => l.classList.toggle("two-act", two));
}
const connOk = (t) => `<span class="conn-ok">${t}</span>`, connOff = (t) => `<span class="conn-off">${t}</span>`;
const connWait = (t) => `<span class="conn-off">${SPIN} ${t}</span>`;
const settingsOpen = () => modal.open && !!$("#set-conn");
function setErr(t = "") { const err = $("#set-err"); if (err) err.textContent = t; }
// Wires a row's Unlink or Link button to the unlinked list, then repaints the tab.
function connToggle(btn, id, unlink) {
  if (!btn) return;
  btn.onclick = async () => {
    btn.disabled = true;
    const list = await unlinkedNow();
    await setUnlinked(unlink ? [...list, id] : list.filter(x => x !== id));
    openSettings();
  };
}

// Picking a row makes it the source that answers; the dot is a radio, the whole row clicks it.
async function pickSource(id) {
  if (platform.aiSource() === id) return;
  await api("/settings", "PUT", { ai_source: id });
  paintAi();
  await checkAiReady();
  if ($("#set-ai")) openSettings();
}
function wireSourcePick() {
  const chosen = platform.shownSource();
  const rows = [...document.querySelectorAll("#set-ai .conn-row")];
  rows.forEach((row, i) => {
    const id = row.dataset.conn, dot = row.querySelector(".conn-pick");
    dot.setAttribute("aria-checked", String(id === chosen));
    dot.tabIndex = id === chosen ? 0 : -1;
    // The path, not e.target: a row's button may already have been repainted away by its own click.
    row.onclick = (e) => { if (!e.composedPath().some(n => n.classList?.contains("conn-act"))) pickSource(id).then(() => document.querySelector(`[data-conn="${id}"] .conn-pick`)?.focus()); };
    dot.onkeydown = (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      rows[(i + step + rows.length) % rows.length].click();
    };
  });
}

// The one key row, under the AI list for an API key or under Connections for Zotero.
function wireKeyRow() {
  const input = $("#set-key"), save = $("#set-key-save");
  if (!input) return;
  save.onclick = async () => {
    const kind = KEY_EDIT, spec = KEY_SPEC[kind], v = input.value.trim();
    setErr();
    if (!spec) return;
    if (!v) { setErr("Paste a key first."); return; }
    if (!spec.ok.test(v)) { setErr(spec.err); return; }
    // Saved only once the provider accepts it; otherwise its own error shows.
    input.disabled = save.disabled = true;
    connState(kind, connWait(""));
    try {
      if (kind === "zotero") ZSTATUS = await platform.zotero.setKey(v);
      else await platform.testKey(kind, v);
    } catch (e) {
      input.disabled = save.disabled = false;
      const add = connState(kind, connOff(kind === "zotero" ? "Not found" : "Not set"), kind === "zotero" ? "addkey" : "add");
      if (add) add.onclick = () => input.focus();
      setErr(e.detail || e.message);
      input.focus();
      return;
    }
    if (kind !== "zotero") platform.setApiKey(v, kind);
    KEY_EDIT = "";
    const list = await unlinkedNow();
    if (list.includes(kind)) await setUnlinked(list.filter(x => x !== kind));
    else if (kind === "zotero") await loadZotero();
    else { paintAi(); checkAiReady(); }
    openSettings();
  };
  input.onkeydown = (e) => { if (e.key === "Enter") save.click(); };
  input.focus();
}

async function paintAiSources(keys) {
  wireSourcePick();
  for (const kind of ["api", "openai"]) paintKeyRow(kind, keys[kind]);
  paintPlan("claude");
  paintPlan("chatgpt");
}

function paintKeyRow(kind, key) {
  if (key && platform.isUnlinked(kind)) connToggle(connState(kind, connOff("Unlinked"), "link"), kind, false);
  else if (key) connToggle(connState(kind, connOk("Saved"), "unlink"), kind, true);
  else {
    const add = connState(kind, connOff("Not set"), "add");
    if (add) add.onclick = () => { KEY_EDIT = kind; openSettings(); };
    return;
  }
  // A saved key can also be removed from this browser, which clears it from the unlinked list.
  const rm = document.createElement("button");
  rm.className = "quiet sm"; rm.textContent = "Remove";
  rm.onclick = async () => {
    rm.disabled = true;
    platform.setApiKey("", kind);
    await setUnlinked((await unlinkedNow()).filter(x => x !== kind));
    openSettings();
  };
  document.querySelector(`[data-conn="${kind}"] .conn-act`)?.prepend(rm);
  syncActs();
}

// Signing in happens in the browser; the row polls until the account reports signed in, for
// up to three minutes. LOGIN holds each wait's deadline, so a newer wait or a sign-out ends it.
const LOGIN = {};
function waitFor(id, done, repaint, ms = 180_000) {
  const until = Date.now() + ms;
  LOGIN[id] = until;
  const poll = async () => {
    if (LOGIN[id] !== until) return;
    const ok = await done();
    if (LOGIN[id] !== until) return;
    if (!ok && Date.now() < until) return setTimeout(poll, 2000);
    delete LOGIN[id];
    if (settingsOpen()) repaint();
  };
  setTimeout(poll, 2000);
}
// A quiet sign-out: the row waits, then shows whatever the account now says.
function wireSignOut(btn, id, out, repaint) {
  if (!btn) return;
  btn.onclick = async () => {
    setErr();
    btn.disabled = true;
    connState(id, connWait(""));
    try { await out(); } catch (e) { setErr(e.detail || e.message); }
    if (settingsOpen()) repaint();
  };
}

// Claude and ChatGPT plans sign in through their own CLI, which opens the browser. Both
// sign-ins are Benchcraft's own (see llm.ACCOUNTS), so Sign out leaves the rest of the computer signed in.
async function paintPlan(id) {
  if (LOGIN[id]) return connState(id, connWait("Waiting for browser"));
  const st = await platform.accountStatus(id);
  if (LOGIN[id]) return;
  if (st.installed === false) return connState(id, connOff("Not installed"));
  if (st.ready) {
    const label = id === "claude" && st.plan ? `${esc(st.plan)} plan` : "Signed in";
    return wireSignOut(connState(id, connOk(label), "signout"), id, async () => { await platform.signOut(id); paintAi(); checkAiReady(); }, () => paintPlan(id));
  }
  if (st.waiting) return waitForPlan(id);
  const b = connState(id, connOff("Not signed in"), "signin");
  if (b) b.onclick = () => signIn(id);
}
async function signIn(id) {
  setErr();
  connState(id, connWait("Waiting for browser"));
  try { await platform.startLogin(id); } catch (e) {
    setErr(e.detail || e.message);
    return paintPlan(id);
  }
  waitForPlan(id);
}
function waitForPlan(id) {
  connState(id, connWait("Waiting for browser"));
  waitFor(id, async () => {
    const st = await platform.accountStatus(id);
    if (st.ready) { paintAi(); checkAiReady(); }
    return st.ready;
  }, () => paintPlan(id));
}

// Google: Benchcraft's own sign-in for Calendar and Gmail. The server opens Google's page.
async function paintGoogle() {
  if (LOGIN.google) return connState("google", connWait("Waiting for browser"));
  const st = await platform.google.status();
  if (LOGIN.google) return;
  if (st && !st.configured) {
    const b = connState("google", connOff("Not set up"), "setup");
    if (b) b.onclick = googleSetup;
    return;
  }
  if (!st) return connState("google", connOff("Not set up"));
  if (st.connected) {
    const scopes = (st.scopes || []).join(" ");
    const what = [/calendar/.test(scopes) && "Calendar", /gmail|mail\.google/.test(scopes) && "Gmail"].filter(Boolean).join(", ") || "Connected";
    return wireSignOut(connState("google", connOk(what), "signout"), "google", platform.google.logout, paintGoogle);
  }
  const b = connState("google", connOff("Not signed in"), "signin");
  if (b) b.onclick = async () => {
    setErr();
    connState("google", connWait("Waiting for browser"));
    try { await platform.google.login(); } catch (e) {
      if (e.code !== "not_configured") setErr(e.detail || e.message);
      return paintGoogle();
    }
    waitFor("google", async () => !!(await platform.google.status())?.connected, paintGoogle);
  };
}

// No Google client on this computer: the steps to make one, then the downloaded JSON is handed
// to the server, which checks and keeps it. The row then offers Sign in.
function googleSetup() {
  const dlg = $("#gsetup"), file = $("#gs-file"), err = $("#gs-err"), choose = $("#gs-choose");
  err.textContent = "";
  choose.disabled = false;
  file.value = "";
  $("#gs-cancel").onclick = () => dlg.close();
  choose.onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    err.textContent = "";
    choose.disabled = true;
    try {
      await platform.google.setClient(await f.text());
      dlg.close();
      if (settingsOpen()) paintGoogle();
    } catch (e) {
      err.textContent = e.detail || e.message;
    }
    choose.disabled = false;
    file.value = "";
  };
  dlg.showModal();
}

// GitHub: signed in through Benchcraft (a device code typed on github.com), or through `gh`.
// A server without the sign-in endpoint still shows `gh`, as before.
async function paintGithub() {
  if (platform.isUnlinked("github")) return connToggle(connState("github", connOff("Unlinked"), "link"), "github", false);
  const st = await platform.github.status();
  if (!st) {
    return api("/github/repos").then(() => connToggle(connState("github", connOk("Connected"), "unlink"), "github", true))
      .catch(() => connState("github", connOff("Not signed in")));
  }
  if (st.connected && st.via === "app") return wireSignOut(connState("github", connOk("Connected"), "signout"), "github", platform.github.logout, paintGithub);
  if (st.connected) return connToggle(connState("github", connOk("Connected"), "unlink"), "github", true);
  if (st.pending) return githubCode(st.pending);
  if (!st.configured) return connState("github", connOff("Not set up"));
  const b = connState("github", connOff("Not signed in"), "signin");
  if (b) b.onclick = async () => {
    setErr();
    b.disabled = true;
    try { githubCode(await platform.github.login()); } catch (e) { setErr(e.detail || e.message); paintGithub(); }
  };
}
// The code to type on github.com sits in the state column, with Copy, until GitHub says yes.
function githubCode(p) {
  const code = esc(p.user_code || "");
  const copy = connState("github", `<span class="conn-code">${code}</span>`, "copy");
  if (copy) copy.onclick = async () => {
    try { await navigator.clipboard.writeText(p.user_code); copy.textContent = "Copied"; } catch { /* the code is on screen */ }
  };
  const left = p.expires_in ? p.expires_in * 1000 : p.expires_at ? Date.parse(p.expires_at) - Date.now() : 900_000;
  if (!LOGIN.github) waitFor("github", async () => {
    const st = await platform.github.status();
    return !st || st.connected || !st.pending;
  }, paintGithub, Math.max(left, 10_000));
}

// Zotero: the Zotero app on this computer, else a web API key the server keeps.
async function loadZotero() {
  if (ZSTATUS.ready) try { for (const it of await api("/zotero/items")) ZALL[it.key] = it; } catch { /* the papers tab says why */ }
}
const HERE = /Mac/.test(navigator.platform || navigator.userAgent) ? "On this Mac" : "On this computer";
async function paintZotero() {
  if (platform.isUnlinked("zotero")) return connToggle(connState("zotero", connOff("Unlinked"), "link"), "zotero", false);
  try { ZSTATUS = await api("/zotero/status"); } catch { ZSTATUS = { ready: false }; }
  if (ZSTATUS.ready && ZSTATUS.via === "web") {
    const rm = connState("zotero", connOk("Connected"), "remove");
    if (rm) rm.onclick = async () => {
      setErr();
      rm.disabled = true;
      try { ZSTATUS = await platform.zotero.removeKey(); await loadZotero(); } catch (e) { setErr(e.detail || e.message); }
      if (settingsOpen()) paintZotero();
    };
    return;
  }
  if (ZSTATUS.ready) return connToggle(connState("zotero", connOk(HERE), "unlink"), "zotero", true);
  const add = connState("zotero", connOff("Not found"), "addkey");
  if (add) add.onclick = () => { KEY_EDIT = "zotero"; openSettings(); };
}

// Transcription: off until the model is downloaded, which the page asks about first.
let VOICE_ASK = false;
async function paintVoice() {
  TSTATUS = await api("/transcription/status");
  if (!settingsOpen()) return;
  if (TSTATUS.ready) { VOICE_ASK = false; return connState("voice", connOk("On")); }
  if (TSTATUS.downloading || TSTATUS.installing) {
    const pct = TSTATUS.downloading && typeof TSTATUS.progress === "number" ? `${Math.round(TSTATUS.progress * 100)}%` : "";
    const stop = connState("voice", connWait(pct), TSTATUS.downloading ? "cancel" : "");
    if (stop) stop.onclick = async () => {
      stop.disabled = true;
      try { await platform.transcription.cancel(); } catch (e) { setErr(e.detail || e.message); }
      VOICE_ASK = false;
      paintVoice();
    };
    return setTimeout(() => settingsOpen() && paintVoice(), 1000);
  }
  if (TSTATUS.install_error) setErr(TSTATUS.install_error);
  if (VOICE_ASK) {
    const [no, yes] = connState("voice", connOff(`${TSTATUS.size_mb || 150} MB`), ["cancel", "download"]);
    no.onclick = () => { VOICE_ASK = false; paintVoice(); };
    yes.onclick = async () => {
      setErr();
      no.disabled = yes.disabled = true;
      try { await platform.transcription.turnOn(); } catch (e) { setErr(e.detail || e.message); }
      VOICE_ASK = false;
      paintVoice();
    };
    return;
  }
  const on = connState("voice", connOff("Off"), "turnon");
  if (on) on.onclick = () => { VOICE_ASK = true; paintVoice(); };
}

function paintConnections() {
  paintGoogle();
  paintGithub();
  paintZotero();
  paintVoice();
}
$("#btn-settings").onclick = openSettings;

// Everything above, reachable from the command palette (DESIGN.md: keyboard first, never keyboard only).
const click = (id) => () => $(id).click();
const onEntry = () => PAGE === "notebook" && !!EXP;
const COMMANDS = [
    { id: "go.today", title: "Go to Today", group: "Go to", icon: "sun", keys: ["G", "T"], seq: "gt", run: () => setPage("today") },
    { id: "go.notebook", title: "Go to Notebook", group: "Go to", icon: "book-open", keys: ["G", "N"], seq: "gn", run: () => setPage("notebook") },
    { id: "go.todo", title: "Go to To-do", group: "Go to", icon: "list-todo", keys: ["G", "D"], seq: "gd", run: () => setPage("todo") },
    { id: "go.voice", title: "Go to Capture", group: "Go to", icon: "mic", keys: ["G", "V"], seq: "gv", run: () => setPage("voice") },
    { id: "voice.record", title: "Start or stop recording", group: "Capture", icon: "mic", keys: ["R"], key: "r", keywords: "voice memo dictate", keepPage: true, run: toggleRecording },
    { id: "entry.new", title: "New entry", group: "Notebook", icon: "plus", keys: ["C"], key: "c", keywords: "create experiment",
      run: async () => { if (PAGE !== "notebook") await setPage("notebook"); renderNewExperiment(); } },
    { id: "folder.new", title: "New folder", group: "Notebook", icon: "folder-plus", keywords: "protocol", run: click("#btn-folder") },
    { id: "entry.history", title: "History of this entry", group: "Notebook", icon: "history", when: onEntry, run: openHistory },
    { id: "entry.pen", title: "Draw with the pen", group: "Notebook", icon: "pen-line", keywords: "ink sketch", when: onEntry, run: click("#btn-pen") },
    { id: "tool.calc", title: "Calculator", group: "Tools", icon: "calculator", keywords: "molarity dilution", keepPage: true, run: click("#btn-calc") },
    { id: "tool.bench", title: "Bench", group: "Tools", icon: "test-tubes", keywords: "reagents shelf stock", keepPage: true, run: click("#btn-bench") },
    { id: "tool.freezer", title: "Freezer", group: "Tools", icon: "snowflake", keywords: "boxes samples", keepPage: true, run: click("#btn-freezer") },
    { id: "tool.lab", title: "Lab", group: "Tools", icon: "microscope", keywords: "bookings admin labels", keepPage: true, run: click("#btn-lab") },
    { id: "tool.claims", title: "Claims", group: "Tools", icon: "shield-check", keepPage: true, run: click("#btn-claims") },
    { id: "tool.brief", title: "Supervisor brief", group: "Tools", icon: "file-text", when: () => AI, keepPage: true, run: click("#btn-brief") },
    { id: "tool.week", title: "Week", group: "Tools", icon: "calendar-range", keywords: "summary friday", keepPage: true, run: click("#btn-week") },
    { id: "tool.slides", title: "Slides", group: "Tools", icon: "presentation", keywords: "deck lab meeting", keepPage: true, run: click("#btn-slides") },
    { id: "tool.graph", title: "Graph", group: "Tools", icon: "git-fork", keywords: "decision tree map", keepPage: true, run: click("#btn-graph") },
    { id: "settings", title: "Settings", group: "Settings", icon: "settings", keywords: "api key theme appearance", keepPage: true, run: click("#btn-settings") },
    { id: "ai.toggle", title: "Turn agentic assistance on or off", group: "Settings", icon: "bot", keepPage: true, run: click("#btn-ai") },
];
window.BenchShell?.init({
  commands: COMMANDS,
  // Entries by title first, then the notebook-wide search.
  search: async (q) => {
    const ql = q.toLowerCase();
    const entries = LOG.filter(e => e.title.toLowerCase().includes(ql)).slice(0, 6).map(e => ({
      group: "Entries", title: e.title, sub: e.created_at.slice(0, 10), icon: "file",
      run: async () => { await setPage("notebook"); await openExperiment(e.id); },
    }));
    const seen = new Set(entries.map(e => e.title));
    const res = await api(`/projects/${PROJECT.id}/search?q=${encodeURIComponent(q)}`);
    const found = res.filter(r => !(r.experiment_id && seen.has(r.title))).slice(0, 12).map(r => ({
      group: "In the notebook", title: r.title, sub: `${r.kind} · ${r.snippet || ""}`, icon: "text-search",
      run: async () => {
        if (r.experiment_id) { await setPage("notebook"); await openExperiment(r.experiment_id); return; }
        if (r.tool === "bench") return openBench();
        if (r.tool === "freezer") return $("#btn-freezer").click();
        if (r.tool === "todo") return setPage("todo");
        if (r.tool === "glossary") { TAB = "ref"; renderRail(); }
      },
    }));
    return entries.concat(found);
  },
});

B.init().then(async () => {
  paintChain();
  await boot();
  if (location.hash === "#todo") setPage("todo");
  else if (location.hash === "#today") setPage("today");
  else if (location.hash === "#voice") setPage("voice");
});
