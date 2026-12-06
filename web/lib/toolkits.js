// Field toolkits: small calculations offered by research field, on the Calculator's More tab.
// The maths lives in calc.js (and its copy, benchcraft/calc.py), so /calc runs them like any other kind.
import {
  targetDp, monomerToInitiator, theoreticalMn, initiatorMass, carothersDp, wtSolids, solventForSolids, crosslinkerMol,
  crosslinkerMolPercent, dispersity, doublingTime, populationDoublings, viability, dsDnaPmol, ligationInsertNg,
  a260Concentration, dsDnaCopies, wallaceTm, archimedesDensity, porosity, youngsModulus, ruleOfMixtures, wtToMolPercent,
} from "./calc.js";

export {
  targetDp, monomerToInitiator, theoreticalMn, initiatorMass, carothersDp, wtSolids, solventForSolids, crosslinkerMol,
  crosslinkerMolPercent, dispersity, doublingTime, populationDoublings, viability, dsDnaPmol, ligationInsertNg,
  a260Concentration, dsDnaCopies, wallaceTm, archimedesDensity, porosity, youngsModulus, ruleOfMixtures, wtToMolPercent,
};

const GMOL = "g/mol", FRAC = "0 to 1";

// Each calculation: the /calc kind, its name in the Calculation list, and its rows.
// A row is [key, label, default, unit text]; `text` rows take words, `choice` rows pick from options.
export const TOOLKITS = {
  polymer: {
    label: "Polymer synthesis",
    match: /\b(polymer\w*|copolymer\w*|monomer\w*|ATRP|RAFT|ROMP|hydrogels?|resins?|elastomers?|polymeri[sz]\w*)\b/i,
    fns: { targetDp, monomerToInitiator, theoreticalMn, initiatorMass, carothersDp, wtSolids, solventForSolids, crosslinkerMol, crosslinkerMolPercent, dispersity },
    calcs: [
      { kind: "monomer_to_initiator", label: "Monomer to initiator", rows: [
        ["mn", "Target Mn", 20000, GMOL], ["monomer_mw", "Monomer molar mass", 100.12, GMOL],
        ["end_mw", "End group molar mass", 195.05, GMOL], ["conversion", "Conversion", "0.90", FRAC]] },
      { kind: "target_dp", label: "Target DP", rows: [
        ["ratio", "[M]0/[I]0", 200, ": 1"], ["conversion", "Conversion", "0.90", FRAC]] },
      { kind: "theoretical_mn", label: "Theoretical Mn", rows: [
        ["dp", "DPn", 200, ""], ["monomer_mw", "Monomer molar mass", 100.12, GMOL], ["end_mw", "End group molar mass", 195.05, GMOL]] },
      { kind: "initiator_mass", label: "Initiator mass", rows: [
        ["monomer_g", "Monomer mass", 10, "g"], ["monomer_mw", "Monomer molar mass", 100.12, GMOL],
        ["ratio", "[M]0/[I]0", 200, ": 1"], ["initiator_mw", "Initiator molar mass", 195.05, GMOL]] },
      { kind: "carothers_dp", label: "Step growth DP", rows: [
        ["conversion", "Extent of reaction", 0.99, FRAC], ["r", "Stoichiometric ratio", 1, FRAC]] },
      { kind: "wt_solids", label: "Solids content", rows: [["solids_g", "Solids", 5, "g"], ["solvent_g", "Solvent", 20, "g"]] },
      { kind: "solvent_for_solids", label: "Solvent for solids", rows: [["solids_g", "Solids", 5, "g"], ["wt_percent", "Target solids", 20, "wt%"]] },
      { kind: "crosslinker_mol", label: "Crosslinker amount", rows: [["monomer_mol", "Monomer", 0.1, "mol"], ["mol_percent", "Crosslinker", 2, "mol%"]] },
      { kind: "crosslinker_mol_percent", label: "Crosslinker mol%", rows: [["crosslinker_mol", "Crosslinker", 0.002, "mol"], ["monomer_mol", "Monomer", 0.098, "mol"]] },
      { kind: "dispersity", label: "Dispersity", rows: [["mw", "Mw", 24000, GMOL], ["mn", "Mn", 20000, GMOL]] },
    ],
  },
  cell_culture: {
    label: "Cell culture",
    match: /\b(cell culture|cell lines?|organoids?|passag\w*|stem cells?|fibroblasts?|HEK\w*|HeLa|iPSCs?|T cells?|primary cells?)\b/i,
    fns: { doublingTime, populationDoublings, viability },
    calcs: [
      { kind: "doubling_time", label: "Doubling time", rows: [["n0", "Starting cells", 100000, ""], ["n", "Final cells", 800000, ""], ["hours", "Time", 72, "h"]] },
      { kind: "population_doublings", label: "Population doublings", rows: [["n0", "Cells seeded", 1000000, ""], ["n", "Cells harvested", 16000000, ""]] },
      { kind: "viability", label: "Viability", rows: [["live", "Live cells", 180, ""], ["dead", "Dead cells", 20, ""]] },
    ],
  },
  molecular_biology: {
    label: "Molecular biology",
    match: /\b(molecular biology|cloning|plasmids?|CRISPR|PCR|qPCR|primers?|ligation|DNA|RNA|sequencing|knock-?outs?)\b/i,
    fns: { dsDnaPmol, ligationInsertNg, a260Concentration, dsDnaCopies, wallaceTm },
    calcs: [
      { kind: "dsdna_pmol", label: "DNA to pmol", rows: [["ng", "DNA", 1000, "ng"], ["bp", "Length", 3000, "bp"]] },
      { kind: "ligation_insert", label: "Ligation insert", rows: [
        ["vector_ng", "Vector", 50, "ng"], ["vector_bp", "Vector length", 3000, "bp"], ["insert_bp", "Insert length", 1000, "bp"], ["ratio", "Insert to vector", 3, ": 1"]] },
      { kind: "a260", label: "A260 concentration", rows: [
        ["type", "Type", "dsDNA", "", { choice: ["dsDNA", "ssDNA", "RNA"] }], ["a260", "A260", 0.5, ""], ["dilution", "Dilution", 10, "fold"]] },
      { kind: "dsdna_copies", label: "DNA copies", rows: [["ng", "DNA", 1, "ng"], ["bp", "Length", 3000, "bp"]] },
      { kind: "wallace_tm", label: "Primer Tm", rows: [["sequence", "Primer", "ATGCATGCATGC", "", { text: true }]] },
    ],
  },
  materials: {
    label: "Materials",
    match: /\b(materials?|ceramics?|alloys?|composites?|metals?|tensile|porosity|sintering|concrete|thin films?)\b/i,
    fns: { archimedesDensity, porosity, youngsModulus, ruleOfMixtures, wtToMolPercent },
    calcs: [
      { kind: "archimedes_density", label: "Archimedes density", rows: [
        ["mass_air", "Mass in air", 10, "g"], ["mass_fluid", "Mass in fluid", 8, "g"], ["fluid_density", "Fluid density", 0.9982, "g/cm3"]] },
      { kind: "porosity", label: "Porosity", rows: [["bulk", "Measured density", 2.85, "g/cm3"], ["theoretical", "Theoretical density", 3, "g/cm3"]] },
      { kind: "youngs_modulus", label: "Young's modulus", rows: [
        ["force_n", "Force", 1000, "N"], ["area_mm2", "Cross-section", 10, "mm2"], ["extension_mm", "Extension", 0.5, "mm"], ["gauge_mm", "Gauge length", 50, "mm"]] },
      { kind: "rule_of_mixtures", label: "Rule of mixtures", rows: [["vf", "Fibre fraction", 0.6, FRAC], ["fibre", "Fibre property", 230, ""], ["matrix", "Matrix property", 3.5, ""]] },
      { kind: "wt_to_mol_percent", label: "wt% to mol%", rows: [["wt_a", "A", 50, "wt%"], ["mw_a", "Molar mass of A", 100, GMOL], ["mw_b", "Molar mass of B", 200, GMOL]] },
    ],
  },
};

// The toolkits for the field set in the profile: `profile.field` (a toolkit key or name) when it is set,
// otherwise the fields named in "What are you working on?". No field, or none recognised, gives every toolkit.
export function fieldsOf(profile) {
  const all = Object.keys(TOOLKITS);
  const field = String(profile?.field ?? "").trim().toLowerCase();
  if (field) {
    const hit = all.find((k) => k === field || TOOLKITS[k].label.toLowerCase() === field);
    if (hit) return [hit];
  }
  const what = String(profile?.what ?? "");
  const found = all.filter((k) => TOOLKITS[k].match.test(what));
  return found.length ? found : all;
}

// The calculation with this kind, or undefined.
export function toolkitCalc(kind) {
  for (const t of Object.values(TOOLKITS)) {
    const c = t.calcs.find((x) => x.kind === kind);
    if (c) return c;
  }
}
