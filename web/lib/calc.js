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

// A number in a result: null for one that is not finite, as JSON.stringify would send it and as
// benchcraft/calc.py's _out gives.
export const out = (x) => (Number.isFinite(x) ? x : null);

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
  // Only numbers and numeric text: Number([5]) would read 5, which the server's copy refuses.
  const v = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.trim()) : NaN;
  if (!Number.isFinite(v)) throw new CalcError(`The ${label} must be a number.`);
  if (above !== undefined && !(v > above)) throw new CalcError(above === 0 ? `The ${label} must be above zero.` : `The ${label} must be above ${above}.`);
  if (min !== undefined && v < min) throw new CalcError(min === 0 ? `The ${label} cannot be negative.` : `The ${label} must be at least ${min}.`);
  if (max !== undefined && v > max) throw new CalcError(`The ${label} must be at most ${max}.`);
  if (integer && !Number.isInteger(v)) throw new CalcError(`The ${label} must be a whole number.`);
  return v;
}

// A unit given as anything but text (a list, a number) is refused; a missing one reads 'undefined'.
function toBase(value, unit, kind) {
  const table = UNITS[kind];
  if (unit != null && typeof unit !== "string") throw new CalcError(`Use one of ${Object.keys(table).join(", ")} for the ${kind} unit.`);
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
  const intro = `V1 = C2 V2 / C1 = (${g(c2)} ${c2_unit} × ${g(v2)} ${v2_unit}) / ${g(c1)} ${c1_unit}`;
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
    fold: out(Math.round((C1 / C2) * 100) / 100),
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
    formula: "mass = MW × M × V",
    answer: `${amount} ${unit}`,
    steps: [`mass = ${g(mw)} g/mol × ${g(m)} ${m_unit} × ${g(volume)} ${v_unit}`, `= ${g(grams)} g`, `= ${amount} ${unit}`],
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
      steps: [`${g(pct)} mL per 100 mL × ${g(mL)} mL / 100 = ${g(litres * 1000)} mL`, `= ${amount} ${unit}`],
    };
  }
  const grams = (pct / 100) * mL;
  const [amount, unit] = tidy(grams, "mass");
  return {
    formula: `w/v: ${g(pct)}% means ${g(pct)} g per 100 mL`,
    answer: `${amount} ${unit} in ${g(volume)} ${v_unit}`,
    steps: [`${g(pct)} g per 100 mL × ${g(mL)} mL / 100 = ${g(grams)} g`, `= ${amount} ${unit}`],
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
  const unit = typeof a.unit === "string" ? a.unit.trim() : "";
  if (!unit) throw new CalcError("Enter the unit name.");
  const total = density * amount;
  return {
    formula: "cells = density × amount",
    answer: `${comma0(total)} cells`,
    steps: [`${comma0(density)} per ${unit} × ${g(amount)} ${unit}`, `= ${comma0(total)} cells`],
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
    `uL of suspension per well = cells wanted / cells per mL × 1000`,
    `= ${comma0(want)} / ${comma0(count)} × 1000 = ${show(perWell)} uL`,
  ];
  if (well_ul > 0 && perWell > well_ul * (1 + EPS)) {
    throw new CalcError(`Each well would need ${show(perWell)} uL of suspension but holds ${g(well_ul)} uL. The cells are too dilute: spin down, resuspend in less medium and count again.`);
  }
  const n = amt(wells * (1 + extra / 100));
  const susp = amt(perWell * n);
  const out = { formula: "uL per well = cells wanted / (cells per mL) × 1000", steps: lines };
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
  const steps = [`${g(cells)} cells / ${g(squares)} squares = ${show(per)} per square`, `× ${g(dil)} dilution × 10,000 = ${comma0(conc)} cells per mL`];
  const res = { formula: "cells per mL = mean per large square × dilution × 10,000", answer: `${comma0(conc)} cells per mL`, steps, value: out(conc) };
  if (dead > 0) {
    res.viability = out(Math.round((1000 * cells) / (cells + dead)) / 10);
    steps.push(`viability: ${g(cells)} live of ${g(cells + dead)} = ${res.viability}%`);
  }
  return res;
}

const RCF_K = 1.118e-5;

