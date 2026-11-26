// "It worked last time. What changed?" The run sheet, the outcome, suspects (yours first, the
// agent's blind to yours), the cause once you know it, and the record of who called it.
import { runDiff, pickReference, trackRecord, astraFiles, sheetCompleteness, plateLint, FORMATS, diffLine } from "./runlogic.js";
import { judgment } from "./cycle.js";
import { agentLabel } from "./platform.js";

const STATUSES = ["worked", "partly", "failed", ""];
const str = (v, n = 2000) => String(v ?? "").trim().slice(0, n);

export const SUSPECTS_SYSTEM = "You help a scientist work out why a run did not go as it should. You are one voice in their notebook, not the decider.\n\n"
  + "You have NOT been shown what the scientist suspects, and you must not guess at it. Their list and yours are compared later against what the cause turns out to be, so your list has to stand on the record alone.\n\n"
  + "From the record below, name up to five candidate causes, most likely first. For each, cite the specific item in the record it rests on: a difference from the reference run, a bench note, a deviation from the protocol, a plate layout problem, or a pattern in earlier runs and the causes found for them. Then give the cheapest check that would confirm or rule it out. Prefer causes that a check can tell apart. If the record cannot support a candidate, leave it out rather than fill the list.\n\n"
  + "Tone rules, which matter as much as the content: plain and neutral. No praise of the scientist or their work. No urgency. No appeals to what most labs do or what experts agree. No certainty words such as clearly, obviously, definitely, certainly, undoubtedly. Do not tell them what to conclude. Say what you do not know. Never invent a reagent, lot, step or result that is not in the record.";

const SUSPECTS_SHAPE = {
  suspects: [{
    label: "Three to eight words naming the candidate cause.",
    why: "One or two sentences on why the record makes this possible.",
    rests_on: "The record item it rests on, quoted or closely paraphrased, e.g. 'passage: P22 now, P12 in the run that worked'.",
    check: "The cheapest check that would confirm or rule it out.",
    cost: "'minutes', 'hours' or 'days'.",
  }],
  record_is_silent_on: ["What you needed to know to judge this and the record does not say. Feedback on the record, not the science."],
};

export function checkSuspects(d) {
  if (!d || !Array.isArray(d.suspects) || !d.suspects.length) return "no suspects";
  if (!d.suspects.every((s) => s && typeof s.label === "string" && s.label.trim() && typeof s.why === "string")) return "suspects missing a label or reason";
  d.record_is_silent_on = Array.isArray(d.record_is_silent_on) ? d.record_is_silent_on.filter((x) => typeof x === "string") : [];
  return "";
}

export function suspectsInput(e, ref, diff, history) {
  const ctx = Object.entries(e.context || {}).map(([k, v]) => `  ${k}: ${v}`).join("\n") || "  (none recorded)";
  const parts = [
    `THE RUN: ${e.title} (${String(e.created_at).slice(0, 10)})`,
    `WHY IT WAS RUN: ${e.question || "(not stated)"}`,
    `HOW IT WENT, IN THEIR WORDS: ${(e.outcome || {}).status || "not marked"}${(e.outcome || {}).note ? `. ${e.outcome.note}` : ""}`,
    `RUN SHEET:\n${ctx}`,
  ];
  const steps = (e.notes || []).filter((n) => n.source === "protocol");
  if (steps.length) parts.push("PROTOCOL AS RECORDED, with what they did differently on the day:\n" + steps.map((n) => `  - ${n.body}${(n.annotations || []).map((a) => `\n      did instead: ${a.body}`).join("")}`).join("\n"));
  const notes = (e.notes || []).filter((n) => n.source !== "protocol").map((n) => `  - ${n.body}`);
  if (notes.length) parts.push("BENCH NOTES:\n" + notes.join("\n"));
  const used = (e.reagents || []).map((u) => `  - ${u.name}${u.lot ? `, lot ${u.lot}` : ""}${u.amount ? `, ${u.amount} ${u.unit || ""}` : ""}`);
  if (used.length) parts.push("REAGENTS USED:\n" + used.join("\n"));
  const lint = e.plate ? plateLint(e.plate) : [];
  if (lint.length) parts.push("PLATE LAYOUT CHECKS (computed, not opinion):\n" + lint.map((l) => `  - ${l.text}`).join("\n"));
  if (ref && diff) {
    const changed = diff.rows.filter((r) => !r.same && !r.info);
    parts.push(`REFERENCE RUN: ${ref.title} (${String(ref.created_at).slice(0, 10)}), which ${(ref.outcome || {}).status === "worked" ? "worked" : `was marked ${(ref.outcome || {}).status || "with no outcome"}`}.\n`
      + `WHAT DIFFERS FROM IT (${changed.length} items):\n` + (changed.map((r) => `  - [${r.section}] ${diffLine(r)}`).join("\n") || "  nothing recorded differs"));
  }
  if (history.length) parts.push("EARLIER RUNS OF THIS SERIES AND WHAT WAS FOUND, oldest first:\n" + history.map((h) => `  - ${h.title} (${h.date}): ${h.outcome || "no outcome marked"}${h.cause ? `; cause found: ${h.cause}` : ""}`).join("\n"));
  return SUSPECTS_SYSTEM + "\n\n---\n\n" + parts.join("\n\n") + "\n\n---\n\nReply with JSON only, no prose before or after, in exactly this shape. Each string describes what goes in that field.\n\n" + JSON.stringify(SUSPECTS_SHAPE, null, 2);
}

