// The freezer map and cell lines, opened from the bookmarks bar.
import * as B from "./lib/backend.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const pos = (r, c) => `${String.fromCharCode(65 + r)}${c + 1}`;
const TYPES = ["-80", "-20", "LN2", "4 °C", "room temp"];
const EVENTS = ["passaged", "thawed", "frozen", "split", "tested", "discarded", "note"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const cap = (x) => { x = String(x ?? ""); return x ? x[0].toUpperCase() + x.slice(1) : ""; };
// "2026-11-11" -> "Nov 11", with the year only when it is not this one.
const shortDate = (iso) => {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return String(iso || "");
  return `${MON[m - 1]} ${d}${y !== new Date().getFullYear() ? ` ${y}` : ""}`;
};
// A vial's label in two short lines that fit its circle; the full name is in the cell's title.
export function shortLabel(label) {
  const fit = (x, n) => (x.length > n ? `${x.slice(0, n - 1)}…` : x);
  let words = String(label || "").split(",")[0].trim().split(/\s+/).filter(Boolean);
  if (words.length && words[0].length > 7 && words[0].includes("-")) {
    const i = words[0].indexOf("-") + 1;
    words = [words[0].slice(0, i), words[0].slice(i), ...words.slice(1)].filter(Boolean);
  }
  return [fit(words[0] || "", 7), fit(words.slice(1).join(" "), 7)].filter(Boolean);
}

let PID = null, EXP = null, ON_CHANGE = null, TAB = "freezer";
let STORE = [], LINES = [], REAGENTS = [], PICK = null, FIND = "", OPEN_LINE = null, BOX = null, FORM = null;

export async function openFreezer(projectId, exp, onChange) {
  if (projectId !== PID) FIND = "";
  PID = projectId; EXP = exp; ON_CHANGE = onChange; BOX = null; FORM = null; PICK = null;
  await load();
  const modal = document.getElementById("modal");
  modal.classList.add("wide");
  draw();
  if (!modal.open) modal.showModal();
}

async function load() {
  [STORE, LINES, REAGENTS] = await Promise.all([B.api(`/projects/${PID}/freezer`), B.api(`/projects/${PID}/lines`), B.api(`/projects/${PID}/reagents`)]);
}

async function act(fn, errSel = "#fz-err") {
  try { await fn(); await load(); draw(); if (ON_CHANGE) ON_CHANGE(); }
  catch (e) { const el = $(errSel); if (el) el.textContent = e.message; }
}

function draw() {
  $("#modal-body").innerHTML = `
    <div class="bn-head"><h2>${TAB === "freezer" ? "Freezer" : "Cell lines"}</h2>
      ${TAB === "freezer" && !BOX ? `<button class="sm" id="fz-newstore">Add storage</button>` : ""}
      ${TAB === "lines" ? `<button class="sm" id="ln-new">Add line</button>` : ""}</div>
    <div class="chips lab-tabs">
      <span class="chip fz-tab ${TAB === "freezer" ? "on" : ""}" data-ftab="freezer">Freezer</span>
      <span class="chip fz-tab ${TAB === "lines" ? "on" : ""}" data-ftab="lines">Cell lines</span>
    </div>
    ${TAB === "freezer" ? freezerView() : linesView()}
    <div class="err" id="fz-err"></div>`;
  wire();
}

// ---------- freezer ----------

function freezerView() {
  const hits = FIND ? STORE.flatMap((s) => s.boxes.flatMap((b) => b.vials.filter((v) => `${v.label} ${v.contents} ${v.notes}`.toLowerCase().includes(FIND.toLowerCase())).map((v) => v.id))) : [];
  const open = BOX && STORE.flatMap((s) => s.boxes.map((b) => ({ b, s }))).find((x) => x.b.id === BOX);
  if (open) return `
    <button class="link" id="fz-back">Freezer</button>
    <div class="fz-boxview">
      <div class="fz-box-head"><strong>${esc(open.b.label)}</strong><span class="tiny muted">${esc([open.s.name, open.b.position].filter(Boolean).join(", "))}</span>
        <span class="tiny muted" style="margin-left:auto">${open.b.vials.length} of ${open.b.rows * open.b.cols}</span>
        <button class="link" data-delbox="${open.b.id}">Remove box</button></div>
      ${boxView(open.b, hits)}
    </div>
    ${PICK ? pickPanel() : ""}`;
  return `
    <div class="row" style="margin-bottom:20px">
      <input id="fz-find" placeholder="Find a vial" value="${esc(FIND)}" style="flex:1">
      ${FIND ? `<span class="tiny muted">${hits.length} found</span>` : ""}
    </div>
    ${FORM === "store" ? `<div class="fz-form">
      <input id="fz-sname" placeholder="Name, e.g. -80 freezer A">
      <select id="fz-stype">${TYPES.map((x) => `<option>${x}</option>`).join("")}</select>
      <input id="fz-sloc" placeholder="Room">
      <button id="fz-addstore">Add</button><button class="ghost" data-cancel>Cancel</button>
    </div>` : ""}
    ${STORE.length ? STORE.map((s) => `
      <section class="fz-unit">
        <div class="fz-unit-head"><strong>${esc(s.name)}</strong>
          <span class="tiny muted">${esc([s.location, s.boxes.length ? "" : "empty"].filter(Boolean).join(" · "))}</span>
          <span style="flex:1"></span>
          ${s.boxes.length ? "" : `<button class="link" data-delstore="${s.id}">Remove</button>`}
          <button class="link" data-newbox="${s.id}">Add box</button></div>
        ${FORM === s.id ? `<div class="fz-form">
          <input placeholder="Box name" id="fz-blabel">
          <input placeholder="Shelf or rack" id="fz-bpos">
          <input type="number" min="1" max="12" value="9" id="fz-brows" aria-label="Rows">
          <input type="number" min="1" max="12" value="9" id="fz-bcols" aria-label="Columns">
          <button data-addbox="${s.id}">Add</button><button class="ghost" data-cancel>Cancel</button>
        </div>` : ""}
        ${s.boxes.length ? `<div class="fz-cards">${s.boxes.map((b) => {
          const n = b.vials.length, total = b.rows * b.cols, found = b.vials.filter((v) => hits.includes(v.id)).length;
          return `<button class="fz-card${found ? " hit" : ""}" data-openbox="${b.id}">
            <span class="fz-card-t">${esc(b.label)}</span>
            <span class="fz-card-s">${esc(b.position || "")}</span>
            <span class="bn-bar"><i style="width:${total ? Math.round(100 * n / total) : 0}%"></i></span>
            <span class="fz-card-n">${found ? `${found} found` : `${n} of ${total}`}</span>
          </button>`;
        }).join("")}</div>` : ""}
      </section>`).join("") : `<p class="small muted">Nothing mapped yet.</p>`}`;
}

function boxView(b, hits) {
  const at = new Map(b.vials.map((v) => [`${v.row},${v.col}`, v]));
  let cells = `<div></div>${Array.from({ length: b.cols }, (_, c) => `<div class="fz-ax">${c + 1}</div>`).join("")}`;
  for (let r = 0; r < b.rows; r++) {
    cells += `<div class="fz-ax">${String.fromCharCode(65 + r)}</div>`;
    for (let c = 0; c < b.cols; c++) {
      const v = at.get(`${r},${c}`);
      const sel = PICK && PICK.box === b.id && PICK.row === r && PICK.col === c;
      cells += v
        ? `<button class="fz-cell full${hits.includes(v.id) ? " hit" : ""}${sel ? " sel" : ""}" data-cell="${b.id},${r},${c}" title="${esc(pos(r, c))}: ${esc(v.label)}" aria-label="${esc(pos(r, c))}, ${esc(v.label)}"><span>${shortLabel(v.label).map(esc).join("<br>")}</span></button>`
        : `<button class="fz-cell${sel ? " sel" : ""}" data-cell="${b.id},${r},${c}" aria-label="${esc(pos(r, c))}, empty"></button>`;
    }
  }
  return `<div class="fz-grid" style="grid-template-columns: 18px repeat(${b.cols}, 1fr)">${cells}</div>`;
}

function findVial(boxId, r, c) {
  for (const s of STORE) for (const b of s.boxes) if (b.id === boxId) return { box: b, storage: s, vial: b.vials.find((v) => v.row === r && v.col === c) || null };
  return {};
}

function pickPanel() {
  const { box, storage, vial } = findVial(PICK.box, PICK.row, PICK.col);
  if (!box) return "";
  const where = `${esc(storage.name)}, ${esc(box.label)}, ${pos(PICK.row, PICK.col)}`;
  if (vial) {
    const boxes = STORE.flatMap((s) => s.boxes.map((b) => ({ ...b, sname: s.name })));
    return `<div class="fz-panel">
      <div class="tiny muted">${where}</div>
      <h3 style="margin:6px 0 8px;text-transform:none;letter-spacing:0;font:600 18px var(--text);color:var(--ink)">${esc(vial.label)}</h3>
      <dl class="kv">
        ${vial.frozen_on ? `<dt>Frozen</dt><dd>${esc(vial.frozen_on)}${vial.frozen_by ? `, by ${esc(vial.frozen_by)}` : ""}</dd>` : ""}
        ${vial.contents && (vial.cell_line_id || vial.reagent_id) ? `<dt>Contents</dt><dd>${esc(vial.contents)}</dd>` : ""}
      </dl>
      <label>Notes</label><textarea id="fz-vnotes" rows="2">${esc(vial.notes)}</textarea>
      <div class="row fz-acts">
        <button id="fz-thaw">${EXP ? `Take out for "${esc(EXP.title)}"` : "Take out"}</button>
        <button class="ghost" id="fz-savev">Save notes</button>
        <span class="row fz-move"><select id="fz-movebox">${boxes.map((b) => `<option value="${b.id}" ${b.id === box.id ? "selected" : ""}>${esc(b.sname)}, ${esc(b.label)}</option>`).join("")}</select>
        <input id="fz-movepos" placeholder="e.g. B4">
        <button class="ghost" id="fz-move">Move</button></span>
      </div>
      <div class="err tiny" id="fz-perr"></div>
    </div>`;
  }
  return `<div class="fz-panel">
    <div class="tiny muted">${where}, empty</div>
    <div class="ctx-row" style="grid-template-columns:1fr 1fr;margin-top:8px">
      <div><label>Cell line</label><select id="fz-line"><option value="">none</option>${LINES.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("")}</select></div>
      <div><label>Or a reagent</label><select id="fz-reag"><option value="">none</option>${REAGENTS.map((r) => `<option value="${r.id}">${esc(r.name)}</option>`).join("")}</select></div>
    </div>
    <label>What is in it</label><input id="fz-contents">
    <div class="ctx-row fz-three">
      <div><label>Passage</label><input id="fz-passage"></div>
      <div><label>Frozen on</label><input id="fz-date" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
      <div><label>By</label><input id="fz-by"></div>
    </div>
    <label>Notes</label><textarea id="fz-notes" rows="2"></textarea>
    <div style="margin-top:10px"><button id="fz-addvial">Put it here</button></div>
    <div class="err tiny" id="fz-perr"></div>
  </div>`;
}

// ---------- cell lines ----------

function linesView() {
  const byParent = {};
  LINES.forEach((l) => (byParent[l.parent_id || 0] ||= []).push(l));
  // Each line reads like a storage heading: the name, a muted line, then the vials on the right.
  const tree = (pid, depth) => (byParent[pid] || []).map((l) => `
    <div class="ln" style="margin-left:${depth * 18}px">
      <button class="ln-head" data-line="${l.id}" aria-expanded="${OPEN_LINE === l.id}">
        <strong>${esc(l.name)}</strong>
        <span class="tiny muted">${esc([cap(l.species), l.myco_tested ? `Mycoplasma tested ${shortDate(l.myco_tested)}` : ""].filter(Boolean).join(" · "))}</span>
        <span style="flex:1"></span>
        ${l.min_vials != null && l.vials_left < l.min_vials ? `<span class="bn-flag">Low</span>` : ""}
        <span class="fz-card-n">${l.vials_left} vial${l.vials_left === 1 ? "" : "s"}</span>
      </button>
      ${OPEN_LINE === l.id ? lineDetail(l) : ""}
    </div>${tree(l.id, depth + 1)}`).join("");
  return `${FORM === "line" ? `<div class="ctx-row fz-addline">
      <input id="ln-name" placeholder="Name">
      <input id="ln-species" placeholder="Species, type">
      <input id="ln-source" placeholder="Source">
      <select id="ln-parent"><option value="">Derived from</option>${LINES.map((l) => `<option value="${l.id}">${esc(l.name)}</option>`).join("")}</select>
    </div>
    <div class="row" style="margin:-4px 0 16px"><button id="ln-add">Add</button><button class="ghost" data-cancel>Cancel</button></div>` : ""}
    ${LINES.length ? tree(0, 0) : `<p class="small muted">No cell lines yet.</p>`}`;
}

function lineDetail(l) {
  return `<div class="ln-body">
    <dl class="kv">
      ${l.source ? `<dt>Source</dt><dd>${esc(l.source)}</dd>` : ""}
      ${l.parent_name ? `<dt>Derived from</dt><dd>${esc(l.parent_name)}</dd>` : ""}
      ${l.children.length ? `<dt>Gave rise to</dt><dd>${l.children.map((c) => esc(c.name)).join(", ")}</dd>` : ""}
    </dl>
    <div class="row" style="margin:8px 0;flex-wrap:wrap">
      <label class="small" style="margin:0;font-weight:400">Keep at least</label>
      <input id="ln-min" type="number" min="0" value="${l.min_vials ?? ""}" placeholder="10" style="width:70px">
      <span class="small">vials</span><button class="ghost" id="ln-min-save" data-line-min="${l.id}">Set</button>
      ${l.min_vials != null && l.vials_left < l.min_vials ? `<span class="small" style="color:var(--amber)">${l.vials_left} left, below ${l.min_vials}</span>
        <button class="link" id="ln-alert" data-line-alert="${l.id}">draft a note to the lab manager</button>` : ""}
    </div>
    <div class="ln-log">
      <select id="ev-type">${EVENTS.map((e) => `<option>${e}</option>`).join("")}</select>
      <input id="ev-passage" placeholder="P">
      <input id="ev-date" type="date" value="${new Date().toISOString().slice(0, 10)}">
      <input id="ev-note" placeholder="Note">
      <button class="ghost" id="ev-add" data-evline="${l.id}">Log${EXP ? " here" : ""}</button>
    </div>
    ${EXP ? `<div class="tiny muted" style="margin:-4px 0 8px">Logged against <strong>${esc(EXP.title)}</strong>.</div>` : ""}
    <div class="ln-events">${l.events.length ? l.events.map((e) => `<div class="ln-ev">
      <span class="ln-date">${esc(e.date || e.created_at.slice(0, 10))}</span>
      <span class="pill">${esc(e.type)}</span>${e.passage ? ` <span class="conf">P${esc(e.passage)}</span>` : ""}
      ${e.experiment_title ? ` <span class="tiny muted">${esc(e.experiment_title)}</span>` : ""}
      ${e.note ? ` <span class="small">${esc(e.note)}</span>` : ""}
      <button class="link" data-delev="${e.id}">remove</button></div>`).join("") : `<div class="small muted">No history yet.</div>`}</div>
  </div>`;
}

// ---------- wiring ----------

function wire() {
  const body = $("#modal-body");
  body.querySelectorAll("[data-ftab]").forEach((c) => c.onclick = () => { TAB = c.dataset.ftab; PICK = null; BOX = null; FORM = null; draw(); });
  if (TAB === "lines") {
    body.querySelectorAll("[data-line]").forEach((b) => b.onclick = () => { OPEN_LINE = OPEN_LINE === +b.dataset.line ? null : +b.dataset.line; draw(); });
    const nl = $("#ln-new");
    if (nl) nl.onclick = () => { FORM = FORM === "line" ? null : "line"; draw(); const f = $("#ln-name"); if (f) f.focus(); };
    body.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => { FORM = null; draw(); });
    const add = $("#ln-add");
    if (add) add.onclick = () => act(async () => { await B.api(`/projects/${PID}/lines`, "POST", { name: $("#ln-name").value, species: $("#ln-species").value, source: $("#ln-source").value, parent_id: $("#ln-parent").value || null }); FORM = null; });
    const ev = $("#ev-add");
    if (ev) ev.onclick = () => act(() => B.api(`/lines/${ev.dataset.evline}/events`, "POST", { type: $("#ev-type").value, passage: $("#ev-passage").value, date: $("#ev-date").value, note: $("#ev-note").value, experiment_id: EXP ? EXP.id : null }));
    const mn = $("#ln-min-save");
    if (mn) mn.onclick = () => act(() => B.api(`/lines/${mn.dataset.lineMin}/min`, "PUT", { min_vials: $("#ln-min").value }));
    const al = $("#ln-alert");
    if (al) al.onclick = async () => {
      al.textContent = "drafting…";
      try { const out = await B.api(`/lines/${al.dataset.lineAlert}/alert_draft`, "POST"); al.outerHTML = out.url ? `<a href="${esc(out.url)}" target="_blank" rel="noopener">draft ready in Gmail</a>` : "draft saved in Gmail"; }
      catch (e) { al.textContent = "draft a note to the lab manager"; $("#fz-err").textContent = e.message; }
    };
    body.querySelectorAll("[data-delev]").forEach((b) => b.onclick = () => act(() => B.api(`/line_events/${b.dataset.delev}`, "DELETE")));
    return;
  }
  const find = $("#fz-find");
  if (find) find.oninput = () => { FIND = find.value; const p = find.selectionStart; draw(); const f = $("#fz-find"); f.focus(); f.setSelectionRange(p, p); };
  const ns = $("#fz-newstore");
  if (ns) ns.onclick = () => { FORM = FORM === "store" ? null : "store"; draw(); const f = $("#fz-sname"); if (f) f.focus(); };
  body.querySelectorAll("[data-newbox]").forEach((b) => b.onclick = () => { FORM = FORM === +b.dataset.newbox ? null : +b.dataset.newbox; draw(); const f = $("#fz-blabel"); if (f) f.focus(); });
  body.querySelectorAll("[data-cancel]").forEach((b) => b.onclick = () => { FORM = null; draw(); });
  const as = $("#fz-addstore");
  if (as) as.onclick = () => act(async () => { await B.api(`/projects/${PID}/storages`, "POST", { name: $("#fz-sname").value, type: $("#fz-stype").value, location: $("#fz-sloc").value }); FORM = null; });
  body.querySelectorAll("[data-delstore]").forEach((b) => b.onclick = () => act(() => B.api(`/storages/${b.dataset.delstore}`, "DELETE")));
  body.querySelectorAll("[data-addbox]").forEach((b) => b.onclick = () => act(async () => {
    await B.api(`/storages/${b.dataset.addbox}/boxes`, "POST", { label: $("#fz-blabel").value, position: $("#fz-bpos").value, rows: $("#fz-brows").value, cols: $("#fz-bcols").value });
    FORM = null;
  }));
  body.querySelectorAll("[data-openbox]").forEach((b) => b.onclick = () => { BOX = +b.dataset.openbox; PICK = null; draw(); $("#modal-body").scrollTop = 0; });
  const back = $("#fz-back");
  if (back) back.onclick = () => { BOX = null; PICK = null; draw(); };
  body.querySelectorAll("[data-delbox]").forEach((b) => b.onclick = () => act(async () => { await B.api(`/boxes/${b.dataset.delbox}`, "DELETE"); BOX = null; PICK = null; }));
  body.querySelectorAll("[data-cell]").forEach((c) => c.onclick = () => {
    const [box, row, col] = c.dataset.cell.split(",").map(Number);
    PICK = { box, row, col };
    draw();
    const panel = $(".fz-panel");
    if (panel) panel.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  if (!PICK) return;
  const { vial } = findVial(PICK.box, PICK.row, PICK.col);
  const err = "#fz-perr";
  const addv = $("#fz-addvial");
  if (addv) addv.onclick = () => act(() => B.api(`/boxes/${PICK.box}/vials`, "POST", {
    row: PICK.row, col: PICK.col, cell_line_id: $("#fz-line").value || null, reagent_id: $("#fz-reag").value || null,
    contents: $("#fz-contents").value, passage: $("#fz-passage").value, frozen_on: $("#fz-date").value, frozen_by: $("#fz-by").value,
    notes: $("#fz-notes").value, experiment_id: EXP ? EXP.id : null,
  }), err);
  if (!vial) return;
  $("#fz-thaw").onclick = () => act(async () => { await B.api(`/vials/${vial.id}/thaw`, "POST", { experiment_id: EXP ? EXP.id : null }); PICK = null; }, err);
  $("#fz-savev").onclick = () => act(() => B.api(`/vials/${vial.id}`, "PUT", { notes: $("#fz-vnotes").value }), err);
  $("#fz-move").onclick = () => {
    const m = /^([A-La-l])(\d{1,2})$/.exec($("#fz-movepos").value.trim());
    if (!m) { $(err).textContent = "Give the new position like B4."; return; }
    const row = m[1].toUpperCase().charCodeAt(0) - 65, col = Number(m[2]) - 1;
    act(async () => { await B.api(`/vials/${vial.id}`, "PUT", { box_id: Number($("#fz-movebox").value), row, col }); PICK = { box: Number($("#fz-movebox").value), row, col }; BOX = PICK.box; }, err);
  };
}
