// The Week page, opened from the Tools menu.
import * as B from "./lib/backend.js";
import * as platform from "./lib/platform.js";
import { buildDocx, DOCX_TYPE } from "./lib/docx.js";
import { weekOf } from "./lib/week.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let PROJECT = null, setPage = null, openExperiment = null, openBench = null;

export function showWeek(ctx) {
  ({ PROJECT, setPage, openExperiment, openBench } = ctx);
  return openWeek();
}

async function api(path, method = "GET", body) {
  return B.api(path, method, body);
}

// The week, compiled straight from the record, for supervision or your own Friday look back.
const WK_MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WK_DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const wkDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const wkYmd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// "Mon 1 – Sun 7 Dec", "Mon 30 Nov – Sun 6 Dec", with the year only when it is not this one.
function weekRange(from, to) {
  const a = wkDate(from), b = wkDate(to), yr = b.getFullYear() !== new Date().getFullYear() ? ` ${b.getFullYear()}` : "";
  const left = `${WK_DAY[a.getDay()]} ${a.getDate()}${a.getMonth() !== b.getMonth() ? ` ${WK_MON[a.getMonth()]}` : ""}${a.getFullYear() !== b.getFullYear() ? ` ${a.getFullYear()}` : ""}`;
  return `${left} – ${WK_DAY[b.getDay()]} ${b.getDate()} ${WK_MON[b.getMonth()]}${yr}`;
}
const WK_VERDICT = { held: "mk", partly: "part", overturned: "bad" };
async function openWeek(end) {
  modal.classList.add("wide");
  const w = await api(`/projects/${PROJECT.id}/week${end ? `?end=${end}` : ""}`);
  const text = weekText(w);
  const feat = (f) => window.BenchShell?.feature ? window.BenchShell.feature(f) : true;
  // Bench and Freezer turned off under Settings, Lab features: their names stay, as plain text.
  const go = (kind, id, label) => (kind === "bench" || kind === "freezer") && !feat(kind) ? esc(label || "untitled") : `<button class="link" data-wgo="${kind}" data-wid="${id ?? ""}">${esc(label || "untitled")}</button>`;
  const sections = [
    ["Entries", w.entries.map(e => `${go("exp", e.experiment_id, e.title)} <span class="muted">${esc([...new Set(e.did)].join(", "))}</span>`)],
    ["Readings", w.readings.map(r => `${go("exp", r.experiment_id, r.title)}: ${esc(r.interpretation)}`)],
    ["Results", w.outcomes.map(o => `${go("exp", o.experiment_id, o.title)} <span class="pill ${WK_VERDICT[o.verdict] || ""}">${esc(o.verdict)}</span>`)],
    ["Advice", w.advice.map(a => `${go("exp", a.experiment_id, a.title)}: ${esc(a.said)} <span class="muted">${esc([a.source === "model" ? "" : a.source_name || a.source, a.stance].filter(Boolean).join(", "))}</span>${a.source === "model" ? ` <span class="pill on">AI</span>` : ""}`)],
    ["Used", w.reagents.map(r => `${go("bench", "", r.name)}${r.amount ? `, <span class="wk-amt">${+r.amount.toFixed(3)} ${esc(r.unit)}</span>` : ""}`).concat(w.cells.map(c => `${go("freezer", "", c.line)} ${esc(c.type)}${c.passage ? ` P${esc(c.passage)}` : ""}`))],
    ["Done", w.done.map(d => go("todo", "", d))],
    ["Next", w.next.map(n => `${go("exp", n.experiment_id, n.title)}: ${esc(n.step)}`)],
  ];
  const full = new Set(["Next"]);
  const empty = sections.filter(([, xs]) => !xs.length).map(([t]) => t.toLowerCase());
  $("#modal-body").innerHTML = `<div class="wk-head"><h2>Week</h2><span class="wk-range">${esc(weekRange(w.from, w.to))}</span>
      <button class="icon" id="wk-prev" aria-label="Previous week" title="Previous week"><i data-lucide="chevron-left"></i></button><button class="icon" id="wk-next" aria-label="Next week" title="Next week"><i data-lucide="chevron-right"></i></button>
      <button class="ghost sm" id="wk-copy">Copy</button><button class="ghost sm" id="wk-docx">Download .docx</button></div>
    <div class="week">
      <section class="full" id="wk-cal" hidden><h3>Calendar</h3><div class="wk-cal"></div></section>
      ${sections.filter(([, xs]) => xs.length).map(([t, xs]) => `<section${full.has(t) ? ` class="full"` : ""}><h3>${t}</h3><ul class="wk">${xs.map(x => `<li>${x}</li>`).join("")}</ul></section>`).join("")}
    </div>
    <p class="tiny muted wk-foot">${empty.length ? `Nothing this week: ${esc(empty.join(", "))}.` : ""} <span id="wk-msg"></span></p>`;
  window.BenchShell?.paintIcons($("#modal-body"));
  if (!modal.open) modal.showModal();
  const shift = (n) => { const d = wkDate(w.from); d.setDate(d.getDate() + n); return wkYmd(d); };
  $("#wk-prev").onclick = () => openWeek(shift(-7));
  $("#wk-next").onclick = () => openWeek(shift(7));
  $("#modal-body").querySelectorAll("[data-wgo]").forEach(b => b.onclick = async () => {
    const kind = b.dataset.wgo;
    modal.close();
    if (kind === "exp") { await setPage("notebook"); return openExperiment(+b.dataset.wid); }
    if (kind === "todo") return setPage("todo");
    if (kind === "bench" && feat("bench")) return openBench();
    if (kind === "freezer" && feat("freezer")) return $("#btn-freezer").click();
  });
  $("#wk-copy").onclick = async () => { try { await navigator.clipboard.writeText(text); $("#wk-msg").textContent = "Copied"; } catch { $("#wk-msg").textContent = "Copy did not work here"; } };
  $("#wk-docx").onclick = async () => {
    try {
      const d = await platform.use("downloads");
      if (!d) { $("#wk-msg").textContent = "Downloads are not available here."; return; }
      await d.save({ filename: `${weekOf(w.from).title}.docx`, data: new Blob([buildDocx(`Week, ${weekRange(w.from, w.to)}`, weekBlocks(w))], { type: DOCX_TYPE }) });
    } catch (e) { $("#wk-msg").textContent = e.message || "Not saved."; }
  };
  // The calendar comes last and quietly: if no calendar is connected the box stays hidden.
  const days = Array.from({ length: 7 }, (_, i) => shift(i));
  // The first day alone first: with no calendar here it fails once and the other six are not asked.
  const dayOf = (d) => api(`/calendar/day?date=${d}`).then(r => r.events || [], () => null);
  const first = await dayOf(days[0]);
  const got = [first, ...await Promise.all(days.slice(1).map(d => first === null ? null : dayOf(d)))];
  const box = $("#wk-cal");
  if (!box || !box.isConnected || got.every(x => x === null) || !got.some(x => x && x.length)) return;
  const time = (e) => e.allDay ? "All day" : new Date(e.start).toTimeString().slice(0, 5);
  box.querySelector(".wk-cal").innerHTML = days.map((d, i) => { const dd = wkDate(d); return `<div class="wk-day"><b>${WK_DAY[dd.getDay()]} ${dd.getDate()}</b>${(got[i] || []).map(e => e.link ? `<a href="${esc(e.link)}" target="_blank" rel="noopener">${esc(time(e))} ${esc(e.title)}</a>` : `<span>${esc(time(e))} ${esc(e.title)}</span>`).join("")}</div>`; }).join("");
  box.hidden = false;
}
// The week as plain lines per section, shared by Copy and Download .docx.
function weekParts(w) {
  return [
    ["Entries", w.entries.map(e => `${e.title} (${[...new Set(e.did)].join(", ")})`)],
    ["Readings", w.readings.map(r => `${r.title}: ${r.interpretation}`)],
    ["Results", w.outcomes.map(o => `${o.title}: ${o.verdict}`)],
    ["Advice", w.advice.map(a => `${a.title}: ${a.said} (${[a.source === "model" ? "AI" : a.source_name || a.source, a.stance].filter(Boolean).join(", ")})`)],
    ["Used", w.reagents.map(r => `${r.name}${r.amount ? `, ${+r.amount.toFixed(3)} ${r.unit}` : ""}`).concat(w.cells.map(c => `${c.line} ${c.type}${c.passage ? ` P${c.passage}` : ""}`))],
    ["Done", w.done],
    ["Next", w.next.map(n => `${n.title}: ${n.step}`)],
  ].filter(([, xs]) => xs.length);
}
function weekText(w) {
  const L = [`# Week, ${weekRange(w.from, w.to)}`, ""];
  for (const [t, xs] of weekParts(w)) L.push(`## ${t}`, "", ...xs.map(x => `- ${x}`), "");
  return L.join("\n");
}
const weekBlocks = (w) => weekParts(w).flatMap(([t, xs]) => [{ h: 2, text: t }, { ul: xs }]);
