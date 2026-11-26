// The Today page: maker and manager time, and everything in the notebook that needs you.
import * as B from "./lib/backend.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hm = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
const mins = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };

let ROOT = null, PID = null, OPEN_EXP = null, OPEN_TOOL = null, T = null, EVENTS = [], CALEV = null, CALSTATE = "", SOURCES = [];
try { EVENTS = JSON.parse(localStorage.getItem("bc.icsEvents") || "[]"); } catch { EVENTS = []; }

export async function showToday(root, projectId, onOpenExperiment, onOpenTool) {
  ROOT = root; PID = projectId; OPEN_EXP = onOpenExperiment; OPEN_TOOL = onOpenTool;
  T = await B.api(`/projects/${PID}/today`);
  draw();
  // The viewer's Google Calendar, once it can be connected (see planning/).
  try { const out = await B.api("/calendar/day"); CALEV = out.events; SOURCES = out.sources; CALSTATE = "on"; }
  catch (e) { CALEV = null; SOURCES = []; CALSTATE = /not_connected/.test(e.message) ? "off" : /not_granted/.test(e.message) ? "denied" : e.message; }
  draw();
}

// A small .ics reader: enough for Google Calendar exports.
function parseIcs(text) {
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const out = [];
  let ev = null;
  const when = (v) => {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z?))?/.exec(v);
    if (!m) return null;
    const [, y, mo, d, h = "00", mi = "00", s = "00", z] = m;
    return z ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)).toISOString() : new Date(+y, +mo - 1, +d, +h, +mi, +s).toISOString();
  };
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") ev = {};
    else if (line === "END:VEVENT") { if (ev && ev.start) out.push(ev); ev = null; }
    else if (ev) {
      const i = line.indexOf(":");
      const key = line.slice(0, i).split(";")[0], val = line.slice(i + 1);
      if (key === "SUMMARY") ev.title = val.replace(/\\,/g, ",").replace(/\\n/g, " ");
      if (key === "DTSTART") { ev.start = when(val); ev.allDay = !val.includes("T"); }
      if (key === "DTEND") ev.end = when(val);
    }
  }
  return out;
}

function eventsToday() {
  const day = new Date().toDateString();
  if (CALEV) return CALEV.filter((e) => !e.allDay);
  return EVENTS.filter((e) => new Date(e.start).toDateString() === day && !e.allDay).sort((a, b) => (a.start < b.start ? -1 : 1));
}

