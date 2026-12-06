// Figures on an entry: files added from this computer, and the model's layout advice.
// Pure helpers; the Figures tab in ui.js does the drawing and the calls.
import { suffixOf, check, ALLOWED } from "./datafiles.js";

// What the Add figure dialog takes from a file. Microscope files are stored whole, never read.
export const FIGURE_TYPES = {
  ".png": "PNG image", ".jpg": "JPEG image", ".jpeg": "JPEG image", ".tif": "TIFF image", ".tiff": "TIFF image",
  ".nd2": "Nikon ND2", ".czi": "Zeiss CZI", ".lif": "Leica LIF",
};
export const FIGURE_ACCEPT = Object.keys(FIGURE_TYPES).join(",");
// Kept as a data file of this kind, so it shows on the Figures tab rather than under data.
export const FIGURE_KIND = "figure";

export const typeOf = (name) => FIGURE_TYPES[suffixOf(name)] || "";
export const isMicroscopy = (name) => ALLOWED[suffixOf(name)] === "microscopy";
export const isImage = (name) => ALLOWED[suffixOf(name)] === "image";

export function sizeLabel(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  return `${Math.max(1, Math.round(n / 1e3))} kB`;
}

// Why a file cannot be added, or "" when it can. The size cap is the data upload's.
export function fileProblem(name, size) {
  if (!typeOf(name)) return "PNG, JPG, TIFF, ND2, CZI or LIF only.";
  try { check(name, size); } catch (e) { return e.message; }
  return "";
}

export const captionFrom = (name) => String(name || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

// ---------- layout advice ----------

// One line per paper: "Ibarra et al. 2021 · Biomaterials".
export function paperLine(it) {
  if (!it) return "";
  const authors = it.authors || [];
  const first = String(authors[0] || "").split(/,\s*/)[0].trim().split(/\s+/).pop() || "";
  const who = first ? `${first}${authors.length > 1 || it.more_authors ? " et al." : ""}` : "";
  const year = (String(it.date || "").match(/\d{4}/) || [""])[0];
  const lead = [who, year].filter(Boolean).join(" ") || String(it.title || it.key || "");
  return [lead, it.journal].filter(Boolean).join(" · ");
}

export function layoutInput(exp, papers) {
  const lines = [];
  const add = (label, v) => { if (String(v ?? "").trim()) lines.push(`${label}: ${String(v).trim()}`); };
  add("Title", exp.title);
  add("Question", exp.question);
  for (const [k, v] of Object.entries(exp.context || {})) add(k, v);
  const reading = (exp.commitments || []).slice(-1)[0];
  if (reading) { add("Observed", reading.observed); add("Their reading", reading.interpretation); }
  const notes = (exp.notes || []).filter((n) => n.source !== "protocol").slice(-12).map((n) => `- ${n.body}`);
  if (notes.length) lines.push("Bench notes:", ...notes);
  const figs = [...(exp.figures || []).map((f) => `- ${f.caption} (${f.path})`),
    ...(exp.datasets || []).filter((d) => d.kind === FIGURE_KIND).map((d) => `- ${d.label || d.filename} (${d.filename})`)];
  if (figs.length) lines.push("Figures so far:", ...figs);
  const data = (exp.datasets || []).filter((d) => d.kind !== FIGURE_KIND).map((d) =>
    `- ${d.label || d.filename}${(d.columns || []).length ? `: columns ${(d.columns || []).map((c) => c.name).slice(0, 12).join(", ")}` : ""}`);
  if (data.length) lines.push("Data:", ...data);
  const reading_list = (papers || []).map((p) => {
    const dg = p.digest;
    return `- key ${p.key}: ${p.item.title || ""} (${paperLine(p.item)})${dg ? `. Experiments: ${(dg.experiments || []).slice(0, 6).join("; ")}` : ""}${p.item.abstract ? `. Abstract: ${String(p.item.abstract).slice(0, 600)}` : ""}`;
  });
  return `A researcher wants to show the result of one lab entry as a figure in a paper. Suggest a layout:
at most four panels, labelled A, B, C, D, one sentence each, saying what goes in the panel and how
(axes, scale, which conditions side by side). Plain words, no preamble.
Then name up to three papers from their reading list below that show a similar result well, and for
each say which figure and what it does, in under ten words (for example "Fig. 3: dose curve beside
matched images"). Use only keys from the list; if none fit or the list is empty, give none.
Reply with JSON only: {"panels": [{"label": "A", "text": "..."}], "papers": [{"key": "...", "figure": "..."}]}

ENTRY
${lines.join("\n")}

READING LIST
${reading_list.join("\n") || "(empty)"}`;
}

export function checkLayout(out) {
  return Array.isArray(out?.panels) && out.panels.some((p) => String(p?.text || "").trim()) ? "" : "no panels";
}

// The model's answer, kept to what was asked for: real keys from the reading list only.
export function cleanLayout(out, papers) {
  const byKey = new Map((papers || []).map((p) => [p.key, p]));
  const panels = (Array.isArray(out?.panels) ? out.panels : [])
    .map((p) => String(p?.text || "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 4)
    .map((text, i) => ({ label: "ABCD"[i], text }));
  const seen = new Set();
  const cited = (Array.isArray(out?.papers) ? out.papers : []).filter((p) => {
    const k = String(p?.key || "");
    if (!byKey.has(k) || seen.has(k)) return false;
    seen.add(k); return true;
  }).slice(0, 3).map((p) => {
    const src = byKey.get(String(p.key));
    return { key: src.key, line: paperLine(src.item), figure: String(p.figure || "").replace(/\s+/g, " ").trim().slice(0, 120),
      source: src.item.source === "upload" ? "Reading" : "Zotero" };
  });
  return { panels, papers: cited };
}

// The advice as one bench note, on one line as notes are shown.
export function layoutNote(a) {
  const stop = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);
  const out = ["Figure layout, from agentic assistance:", ...a.panels.map((p) => `${p.label}: ${stop(p.text)}`)];
  if (a.papers.length) out.push(`From similar papers: ${a.papers.map((p) => `${p.line}${p.figure ? ` (${p.figure})` : ""}`).join("; ")}.`);
  return out.join(" ");
}
