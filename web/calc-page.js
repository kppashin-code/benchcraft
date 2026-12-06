// The Calculator page; the maths is in lib/calc.js, run by the server's /calc.
import * as B from "./lib/backend.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// saveNote writes a result into the open entry's bench notes, in ui.js.
let EXP = null, saveNote = null;
// VALS keeps each tab's values while the page is open; SPEED_FROM is the Speed field typed in last.
let CALC = { kind: "dilution", result: null, steps: false };
let VALS = {};
let SPEED_FROM = "rpm";
let TIMER = null, SEQ = 0;

export function showCalc(ctx) {
  ({ EXP, saveNote } = ctx);
  return openCalc();
}

async function api(path, method = "GET", body) {
  return B.api(path, method, body);
}

const MOLAR_UNITS = ["M", "mM", "uM", "nM", "pM"];
const VOL_UNITS = ["L", "mL", "uL", "nL"];

// Each row: [key, label, default, unit] where unit is [key, "molar" | "volume" | "text", default].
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
    ["steps", "Steps", 5]] },
  seeding: { label: "Seeding", rows: [
    ["density", "Cells per unit", 50000],
    ["area_or_volume", "Amount", 6, ["unit", "text", "cm2"]]] },
  speed: { label: "Speed", rows: [
    ["rpm", "Speed, rpm", 3000],
    ["rcf", "Force, x g", ""],
    ["radius_mm", "Rotor radius, mm", 95]] },
};

function openCalc() {
  modal.classList.add("wide");
  drawCalc();
  modal.showModal();
}

function vals(kind) {
  if (!VALS[kind]) {
    const v = {};
    for (const [key, , dflt, unit] of CALC_FORMS[kind].rows) {
      v[key] = String(dflt);
      if (unit) v[unit[0]] = unit[2];
    }
    VALS[kind] = v;
  }
  return VALS[kind];
}

function drawCalc() {
  const form = CALC_FORMS[CALC.kind];
  const v = vals(CALC.kind);
  const unitCell = (unit) => {
    if (!unit) return `<span></span>`;
    const [key, type] = unit;
    if (type === "text") return `<input data-arg="${key}" type="text" value="${esc(v[key])}" aria-label="Unit">`;
    const opts = type === "molar" ? MOLAR_UNITS : VOL_UNITS;
    return `<select data-arg="${key}" aria-label="Unit">${opts.map(u =>
      `<option ${u === v[key] ? "selected" : ""}>${esc(u)}</option>`).join("")}</select>`;
  };
  const row = ([key, label, , unit]) => `
    <label for="calc-${key}">${esc(label)}</label>
    <input id="calc-${key}" data-arg="${key}" type="number" step="any" value="${esc(v[key])}">
    ${unitCell(unit)}`;

  $("#modal-body").innerHTML = `<div class="calc">
    <div class="bn-head"><h2>Calculator</h2></div>
    <div class="chips lab-tabs">${Object.entries(CALC_FORMS).map(([k, f]) =>
      `<span class="chip fz-tab ${k === CALC.kind ? "on" : ""}" data-kind="${k}">${esc(f.label)}</span>`).join("")}</div>
    <div class="calc-grid">${form.rows.map(row).join("")}</div>
    <div id="calc-out"></div>
    <div class="err" id="calc-err"></div>
  </div>`;

  const body = $("#modal-body");
  body.querySelectorAll("[data-kind]").forEach(el => el.onclick = () => {
    if (el.dataset.kind === CALC.kind) return;
    CALC.kind = el.dataset.kind; CALC.result = null; drawCalc();
  });
  body.querySelectorAll("[data-arg]").forEach(el => el.addEventListener("input", () => {
    v[el.dataset.arg] = el.value;
    if (CALC.kind === "speed" && (el.dataset.arg === "rpm" || el.dataset.arg === "rcf")) SPEED_FROM = el.dataset.arg;
    clearTimeout(TIMER);
    TIMER = setTimeout(compute, 250);
  }));
  drawOut();
  compute();
}

// The request for the current tab, or null while a field is empty or not a number.
function request() {
  const kind = CALC.kind, v = vals(kind), body = $("#modal-body");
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
  for (const [key, , , unit] of CALC_FORMS[kind].rows) {
    if (!filled(key)) return null;
    args[key] = +v[key];
    if (unit) {
      if (unit[1] === "text" && !filled(unit[0])) return null;
      args[unit[0]] = v[unit[0]];
    }
  }
  return { kind, args };
}

async function compute() {
  clearTimeout(TIMER);
  const seq = ++SEQ, kind = CALC.kind, from = SPEED_FROM;
  const req = request();
  const err = $("#calc-err");
  if (!req) { CALC.result = null; drawOut(); if (err) err.textContent = ""; return; }
  try {
    const r = await api("/calc", "POST", req);
    if (seq !== SEQ || kind !== CALC.kind) return;
    CALC.result = r;
    if (err) err.textContent = "";
    if (kind === "speed") fillSpeed(r, from);
    drawOut();
  } catch (e) {
    if (seq !== SEQ || kind !== CALC.kind) return;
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
    <div class="ans">${esc(r.answer)}</div>
    <div class="frm">${esc(r.formula)}</div>
    <div class="calc-foot">
      <details class="calc-steps" ${CALC.steps ? "open" : ""}><summary>Steps</summary>
        <div class="stp">${(r.steps || []).map(esc).join("<br>")}</div></details>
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
