// Field toolkits: small calculations offered by research field. Pure functions, not yet wired into the page.
// Each takes one object of inputs and returns a number (or a small object), and throws CalcError on bad input.
import { CalcError, num } from "./calc.js";

const AVOGADRO = 6.02214076e23;

// ---- Polymer synthesis ---------------------------------------------------------------------------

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

// n_XL = n_M x x / (100 - x), crosslinker moles for x mol% of all polymerisable monomer (crosslinker included). Definition; see note on convention.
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

// ---- Cell culture ----------------------------------------------------------------------------------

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

// ---- Molecular biology -----------------------------------------------------------------------------

// MW(dsDNA) = bp x 617.96 + 36.04 g/mol; pmol = ng x 1000 / MW. NEB, NEBioCalculator (dsDNA mass to moles).
export function dsDnaPmol(a) {
  const ng = num(a, "ng", { label: "DNA mass (ng)", above: 0 });
  const bp = num(a, "bp", { label: "length (bp)", above: 0, integer: true });
  return (ng * 1000) / (bp * 617.96 + 36.04);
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
// ug/mL = A260 x factor x dilution; factor 50 dsDNA, 33 ssDNA, 40 RNA. Sambrook & Russell, Molecular Cloning, 3rd ed., A8.20.
export function a260Concentration(a) {
  const abs = num(a, "a260", { label: "A260", min: 0 });
  const dil = num(a, "dilution", { label: "dilution factor", min: 1, optional: true, dflt: 1 });
  const type = a.type ?? "dsDNA";
  if (!(type in A260)) throw new CalcError("Use dsDNA, ssDNA or RNA.");
  return abs * A260[type] * dil;
}

// copies = ng x 1e-9 x N_A / (bp x 617.96 + 36.04), dsDNA copy number. Same molar mass as dsDnaPmol (NEB).
export function dsDnaCopies(a) {
  const ng = num(a, "ng", { label: "DNA mass (ng)", above: 0 });
  const bp = num(a, "bp", { label: "length (bp)", above: 0, integer: true });
  return (ng * 1e-9 * AVOGADRO) / (bp * 617.96 + 36.04);
}

// Tm = 2(A+T) + 4(G+C) degC, a rough Tm for primers under about 14 nt. Wallace et al., Nucleic Acids Res. 1979, 6, 3543.
export function wallaceTm(a) {
  const seq = String(a.sequence ?? "").toUpperCase().replace(/\s+/g, "");
  if (!seq) throw new CalcError("Enter the primer sequence.");
  if (!/^[ACGT]+$/.test(seq)) throw new CalcError("Use only A, C, G and T.");
  const gc = (seq.match(/[GC]/g) || []).length;
  return 2 * (seq.length - gc) + 4 * gc;
}

// ---- Materials -------------------------------------------------------------------------------------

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

// The fields a toolkit belongs to, for the page to offer after onboarding asks for a research field.
export const TOOLKITS = {
  polymer: { label: "Polymer synthesis", fns: { targetDp, monomerToInitiator, theoreticalMn, initiatorMass, carothersDp, wtSolids, solventForSolids, crosslinkerMol, crosslinkerMolPercent, dispersity } },
  cell_culture: { label: "Cell culture", fns: { doublingTime, populationDoublings, viability } },
  molecular_biology: { label: "Molecular biology", fns: { dsDnaPmol, ligationInsertNg, a260Concentration, dsDnaCopies, wallaceTm } },
  materials: { label: "Materials", fns: { archimedesDensity, porosity, youngsModulus, ruleOfMixtures, wtToMolPercent } },
};
