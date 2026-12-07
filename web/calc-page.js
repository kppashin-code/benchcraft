// The Calculator page; the maths is in lib/calc.js, run by the server's /calc.
import * as B from "./lib/backend.js";
import { TOOLKITS, fieldsOf, toolkitCalc } from "./lib/toolkits.js";
import { parse, evaluate, show, label } from "./lib/formula.js";
import { unit as unitName, units } from "./lib/units.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// saveNote writes a result into the open entry's bench notes, in ui.js.
let EXP = null, saveNote = null;
// VALS keeps each tab's values while the page is open; SPEED_FROM is the Speed field typed in last.
// kind "more" is the field toolkits; CALC.more is the calculation picked there. FIELDS come from the profile.
let CALC = { kind: "dilution", more: null, result: null, steps: false };
let FIELDS = Object.keys(TOOLKITS);
let VALS = {};
let SPEED_FROM = "rpm";
let TIMER = null, SEQ = 0;

// Custom: your own calculations, kept in this app's storage as { id, name, formula, unit }.
// CALC.mine is the one picked; CALC.form is the New or Edit form while it is open.
const MINE_KEY = "bc.calcs";
let MINE = [];
const loadMine = () => { try { MINE = JSON.parse(localStorage.getItem(MINE_KEY) || "[]").filter((c) => c && c.id && c.formula); } catch { MINE = []; } };
const saveMine = () => { try { localStorage.setItem(MINE_KEY, JSON.stringify(MINE)); } catch { /* storage blocked */ } };
const fieldLabel = (f) => { const s = label(f); return s.charAt(0).toUpperCase() + s.slice(1); };
const mine = () => MINE.find((c) => c.id === CALC.mine) || MINE[0] || null;

export async function showCalc(ctx) {
  ({ EXP, saveNote } = ctx);
  loadMine();
  try { FIELDS = fieldsOf((await api("/settings")).profile); } catch { FIELDS = Object.keys(TOOLKITS); }
  const offered = FIELDS.flatMap((f) => TOOLKITS[f].calcs.map((c) => c.kind));
  if (!offered.includes(CALC.more)) CALC.more = offered[0];
  return openCalc();
}

async function api(path, method = "GET", body) {
  return B.api(path, method, body);
}

const MOLAR_UNITS = ["M", "mM", "uM", "nM", "pM"];
const VOL_UNITS = ["L", "mL", "uL", "nL"];
// Seeding's unit is any name to the server; these are the ones offered.
const SEED_UNITS = ["cm²", "well", "mL"];

// Each row: [key, label, default, unit] where unit is [key, "molar" | "volume" | "seed", default].
const CALC_FORMS = {
  dilution: { label: "Dilution", rows: [
    ["c1", "Stock", 1, ["c1_unit", "molar", "M"]],
    ["c2", "Target", 100, ["c2_unit", "molar", "mM"]],
    ["v2", "Final volume", 50, ["v2_unit", "volume", "mL"]]] },
  molarity: { label: "Molarity", rows: [
    ["mw", "MW, g/mol", 294.19],
    ["molarity", "Concentration", 100, ["m_unit", "molar", "mM"]],
    ["volume", "Volume", 50, ["v_unit", "volume", "mL"]]] },
  percent: { label: "Percent", rows: [
    ["percent", "Percent, w/v", 2],
    ["volume", "Volume", 50, ["v_unit", "volume", "mL"]]] },
  serial: { label: "Serial", rows: [
    ["start", "Start", 1, ["unit", "molar", "mM"]],
    ["fold", "Fold per step", 10],
    ["steps", "Dilutions", 5]] },
  seeding: { label: "Seeding", rows: [
    ["density", "Density", 50000],
    ["area_or_volume", "Amount", 6, ["unit", "seed", "cm²"]]] },
  speed: { label: "Speed", rows: [
    ["rpm", "Speed, rpm", 3000],
    ["rcf", "Force, × g", ""],
    ["radius_mm", "Rotor radius, mm", 95]] },
};

function openCalc() {
  modal.classList.add("wide");
  drawCalc();
  modal.showModal();
}

// The calculation the open tab runs, and its rows. Toolkit rows carry a unit as plain text, and options
// for a word ({ text }) or a pick ({ choice }) in place of a number.
const calcKind = () => (CALC.kind === "more" ? CALC.more : CALC.kind);
const rowsOf = (kind) => (CALC_FORMS[kind] || toolkitCalc(kind)).rows;

