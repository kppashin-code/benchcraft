// benchcraft/calc.py is a line-for-line copy; web/test/calc_cases.json holds the shared cases both must match.
// Units accepted as input.
const UNITS = {
  volume: { L: 1.0, mL: 1e-3, uL: 1e-6, nL: 1e-9 },
  mass: { kg: 1e3, g: 1.0, mg: 1e-3, ug: 1e-6, ng: 1e-9 },
  molar: { M: 1.0, mM: 1e-3, uM: 1e-6, nM: 1e-9, pM: 1e-12 },
};
// Units an answer may be shown in: one step smaller than the inputs, so tiny results do not read 0.
const OUT_UNITS = {
  volume: { ...UNITS.volume, pL: 1e-12 },
  mass: { ...UNITS.mass, pg: 1e-12 },
  molar: { ...UNITS.molar, fM: 1e-15 },
};

export class CalcError extends Error {}

const EPS = 1e-9;
// Answers at or above this, in their largest unit, are rejected rather than printed.
const TOO_BIG = 1e15;

// A computed number must be finite and small enough to print as plain digits.
function fin(x) {
  if (!Number.isFinite(x)) throw new CalcError("Those inputs do not give a finite answer.");
  if (Math.abs(x) >= TOO_BIG) throw new CalcError("Those inputs give an answer too large to show.");
  return x;
}
// As fin, for a quantity that cannot be zero: zero here means it underflowed.
function amt(x) {
  fin(x);
  if (x === 0) throw new CalcError("Those inputs give an answer too small to show.");
  return x;
}

const sig = (x, p) => Number(Number(x).toPrecision(p));
const g = (x) => String(sig(x, 6));
const r4 = (x) => Math.round(x * 1e4) / 1e4;
// 4 decimals, but 4 significant figures below 1, so a small non-zero value never reads 0.
const nz = (x) => (x !== 0 && Math.abs(x) < 1 ? sig(x, 4) : r4(x));
const show = (x) => g(nz(fin(x)));
// Whole numbers with commas; below 1, significant figures instead of a misleading 0.
function comma0(x) {
  amt(x);
  if (Math.abs(x) < 1) return g(x);
  return Math.round(x).toLocaleString("en-US");
}

// Read one input. Blank, missing, non-numeric, negative or out-of-range values throw a short CalcError.
// opts: label, min (inclusive), above (exclusive), max, integer, optional (returns dflt when blank).
export function num(args, key, { label = key, min, above, max, integer = false, optional = false, dflt } = {}) {
  const raw = args[key];
  const blank = raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "");
  if (blank) {
    if (optional) return dflt;
    throw new CalcError(`Enter the ${label}.`);
  }
  const v = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (typeof raw === "boolean" || !Number.isFinite(v)) throw new CalcError(`The ${label} must be a number.`);
  if (above !== undefined && !(v > above)) throw new CalcError(above === 0 ? `The ${label} must be above zero.` : `The ${label} must be above ${above}.`);
  if (min !== undefined && v < min) throw new CalcError(min === 0 ? `The ${label} cannot be negative.` : `The ${label} must be at least ${min}.`);
  if (max !== undefined && v > max) throw new CalcError(`The ${label} must be at most ${max}.`);
  if (integer && !Number.isInteger(v)) throw new CalcError(`The ${label} must be a whole number.`);
  return v;
}

function toBase(value, unit, kind) {
  const table = UNITS[kind];
  if (!Object.hasOwn(table, unit)) throw new CalcError(`'${unit}' is not a ${kind} unit. Use one of ${Object.keys(table).join(", ")}.`);
  return value * table[unit];
}

