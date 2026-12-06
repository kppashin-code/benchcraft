import test from "node:test";
import assert from "node:assert/strict";

const { run, tidy, CalcError, out } = await import("../lib/calc.js");
const tk = await import("../lib/toolkits.js");
const { readFileSync } = await import("node:fs");
const ALL = JSON.parse(readFileSync(new URL("./calc_cases.json", import.meta.url), "utf8"));
// Cases with "fn" check one helper directly; the rest run a calculation.
const CASES = ALL.filter((c) => !c.fn);
const OUT_CASES = ALL.filter((c) => c.fn === "out");

// Every expected value below is worked out by hand in the comment beside it, not by calling the code.
const close = (got, want, tol = 1e-6) => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${got} is not ${want}`);
const fails = (fn, re) => assert.throws(fn, (e) => e instanceof CalcError && (!re || re.test(e.message)) && e.message.length < 200);

// ---- Unit choice -----------------------------------------------------------------------------------

test("a value a hair under one unit reads as that unit, in every table", () => {
  // (0.1 + 0.2) / 0.3 is 0.9999999999999999 in floating point; 1 - 1e-12 is another near miss.
  const tables = {
    volume: { L: 1, mL: 1e-3, uL: 1e-6, nL: 1e-9 },
    mass: { kg: 1e3, g: 1, mg: 1e-3, ug: 1e-6, ng: 1e-9 },
    molar: { M: 1, mM: 1e-3, uM: 1e-6, nM: 1e-9, pM: 1e-12 },
  };
  let n = 0;
  for (const [kind, units] of Object.entries(tables)) {
    for (const [unit, f] of Object.entries(units)) {
      for (const near of [((0.1 + 0.2) / 0.3) * f, f * (1 - 1e-12), f * (1 + 1e-12), (f / 3) * 3, f * 0.99999]) {
        assert.deepEqual(tidy(near, kind), [1, unit], `${near} ${kind}`);
        n++;
      }
    }
  }
  assert.ok(n >= 40);
});

test("unit choice: largest unit giving at least 1, never 1000 of a smaller one", () => {
  assert.deepEqual(tidy(0.5e-3, "volume"), [500, "uL"]); // 0.5 mL = 500 uL, under 1 mL
  assert.deepEqual(tidy(2.5e-3, "volume"), [2.5, "mL"]); // 2.5 mL
  assert.deepEqual(tidy(1e-12, "volume"), [1, "pL"]); // answers step down to pL: 1e-12 L = 1 pL
  assert.deepEqual(tidy(5e-4, "mass"), [500, "ug"]); // 0.5 mg = 500 ug
  // end to end: 3 mM to 1 mM in 3 mL needs V1 = 1 x 3 / 3 = 1 mL (not 1000 uL); diluent 3 - 1 = 2 mL
  const r = run("dilution", { c1: 3, c1_unit: "mM", c2: 1, c2_unit: "mM", v2: 3, v2_unit: "mL" });
  assert.deepEqual(r.steps.slice(1), ["take 1 mL of stock", "add 2 mL of diluent to reach 3 mL"]);
  // 1000 g/mol x 1 mM x 1 mL = 1000 x 1e-3 x 1e-3 = 1e-3 g = 1 mg (not 1000 ug)
  assert.equal(run("molarity", { mw: 1000, molarity: 1, m_unit: "mM", volume: 1, v_unit: "mL" }).answer, "1 mg");
});

// ---- Calculator forms ------------------------------------------------------------------------------

test("dilution: 1 M to 100 mM in 50 mL", () => {
  // V1 = 0.1 M x 50 mL / 1 M = 5 mL; diluent = 50 - 5 = 45 mL; fold = 1 / 0.1 = 10
  const r = run("dilution", { c1: 1, c1_unit: "M", c2: 100, c2_unit: "mM", v2: 50, v2_unit: "mL" });
  assert.equal(r.answer, "5 mL of stock, made up to 50 mL");
  assert.equal(r.steps[2], "add 45 mL of diluent to reach 50 mL");
  assert.equal(r.fold, 10);
});

test("dilution: equal stock and target needs no diluent", () => {
  // C1 = C2 = 1 M: V1 = V2 = 10 mL, nothing to add (was "Add 0 nL of diluent")
  const r = run("dilution", { c1: 1, c1_unit: "M", c2: 1000, c2_unit: "mM", v2: 10, v2_unit: "mL" });
  assert.equal(r.answer, "10 mL of stock as it is; no dilution needed");
  assert.ok(!r.steps.some((s) => /0 nL/.test(s)));
  assert.equal(r.fold, 1);
});

test("molarity: NaCl, 100 mM, 50 mL", () => {
  // 58.44 g/mol x 0.1 mol/L x 0.05 L = 0.2922 g = 292.2 mg
  assert.equal(run("molarity", { mw: 58.44, molarity: 100, m_unit: "mM", volume: 50, v_unit: "mL" }).answer, "292.2 mg");
});

test("percent: 2% w/v and 70% v/v", () => {
  // w/v: 2 g per 100 mL x 50 mL / 100 = 1 g
  assert.equal(run("percent", { percent: 2, volume: 50, v_unit: "mL" }).answer, "1 g in 50 mL");
  // v/v: 70 mL per 100 mL x 100 mL / 100 = 70 mL
  assert.equal(run("percent", { percent: 70, volume: 100, v_unit: "mL", basis: "v/v" }).answer, "70 mL in 100 mL");
});

test("serial: 1 mM, 10-fold, 3 steps", () => {
  // 1 mM -> 100 uM -> 10 uM -> 1 uM
  const r = run("serial", { start: 1, unit: "mM", fold: 10, steps: 3 });
  assert.deepEqual(r.steps, ["step 0: 1 mM", "step 1: 100 uM", "step 2: 10 uM", "step 3: 1 uM"]);
  assert.equal(r.answer, "1 uM at the last step");
});

test("seeding: cells for a 9.6 cm2 well at 50,000 per cm2", () => {
  // 50,000 x 9.6 = 480,000 cells
  assert.equal(run("seeding", { density: 50000, area_or_volume: 9.6, unit: "cm2" }).answer, "480,000 cells");
});

test("seed_plate: 96 wells of 100 uL from a 1e6/mL count, 10% spare", () => {
  // per well = 10,000 / 1,000,000 x 1000 = 10 uL; wells' worth = 96 x 1.1 = 105.6
  // suspension = 10 x 105.6 = 1056 uL = 1.056 mL; medium = (100 - 10) x 105.6 = 9504 uL = 9.504 mL
  // mix holds 10,000 cells / 0.1 mL = 100,000 cells per mL; cells in all = 10,000 x 105.6 = 1,056,000
  const r = run("seed_plate", { count: 1e6, want: 1e4, wells: 96, well_ul: 100, extra: 10 });
  assert.equal(r.answer, "10 uL of suspension per well, or 1.056 mL suspension + 9.504 mL medium as one mix");
  assert.ok(r.steps.includes("then put 100 uL of the mix in each well; the mix holds 100,000 cells per mL"));
  assert.equal(r.steps.at(-1), "cells needed in all: 1,056,000");
});

test("seed_plate: no well volume, no spare", () => {
  // per well = 5,000 / 200,000 x 1000 = 25 uL; 6 wells x 25 = 150 uL
  const r = run("seed_plate", { count: 2e5, want: 5000, wells: 6, extra: 0 });
  assert.equal(r.answer, "25 uL of suspension per well");
  assert.ok(r.steps.includes("for 6 wells: 150 uL of suspension"));
});

test("seed_plate: too dilute for the well", () => {
  // 20,000 / 100,000 x 1000 = 200 uL, more than the 100 uL well
  fails(() => run("seed_plate", { count: 1e5, want: 2e4, well_ul: 100 }), /too dilute/);
});

test("count: haemocytometer, 4 squares, 1:2 trypan blue", () => {
  // 200 / 4 = 50 per square; 50 x 2 x 10,000 = 1,000,000 per mL; viability 200 / 250 = 80%
  const r = run("count", { cells: 200, squares: 4, dilution: 2, dead: 50 });
  assert.equal(r.answer, "1,000,000 cells per mL");
  assert.equal(r.value, 1e6);
  assert.equal(r.viability, 80);
  // defaults: 4 squares, no dilution: 120 / 4 x 10,000 = 300,000
  assert.equal(run("count", { cells: 120 }).answer, "300,000 cells per mL");
});

test("rcf and rpm: 95 mm rotor", () => {
  // 1.118e-5 x 9.5 cm x 3000^2 = 1.118e-5 x 9.5 x 9,000,000 = 955.89 -> 956 x g
  const a = run("rcf", { rpm: 3000, radius_mm: 95 });
  assert.equal(a.answer, "956 × g");
  assert.ok(!/ -\d/.test(a.steps[1]));
  // sqrt(300 / (1.118e-5 x 9.5)) = sqrt(300 / 1.0621e-4) = sqrt(2,824,593) = 1680.65 -> 1,681 rpm
  assert.equal(run("rpm", { rcf: 300, radius_mm: 95 }).answer, "1,681 rpm");
});

test("hand-checked values", () => {
  // C1 V1 = C2 V2: V1 = 0.1 M x 50 mL / 1 M = 5 mL
  assert.equal(run("dilution", { c1: 1, c1_unit: "M", c2: 100, c2_unit: "mM", v2: 50, v2_unit: "mL" }).answer, "5 mL of stock, made up to 50 mL");
  // 294.19 g/mol x 0.1 mol/L x 0.05 L = 1.47095 g -> 1.471 g at 4 decimals
  const m = run("molarity", { mw: 294.19, molarity: 100, m_unit: "mM", volume: 50, v_unit: "mL" });
  assert.equal(m.answer, "1.471 g");
  assert.equal(m.steps[1], "= 1.47095 g");
  // 2% w/v = 2 g per 100 mL: 2 x 50 / 100 = 1 g
  assert.equal(run("percent", { percent: 2, volume: 50, v_unit: "mL" }).answer, "1 g in 50 mL");
  // rcf = 1.118e-5 x 9.5 cm x 3000^2 = 955.89 -> 956 x g
  assert.equal(run("rcf", { rpm: 3000, radius_mm: 95 }).answer, "956 × g");
});

// ---- Tiny and huge answers -------------------------------------------------------------------------

test("tiny answers step down to pL, pg and fM and never read 0", () => {
  // 1 M to 1 pM in 1 uL: V1 = 1e-12 x 1e-6 / 1 = 1e-18 L = 1e-6 pL (was "0 nL")
  const d = run("dilution", { c1: 1, c1_unit: "M", c2: 1, c2_unit: "pM", v2: 1, v2_unit: "uL" });
  assert.equal(d.answer, "0.000001 pL of stock, made up to 1 uL");
  // 1 uM to 1 pM in 1 uL: 1e-12 x 1e-6 / 1e-6 = 1e-12 L = 1 pL
  assert.equal(run("dilution", { c1: 1, c1_unit: "uM", c2: 1, c2_unit: "pM", v2: 1, v2_unit: "uL" }).answer, "1 pL of stock, made up to 1 uL");
  // 100 g/mol x 1e-12 M x 1e-6 L = 1e-16 g = 1e-4 pg (was "0 ng")
  assert.equal(run("molarity", { mw: 100, molarity: 1, m_unit: "pM", volume: 1, v_unit: "uL" }).answer, "0.0001 pg");
  // 0.001% w/v in 1 nL: 0.001 g / 100 mL x 1e-6 mL = 1e-11 g = 10 pg
  assert.equal(run("percent", { percent: 0.001, volume: 1, v_unit: "nL" }).answer, "10 pg in 1 nL");
  // 1 nM down 10-fold 8 times: 1 nM, 100 pM, ..., 1 fM, 0.1 fM, 0.01 fM
  assert.equal(run("serial", { start: 1, unit: "nM", fold: 10, steps: 8 }).steps[6], "step 6: 1 fM");
  // below the smallest unit, 4 significant figures: 1.23456e-18 M = 0.001235 fM
  assert.deepEqual(tidy(1.23456e-18, "molar"), [0.001235, "fM"]);
  // 1 rpm at 95 mm: 1.118e-5 x 9.5 = 0.00010621 x g, not "0 x g"
  assert.equal(run("rcf", { rpm: 1, radius_mm: 95 }).answer, "0.00010621 × g");
  // 0.1 cells per mL x 3 mL = 0.3 cells, not "0 cells"
  assert.equal(run("seeding", { density: 0.1, area_or_volume: 3, unit: "mL" }).answer, "0.3 cells");
  // no shared case shows a zero amount of stock, mass or concentration
  for (const c of CASES) if (c.expect.answer) assert.ok(!/(^|[^\d.])0 (pL|nL|pg|ng|fM|pM)\b/.test([c.expect.answer, ...c.expect.steps].join("\n")), c.name);
});

test("infinite and huge answers are refused with a clear message", () => {
  // 1e200 x 1e200 overflows to Infinity, which used to print as "∞ cells"
  fails(() => run("seeding", { density: 1e200, area_or_volume: 1e200, unit: "cm2" }), /^Those inputs do not give a finite answer\.$/);
  fails(() => run("rcf", { rpm: 1e200, radius_mm: 95 }), /finite/);
  fails(() => run("seed_plate", { count: 1e-300, want: 1e300 }), /finite/);
  fails(() => run("molarity", { mw: 1e300, molarity: 1e300, m_unit: "M", volume: 1, v_unit: "L" }), /finite/);
  // finite but too large to print: 1e16 cells, 1e16 x g, 1e16 kg
  fails(() => run("seeding", { density: 1e10, area_or_volume: 1e6, unit: "cm2" }), /^Those inputs give an answer too large to show\.$/);
  fails(() => run("rcf", { rpm: 1e10, radius_mm: 95 }), /too large/);
  fails(() => run("molarity", { mw: 1e10, molarity: 1e6, m_unit: "M", volume: 1e3, v_unit: "L" }), /too large/);
  // just under the limit still prints: 999,999,999,999,999 cells
  assert.equal(run("seeding", { density: 999999999999999, area_or_volume: 1, unit: "flask" }).answer, "999,999,999,999,999 cells");
});

// ---- Shared cases: benchcraft/calc.py must give the same (tests/test_calc.py) -----------------------

test("shared cases in calc_cases.json", () => {
  assert.ok(CASES.length >= 40);
  for (const c of CASES) {
    let got;
    try { const { kind, ...r } = run(c.kind, c.args); got = r; } catch (e) { assert.ok(e instanceof CalcError, c.name); got = { error: e.message }; }
    assert.deepEqual(got, c.expect, c.name);
  }
});

test("shared cases: a number in a result that is not finite is null", () => {
  assert.ok(OUT_CASES.length);
  for (const c of OUT_CASES) assert.deepEqual(c.args.map((x) => out(typeof x === "string" ? Number(x) : x)), c.expect, c.name);
});

// ---- Bad input -------------------------------------------------------------------------------------

const GOOD = {
  dilution: { c1: 1, c1_unit: "M", c2: 100, c2_unit: "mM", v2: 50, v2_unit: "mL" },
  molarity: { mw: 58.44, molarity: 100, m_unit: "mM", volume: 50, v_unit: "mL" },
  percent: { percent: 2, volume: 50, v_unit: "mL" },
  serial: { start: 1, unit: "mM", fold: 10, steps: 5 },
  seeding: { density: 50000, area_or_volume: 6, unit: "cm2" },
  seed_plate: { count: 1e6, want: 1e4 },
  count: { cells: 200 },
  rcf: { rpm: 3000, radius_mm: 95 },
  rpm: { rcf: 300, radius_mm: 95 },
};
const NUMERIC = {
  dilution: ["c1", "c2", "v2"], molarity: ["mw", "molarity", "volume"], percent: ["percent", "volume"],
  serial: ["start", "fold", "steps"], seeding: ["density", "area_or_volume"], seed_plate: ["count", "want"],
  count: ["cells"], rcf: ["rpm", "radius_mm"], rpm: ["rcf", "radius_mm"],
};

test("every form gives a clear error, not a number, for negative, zero, blank and junk input", () => {
  for (const [kind, keys] of Object.entries(NUMERIC)) {
    assert.ok(run(kind, GOOD[kind]).answer);
    for (const key of keys) {
      for (const bad of [-1, 0, "", "  ", null, undefined, "abc", NaN, Infinity]) {
        fails(() => run(kind, { ...GOOD[kind], [key]: bad }));
      }
    }
  }
  fails(() => run("dilution", { ...GOOD.dilution, c1: -1 }), /^The stock concentration must be above zero\.$/);
  fails(() => run("dilution", { ...GOOD.dilution, v2: "" }), /^Enter the final volume\.$/);
  fails(() => run("seeding", { ...GOOD.seeding, unit: "" }), /unit/);
});

test("other bad input: steps, fold, units, target above stock", () => {
  fails(() => run("serial", { ...GOOD.serial, steps: 2.5 }), /whole number/);
  fails(() => run("serial", { ...GOOD.serial, steps: 25 }), /at most 24/);
  fails(() => run("serial", { ...GOOD.serial, fold: 1 }), /above 1/);
  fails(() => run("rcf", { rpm: -3000, radius_mm: 95 }), /above zero/);
  fails(() => run("dilution", { ...GOOD.dilution, c2: 2, c2_unit: "M" }), /more concentrated/);
  fails(() => run("dilution", { ...GOOD.dilution, c1_unit: "mL" }), /not a molar unit/);
  fails(() => run("percent", { ...GOOD.percent, basis: "w/w" }), /w\/v or v\/v/);
  fails(() => run("count", { cells: 10, squares: 1.5 }), /whole number/);
  fails(() => run("nope", {}), /No calculation/);
});

test("numbers typed as strings are read", () => {
  // "2" % of "50" mL = 1 g, as above
  assert.equal(run("percent", { percent: "2", volume: " 50 ", v_unit: "mL" }).answer, "1 g in 50 mL");
});

// ---- Toolkits: polymer synthesis -------------------------------------------------------------------

test("polymer toolkit", () => {
  // DPn = 200 x 0.5 = 100
  close(tk.targetDp({ ratio: 200, conversion: 0.5 }), 100);
  close(tk.targetDp({ ratio: 200 }), 200); // full conversion by default
  // [M]0/[I]0 = (20,100 - 100) / (100 x 0.8) = 20,000 / 80 = 250
  close(tk.monomerToInitiator({ mn: 20100, monomer_mw: 100, end_mw: 100, conversion: 0.8 }), 250);
  // Mn = 250 x 100.12 + 268.48 = 25,030 + 268.48 = 25,298.48
  close(tk.theoreticalMn({ dp: 250, monomer_mw: 100.12, end_mw: 268.48 }), 25298.48);
  // 10 g MMA / 100.12 = 0.099880 mol; / 100 = 9.9880e-4 mol AIBN; x 164.21 = 0.164013 g
  close(tk.initiatorMass({ monomer_g: 10, monomer_mw: 100.12, ratio: 100, initiator_mw: 164.21 }), 0.164013, 1e-5);
  // Carothers: 1 / (1 - 0.99) = 100; with r = 0.98 at p = 1: 1.98 / (1.98 - 1.96) = 99
  close(tk.carothersDp({ conversion: 0.99 }), 100);
  close(tk.carothersDp({ conversion: 1, r: 0.98 }), 99);
  fails(() => tk.carothersDp({ conversion: 1 }), /no limit/);
  // 20 / (20 + 80) = 20 wt%; for 25 wt%: 20 x (100/25 - 1) = 60 g solvent
  close(tk.wtSolids({ solids_g: 20, solvent_g: 80 }), 20);
  close(tk.solventForSolids({ solids_g: 20, wt_percent: 25 }), 60);
  // 2 mol% of all monomer with 0.1 mol monomer: 0.1 x 2 / 98 = 0.00204082 mol
  close(tk.crosslinkerMol({ monomer_mol: 0.1, mol_percent: 2 }), 0.00204082, 1e-5);
  // 0.002 / (0.002 + 0.098) = 2 mol%
  close(tk.crosslinkerMolPercent({ crosslinker_mol: 0.002, monomer_mol: 0.098 }), 2);
  // 30,000 / 20,000 = 1.5
  close(tk.dispersity({ mw: 30000, mn: 20000 }), 1.5);
  fails(() => tk.targetDp({ ratio: -5 }), /above zero/);
  fails(() => tk.targetDp({ ratio: 100, conversion: 1.2 }), /at most 1/);
});

// ---- Toolkits: cell culture ------------------------------------------------------------------------

test("cell culture toolkit", () => {
  // 1e5 to 8e5 is 3 doublings in 72 h: 72 / 3 = 24 h
  close(tk.doublingTime({ n0: 1e5, n: 8e5, hours: 72 }), 24);
  // log2(1.6e7 / 1e6) = log2(16) = 4
  close(tk.populationDoublings({ n0: 1e6, n: 1.6e7 }), 4);
  // 180 / (180 + 20) = 90%
  close(tk.viability({ live: 180, dead: 20 }), 90);
  fails(() => tk.doublingTime({ n0: 8e5, n: 1e5, hours: 72 }), /above the starting/);
  fails(() => tk.viability({ live: 0, dead: 0 }), /at least one/);
});

// ---- Toolkits: molecular biology -------------------------------------------------------------------

test("molecular biology toolkit", () => {
  // MW = 3000 x 617.96 + 36.04 = 1,853,916.04 g/mol; 1000 ng x 1000 / 1,853,916.04 = 0.53940 pmol
  close(tk.dsDnaPmol({ ng: 1000, bp: 3000 }), 0.5394, 1e-4);
  // 50 ng x (1000 / 3000) x 3 = 50 ng
  close(tk.ligationInsertNg({ vector_ng: 50, vector_bp: 3000, insert_bp: 1000 }), 50);
  // dsDNA: 0.5 x 50 x 10 = 250 ug/mL; RNA: 1.0 x 40 = 40 ug/mL
  close(tk.a260Concentration({ a260: 0.5, dilution: 10 }), 250);
  close(tk.a260Concentration({ a260: 1, type: "RNA" }), 40);
  fails(() => tk.a260Concentration({ a260: 1, type: "protein" }), /dsDNA/);
  // 1e-9 g x 6.02214e23 / 1,853,916.04 = 6.02214e14 / 1.853916e6 = 3.2483e8 copies
  close(tk.dsDnaCopies({ ng: 1, bp: 3000 }), 3.2483e8, 1e-4);
  // ATGCATGCATGC: 6 A/T, 6 G/C: 2 x 6 + 4 x 6 = 36 degC
  close(tk.wallaceTm({ sequence: "ATGC ATGC ATGC" }), 36);
  fails(() => tk.wallaceTm({ sequence: "ATGN" }), /A, C, G and T/);
});

// ---- Toolkits: materials ---------------------------------------------------------------------------

test("materials toolkit", () => {
  // 10 g in air, 8 g in water of 1.0 g/cm3: 10 x 1 / (10 - 8) = 5 g/cm3
  close(tk.archimedesDensity({ mass_air: 10, mass_fluid: 8, fluid_density: 1 }), 5);
  // 100 x (1 - 2.85 / 3.00) = 100 x 0.05 = 5%
  close(tk.porosity({ bulk: 2.85, theoretical: 3 }), 5);
  // stress 1000 N / 10 mm2 = 100 MPa; strain 0.5 / 50 = 0.01; E = 10,000 MPa
  close(tk.youngsModulus({ force_n: 1000, area_mm2: 10, extension_mm: 0.5, gauge_mm: 50 }), 10000);
  // 0.6 x 230 + 0.4 x 3.5 = 138 + 1.4 = 139.4
  close(tk.ruleOfMixtures({ vf: 0.6, fibre: 230, matrix: 3.5 }), 139.4);
  // 50 wt% A (100 g/mol) and 50 wt% B (200 g/mol): 0.5 / (0.5 + 0.25) = 66.667 mol%
  close(tk.wtToMolPercent({ wt_a: 50, mw_a: 100, mw_b: 200 }), 66.6667, 1e-5);
  fails(() => tk.archimedesDensity({ mass_air: 8, mass_fluid: 10 }), /mass in air/);
});

test("every toolkit function has a worked example above", () => {
  const covered = ["targetDp", "monomerToInitiator", "theoreticalMn", "initiatorMass", "carothersDp", "wtSolids", "solventForSolids",
    "crosslinkerMol", "crosslinkerMolPercent", "dispersity", "doublingTime", "populationDoublings", "viability", "dsDnaPmol",
    "ligationInsertNg", "a260Concentration", "dsDnaCopies", "wallaceTm", "archimedesDensity", "porosity", "youngsModulus",
    "ruleOfMixtures", "wtToMolPercent"];
  const all = Object.values(tk.TOOLKITS).flatMap((t) => Object.keys(t.fns));
  assert.deepEqual([...all].sort(), [...covered].sort());
});

// ---- Toolkits on the Calculator's More tab ---------------------------------------------------------

test("every toolkit calculation runs from its default form, and has a shared case", () => {
  const kinds = new Set(CASES.map((c) => c.kind));
  for (const t of Object.values(tk.TOOLKITS)) {
    assert.equal(t.calcs.length, Object.keys(t.fns).length, t.label);
    for (const c of t.calcs) {
      const args = Object.fromEntries(c.rows.map(([k, , d]) => [k, d]));
      assert.ok(run(c.kind, args).answer, c.kind);
      assert.ok(kinds.has(c.kind), c.kind);
      assert.equal(tk.toolkitCalc(c.kind), c);
    }
  }
  // (20000 - 195.05) / (100.12 x 0.9) = 19804.95 / 90.108 = 219.79, shown as 220 : 1
  assert.equal(run("monomer_to_initiator", { mn: 20000, monomer_mw: 100.12, end_mw: 195.05, conversion: 0.9 }).answer, "[M]0 : [I]0 = 220 : 1");
});

test("the field set in the profile picks the toolkits; none set gives all", () => {
  const all = Object.keys(tk.TOOLKITS);
  assert.deepEqual(tk.fieldsOf(null), all);
  assert.deepEqual(tk.fieldsOf({ what: "" }), all);
  assert.deepEqual(tk.fieldsOf({ what: "Bird song in the wild" }), all);
  assert.deepEqual(tk.fieldsOf({ field: "polymer" }), ["polymer"]);
  assert.deepEqual(tk.fieldsOf({ field: "Polymer synthesis", what: "CRISPR screen" }), ["polymer"]);
  assert.deepEqual(tk.fieldsOf({ what: "RAFT polymerisation of acrylates" }), ["polymer"]);
  assert.deepEqual(tk.fieldsOf({ what: "CRISPR screen in primary T cells" }), ["cell_culture", "molecular_biology"]);
  assert.deepEqual(tk.fieldsOf({ what: "Tensile testing of fibre composites" }), ["materials"]);
});

test("odd input is refused as the server's copy refuses it", () => {
  // Number([5]) is 5 in JavaScript; calc.py refuses a list, so this must too.
  fails(() => run("dilution", { ...GOOD.dilution, c1: [5] }), /must be a number/);
  fails(() => run("molarity", { ...GOOD.molarity, mw: { valueOf: () => 1 } }), /must be a number/);
  fails(() => run("seeding", { ...GOOD.seeding, unit: [1] }), /unit/);
  fails(() => run("molarity", { ...GOOD.molarity, m_unit: ["x"] }), /molar unit/);
  // a kind named after an Object method is an unknown kind, not a TypeError
  fails(() => run("toString", {}), /No calculation/);
  fails(() => run("constructor", {}), /No calculation/);
});