function dayStrip() {
  const blocks = T.blocks;
  const todayBookings = T.bookings.filter((b) => new Date(b.start).toDateString() === new Date().toDateString());
  const evs = eventsToday();
  const items = [
    ...blocks.map((b) => ({ start: mins(b.start), end: mins(b.end), kind: b.type, label: b.label || (b.type === "maker" ? "Bench and deep work" : "Meetings and admin"), id: b.id, s: b.start, e: b.end })),
    ...todayBookings.map((b) => { const s = new Date(b.start), e = new Date(b.end); return { start: s.getHours() * 60 + s.getMinutes(), end: e.getHours() * 60 + e.getMinutes() + Number(b.buffer_min || 0), kind: "booking", label: `${b.resource}${b.purpose ? `, ${b.purpose}` : ""}`, buffer: Number(b.buffer_min || 0) }; }),
    ...evs.map((e) => { const s = new Date(e.start), en = new Date(e.end || e.start); return { start: s.getHours() * 60 + s.getMinutes(), end: en.getHours() * 60 + en.getMinutes(), kind: "event", label: `${e.title || "busy"}${e.calendar ? ` (${e.calendar})` : ""}` }; }),
  ];
  const lo = Math.min(8 * 60, ...items.map((i) => i.start)), hi = Math.max(19 * 60, ...items.map((i) => i.end));
  const pct = (m) => ((m - lo) / (hi - lo)) * 100;
  const clashes = items.filter((i) => i.kind === "event").filter((e) => items.some((b) => b.kind === "maker" && e.start < b.end && b.start < e.end));
  const hours = [];
  for (let h = Math.ceil(lo / 60); h <= Math.floor(hi / 60); h++) hours.push(h);
  const kinds = new Set(items.map((i) => i.kind));
  const legend = [["maker", "maker time"], ["manager", "manager time"], ["booking", "bookings"], ["event", "calendar"]].filter(([k]) => kinds.has(k));
  return `<section class="td-block">
    <div class="td-sh">${sh("Your day", "clock")}
      ${legend.length ? `<div class="row tiny muted" style="gap:12px;flex-wrap:wrap">${legend.map(([k, l]) => `<span><i class="key ${k}"></i>${l}</span>`).join("")}</div>` : ""}
    </div>
    ${items.length ? `<div class="strip">
      ${hours.map((h) => `<span class="hr" style="left:${pct(h * 60)}%">${h}</span>`).join("")}
      ${items.map((i) => `<div class="blk ${i.kind}" style="left:${pct(i.start)}%;width:${Math.max(1.5, pct(i.end) - pct(i.start))}%" title="${esc(i.label)}"><span>${esc(i.label)}</span></div>`).join("")}
    </div>` : `<p class="small muted td-quiet">Nothing planned for ${DAYS[new Date().getDay()]}. Mark your maker and manager time so bench time is protected before the meetings land.</p>`}
    ${clashes.length ? `<p class="small" style="color:var(--warn);margin:8px 0 0">${clashes.length} meeting${clashes.length > 1 ? "s" : ""} cut${clashes.length > 1 ? "" : "s"} into maker time today: ${clashes.map((c) => esc(c.label)).join(", ")}.</p>` : ""}
    <div class="td-setup">
      <details class="plan-edit"><summary>${ico("calendar-cog")}Set my week</summary><div class="td-setup-body">${planEditor()}</div></details>
      <details class="plan-edit cal-edit"><summary>${ico("calendar-plus")}Calendars</summary><div class="td-setup-body">
        ${calendarsEditor()}
        <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:10px">
        ${CALSTATE === "on" ? `<span class="tiny muted">Showing ${SOURCES.filter((x) => x.on && x.name).map((x) => esc(x.name)).join(", ") || "your calendars"}.</span>
          ${blocks.filter((b) => b.type === "maker").map((b) => `<button class="ghost sm" data-protect="${b.id}">Hold ${esc(b.start)}–${esc(b.end)} on my calendar</button>`).join("")}
          <span class="tiny muted" id="protect-msg"></span>`
        : `<label class="ghost sm ics-btn">Add a .ics file<input type="file" id="ics" accept=".ics,text/calendar" hidden></label>
          <span class="tiny muted">${EVENTS.length ? `${EVENTS.length} events loaded on this device. ` : ""}Connecting Google Calendar directly is coming; until then, export a .ics file.</span>
          ${EVENTS.length ? `<button class="link" id="ics-clear">clear</button>` : ""}`}
        </div>
      </div></details>
    </div>
  </section>`;
}