export function register(h) {
  const { route, all, get, need, ins, insChained, upd, now, fail, exp, ask } = h;
  const runsOf = (pid) => all("experiment").filter((e) => e.project_id === Number(pid)).map((e) => exp(e.id));
  const logEvent = (eid, what, detail) => ins("event", { experiment_id: eid, what, detail: str(detail, 300) });

  route("PUT", "/experiments/{id}/runsheet", async ({ id }, b) => {
    const e = need("experiment", id, "experiment");
    const f = {};
    const changes = [];
    if (b.context && typeof b.context === "object") {
      const ctx = Object.fromEntries(Object.entries(b.context).map(([k, v]) => [str(k, 60), str(v, 300)]).filter(([k, v]) => k && v));
      const old = e.context || {};
      for (const k of new Set([...Object.keys(old), ...Object.keys(ctx)])) if ((old[k] || "") !== (ctx[k] || "")) changes.push(`${k}: ${old[k] || "blank"} to ${ctx[k] || "blank"}`);
      f.context = ctx;
    }
    if ("plate" in b) {
      const p = b.plate;
      if (p && !FORMATS[p.format]) fail("Plate format must be 6, 12, 24, 48, 96 or 384 wells.");
      f.plate = p ? {
        format: Number(p.format),
        groups: (p.groups || []).slice(0, 40).map((g) => ({ id: str(g.id, 20), name: str(g.name, 60), colour: /^#[0-9a-f]{6}$/i.test(g.colour) ? g.colour : "#6d82a0" })).filter((g) => g.id && g.name),
        wells: Object.fromEntries(Object.entries(p.wells || {}).filter(([w, gid]) => /^[A-P]\d{1,2}$/.test(w) && gid).map(([w, gid]) => [w, str(gid, 20)])),
      } : null;
      changes.push("plate layout");
    }
    if ("question" in b) { f.question = str(b.question); changes.push("motivation"); }
    if ("title" in b && str(b.title)) f.title = str(b.title, 200);
    await upd(e, f);
    if (changes.length) await logEvent(e.id, "run sheet changed", changes.join("; "));
    return exp(id);
  });

  route("PUT", "/experiments/{id}/outcome", async ({ id }, b) => {
    const e = need("experiment", id, "experiment");
    const status = String(b.status || "");
    if (!STATUSES.includes(status)) fail("Outcome must be worked, partly or failed.");
    await upd(e, { outcome: status ? { status, note: str(b.note), at: now() } : null });
    await logEvent(e.id, status ? `marked ${status}` : "outcome cleared", b.note);
    return exp(id);
  });

  route("GET", "/experiments/{id}/compare", ({ id }) => {
    const e = exp(id) || fail("No such experiment");
    const runs = runsOf(e.project_id);
    const ref = pickReference(e, runs);
    return {
      reference_id: ref ? ref.id : null,
      candidates: runs.filter((r) => r.id !== e.id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map((r) => ({
        id: r.id, title: r.title, date: String(r.created_at).slice(0, 10), outcome: (r.outcome || {}).status || "",
        same_series: !!(e.folder_id && r.folder_id === e.folder_id),
      })),
    };
  });

  route("GET", "/experiments/{id}/diff", ({ id }, _, q) => {
    const e = exp(id) || fail("No such experiment");
    const other = q.get("against") ? exp(q.get("against")) : pickReference(e, runsOf(e.project_id));
    if (!other) fail("There is no other run to compare with yet.");
    return runDiff(e, other);
  });

  route("POST", "/experiments/{id}/suspects", async ({ id }, b) => {
    const e = exp(id) || fail("No such experiment");
    const text = str(b.text, 400);
    if (text.length < 3) fail("Say what you suspect, in a few words.");
    if (e.cause) fail("The cause is already recorded for this run. Suspects named now could not be told apart from hindsight.");
    const afterAgent = e.suspects.some((s) => s.by === "agent");
    await insChained("suspect", { experiment_id: e.id, by: "me", text, check: str(b.check, 400), from_diff: !!b.from_diff, after_agent: afterAgent, created_at: now() });
    return exp(id);
  });

  route("POST", "/experiments/{id}/agent_suspects", async ({ id }) => {
    const e = exp(id) || fail("No such experiment");
    if (!e.suspects.some((s) => s.by === "me")) fail("Name at least one suspect of your own first. The agent does not see your list, so the two can be compared honestly.");
    if (e.cause) fail("The cause is already recorded for this run.");
    const runs = runsOf(e.project_id);
    const ref = pickReference(e, runs);
    const diff = ref ? runDiff(e, ref) : null;
    const history = e.folder_id ? runs.filter((r) => r.folder_id === e.folder_id && r.id !== e.id && r.created_at <= e.created_at)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).map((r) => ({ title: r.title, date: String(r.created_at).slice(0, 10), outcome: (r.outcome || {}).status || "", cause: r.cause ? r.cause.text : "" })) : [];
    // The agent's input is built from the record only; the researcher's suspects are never in it.
    const out = await ask(suspectsInput({ ...e, suspects: [] }, ref, diff, history), { check: checkSuspects });
    const batch = Date.now();
    let rank = 0;
    for (const s of out.suspects.slice(0, 5)) {
      rank += 1;
      await insChained("suspect", { experiment_id: e.id, by: "agent", batch, rank, text: str(s.label, 200), why: str(s.why, 600), rests_on: str(s.rests_on, 400), check: str(s.check, 400), cost: str(s.cost, 20), model: agentLabel(), created_at: now() });
    }
    await upd(get("experiment", e.id), { agent_silent_on: out.record_is_silent_on.slice(0, 6).map((x) => str(x, 300)) });
    return exp(id);
  });

  route("POST", "/experiments/{id}/cause", async ({ id }, b) => {
    const e = exp(id) || fail("No such experiment");
    const ids = (Array.isArray(b.suspect_ids) ? b.suspect_ids : []).map(Number).filter((x) => e.suspects.some((s) => s.id === x));
    const text = str(b.text, 400) || ids.map((x) => e.suspects.find((s) => s.id === x).text).join("; ");
    if (!text) fail("Say what it turned out to be, or pick the suspect that named it.");
    await insChained("cause", { experiment_id: e.id, text, suspect_ids: ids, how: str(b.how, 600), created_at: now() });
    if (!e.outcome || e.outcome.status === "worked") await upd(get("experiment", e.id), { outcome: { status: (e.outcome || {}).status === "worked" ? "worked" : "failed", note: (e.outcome || {}).note || "", at: now() } });
    return exp(id);
  });

  route("GET", "/projects/{pid}/track_record", ({ pid }) => {
    const runs = runsOf(pid);
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const t = trackRecord(runs, { weighs: judgment(h.recs(), Number(pid)), since });
    t.sheets = runs.map((r) => ({ id: r.id, ...sheetCompleteness(r.context, r.plate) }));
    return t;
  });

  route("GET", "/projects/{pid}/astra", ({ pid }, _, q) => {
    const p = need("project", pid, "project");
    const folder = q.get("folder") ? get("folder", q.get("folder")) : null;
    const runs = runsOf(pid).filter((r) => !folder || r.folder_id === folder.id).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    if (!runs.length) fail("No runs to export.");
    const name = folder ? `${p.name}: ${folder.name}` : p.name;
    const stem = (folder ? folder.name : p.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "benchcraft";
    return {
      filename: `${stem}-astra.zip`, folder: `${stem}-astra`,
      files: astraFiles({ name, description: `Exported from Benchcraft. Each universe is one run; each decision is a run sheet variable; each finding is a cause found when a run failed. ${p.description || ""}`.trim(), runs }),
      runs: runs.length,
    };
  });
}