function rcf(a) {
  const r = num(a, "rpm", { label: "speed (rpm)", above: 0 });
  const radius = num(a, "radius_mm", { label: "rotor radius", above: 0 });
  const v = RCF_K * (radius / 10) * r ** 2;
  return {
    formula: "RCF = 1.118e-5 × r(cm) × rpm²",
    answer: `${comma0(v)} × g`,
    steps: [`r = ${g(radius)} mm = ${g(radius / 10)} cm`, `RCF = 1.118e-5 × ${g(radius / 10)} × ${g(r)}² = ${comma0(v)} × g`],
  };
}

function rpm(a) {
  const force = num(a, "rcf", { label: "force (× g)", above: 0 });
  const radius = num(a, "radius_mm", { label: "rotor radius", above: 0 });
  const v = Math.sqrt(force / (RCF_K * (radius / 10)));
  return {
    formula: "rpm = sqrt(RCF / (1.118e-5 × r(cm)))",
    answer: `${comma0(v)} rpm`,
    steps: [`r = ${g(radius)} mm = ${g(radius / 10)} cm`, `rpm = sqrt(${g(force)} / (1.118e-5 × ${g(radius / 10)})) = ${comma0(v)} rpm`],
  };
}

// ---- Field toolkits ----------------------------------------------------------------------------------
// Small calculations offered by research field (lib/toolkits.js lists them for the page). Each pure
// function takes one object of inputs and returns a number; the kind below it formats the answer.
const AVOGADRO = 6.02214076e23;

// Polymer synthesis

// DPn = ([M]0/[I]0) x p, for a living or controlled chain growth (ATRP, RAFT, anionic). Odian, Principles of Polymerization, 4th ed., 3-15.
export function targetDp(a) {
  const ratio = num(a, "ratio", { label: "monomer to initiator ratio", above: 0 });
  const p = num(a, "conversion", { label: "conversion (0 to 1)", above: 0, max: 1, optional: true, dflt: 1 });
  return ratio * p;
}

// [M]0/[I]0 = (Mn - M_end) / (M_monomer x p), the ratio that gives a target Mn. Inverse of Mn = DPn x M_monomer + M_end (Odian 3-15).
export function monomerToInitiator(a) {
  const mn = num(a, "mn", { label: "target Mn (g/mol)", above: 0 });
  const mMon = num(a, "monomer_mw", { label: "monomer molar mass", above: 0 });
  const mEnd = num(a, "end_mw", { label: "end group molar mass", min: 0, optional: true, dflt: 0 });
  const p = num(a, "conversion", { label: "conversion (0 to 1)", above: 0, max: 1, optional: true, dflt: 1 });
  if (!(mn > mEnd)) throw new CalcError("The target Mn must be larger than the end group molar mass.");
  return (mn - mEnd) / (mMon * p);
}

// Mn = DPn x M_monomer + M_end, the theoretical number-average molar mass (Odian 3-15).
export function theoreticalMn(a) {
  const dp = num(a, "dp", { label: "degree of polymerisation", above: 0 });
  const mMon = num(a, "monomer_mw", { label: "monomer molar mass", above: 0 });
  const mEnd = num(a, "end_mw", { label: "end group molar mass", min: 0, optional: true, dflt: 0 });
  return dp * mMon + mEnd;
}

// m_I = (m_M / M_M) / ratio x M_I, the initiator (or CTA) mass for a monomer mass and [M]0/[I]0. Stoichiometry.
export function initiatorMass(a) {
  const mM = num(a, "monomer_g", { label: "monomer mass (g)", above: 0 });
  const MM = num(a, "monomer_mw", { label: "monomer molar mass", above: 0 });
  const ratio = num(a, "ratio", { label: "monomer to initiator ratio", above: 0 });
  const MI = num(a, "initiator_mw", { label: "initiator molar mass", above: 0 });
  return (mM / MM / ratio) * MI;
}