// Google calendars to show, and calendar links (Outlook included) kept by the helper on this Mac.
function calendarsEditor() {
  const g = SOURCES.filter((x) => x.kind === "google" && x.id);
  const links = SOURCES.filter((x) => x.kind === "link" && x.name);
  const linkErr = SOURCES.find((x) => x.kind === "link" && !x.name && x.error);
  return `<div class="cal-list">
    ${g.length ? `<div class="sub-h">Google</div>${g.map((c) => `<label class="row" style="margin:3px 0;font-weight:400"><input type="checkbox" data-gcal="${esc(c.id)}" ${c.on ? "checked" : ""} style="width:auto"> ${esc(c.name)}</label>`).join("")}`
      : `<p class="tiny muted">Connecting Google Calendar directly is coming.</p>`}
    <div class="sub-h">Calendar links</div>
    ${links.map((l) => `<div class="row small" style="margin:3px 0">${esc(l.name)}${l.error ? ` <span class="tiny" style="color:var(--amber)">could not be read: ${esc(l.error)}</span>` : ""}<button class="link" data-rmlink="${esc(l.name)}">remove</button></div>`).join("")}
    ${linkErr ? `<p class="tiny muted">Calendar links are read by the Benchcraft helper on your Mac, which answers when Benchcraft is open in the Claude desktop app.</p>` : `
      <div class="row" style="flex-wrap:wrap;margin-top:6px">
        <input id="cl-name" placeholder="name, e.g. Oxford" style="width:150px">
        <input id="cl-url" placeholder="https://… or webcal://… .ics link" style="flex:1;min-width:200px">
        <button class="ghost sm" id="cl-add">Add</button>
      </div>
      <p class="tiny muted" style="margin-top:6px">For a university Outlook that will not connect directly: in Outlook on the web, Settings, Calendar, Shared calendars, Publish a calendar, then copy the ICS link. The link stays on your Mac.</p>`}
    <div class="err tiny" id="cl-err"></div>
  </div>`;
}

function planEditor() {
  const plans = T.allPlans || [];
  return `<div class="plan-list">${plans.length ? plans.map((p) => `<div class="plan-row">
      <span>${DAYS[p.weekday]}</span><span class="conf">${esc(p.start)}–${esc(p.end)}</span>
      <span class="pill ${p.type === "maker" ? "mk" : ""}">${p.type}</span><span class="small">${esc(p.label || "")}</span>
      <button class="link" data-delplan="${p.id}">remove</button></div>`).join("") : ""}</div>
    <div class="row" style="flex-wrap:wrap;margin-top:8px">
      <select id="pl-day" style="width:auto">${DAYS.map((d, i) => `<option value="${i}" ${i === new Date().getDay() ? "selected" : ""}>${d}</option>`).join("")}</select>
      <input id="pl-start" type="time" value="09:00" style="width:auto"><input id="pl-end" type="time" value="13:00" style="width:auto">
      <select id="pl-type" style="width:auto"><option value="maker">maker</option><option value="manager">manager</option></select>
      <input id="pl-label" placeholder="label, optional" style="flex:1;min-width:120px">
      <button class="ghost sm" id="pl-add">Add</button>
      <button class="link" id="pl-week">copy to every weekday</button>
    </div>
    <p class="tiny muted" style="margin-top:6px">A maker morning and a manager afternoon is a common split: one long stretch for the bench or analysis, meetings batched after.</p>`;
}

const ico = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const sh = (title, icon, n) => `<h3 class="td-h3">${ico(icon)}${esc(title)}${n ? `<span class="td-n">${n}</span>` : ""}</h3>`;

// What the work is for, as one quiet line under the date. Ends get revisited too.
function purposeLine() {
  const p = T.purpose;
  const stale = p && (Date.now() - Date.parse(p.created_at)) > 30 * 86400000;
  return `<details class="td-purpose">
    <summary>${p
      ? `<span class="td-purpose-text">${esc(p.text)}</span><span class="td-purpose-act">${stale ? "A month on, still true? Revise" : "Revise"}</span>`
      : `<span class="td-purpose-add">${ico("compass")}Say what this work is for</span>`}</summary>
    <div class="td-purpose-edit">
      ${p ? `<p class="tiny muted">Written ${esc(p.created_at.slice(0, 10))}.</p>` : `<p class="small muted">A sentence or two on what you are trying to find out, and why it matters to you. You can revise it as the work changes your mind.</p>`}
      <textarea id="pp-text" rows="2">${esc(p ? p.text : "")}</textarea>
      ${p ? `<input id="pp-why" placeholder="what changed your mind, if anything" style="margin-top:6px">` : ""}
      <button class="sm" id="pp-save" style="margin-top:8px">Save</button>
    </div>
  </details>`;
}