function vals(kind) {
  if (!VALS[kind]) {
    const v = {};
    for (const [key, , dflt, unit] of rowsOf(kind)) {
      v[key] = String(dflt);
      if (Array.isArray(unit)) v[unit[0]] = unit[2];
    }
    VALS[kind] = v;
  }
  return VALS[kind];
}

function drawCalc() {
  if (CALC.kind === "custom") return drawCustom();
  const kind = calcKind();
  const v = vals(kind);
  const unitCell = (unit) => {
    if (!Array.isArray(unit)) return `<span class="calc-unit">${esc(units(unit || ""))}</span>`;
    const [key, type] = unit;
    const opts = type === "molar" ? MOLAR_UNITS : type === "seed" ? SEED_UNITS : VOL_UNITS;
    return `<select data-arg="${key}" aria-label="Unit">${opts.map(u =>
      `<option value="${esc(u)}" ${u === v[key] ? "selected" : ""}>${esc(unitName(u))}</option>`).join("")}</select>`;
  };
  const row = ([key, label, , unit, opt]) => opt?.choice ? `
    <label for="calc-${key}">${esc(label)}</label>
    <select id="calc-${key}" class="calc-wide" data-arg="${key}">${opt.choice.map(o =>
      `<option ${o === v[key] ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>` : opt?.text ? `
    <label for="calc-${key}">${esc(label)}</label>
    <input id="calc-${key}" class="calc-wide" data-arg="${key}" type="text" value="${esc(v[key])}" autocomplete="off" spellcheck="false">` : `
    <label for="calc-${key}">${esc(label)}</label>
    <input id="calc-${key}" data-arg="${key}" type="number" step="any" value="${esc(v[key])}">
    ${unitCell(unit)}`;
  // The More tab opens with one Calculation list; more than one field groups it by field.
  const option = (c) => `<option value="${c.kind}" ${c.kind === CALC.more ? "selected" : ""}>${esc(c.label)}</option>`;
  const picker = CALC.kind !== "more" ? "" : `
    <label for="calc-pick">Calculation</label>
    <select id="calc-pick">${FIELDS.length === 1
      ? TOOLKITS[FIELDS[0]].calcs.map(option).join("")
      : FIELDS.map((f) => `<optgroup label="${esc(TOOLKITS[f].label)}">${TOOLKITS[f].calcs.map(option).join("")}</optgroup>`).join("")}</select>
    <span></span><span class="calc-gap"></span>`;
  const body = shell(`<div class="calc-grid">${picker}${rowsOf(kind).map(row).join("")}</div>`);
  const pick = $("#calc-pick");
  if (pick) pick.onchange = () => { CALC.more = pick.value; CALC.result = null; drawCalc(); };
  body.querySelectorAll("[data-arg]").forEach(el => el.addEventListener("input", () => {
    v[el.dataset.arg] = el.value;
    if (CALC.kind === "speed" && (el.dataset.arg === "rpm" || el.dataset.arg === "rcf")) SPEED_FROM = el.dataset.arg;
    clearTimeout(TIMER);
    TIMER = setTimeout(compute, 250);
  }));
  drawOut();
  compute();
}

// The frame every tab shares: the heading, the switch, the fields and the answer.
function shell(left, wide = false) {
  const tabs = [...Object.entries(CALC_FORMS).map(([k, f]) => [k, f.label]), ["more", "More"], ["custom", "Custom"]];
  $("#modal-body").innerHTML = `<div class="bn calc">
    <div class="bn-head"><h2>Calculator</h2></div>
    <div class="set-tabs" role="tablist">${tabs.map(([k, label]) =>
      `<button role="tab" aria-selected="${k === CALC.kind}" class="${k === CALC.kind ? "on" : ""}" data-kind="${k}">${esc(label)}</button>`).join("")}</div>
    <div class="calc-body${wide ? " calc-one" : ""}">
      <div>${left}</div>
      ${wide ? "" : `<div id="calc-out"></div>`}
    </div>
    <div class="err" id="calc-err"></div>
  </div>`;
  const body = $("#modal-body");
  body.querySelectorAll("[data-kind]").forEach(el => el.onclick = () => {
    if (el.dataset.kind === CALC.kind) return;
    clearTimeout(TIMER); SEQ++;
    CALC.kind = el.dataset.kind; CALC.result = null; CALC.form = null; drawCalc();
  });
  return body;
}

// ---------- Custom ----------

function drawCustom() {
  const c = mine();
  if (!c && !CALC.form) CALC.form = { name: "", formula: "", unit: "" };
  if (CALC.form) return drawForm();
  CALC.mine = c.id;
  let fields = [];
  try { fields = parse(c.formula).fields; } catch { /* shown when it computes */ }
  const v = (VALS[`mine:${c.id}`] ||= {});
  const body = shell(`<div class="calc-grid">
      <label for="calc-mine">Calculation</label>
      <select id="calc-mine">${MINE.map((m) => `<option value="${esc(m.id)}" ${m.id === c.id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select>
      <button class="ghost sm" id="calc-new">New</button>
      <span class="calc-gap"></span>
      ${fields.map((f) => `<label for="calc-f-${esc(f)}">${esc(fieldLabel(f))}</label>
      <input id="calc-f-${esc(f)}" class="calc-wide" data-field="${esc(f)}" type="number" step="any" value="${esc(v[f] ?? "")}">`).join("")}
    </div>
    <div class="calc-mine-acts"><button class="quiet sm" id="calc-edit">Edit</button><button class="quiet sm" id="calc-rm">Remove</button></div>`);
  $("#calc-mine").onchange = (e) => { CALC.mine = e.target.value; CALC.result = null; drawCalc(); };
  $("#calc-new").onclick = () => { CALC.form = { name: "", formula: "", unit: "" }; drawCalc(); };
  $("#calc-edit").onclick = () => { CALC.form = { ...c }; drawCalc(); };
  const rm = $("#calc-rm");
  rm.onclick = () => {
    if (!rm.dataset.sure) { rm.dataset.sure = "1"; rm.textContent = "Confirm remove"; return; }
    MINE = MINE.filter((m) => m.id !== c.id); saveMine();
    delete VALS[`mine:${c.id}`];
    CALC.mine = null; CALC.result = null; drawCalc();
  };
  body.querySelectorAll("[data-field]").forEach((el) => el.addEventListener("input", () => { v[el.dataset.field] = el.value; computeMine(); }));
  computeMine();
}

function computeMine() {
  const c = mine(), err = $("#calc-err");
  if (!c) return;
  const v = VALS[`mine:${c.id}`] || {};
  const body = $("#modal-body");
  let f;
  try { f = parse(c.formula); } catch (e) { CALC.result = null; drawOut(); err.textContent = e.message; return; }
  const nums = {};
  for (const k of f.fields) {
    const el = body.querySelector(`[data-field="${k}"]`);
    if (!el || el.validity?.badInput || String(v[k] ?? "").trim() === "" || !Number.isFinite(+v[k])) { CALC.result = null; drawOut(); err.textContent = ""; return; }
    nums[k] = +v[k];
  }
  try {
    const n = evaluate(f, nums);
    const unit = (c.unit || "").trim();
    const put = c.formula.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (w) => (w in nums ? show(nums[w]) : w));
    CALC.result = { answer: `${show(n)}${unit ? " " + unit : ""}`, formula: `${c.name} = ${c.formula}`, steps: [`${put} = ${show(n)}${unit ? " " + unit : ""}`] };
    err.textContent = "";
  } catch (e) {
    CALC.result = null; err.textContent = e.message;
  }
  drawOut();
}

function drawForm() {
  const f = CALC.form;
  const body = shell(`<div class="calc-grid">
      <label for="calc-name">Name</label>
      <input id="calc-name" class="calc-wide" type="text" value="${esc(f.name)}" autocomplete="off">
      <label for="calc-formula">Formula</label>
      <input id="calc-formula" class="calc-wide calc-mono" type="text" value="${esc(f.formula)}" autocomplete="off" spellcheck="false">
      <label for="calc-unit">Answer unit</label>
      <input id="calc-unit" class="calc-wide" type="text" value="${esc(f.unit)}" placeholder="mL" autocomplete="off">
      <span class="calc-skip"></span><div class="calc-wide calc-fields" id="calc-fields"></div>
      <span class="calc-skip"></span><div class="calc-wide calc-form-acts"><button id="calc-keep">Save</button>${MINE.length ? `<button class="quiet" id="calc-cancel">Cancel</button>` : ""}</div>
    </div>`, true);
  const name = $("#calc-name"), formula = $("#calc-formula"), unit = $("#calc-unit"), err = $("#calc-err");
  const preview = () => {
    let fs = [];
    try { fs = parse(formula.value).fields; } catch { /* checked on Save */ }
    $("#calc-fields").textContent = fs.length ? `Fields: ${fs.map(label).join(", ")}` : "";
  };
  [name, formula, unit].forEach((el) => el.addEventListener("input", () => {
    Object.assign(f, { name: name.value, formula: formula.value, unit: unit.value });
    err.textContent = ""; preview();
  }));
  preview();
  const cancel = $("#calc-cancel");
  if (cancel) cancel.onclick = () => { CALC.form = null; drawCalc(); };
  $("#calc-keep").onclick = () => {
    if (!name.value.trim()) { err.textContent = "Enter a name."; name.focus(); return; }
    try { parse(formula.value); } catch (e) { err.textContent = e.message; formula.focus(); return; }
    const c = { id: f.id || `c${Date.now().toString(36)}`, name: name.value.trim(), formula: formula.value.trim(), unit: unit.value.trim() };
    const at = MINE.findIndex((m) => m.id === c.id);
    if (at >= 0) MINE[at] = c; else MINE.push(c);
    saveMine();
    CALC.mine = c.id; CALC.form = null; CALC.result = null; drawCalc();
  };
  (f.name ? formula : name).focus();
}

// The request for the current tab, or null while a field is empty or not a number.
function request() {
  const kind = calcKind(), v = vals(kind), body = $("#modal-body");
  const el = (key) => body.querySelector(`[data-arg="${key}"]`);
  const filled = (key) => {
    const e = el(key);
    if (!e || e.validity?.badInput) return false;
    return e.type === "number" ? e.value.trim() !== "" && Number.isFinite(+e.value) : e.value.trim() !== "";
  };
  if (kind === "speed") {
    const from = SPEED_FROM;
    if (!filled(from) || !filled("radius_mm")) return null;
    return from === "rpm"
      ? { kind: "rcf", args: { rpm: +v.rpm, radius_mm: +v.radius_mm } }
      : { kind: "rpm", args: { rcf: +v.rcf, radius_mm: +v.radius_mm } };
  }
  const args = {};
  for (const [key, , , unit, opt] of rowsOf(kind)) {
    if (!filled(key)) return null;
    args[key] = opt ? v[key] : +v[key];
    if (Array.isArray(unit)) {
      args[unit[0]] = v[unit[0]];
    }
  }
  return { kind, args };
}

async function compute() {
  clearTimeout(TIMER);
  const seq = ++SEQ, kind = calcKind(), from = SPEED_FROM;
  const req = request();
  const err = $("#calc-err");
  if (!req) { CALC.result = null; drawOut(); if (err) err.textContent = ""; return; }
  try {
    const r = await api("/calc", "POST", req);
    if (seq !== SEQ || kind !== calcKind()) return;
    CALC.result = r;
    if (err) err.textContent = "";
    if (kind === "speed") fillSpeed(r, from);
    drawOut();
  } catch (e) {
    if (seq !== SEQ || kind !== calcKind()) return;
    CALC.result = null;
    drawOut();
    if (err) err.textContent = e.message;
  }
}

// Put the worked-out speed or force into the other field, unless it is being typed in.
function fillSpeed(r, from) {
  const other = from === "rpm" ? "rcf" : "rpm";
  const n = parseFloat(String(r.answer).replace(/,/g, ""));
  if (!Number.isFinite(n)) return;
  const el = $(`#modal-body [data-arg="${other}"]`);
  if (!el || el === document.activeElement) return;
  el.value = String(n);
  vals("speed")[other] = String(n);
}

function drawOut() {
  const out = $("#calc-out");
  if (!out) return;
  const r = CALC.result;
  if (!r) { out.innerHTML = ""; return; }
  out.innerHTML = `<div class="calc-out">
    <div class="ans">${esc(units(r.answer))}</div>
    <div class="frm">${esc(units(r.formula))}</div>
    <div class="calc-foot">
      <details class="calc-steps" ${CALC.steps ? "open" : ""}><summary>Steps</summary>
        <div class="stp">${(r.steps || []).map((x) => esc(units(x))).join("<br>")}</div></details>
      ${EXP ? `<button class="link" id="calc-save">Save to entry</button>` : ""}
    </div>
  </div>`;
  out.querySelector("details").addEventListener("toggle", (e) => { CALC.steps = e.target.open; });
  const save = $("#calc-save");
  if (save) save.onclick = async () => {
    save.disabled = true;
    try {
      await saveNote(r);
      save.textContent = "Saved";
    } catch (e) {
      save.disabled = false;
      $("#calc-err").textContent = e.message;
    }
  };
}