// The largest unit whose displayed value is at least 1. Comparing the rounded value absorbs
// floating-point error, so 0.0009999999 L reads 1 mL, never 1000 uL. Below the smallest unit
// the value keeps 4 significant figures, so it never reads 0.
export function tidy(value, kind) {
  if (value === 0 || !Number.isFinite(value)) amt(value); // the size limit applies to the shown value, below
  const entries = Object.entries(OUT_UNITS[kind]).sort((a, b) => b[1] - a[1]);
  for (const [unit, factor] of entries) {
    const shown = r4(Math.abs(value) / factor);
    if (shown >= 1) return [Math.sign(value) * fin(shown), unit];
  }
  const [unit, factor] = entries[entries.length - 1];
  return [nz(value / factor), unit];
}

function dilution(a) {
  const c1 = num(a, "c1", { label: "stock concentration", above: 0 });
  const c2 = num(a, "c2", { label: "target concentration", above: 0 });
  const v2 = num(a, "v2", { label: "final volume", above: 0 });
  const { c1_unit, c2_unit, v2_unit } = a;
  const C1 = toBase(c1, c1_unit, "molar"), C2 = toBase(c2, c2_unit, "molar"), V2 = toBase(v2, v2_unit, "volume");
  if (C2 > C1 * (1 + EPS)) throw new CalcError("The target is more concentrated than the stock. You cannot dilute up to it.");
  const intro = `V1 = C2 V2 / C1 = (${g(c2)} ${c2_unit} x ${g(v2)} ${v2_unit}) / ${g(c1)} ${c1_unit}`;
  if (Math.abs(C2 - C1) <= C1 * EPS) {
    return {
      formula: "C1 V1 = C2 V2",
      answer: `${g(v2)} ${v2_unit} of stock as it is; no dilution needed`,
      steps: [intro, "the stock is already at the target concentration", `take ${g(v2)} ${v2_unit} of stock and add no diluent`],
      fold: 1,
    };
  }
  const V1 = (C2 * V2) / C1;
  const [stock, su] = tidy(V1, "volume");
  const [diluent, du] = tidy(V2 - V1, "volume");
  return {
    formula: "C1 V1 = C2 V2",
    answer: `${stock} ${su} of stock, made up to ${g(v2)} ${v2_unit}`,
    steps: [intro, `take ${stock} ${su} of stock`, `add ${diluent} ${du} of diluent to reach ${g(v2)} ${v2_unit}`],
    fold: Math.round((C1 / C2) * 100) / 100,
  };
}

function molarity(a) {
  const mw = num(a, "mw", { label: "molecular weight", above: 0 });
  const m = num(a, "molarity", { label: "concentration", above: 0 });
  const volume = num(a, "volume", { label: "volume", above: 0 });
  const { m_unit, v_unit } = a;
  const grams = mw * toBase(m, m_unit, "molar") * toBase(volume, v_unit, "volume");
  const [amount, unit] = tidy(grams, "mass");
  return {
    formula: "mass = MW x M x V",
    answer: `${amount} ${unit}`,
    steps: [`mass = ${g(mw)} g/mol x ${g(m)} ${m_unit} x ${g(volume)} ${v_unit}`, `= ${g(grams)} g`, `= ${amount} ${unit}`],
  };
}

// w/v: grams per 100 mL. v/v: mL per 100 mL.
function percent(a) {
  const pct = num(a, "percent", { label: "percent", above: 0 });
  const volume = num(a, "volume", { label: "volume", above: 0 });
  const { v_unit, basis = "w/v" } = a;
  if (basis !== "w/v" && basis !== "v/v") throw new CalcError("Use w/v or v/v.");
  if (basis === "v/v" && pct > 100) throw new CalcError("A v/v percent cannot be above 100.");
  const V = toBase(volume, v_unit, "volume");
  const mL = V * 1000;
  if (basis === "v/v") {
    const litres = (pct / 100) * V;
    const [amount, unit] = tidy(litres, "volume");
    return {
      formula: `v/v: ${g(pct)}% means ${g(pct)} mL per 100 mL`,
      answer: `${amount} ${unit} in ${g(volume)} ${v_unit}`,
      steps: [`${g(pct)} mL per 100 mL x ${g(mL)} mL / 100 = ${g(litres * 1000)} mL`, `= ${amount} ${unit}`],
    };
  }
  const grams = (pct / 100) * mL;
  const [amount, unit] = tidy(grams, "mass");
  return {
    formula: `w/v: ${g(pct)}% means ${g(pct)} g per 100 mL`,
    answer: `${amount} ${unit} in ${g(volume)} ${v_unit}`,
    steps: [`${g(pct)} g per 100 mL x ${g(mL)} mL / 100 = ${g(grams)} g`, `= ${amount} ${unit}`],
  };
}