// Xn = (1 + r) / (1 + r - 2rp), step growth; r = 1 gives Carothers' Xn = 1 / (1 - p). Odian 2-137 (Carothers 1936).
export function carothersDp(a) {
  const p = num(a, "conversion", { label: "extent of reaction (0 to 1)", min: 0, max: 1 });
  const r = num(a, "r", { label: "stoichiometric ratio r (0 to 1)", above: 0, max: 1, optional: true, dflt: 1 });
  const denom = 1 + r - 2 * r * p;
  if (!(denom > 0)) throw new CalcError("At full conversion with r = 1 the chain length has no limit.");
  return (1 + r) / denom;
}

// wt% solids = 100 x m_solids / (m_solids + m_solvent). Definition.
export function wtSolids(a) {
  const solids = num(a, "solids_g", { label: "solids mass (g)", above: 0 });
  const solvent = num(a, "solvent_g", { label: "solvent mass (g)", min: 0 });
  return (100 * solids) / (solids + solvent);
}

// m_solvent = m_solids x (100 / wt% - 1), the solvent that brings solids to a target wt%. Rearranged definition.
export function solventForSolids(a) {
  const solids = num(a, "solids_g", { label: "solids mass (g)", above: 0 });
  const wt = num(a, "wt_percent", { label: "target wt% solids", above: 0, max: 100 });
  return solids * (100 / wt - 1);
}

// n_XL = n_M x x / (100 - x), crosslinker moles for x mol% of all polymerisable monomer (crosslinker included). Definition.
export function crosslinkerMol(a) {
  const nM = num(a, "monomer_mol", { label: "monomer amount (mol)", above: 0 });
  const x = num(a, "mol_percent", { label: "crosslinker mol%", above: 0 });
  if (!(x < 100)) throw new CalcError("The crosslinker mol% must be below 100.");
  return (nM * x) / (100 - x);
}

// mol% XL = 100 x n_XL / (n_XL + n_M). Definition, same convention as crosslinkerMol.
export function crosslinkerMolPercent(a) {
  const nXL = num(a, "crosslinker_mol", { label: "crosslinker amount (mol)", above: 0 });
  const nM = num(a, "monomer_mol", { label: "monomer amount (mol)", above: 0 });
  return (100 * nXL) / (nXL + nM);
}

// Đ = Mw / Mn. IUPAC Recommendations 2009, Pure Appl. Chem. 81, 351.
export function dispersity(a) {
  const mw = num(a, "mw", { label: "Mw", above: 0 });
  const mn = num(a, "mn", { label: "Mn", above: 0 });
  return mw / mn;
}

// Cell culture

// Td = t x ln 2 / ln(N / N0), exponential growth. Freshney, Culture of Animal Cells, 7th ed., ch. 19.
export function doublingTime(a) {
  const n0 = num(a, "n0", { label: "starting cell number", above: 0 });
  const n = num(a, "n", { label: "final cell number", above: 0 });
  const t = num(a, "hours", { label: "time (hours)", above: 0 });
  if (!(n > n0)) throw new CalcError("The final count must be above the starting count.");
  return (t * Math.LN2) / Math.log(n / n0);
}

// PD = log2(N / N0) = 3.32 x log10(N / N0), population doublings in one passage. ATCC Animal Cell Culture Guide.
export function populationDoublings(a) {
  const n0 = num(a, "n0", { label: "cells seeded", above: 0 });
  const n = num(a, "n", { label: "cells harvested", above: 0 });
  return Math.log2(n / n0);
}

// viability % = 100 x live / (live + dead), trypan blue exclusion. Strober, Curr. Protoc. Immunol. 2015, A3.B.
export function viability(a) {
  const live = num(a, "live", { label: "live cells", min: 0 });
  const dead = num(a, "dead", { label: "dead cells", min: 0 });
  if (!(live + dead > 0)) throw new CalcError("Count at least one cell.");
  return (100 * live) / (live + dead);
}

// Molecular biology

// MW(dsDNA) = bp x 617.96 + 36.04 g/mol. NEB, NEBioCalculator.
const dsDnaMw = (bp) => bp * 617.96 + 36.04;

// pmol = ng x 1000 / MW. NEB, NEBioCalculator (dsDNA mass to moles).
export function dsDnaPmol(a) {
  const ng = num(a, "ng", { label: "DNA mass (ng)", above: 0 });
  const bp = num(a, "bp", { label: "length (bp)", above: 0, integer: true });
  return (ng * 1000) / dsDnaMw(bp);
}