// Everything in the notebook that is waiting on you, most pressing kind first.
// kind sets the colour (DESIGN.md: colour is meaning): outcome = your call, owed = a debt,
// low/out = stock, next = ready to start, due and admin = neutral.
function focusItems() {
  const t = T, out = [];
  for (const w of t.waiting) out.push({ kind: "outcome", icon: "flag", title: w.title, exp: w.experiment_id, what: "Record how it turned out", meta: `reading ${w.since}${w.confidence != null ? `, you said ${w.confidence}/100` : ""}` });
  for (const o of t.standing.owed.slice(0, 6)) out.push({ kind: "owed", icon: "message-circle-question", title: o.claim, exp: o.experiment_id, tool: o.experiment_id ? "" : "claims", what: `Answer ${o.by}: ${o.text.split("\n")[0]}`, meta: o.date });
  for (const n of t.next) out.push({ kind: "next", icon: "flask-conical", title: n.title, exp: n.experiment_id, what: `Next: ${n.step}`, meta: `from ${n.since}` });
  for (const r of t.low_reagents) out.push({ kind: r.status === "out" ? "out" : "low", icon: "package", title: r.name, tool: "bench", what: r.status === "out" ? "Out" : `${r.amount_left}${r.unit || ""} left`, meta: "Bench" });
  for (const l of t.short_lines) out.push({ kind: "low", icon: "snowflake", title: l.name, tool: "freezer", what: `${l.vials_left} vial${l.vials_left === 1 ? "" : "s"} left, below ${l.min_vials}`, meta: "Freezer" });
  for (const x of t.due) out.push({ kind: "due", icon: "calendar-clock", title: x.title, tool: "todo", what: "Due this week", meta: x.due });
  for (const k of t.checklists.filter((k) => !k.done_today)) out.push({ kind: "admin", icon: "clipboard-check", title: k.name, tool: "lab", what: "Not done today", meta: "Lab" });
  for (const x of t.trainings.filter((x) => x.status !== "done")) out.push({ kind: "admin", icon: "graduation-cap", title: x.name, tool: "lab", what: `Training, ${x.status || "to do"}`, meta: "Lab" });
  for (const x of t.approvals.filter((x) => (x.status || "pending") === "pending")) out.push({ kind: "admin", icon: "stamp", title: x.what, tool: "lab", what: "Approval pending", meta: "Lab" });
  for (const x of t.rota) out.push({ kind: "admin", icon: "repeat", title: x.task, tool: "lab", what: x.who ? `Rota, ${x.who}` : "Rota", meta: x.due });
  return out;
}

function focusRow(f) {
  const target = f.exp ? `data-exp="${f.exp}"` : f.tool ? `data-tool="${f.tool}"` : "";
  return `<li><button class="fi k-${f.kind}" ${target}>
    <span class="fi-ic">${ico(f.icon)}</span>
    <span class="fi-body"><span class="fi-t">${esc(f.title)}</span><span class="fi-what">${esc(f.what)}</span></span>
    <span class="fi-meta">${esc(f.meta || "")}</span>
    <span class="fi-go">${ico("chevron-right")}</span>
  </button></li>`;
}

function focusBlock() {
  const items = focusItems();
  if (!items.length) return `<section class="td-focus td-focus-empty">
    <span class="fi-ic k-ok">${ico("check")}</span>
    <div><div class="td-empty-t">Nothing is waiting on you</div>
    <div class="small muted">Readings waiting on an outcome, challenges to answer, next experiments, low stock and due to-dos land here.</div></div>
  </section>`;
  const SHOW = 7;
  return `<section class="td-focus">
    <div class="td-sh">${sh("Needs you", "inbox", items.length)}</div>
    <ul class="fi-list">${items.slice(0, SHOW).map(focusRow).join("")}</ul>
    ${items.length > SHOW ? `<details class="fi-more"><summary>${items.length - SHOW} more</summary><ul class="fi-list">${items.slice(SHOW).map(focusRow).join("")}</ul></details>` : ""}
  </section>`;
}

