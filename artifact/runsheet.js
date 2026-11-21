// The run sheet: what this run was, exactly. The things you will want to compare when something goes wrong.
import { sheetGroups, sheetCompleteness, canonKey, FORMATS, COLOURS, dims, wellName, rowName, isEdge, plateLint, plateCsv, plateStats, emptyPlate } from "./lib/runlogic.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let PLATE = null, PLATE_FOR = null, BRUSH = null, OPEN = false, EXTRA = [], VALUES = {};

function plateOf(e) {
  if (PLATE_FOR !== e.id) {
    PLATE = e.plate ? JSON.parse(JSON.stringify(e.plate)) : null;
    PLATE_FOR = e.id;
    BRUSH = PLATE && PLATE.groups[0] ? PLATE.groups[0].id : null;
    OPEN = false; EXTRA = [];
  }
  return PLATE;
}

export function renderRunSheet(e, { values = {}, runs = [] } = {}) {
  VALUES = values;
  const groups = sheetGroups(e.context || {});
  const plate = plateOf(e);
  const done = sheetCompleteness(e.context || {}, plate);
  const field = (r) => {
    const vals = values[r.key] || values[r.canon] || [];
    return `<div class="rs-f ${r.value ? "" : "empty"}">
      <label class="rs-k" for="rs-${esc(r.canon)}">${esc(r.canon === r.key ? r.key : r.key)}</label>
      <textarea class="rs-v" rows="1" id="rs-${esc(r.canon)}" data-key="${esc(r.key)}" placeholder="${esc(r.hint || "")}" ${vals.length ? `title="you have used: ${esc(vals.slice(0, 5).join(", "))}"` : ""}>${esc(r.value)}</textarea>
    </div>`;
  };
  const other = groups.find((g) => g.id === "other");
  const stats = plateStats(plate);
  const lint = plate ? plateLint(plate) : [];
  const warns = lint.filter((l) => l.level === "warn").length;
  return `<div class="card rs" id="runsheet">
    <div class="rs-head">
      <div><h3 style="margin:0">Run sheet</h3>
        <div class="tiny muted">What this run was, exactly. When a run fails, these are what you compare.</div></div>
      <span style="flex:1"></span>
      <span class="rs-meter" title="${done.missing.length ? `not recorded: ${esc(done.missing.join(", "))}` : "everything core is recorded"}">
        <span class="rs-dots">${Array.from({ length: done.of }, (_, i) => `<i class="${i < done.recorded ? "on" : ""}"></i>`).join("")}</span>
        ${done.recorded} of ${done.of}</span>
      ${runs.length ? `<select class="rs-copy" id="rs-copy" aria-label="Copy the run sheet from another run">
        <option value="">Copy from a run…</option>${runs.map((r) => `<option value="${r.id}">${esc(r.title)}</option>`).join("")}</select>` : ""}
    </div>
    <div class="rs-grid">
      ${groups.filter((g) => g.id !== "other").map((g) => `<section class="rs-g"><div class="rs-gl">${esc(g.label)}</div>${g.rows.map(field).join("")}</section>`).join("")}
      <section class="rs-g"><div class="rs-gl">Other</div>
        ${other.rows.map(field).join("")}
        ${EXTRA.map((k, i) => `<div class="rs-f"><input class="rs-k-in" data-newk="${i}" value="${esc(k)}" placeholder="variable"><textarea class="rs-v" rows="1" data-newv="${i}" placeholder="value"></textarea></div>`).join("")}
        <button class="link" id="rs-addvar">+ variable</button>
      </section>
    </div>

    <div class="pm-sum">
      <button class="pm-toggle" id="pm-toggle" aria-expanded="${OPEN}">
        ${plate && stats.length ? miniPlate(plate) : `<span class="pm-mini empty"></span>`}
        <span><strong>Plate layout</strong>
          <span class="tiny muted">${plate && stats.length ? `${plate.format}-well, ${stats.length} condition${stats.length === 1 ? "" : "s"}, ${Object.keys(plate.wells).length} wells` : "not drawn. Draw it once and it diffs, checks itself and exports for a robot."}</span>
          ${warns ? `<span class="pm-flag">${warns} layout check${warns === 1 ? "" : "s"}</span>` : ""}</span>
        <span class="tri">${OPEN ? "&#9662;" : "&#9656;"}</span>
      </button>
      ${OPEN ? plateEditor(plate) : ""}
    </div>
    <div class="err tiny" id="rs-err"></div>
  </div>`;
}