function serial(a) {
  const start = num(a, "start", { label: "starting concentration", above: 0 });
  const fold = num(a, "fold", { label: "fold per step", above: 1 });
  const steps = num(a, "steps", { label: "number of steps", min: 1, max: 24, integer: true });
  const out = [];
  let conc = toBase(start, a.unit, "molar");
  for (let i = 0; i <= steps; i++) {
    const [v, u] = tidy(conc, "molar");
    out.push(`step ${i}: ${v} ${u}`);
    conc /= fold;
  }
  return { formula: `1 in ${g(fold)} each step`, answer: out[out.length - 1].split(": ")[1] + " at the last step", steps: out };
}

// Total cells for a dish or volume: density per unit x amount. The page's current "Cell seeding" form.
function seeding(a) {
  const density = num(a, "density", { label: "cells per unit", above: 0 });
  const amount = num(a, "area_or_volume", { label: "amount", above: 0 });
  const unit = String(a.unit ?? "").trim();
  if (!unit) throw new CalcError("Enter the unit name.");
  const total = density * amount;
  return {
    formula: "cells = density x amount",
    answer: `${comma0(total)} cells`,
    steps: [`${comma0(density)} per ${unit} x ${g(amount)} ${unit}`, `= ${comma0(total)} cells`],
  };
}

// From a count to a pipette: uL of suspension per well, and how to make it up as one master mix.
// Ported from origin/what-changed, where it replaced `seeding`; kept as its own kind so the page's form still works.
function seed_plate(a) {
  const count = num(a, "count", { label: "cell concentration (cells per mL)", above: 0 });
  const want = num(a, "want", { label: "cells per well", above: 0 });
  const wells = num(a, "wells", { label: "number of wells", min: 1, integer: true, optional: true, dflt: 1 });
  const well_ul = num(a, "well_ul", { label: "volume per well", min: 0, optional: true, dflt: 0 });
  const extra = num(a, "extra", { label: "spare percent", min: 0, max: 100, optional: true, dflt: 10 });
  const perWell = amt((want / count) * 1000);
  const lines = [
    `uL of suspension per well = cells wanted / cells per mL x 1000`,
    `= ${comma0(want)} / ${comma0(count)} x 1000 = ${show(perWell)} uL`,
  ];
  if (well_ul > 0 && perWell > well_ul * (1 + EPS)) {
    throw new CalcError(`Each well would need ${show(perWell)} uL of suspension but holds ${g(well_ul)} uL. The cells are too dilute: spin down, resuspend in less medium and count again.`);
  }
  const n = amt(wells * (1 + extra / 100));
  const susp = amt(perWell * n);
  const out = { formula: "uL per well = cells wanted / (cells per mL) x 1000", steps: lines };
  const spare = extra ? ` plus ${g(extra)}% spare (${show(n)} wells' worth)` : "";
  if (well_ul > 0) {
    const medium = Math.max(0, (well_ul - perWell) * n);
    lines.push(`top up each well with ${show(Math.max(0, well_ul - perWell))} uL of medium to reach ${g(well_ul)} uL`);
    const [sv, su] = tidy(susp * 1e-6, "volume"), [mv, mu] = medium > 0 ? tidy(medium * 1e-6, "volume") : [0, "uL"];
    lines.push(`for ${wells} well${wells === 1 ? "" : "s"}${spare}, mix ${sv} ${su} of suspension with ${mv} ${mu} of medium`);
    lines.push(`then put ${g(well_ul)} uL of the mix in each well; the mix holds ${comma0((want / well_ul) * 1000)} cells per mL`);
    out.answer = `${show(perWell)} uL of suspension per well, or ${sv} ${su} suspension + ${mv} ${mu} medium as one mix`;
  } else {
    const [sv, su] = tidy(susp * 1e-6, "volume");
    lines.push(`for ${wells} well${wells === 1 ? "" : "s"}${spare}: ${sv} ${su} of suspension`);
    out.answer = `${show(perWell)} uL of suspension per well`;
  }
  lines.push(`cells needed in all: ${comma0(want * n)}`);
  return out;
}

