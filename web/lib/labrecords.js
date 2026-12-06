// Pure helpers for the Bench and Lab pages: reorder drafts, name suggestions and the protocol library.

// What a reorder keeps from the last lot. Lot, dates and the amount left start blank.
const KEEP = ["name", "kind", "supplier", "catalogue", "concentration", "unit", "amount_total", "low_at", "location"];
export function reorderDraft(r) {
  const out = Object.fromEntries(KEEP.map((k) => [k, r && r[k] != null ? r[k] : ""]));
  return { ...out, lot: "", amount_left: "", opened_at: "", expires_at: "", notes: "" };
}

// Every reagent name ever added, archived ones too, once each, in name order.
export function reagentNames(reagents) {
  const seen = new Map();
  for (const r of reagents || []) {
    const n = String(r.name || "").trim();
    if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

const norm = (s) => String(s || "").trim().toLowerCase();

// An entry used a protocol when it holds at least half of its steps as protocol notes. A protocol
// with no steps cannot be told apart this way (sharing context field names is not use), so it
// is never counted as used.
export function usedProtocol(p, e) {
  const steps = (p.protocol || []).map(norm).filter(Boolean);
  if (!steps.length) return false;
  const have = new Set((e.notes || []).filter((n) => n.source === "protocol").map((n) => norm(n.body)));
  const hit = steps.filter((s) => have.has(s)).length;
  return hit > 0 && hit * 2 >= steps.length;
}

// The lab's protocols first, then the built-in ones (Blank is not a protocol), each with the
// entries that used it, newest first.
export function protocolLibrary(templates, experiments) {
  return (templates || []).filter((t) => t.id !== "blank").map((t) => ({
    ...t,
    lab: !!t.mine,
    used: (experiments || []).filter((e) => usedProtocol(t, e))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
  })).sort((a, b) => Number(b.lab) - Number(a.lab));
}

// Search over name, when to use it and the steps; `which` is all, lab or builtin.
export function findProtocols(list, q, which = "all") {
  const words = norm(q).split(/\s+/).filter(Boolean);
  return list.filter((p) => (which === "all" || (which === "lab") === p.lab)
    && words.every((w) => norm([p.name, p.who, ...(p.protocol || [])].join(" ")).includes(w)));
}