// insert ng = vector ng x (insert bp / vector bp) x molar ratio. NEB, NEBioCalculator (ligation).
export function ligationInsertNg(a) {
  const vectorNg = num(a, "vector_ng", { label: "vector mass (ng)", above: 0 });
  const vectorBp = num(a, "vector_bp", { label: "vector length (bp)", above: 0 });
  const insertBp = num(a, "insert_bp", { label: "insert length (bp)", above: 0 });
  const ratio = num(a, "ratio", { label: "insert to vector molar ratio", above: 0, optional: true, dflt: 3 });
  return vectorNg * (insertBp / vectorBp) * ratio;
}

const A260 = { dsDNA: 50, ssDNA: 33, RNA: 40 };
const a260Type = (a) => {
  const type = a.type ?? "dsDNA";
  if (typeof type !== "string" || !Object.hasOwn(A260, type)) throw new CalcError("Use dsDNA, ssDNA or RNA.");
  return type;
};
// ug/mL = A260 x factor x dilution; factor 50 dsDNA, 33 ssDNA, 40 RNA. Sambrook & Russell, Molecular Cloning, 3rd ed., A8.20.
export function a260Concentration(a) {
  const abs = num(a, "a260", { label: "A260", min: 0 });
  const dil = num(a, "dilution", { label: "dilution factor", min: 1, optional: true, dflt: 1 });
  return abs * A260[a260Type(a)] * dil;
}

// copies = ng x 1e-9 x N_A / (bp x 617.96 + 36.04), dsDNA copy number. Same molar mass as dsDnaPmol (NEB).
export function dsDnaCopies(a) {
  const ng = num(a, "ng", { label: "DNA mass (ng)", above: 0 });
  const bp = num(a, "bp", { label: "length (bp)", above: 0, integer: true });
  return (ng * 1e-9 * AVOGADRO) / dsDnaMw(bp);
}

const primer = (a) => {
  const seq = (typeof a.sequence === "string" ? a.sequence : "").toUpperCase().replace(/\s+/g, "");
  if (!seq) throw new CalcError("Enter the primer sequence.");
  if (!/^[ACGT]+$/.test(seq)) throw new CalcError("Use only A, C, G and T.");
  return seq;
};
// Tm = 2(A+T) + 4(G+C) degC, a rough Tm for primers under about 14 nt. Wallace et al., Nucleic Acids Res. 1979, 6, 3543.
export function wallaceTm(a) {
  const seq = primer(a);
  const gc = (seq.match(/[GC]/g) || []).length;
  return 2 * (seq.length - gc) + 4 * gc;
}

// Materials

// rho = m_air x rho_fluid / (m_air - m_fluid), Archimedes density. ASTM B962 / ISO 3369.
export function archimedesDensity(a) {
  const air = num(a, "mass_air", { label: "mass in air (g)", above: 0 });
  const wet = num(a, "mass_fluid", { label: "mass in fluid (g)", min: 0 });
  const rho = num(a, "fluid_density", { label: "fluid density (g/cm3)", above: 0, optional: true, dflt: 0.9982 });
  if (!(air > wet)) throw new CalcError("The mass in air must be above the mass in the fluid.");
  return (air * rho) / (air - wet);
}

// porosity % = 100 x (1 - rho_bulk / rho_theoretical). Definition (relative density).
export function porosity(a) {
  const bulk = num(a, "bulk", { label: "measured density", above: 0 });
  const theo = num(a, "theoretical", { label: "theoretical density", above: 0 });
  if (bulk > theo) throw new CalcError("The measured density cannot be above the theoretical density.");
  return 100 * (1 - bulk / theo);
}

// E = (F / A) / (dL / L0); N and mm2 give MPa. Hooke's law in the linear region (ASTM E111).
export function youngsModulus(a) {
  const f = num(a, "force_n", { label: "force (N)", above: 0 });
  const area = num(a, "area_mm2", { label: "cross-section (mm2)", above: 0 });
  const dl = num(a, "extension_mm", { label: "extension (mm)", above: 0 });
  const l0 = num(a, "gauge_mm", { label: "gauge length (mm)", above: 0 });
  return f / area / (dl / l0);
}

