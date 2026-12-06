// Slides: the templates a deck starts from, the rows the page lists, and the prompt for the
// suggestions agentic assistance offers beside a deck. Pure, so the local tests can run it.

export const TEMPLATES = [
  { id: "plain", name: "Plain" },
  { id: "lab", name: "Lab meeting" },
];

// Decks made before templates used the lab meeting look.
export const templateOf = (deck) => (TEMPLATES.some((t) => t.id === deck?.template) ? deck.template : "lab");
export const templateName = (id) => (TEMPLATES.find((t) => t.id === id) || TEMPLATES[1]).name;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "2026-12-02T10:00:00Z" as "2 Dec", in local time; the year only when it is not this one.
export function shortDate(iso, today = new Date()) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== today.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

// One line under each slide's title: its figure, its chart or its first bullet.
export function slideLine(s) {
  if (s.figure) return `Figure: ${s.figure.caption || ""}`.trim();
  if (s.chart) return `Chart from ${s.chart.dataset}`;
  return (s.bullets || [])[0] || "";
}

// The cover counts as a slide.
export const slideCount = (deck) => (deck?.slides || []).length + 1;

const SUGGEST_SYSTEM = `You help a researcher get a lab meeting deck ready. Read the deck below and suggest:
- visualisations: up to three ways to show the data already in the deck more honestly or clearly, such as plotting every point instead of means, or one variable against another. Only data the deck already names.
- questions: up to three questions the audience is likely to ask, so the researcher can prepare.

Work from the deck only. Do not invent findings, numbers or data. Each item under twelve words, plain sentence case, no em dash.
Reply with JSON only: {"visualisations": ["..."], "questions": ["..."]}`;

export function suggestionsInput(deck) {
  const slides = (deck?.slides || []).map((s, i) => {
    const parts = [`SLIDE ${i + 1}: ${s.title}`, ...(s.bullets || []).map((b) => `  - ${b}`)];
    if (s.figure) parts.push(`  FIGURE: ${s.figure.caption}`);
    if (s.chart) parts.push(`  CHART: ${s.chart.kind} of ${(s.chart.columns || []).join(", ")} from ${s.chart.dataset}`);
    return parts.join("\n");
  });
  return `${SUGGEST_SYSTEM}\n\n---\n\nDECK: ${deck?.title || ""}\n${deck?.subtitle || ""}\n\n${slides.join("\n\n")}`;
}

const tidy = (xs) => {
  const seen = new Set(), out = [];
  for (const x of Array.isArray(xs) ? xs : []) {
    const s = String(x ?? "").replace(/\s+/g, " ").replace(/\s*—\s*/g, ", ").trim();
    if (!s || s.length > 140 || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase()); out.push(s);
    if (out.length >= 3) break;
  }
  return out;
};
export const checkSuggestions = (o) => (o && (Array.isArray(o.visualisations) || Array.isArray(o.questions)) ? "" : "suggestions missing");
export const readSuggestions = (o) => ({ visualisations: tidy(o?.visualisations), questions: tidy(o?.questions) });
