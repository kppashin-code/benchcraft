// The Calculator page; the maths is in lib/calc.js, run by the server's /calc.
import * as B from "./lib/backend.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// saveNote writes a result into the open entry's bench notes, in ui.js.
let EXP = null, saveNote = null;
let CALC = { kind: "dilution", result: null };

export function showCalc(ctx) {
  ({ EXP, saveNote } = ctx);
  return openCalc();
}

async function api(path, method = "GET", body) {
  return B.api(path, method, body);
}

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
    await saveNote(r);
    $("#calc-saved").textContent = "saved into your bench notes";
  };
}