// E_c = Vf x E_f + (1 - Vf) x E_m, rule of mixtures upper bound (Voigt) for a fibre composite along the fibres. Callister, Materials Science and Engineering, 16.5.
export function ruleOfMixtures(a) {
  const vf = num(a, "vf", { label: "fibre volume fraction (0 to 1)", min: 0, max: 1 });
  const ef = num(a, "fibre", { label: "fibre property", min: 0 });
  const em = num(a, "matrix", { label: "matrix property", min: 0 });
  return vf * ef + (1 - vf) * em;
}

// x_A = (w_A / M_A) / (w_A / M_A + w_B / M_B) x 100, wt% to mol% for two components. Definition.
export function wtToMolPercent(a) {
  const wA = num(a, "wt_a", { label: "wt% of A", min: 0, max: 100 });
  const mA = num(a, "mw_a", { label: "molar mass of A", above: 0 });
  const mB = num(a, "mw_b", { label: "molar mass of B", above: 0 });
  const nA = wA / mA, nB = (100 - wA) / mB;
  return (100 * nA) / (nA + nB);
}

// The kinds the Calculator's More tab runs: each formats one function above as formula, answer and steps.
// Inputs are read again here (num is cheap) so the steps can show them.
const opt = (a, key, dflt) => num(a, key, { optional: true, dflt });
const TOOLKIT_KINDS = {
  monomer_to_initiator(a) {
    const ratio = monomerToInitiator(a);
    const mn = num(a, "mn"), mMon = num(a, "monomer_mw"), mEnd = opt(a, "end_mw", 0), p = opt(a, "conversion", 1);
    return {
      formula: "[M]0/[I]0 = (Mn − M_end) / (M_monomer × p)",
      answer: `[M]0 : [I]0 = ${comma0(ratio)} : 1`,
      steps: [`(${g(mn)} − ${g(mEnd)}) / (${g(mMon)} × ${g(p)})`, `= ${show(mn - mEnd)} / ${show(mMon * p)}`, `= ${show(ratio)}`],
    };
  },
  target_dp(a) {
    const dp = targetDp(a);
    return { formula: "DPn = [M]0/[I]0 × p", answer: `DPn = ${show(dp)}`,
      steps: [`${g(num(a, "ratio"))} × ${g(opt(a, "conversion", 1))} = ${show(dp)}`] };
  },
  theoretical_mn(a) {
    const mn = amt(theoreticalMn(a));
    return { formula: "Mn = DPn × M_monomer + M_end", answer: `Mn = ${comma0(mn)} g/mol`,
      steps: [`${g(num(a, "dp"))} × ${g(num(a, "monomer_mw"))} + ${g(opt(a, "end_mw", 0))}`, `= ${show(mn)} g/mol`] };
  },
  initiator_mass(a) {
    const grams = initiatorMass(a);
    const nM = num(a, "monomer_g") / num(a, "monomer_mw"), nI = nM / num(a, "ratio");
    const [amount, unit] = tidy(grams, "mass");
    return {
      formula: "m_I = m_M / M_M / ([M]0/[I]0) × M_I",
      answer: `${amount} ${unit} of initiator`,
      steps: [`n_M = ${g(num(a, "monomer_g"))} g / ${g(num(a, "monomer_mw"))} g/mol = ${show(nM)} mol`,
        `n_I = ${show(nM)} mol / ${g(num(a, "ratio"))} = ${show(nI)} mol`,
        `m_I = ${show(nI)} mol × ${g(num(a, "initiator_mw"))} g/mol = ${amount} ${unit}`],
    };
  },
  carothers_dp(a) {
    const xn = carothersDp(a);
    const r = g(opt(a, "r", 1)), p = g(num(a, "conversion"));
    return { formula: "Xn = (1 + r) / (1 + r − 2rp)", answer: `Xn = ${show(xn)}`,
      steps: [`(1 + ${r}) / (1 + ${r} − 2 × ${r} × ${p})`, `= ${show(xn)}`] };
  },
  wt_solids(a) {
    const pct = wtSolids(a);
    const s = g(num(a, "solids_g"));
    return { formula: "wt% = 100 × m_solids / (m_solids + m_solvent)", answer: `${show(pct)} wt% solids`,
      steps: [`100 × ${s} g / (${s} + ${g(num(a, "solvent_g"))}) g`, `= ${show(pct)} wt%`] };
  },
  solvent_for_solids(a) {
    const m = solventForSolids(a);
    return { formula: "m_solvent = m_solids × (100 / wt% − 1)", answer: `${show(m)} g of solvent`,
      steps: [`${g(num(a, "solids_g"))} g × (100 / ${g(num(a, "wt_percent"))} − 1)`, `= ${show(m)} g`] };
  },
  crosslinker_mol(a) {
    const n = crosslinkerMol(a);
    const x = g(num(a, "mol_percent"));
    return { formula: "n_XL = n_M × x / (100 − x)", answer: `${show(n)} mol of crosslinker`,
      steps: [`${g(num(a, "monomer_mol"))} mol × ${x} / (100 − ${x})`, `= ${show(n)} mol`] };
  },
  crosslinker_mol_percent(a) {
    const pct = crosslinkerMolPercent(a);
    const x = g(num(a, "crosslinker_mol"));
    return { formula: "mol% = 100 × n_XL / (n_XL + n_M)", answer: `${show(pct)} mol% crosslinker`,
      steps: [`100 × ${x} / (${x} + ${g(num(a, "monomer_mol"))})`, `= ${show(pct)} mol%`] };
  },
  dispersity(a) {
    const d = dispersity(a);
    return { formula: "Đ = Mw / Mn", answer: `Đ = ${show(d)}`, steps: [`${g(num(a, "mw"))} / ${g(num(a, "mn"))} = ${show(d)}`] };
  },
  doubling_time(a) {
    const td = doublingTime(a);
    const n = num(a, "n"), n0 = num(a, "n0"), ln = Math.log(n / n0);
    return { formula: "Td = t × ln 2 / ln(N / N0)", answer: `${show(td)} h per doubling`,
      steps: [`ln(${g(n)} / ${g(n0)}) = ${show(ln)}`, `${g(num(a, "hours"))} h × 0.6931 / ${show(ln)} = ${show(td)} h`] };
  },
  population_doublings(a) {
    const pd = populationDoublings(a);
    return { formula: "PD = log2(N / N0)", answer: `${show(pd)} population doublings`,
      steps: [`log2(${g(num(a, "n"))} / ${g(num(a, "n0"))}) = ${show(pd)}`] };
  },
  viability(a) {
    const v = viability(a);
    const live = g(num(a, "live"));
    return { formula: "viability = 100 × live / (live + dead)", answer: `${show(v)}% viable`,
      steps: [`100 × ${live} / (${live} + ${g(num(a, "dead"))}) = ${show(v)}%`] };
  },
  dsdna_pmol(a) {
    const pmol = dsDnaPmol(a);
    const mw = dsDnaMw(num(a, "bp"));
    return { formula: "pmol = ng × 1000 / (bp × 617.96 + 36.04)", answer: `${show(pmol)} pmol`,
      steps: [`MW = ${g(num(a, "bp"))} × 617.96 + 36.04 = ${show(mw)} g/mol`, `${g(num(a, "ng"))} ng × 1000 / ${show(mw)} = ${show(pmol)} pmol`] };
  },
  ligation_insert(a) {
    const ng = ligationInsertNg(a);
    return { formula: "insert ng = vector ng × insert bp / vector bp × ratio", answer: `${show(ng)} ng of insert`,
      steps: [`${g(num(a, "vector_ng"))} × ${g(num(a, "insert_bp"))} / ${g(num(a, "vector_bp"))} × ${g(opt(a, "ratio", 3))} = ${show(ng)} ng`] };
  },
  a260(a) {
    const c = a260Concentration(a);
    const f = A260[a260Type(a)];
    return { formula: `${a260Type(a)}: ug/mL = A260 × ${f} × dilution`, answer: `${show(c)} ug/mL`,
      steps: [`${g(num(a, "a260"))} × ${f} × ${g(opt(a, "dilution", 1))} = ${show(c)} ug/mL`] };
  },
  dsdna_copies(a) {
    const copies = dsDnaCopies(a);
    const mw = dsDnaMw(num(a, "bp"));
    return { formula: "copies = ng × 1e-9 × N_A / (bp × 617.96 + 36.04)", answer: `${comma0(copies)} copies`,
      steps: [`MW = ${g(num(a, "bp"))} × 617.96 + 36.04 = ${show(mw)} g/mol`, `${g(num(a, "ng"))} ng × 1e-9 × 6.02214e23 / ${show(mw)} = ${comma0(copies)} copies`] };
  },
  wallace_tm(a) {
    const tm = wallaceTm(a);
    const seq = primer(a), gc = (seq.match(/[GC]/g) || []).length, at = seq.length - gc;
    return { formula: "Tm = 2(A + T) + 4(G + C)", answer: `${tm} °C`,
      steps: [`${at} A or T, ${gc} G or C`, `2 × ${at} + 4 × ${gc} = ${tm} °C`] };
  },
  archimedes_density(a) {
    const rho = archimedesDensity(a);
    const air = g(num(a, "mass_air"));
    return { formula: "ρ = m_air × ρ_fluid / (m_air − m_fluid)", answer: `${show(rho)} g/cm3`,
      steps: [`${air} × ${g(opt(a, "fluid_density", 0.9982))} / (${air} − ${g(num(a, "mass_fluid"))}) = ${show(rho)} g/cm3`] };
  },
  porosity(a) {
    const p = porosity(a);
    return { formula: "porosity = 100 × (1 − ρ_bulk / ρ_theoretical)", answer: `${show(p)}% porosity`,
      steps: [`100 × (1 − ${g(num(a, "bulk"))} / ${g(num(a, "theoretical"))}) = ${show(p)}%`] };
  },
  youngs_modulus(a) {
    const e = youngsModulus(a);
    const stress = num(a, "force_n") / num(a, "area_mm2"), strain = num(a, "extension_mm") / num(a, "gauge_mm");
    return { formula: "E = (F / A) / (ΔL / L0)", answer: `${show(e)} MPa`,
      steps: [`stress = ${g(num(a, "force_n"))} N / ${g(num(a, "area_mm2"))} mm2 = ${show(stress)} MPa`,
        `strain = ${g(num(a, "extension_mm"))} / ${g(num(a, "gauge_mm"))} = ${show(strain)}`,
        `E = ${show(stress)} / ${show(strain)} = ${show(e)} MPa`] };
  },
  rule_of_mixtures(a) {
    const ec = ruleOfMixtures(a);
    const vf = num(a, "vf");
    return { formula: "E_c = Vf × E_f + (1 − Vf) × E_m", answer: `E_c = ${show(ec)}`,
      steps: [`${g(vf)} × ${g(num(a, "fibre"))} + ${g(1 - vf)} × ${g(num(a, "matrix"))} = ${show(ec)}`] };
  },
  wt_to_mol_percent(a) {
    const x = wtToMolPercent(a);
    const wA = num(a, "wt_a"), nA = wA / num(a, "mw_a"), nB = (100 - wA) / num(a, "mw_b");
    return { formula: "mol% A = (w_A / M_A) / (w_A / M_A + w_B / M_B) × 100", answer: `${show(x)} mol% A`,
      steps: [`n_A = ${g(wA)} / ${g(num(a, "mw_a"))} = ${show(nA)}`, `n_B = ${g(100 - wA)} / ${g(num(a, "mw_b"))} = ${show(nB)}`,
        `100 × ${show(nA)} / (${show(nA)} + ${show(nB)}) = ${show(x)} mol%`] };
  },
};

const KINDS = { dilution, molarity, percent, serial, seeding, seed_plate, count, rcf, rpm, ...TOOLKIT_KINDS };

export function run(kind, args) {
  const fn = typeof kind === "string" && Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
  if (!fn) throw new CalcError(`No calculation called '${kind}'.`);
  const out = fn(args || {});
  // Every computed number passes fin() or amt() on its way into a string; this is a last guard.
  for (const s of [out.answer, ...out.steps]) if (/NaN|Infinity|∞/.test(s)) throw new CalcError("Those inputs do not give a finite answer.");
  return { ...out, kind };
}