function miniPlate(p) {
  const d = dims(p.format);
  const col = new Map(p.groups.map((g) => [g.id, g.colour]));
  const cells = [];
  for (let r = 0; r < d.rows; r++) for (let c = 0; c < d.cols; c++) {
    const g = p.wells[wellName(r, c)];
    cells.push(`<i style="${g ? `background:${col.get(g)}` : ""}"></i>`);
  }
  return `<span class="pm-mini" style="grid-template-columns:repeat(${d.cols},1fr)">${cells.join("")}</span>`;
}

function plateEditor(p) {
  if (!p) {
    return `<div class="pm"><p class="small muted" style="margin:0 0 8px">Pick the plate. Then name your conditions and paint them onto wells: drag across wells, or click a row letter or column number to fill it.</p>
      <div class="chips">${Object.keys(FORMATS).map((f) => `<span class="chip" data-pmfmt="${f}" tabindex="0">${f}-well</span>`).join("")}</div></div>`;
  }
  const d = dims(p.format);
  const col = new Map(p.groups.map((g) => [g.id, g]));
  const lint = plateLint(p);
  const stats = new Map(plateStats(p).map((s) => [s.id, s]));
  let grid = `<span class="pm-ax"></span>${Array.from({ length: d.cols }, (_, c) => `<button class="pm-ax pm-col" data-pmcol="${c}" title="Fill column ${c + 1}">${c + 1}</button>`).join("")}`;
  for (let r = 0; r < d.rows; r++) {
    grid += `<button class="pm-ax pm-row" data-pmrow="${r}" title="Fill row ${rowName(r)}">${rowName(r)}</button>`;
    for (let c = 0; c < d.cols; c++) {
      const w = wellName(r, c), g = col.get(p.wells[w]);
      grid += `<span class="pm-w ${isEdge(r, c, d) ? "edge" : ""} ${g ? "full" : ""}" data-w="${w}" title="${w}${g ? `: ${esc(g.name)}` : ""}" style="${g ? `--wc:${g.colour}` : ""}"></span>`;
    }
  }
  return `<div class="pm">
    <div class="pm-bar">
      <div class="chips" style="margin:0">${Object.keys(FORMATS).map((f) => `<span class="chip mini pm-fmt ${+f === p.format ? "on" : ""}" data-pmfmt="${f}" tabindex="0">${f}</span>`).join("")}</div>
      <span style="flex:1"></span>
      <button class="ghost sm" id="pm-csv">Copy as CSV</button>
      <button class="ghost sm" id="pm-dl">Download for a robot or reader</button>
      <button class="link" id="pm-clear">clear</button>
    </div>
    <div class="pm-conds">
      ${p.groups.map((g) => `<button class="pm-cond ${BRUSH === g.id ? "on" : ""}" data-pmbrush="${esc(g.id)}" style="--wc:${g.colour}">
        <i></i>${esc(g.name)}<span class="tiny muted">${stats.get(g.id) ? stats.get(g.id).n : 0}</span>
        <span class="pm-x" data-pmdel="${esc(g.id)}" title="Remove this condition" aria-label="Remove ${esc(g.name)}">&times;</span></button>`).join("")}
      <button class="pm-cond erase ${BRUSH === "" ? "on" : ""}" data-pmbrush=""><i></i>empty</button>
      <span class="pm-new"><input id="pm-name" placeholder="new condition, e.g. vehicle or 10 uM" autocomplete="off"><button class="ghost sm" id="pm-add">Add</button></span>
    </div>
    <div class="pm-grid" id="pm-grid" style="grid-template-columns:22px repeat(${d.cols},minmax(0,1fr))">${grid}</div>
    <div class="pm-key tiny muted"><span class="pm-w edge demo"></span> outer wells, where evaporation is worst</div>
    ${lint.length ? `<ul class="pm-lint">${lint.map((l) => `<li class="${l.level}">${esc(l.text)}</li>`).join("")}</ul>` : `<p class="tiny muted">Layout checks appear here once conditions are on the plate.</p>`}
  </div>`;
}