// The things you said you wanted to get better at, each with one honest number from the record.
const GOAL_LABEL = { confounders: "Spotting confounders", calibration: "Knowing how sure to be", record: "A record someone could follow", weighing: "Weighing advice on its reasons", writing: "Turning work into writing", standing: "Answering for my claims" };
function goalsBox() {
  const goals = (T.profile && T.profile.goals) || [];
  if (!goals.length) return "";
  const r = T.record, j = T.judgment, c = T.calibration;
  const reasonedPct = j.weighed ? Math.round(100 * (j.moved_reasoned + j.not_reasoned + j.unsure) / j.weighed) : null;
  const line = {
    confounders: `${r.missing_controls_flagged} missing control${r.missing_controls_flagged === 1 ? "" : "s"} raised across your second opinions`,
    calibration: c.brier_score != null ? `Brier ${c.brier_score} over ${c.resolved_n} outcome${c.resolved_n === 1 ? "" : "s"}; ${c.tracked_confidence_n} readings with a stated confidence` : `${c.tracked_confidence_n} readings with a stated confidence, none resolved yet`,
    record: `${r.with_reading} of ${r.entries} entries have a reading, ${r.resolved} an outcome, ${r.with_data} data or figures`,
    weighing: reasonedPct != null ? `${reasonedPct}% of what you weighed came with a reason` : "nothing weighed yet",
    writing: "briefs and slides come from the record, so a fuller record makes them better",
    standing: `${T.standing.answerable} of ${T.standing.claims} claims you can answer for; ${T.standing.answered} of ${T.standing.challenges} challenges answered`,
  };
  return side("Getting better at", "trending-up", goals.map((g) => `<div class="td-row"><div class="td-row-t">${esc(GOAL_LABEL[g] || g)}</div><div class="small muted">${esc(line[g] || "")}</div></div>`).join(""));
}

function sourcesTable(src) {
  const rows = Object.entries(src || {}).filter(([, t]) => t.weighed || t.unweighed);
  if (!rows.length) return "";
  return `<table class="srcs"><tr><th>from</th><th>weighed</th><th>with a reason</th><th>moved you</th></tr>${rows.map(([k, t]) => `<tr>
    <td>${esc(k)}</td><td>${t.weighed}${t.unweighed ? ` <span class="tiny muted">(+${t.unweighed} not yet)</span>` : ""}</td>
    <td>${t.weighed ? Math.round(100 * t.reasoned / t.weighed) + "%" : ""}</td><td>${t.weighed ? Math.round(100 * t.moved / t.weighed) + "%" : ""}</td></tr>`).join("")}</table>`;
}

function side(title, icon, body, foot = "") {
  return `<section class="td-side">${sh(title, icon)}${body}${foot}</section>`;
}