// A haemocytometer count to cells per mL. Each large square of an improved Neubauer chamber holds 0.1 uL (1e-4 mL).
// `cells` is the live count; `dead` (optional, e.g. trypan blue) adds a viability line.
function count(a) {
  const cells = num(a, "cells", { label: "cells counted", above: 0 });
  const squares = num(a, "squares", { label: "large squares counted", above: 0, integer: true, optional: true, dflt: 4 });
  const dil = num(a, "dilution", { label: "dilution factor", min: 1, optional: true, dflt: 1 });
  const dead = num(a, "dead", { label: "dead cells counted", min: 0, optional: true, dflt: 0 });
  const per = cells / squares;
  const conc = per * dil * 1e4;
  const steps = [`${g(cells)} cells / ${g(squares)} squares = ${show(per)} per square`, `x ${g(dil)} dilution x 10,000 = ${comma0(conc)} cells per mL`];
  const out = { formula: "cells per mL = mean per large square x dilution x 10,000", answer: `${comma0(conc)} cells per mL`, steps, value: conc };
  if (dead > 0) {
    out.viability = Math.round((1000 * cells) / (cells + dead)) / 10;
    steps.push(`viability: ${g(cells)} live of ${g(cells + dead)} = ${out.viability}%`);
  }
  return out;
}

const RCF_K = 1.118e-5;

function rcf(a) {
  const r = num(a, "rpm", { label: "speed (rpm)", above: 0 });
  const radius = num(a, "radius_mm", { label: "rotor radius", above: 0 });
  const v = RCF_K * (radius / 10) * r ** 2;
  return {
    formula: "RCF = 1.118e-5 x r(cm) x rpm^2",
    answer: `${comma0(v)} x g`,
    steps: [`r = ${g(radius)} mm = ${g(radius / 10)} cm`, `RCF = 1.118e-5 x ${g(radius / 10)} x ${g(r)}^2 = ${comma0(v)} x g`],
  };
}

function rpm(a) {
  const force = num(a, "rcf", { label: "force (x g)", above: 0 });
  const radius = num(a, "radius_mm", { label: "rotor radius", above: 0 });
  const v = Math.sqrt(force / (RCF_K * (radius / 10)));
  return {
    formula: "rpm = sqrt(RCF / (1.118e-5 x r(cm)))",
    answer: `${comma0(v)} rpm`,
    steps: [`r = ${g(radius)} mm = ${g(radius / 10)} cm`, `rpm = sqrt(${g(force)} / (1.118e-5 x ${g(radius / 10)})) = ${comma0(v)} rpm`],
  };
}

const KINDS = { dilution, molarity, percent, serial, seeding, seed_plate, count, rcf, rpm };

export function run(kind, args) {
  const fn = KINDS[kind];
  if (!fn) throw new CalcError(`No calculation called '${kind}'.`);
  const out = fn(args || {});
  // Every computed number passes fin() or amt() on its way into a string; this is a last guard.
  for (const s of [out.answer, ...out.steps]) if (/NaN|Infinity|∞/.test(s)) throw new CalcError("Those inputs do not give a finite answer.");
  return { ...out, kind };
}