// Wires the card. save({ context?, plate? }) persists and returns the fresh entry.
export function wireRunSheet(root, e, { save, copyFrom, download }) {
  const card = root.querySelector("#runsheet");
  if (!card) return;
  const err = (m) => { const el = card.querySelector("#rs-err"); if (el) el.textContent = m; };
  const collect = () => {
    const ctx = {};
    card.querySelectorAll(".rs-v[data-key]").forEach((i) => { if (i.value.trim()) ctx[i.dataset.key] = i.value.trim(); });
    card.querySelectorAll("[data-newk]").forEach((k) => {
      const v = card.querySelector(`[data-newv="${k.dataset.newk}"]`);
      if (k.value.trim() && v && v.value.trim()) ctx[k.value.trim()] = v.value.trim();
    });
    return ctx;
  };
  let t = null;
  const saveSoon = () => { clearTimeout(t); t = setTimeout(async () => { try { await save({ context: collect() }, { quiet: true }); } catch (x) { err(x.message); } }, 500); };
  // Values wrap rather than hide; Enter moves on instead of starting a new line.
  // Sized to their text; skipped while the pane is hidden (a phone shows one pane at a time), refitted when shown.
  const fit = (i) => { if (!i.offsetParent) return; i.style.height = "auto"; i.style.height = i.scrollHeight + "px"; };
  card.querySelectorAll(".rs-v").forEach((i) => {
    fit(i);
    i.oninput = () => { i.closest(".rs-f").classList.toggle("empty", !i.value.trim()); fit(i); };
    i.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); i.blur(); } };
    i.onchange = saveSoon;
    // Values you have used before for this variable, one tap away.
    i.onfocus = () => {
      const vals = (VALUES[i.dataset.key] || VALUES[canonKey(i.dataset.key)] || []).filter((v) => v !== i.value.trim()).slice(0, 6);
      if (!vals.length || i.parentNode.querySelector(".rs-sugg")) return;
      const box = document.createElement("div");
      box.className = "rs-sugg";
      box.innerHTML = vals.map((v) => `<button type="button" class="rs-chip">${esc(v)}</button>`).join("");
      box.onmousedown = (ev) => ev.preventDefault();
      box.querySelectorAll(".rs-chip").forEach((b) => b.onclick = () => { i.value = b.textContent; fit(i); i.closest(".rs-f").classList.remove("empty"); box.remove(); saveSoon(); });
      i.after(box);
    };
    i.onblur = () => { const b = i.parentNode.querySelector(".rs-sugg"); if (b) b.remove(); };
  });
  card.querySelector("#rs-addvar").onclick = () => { EXTRA.push(""); save({}, { rerender: true }); };
  const cp = card.querySelector("#rs-copy");
  if (cp) cp.onchange = async () => {
    if (!cp.value) return;
    try { await copyFrom(+cp.value); } catch (x) { err(x.message); }
  };
  card.querySelector("#pm-toggle").onclick = () => { OPEN = !OPEN; save({}, { rerender: true }); };
  if (!OPEN) return;

  const savePlate = async () => { try { await save({ plate: PLATE }, { rerender: true }); } catch (x) { err(x.message); } };
  card.querySelectorAll("[data-pmfmt]").forEach((b) => b.onclick = () => {
    const f = Number(b.dataset.pmfmt);
    if (!PLATE) { PLATE = emptyPlate(f); BRUSH = null; }
    else {
      const d = dims(f);
      PLATE.format = f;
      PLATE.wells = Object.fromEntries(Object.entries(PLATE.wells).filter(([w]) => { const r = w.charCodeAt(0) - 65, c = +w.slice(1) - 1; return r < d.rows && c < d.cols; }));
    }
    savePlate();
  });
  if (!PLATE) return;
  const addCond = () => {
    const name = card.querySelector("#pm-name").value.trim();
    if (!name) return;
    if (PLATE.groups.some((g) => g.name.toLowerCase() === name.toLowerCase())) { err("That condition is already on the plate."); return; }
    const used = new Set(PLATE.groups.map((g) => g.colour));
    const colour = COLOURS.find((c) => !used.has(c)) || COLOURS[PLATE.groups.length % COLOURS.length];
    const id = `g${Date.now().toString(36)}`;
    PLATE.groups.push({ id, name, colour });
    BRUSH = id;
    savePlate();
  };
  card.querySelector("#pm-add").onclick = addCond;
  card.querySelector("#pm-name").onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); addCond(); } };
  card.querySelectorAll("[data-pmbrush]").forEach((b) => b.onclick = (ev) => {
    const del = ev.target.closest("[data-pmdel]");
    if (del) {
      const gid = del.dataset.pmdel;
      PLATE.groups = PLATE.groups.filter((g) => g.id !== gid);
      for (const w of Object.keys(PLATE.wells)) if (PLATE.wells[w] === gid) delete PLATE.wells[w];
      if (BRUSH === gid) BRUSH = PLATE.groups[0] ? PLATE.groups[0].id : null;
      savePlate(); return;
    }
    BRUSH = b.dataset.pmbrush;
    card.querySelectorAll("[data-pmbrush]").forEach((x) => x.classList.toggle("on", x === b));
  });
  const colour = (gid) => (PLATE.groups.find((g) => g.id === gid) || {}).colour;
  const paint = (el, gid) => {
    const w = el.dataset.w;
    if (gid) PLATE.wells[w] = gid; else delete PLATE.wells[w];
    el.classList.toggle("full", !!gid);
    el.style.setProperty("--wc", gid ? colour(gid) : "");
  };
  const grid = card.querySelector("#pm-grid");
  let drag = null;
  grid.onpointerdown = (ev) => {
    const el = ev.target.closest("[data-w]");
    if (!el || BRUSH == null) { if (BRUSH == null && el) err("Add a condition first, then paint it on."); return; }
    ev.preventDefault();
    // Starting on a well that already has this condition rubs it out instead.
    drag = PLATE.wells[el.dataset.w] === BRUSH && BRUSH ? "" : BRUSH;
    paint(el, drag);
  };
  grid.onpointermove = (ev) => {
    if (drag == null) return;
    const el = document.elementFromPoint(ev.clientX, ev.clientY);
    const w = el && el.closest && el.closest("[data-w]");
    if (w && grid.contains(w)) paint(w, drag);
  };
  const end = () => { if (drag == null) return; drag = null; savePlate(); };
  grid.onpointerup = end;
  grid.onpointerleave = end;
  const fillLine = (pred) => {
    if (BRUSH == null) { err("Add a condition first, then paint it on."); return; }
    grid.querySelectorAll("[data-w]").forEach((el) => { if (pred(el.dataset.w)) paint(el, BRUSH); });
    savePlate();
  };
  card.querySelectorAll("[data-pmrow]").forEach((b) => b.onclick = () => fillLine((w) => w.charCodeAt(0) - 65 === +b.dataset.pmrow));
  card.querySelectorAll("[data-pmcol]").forEach((b) => b.onclick = () => fillLine((w) => +w.slice(1) - 1 === +b.dataset.pmcol));
  card.querySelector("#pm-clear").onclick = (ev) => {
    if (!ev.target.dataset.sure) { ev.target.dataset.sure = "1"; ev.target.textContent = "click again to clear the plate"; return; }
    PLATE = null; BRUSH = null; savePlate();
  };
  card.querySelector("#pm-csv").onclick = async (ev) => {
    try { await navigator.clipboard.writeText(plateCsv(PLATE)); ev.target.textContent = "Copied"; }
    catch { err("Copy did not work here. Use download instead."); }
  };
  card.querySelector("#pm-dl").onclick = async () => {
    const name = `${e.title.replace(/[^\w.-]+/g, "_").slice(0, 60) || "plate"}_layout.csv`;
    try { await download(name, plateCsv(PLATE), "text/csv"); } catch (x) { err(x.message); }
  };
}

export const runSheetCanon = canonKey;