// The secondary sections, only when they have something in them.
function sideBlocks() {
  const t = T, j = t.judgment, c = t.calibration, out = [];
  if (t.in_progress.length) out.push(side("In progress", "loader", t.in_progress.map((x) => `<div class="td-row small">${x.icon ? esc(x.icon) + " " : ""}${esc(x.title)}</div>`).join(""), `<button class="link" data-tool="todo">To-do list</button>`));
  if (t.bookings.length) out.push(side("Bookings this week", "calendar-check", t.bookings.map((b) => `<div class="td-row"><div class="td-row-t">${esc(b.resource)}</div>
    <div class="small muted">${new Date(b.start).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} ${hm(b.start)}–${hm(b.end)}${Number(b.buffer_min) ? `, then ${b.buffer_min} min UV or cleaning` : ""}${b.purpose ? `. ${esc(b.purpose)}` : ""}</div></div>`).join("")));
  if ((t.questions || []).length) out.push(side("Questions you are following", "help-circle", t.questions.map((q) => `<div class="td-row"><div class="td-row-t">${esc(q.text)}</div>${q.why ? `<div class="small muted">${esc(q.why)}</div>` : ""}</div>`).join(""), `<button class="link" data-tool="claims-questions">All questions</button>`));
  if (j.surprises.length) out.push(side("Surprises", "sparkle", j.surprises.map((x) => `<div class="td-row"><button class="link td-row-t" data-exp="${x.experiment_id}">${esc(x.title)}</button>
    <div class="small">${esc(x.text)}</div><div class="tiny muted">${esc(x.date)}</div></div>`).join("")
    + (j.revised_entries ? `<div class="tiny muted" style="margin-top:6px">${j.revised_entries} entr${j.revised_entries === 1 ? "y has" : "ies have"} more than one reading: your view moved.</div>` : "")));
  if (j.weighed || Object.keys(j.sources || {}).length) out.push(side("How you weigh advice", "scale", sourcesTable(j.sources)
    + (j.weighed ? `<div class="jbar" style="margin-top:10px">${[["moved_reasoned", "moved, with a reason"], ["not_reasoned", "not moved, with a reason"], ["moved_unreasoned", "moved, no reason"], ["not_unreasoned", "not moved, no reason"], ["unsure", "unsure"]].map(([k, l]) => j[k] ? `<span class="jseg ${k}" style="flex:${j[k]}" title="${l}: ${j[k]}"></span>` : "").join("")}</div>` : "")
    + (c.brier_score != null ? `<div class="tiny muted" style="margin-top:6px">Calibration: Brier ${c.brier_score} over ${c.resolved_n} outcome${c.resolved_n === 1 ? "" : "s"}.</div>` : "")));
  const g = goalsBox();
  if (g) out.push(g);
  return out;
}

// One quiet line for every area with nothing in it, instead of a card each.
function allClear() {
  const t = T, j = t.judgment, quiet = [];
  if (!t.waiting.length) quiet.push("no readings waiting on an outcome");
  if (!t.standing.owed.length) quiet.push("no challenges to answer");
  if (!t.low_reagents.length && !t.short_lines.length) quiet.push("stock and vials above their marks");
  if (!t.due.length && !t.in_progress.length) quiet.push("nothing due on the to-do list");
  if (!t.bookings.length) quiet.push("no bookings this week");
  if (!j.surprises.length) quiet.push("no surprises noted");
  if (!quiet.length) return "";
  const s = quiet.join(", ");
  return `<p class="td-clear">${ico("check")}<span>All clear: ${esc(s)}.</span></p>`;
}

function draw() {
  const date = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const sides = sideBlocks();
  ROOT.innerHTML = `<div class="td-wrap today">
    <header class="td-top">
      <div class="td-date">${esc(date)}</div>
      <h2 class="td-h">Today</h2>
      ${purposeLine()}
    </header>
    ${focusBlock()}
    ${dayStrip()}
    ${sides.length ? `<div class="td-sides">${sides.join("")}</div>` : ""}
    ${allClear()}
  </div>`;
  wire();
  window.BenchShell?.paintIcons(ROOT);
}

function wire() {
  ROOT.querySelectorAll("[data-exp]").forEach((b) => b.onclick = () => OPEN_EXP(+b.dataset.exp));
  ROOT.querySelectorAll("[data-tool]").forEach((b) => b.onclick = () => OPEN_TOOL(b.dataset.tool));
  ROOT.querySelectorAll("[data-alert]").forEach((b) => b.onclick = async () => {
    b.textContent = "drafting…";
    try {
      const out = await B.api(`/lines/${b.dataset.alert}/alert_draft`, "POST");
      b.outerHTML = out.url ? `<a href="${esc(out.url)}" target="_blank" rel="noopener">draft ready in Gmail, check and send it</a>` : `<span class="tiny">draft saved in Gmail for ${esc(out.to)}</span>`;
    } catch (e) { b.textContent = "draft a note to the lab manager"; $("#alert-err").textContent = e.message; }
  });
  const reloadCal = async () => {
    try { const o = await B.api("/calendar/day"); CALEV = o.events; SOURCES = o.sources; CALSTATE = "on"; } catch (e) { /* keep what was shown */ }
    draw(); const det = ROOT.querySelector(".cal-edit"); if (det) det.open = true;
  };
  ROOT.querySelectorAll("[data-gcal]").forEach((cb) => cb.onchange = async () => {
    const hidden = [...ROOT.querySelectorAll("[data-gcal]")].filter((x) => !x.checked).map((x) => x.dataset.gcal);
    await B.api("/calendar/hidden", "PUT", { hidden }); reloadCal();
  });
  const cl = $("#cl-add");
  if (cl) cl.onclick = async () => {
    try { await B.api("/calendar/links", "POST", { name: $("#cl-name").value, url: $("#cl-url").value }); reloadCal(); }
    catch (e) { $("#cl-err").textContent = e.message; }
  };
  ROOT.querySelectorAll("[data-rmlink]").forEach((b) => b.onclick = async () => { await B.api("/calendar/links", "DELETE", { name: b.dataset.rmlink }); reloadCal(); });

  const pp = $("#pp-save");
  if (pp) pp.onclick = async () => {
    try { await B.api(`/projects/${PID}/purpose`, "POST", { text: $("#pp-text").value, why_changed: $("#pp-why") ? $("#pp-why").value : "" }); T = await B.api(`/projects/${PID}/today`); draw(); }
    catch (e) { pp.insertAdjacentHTML("afterend", `<span class="err tiny"> ${esc(e.message)}</span>`); }
  };
  ROOT.querySelectorAll("[data-protect]").forEach((b) => b.onclick = async () => {
    const blk = T.blocks.find((x) => x.id === +b.dataset.protect);
    const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    b.disabled = true;
    try {
      const out = await B.api("/calendar/protect", "POST", { date, start: blk.start, end: blk.end, label: blk.label || "Bench time" });
      $("#protect-msg").innerHTML = out.link ? `<a href="${esc(out.link)}" target="_blank" rel="noopener">on your calendar</a>` : "on your calendar";
      const again = await B.api("/calendar/day"); CALEV = again.events; SOURCES = again.sources; draw();
    } catch (e) { b.disabled = false; $("#protect-msg").textContent = e.message; }
  });
  const ics = $("#ics");
  if (ics) ics.onchange = async () => {
    const f = ics.files[0];
    if (!f) return;
    EVENTS = parseIcs(await f.text()).filter((e) => Date.parse(e.end || e.start) > Date.now() - 86400000 && Date.parse(e.start) < Date.now() + 60 * 86400000);
    try { localStorage.setItem("bc.icsEvents", JSON.stringify(EVENTS)); } catch { /* storage blocked */ }
    draw();
  };
  const clr = $("#ics-clear");
  if (clr) clr.onclick = () => { EVENTS = []; try { localStorage.removeItem("bc.icsEvents"); } catch { /* storage blocked */ } draw(); };
  const add = async (days) => {
    for (const d of days) await B.api(`/projects/${PID}/plans`, "POST", { weekday: d, start: $("#pl-start").value, end: $("#pl-end").value, type: $("#pl-type").value, label: $("#pl-label").value });
    T = await B.api(`/projects/${PID}/today`); draw();
    const det = ROOT.querySelector(".plan-edit"); if (det) det.open = true;
  };
  const pa = $("#pl-add");
  if (pa) pa.onclick = () => add([Number($("#pl-day").value)]);
  const pw = $("#pl-week");
  if (pw) pw.onclick = () => add([1, 2, 3, 4, 5]);
  ROOT.querySelectorAll("[data-delplan]").forEach((b) => b.onclick = async () => {
    await B.api(`/plans/${b.dataset.delplan}`, "DELETE"); T = await B.api(`/projects/${PID}/today`); draw();
    const det = ROOT.querySelector(".plan-edit"); if (det) det.open = true;
  });
}
