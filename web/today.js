// The Today page: maker and manager time, and everything in the notebook that needs you.
import * as B from "./lib/backend.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hm = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 ? `${+d[2]} ${MONTHS[+d[1] - 1]}` : String(iso || ""); };

// Lab features turned off in Settings stay off Today (see BenchShell.feature).
const on = (f) => window.BenchShell?.feature ? window.BenchShell.feature(f) : true;
document.addEventListener("bc:features", () => { if (ROOT && T && ROOT.isConnected && document.body.dataset.page === "today") draw(); });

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

// Today's blocks and calendar events, then this week's bookings: one time-ordered list.
function schedule() {
  const now = new Date(), today = now.toDateString();
  const wd = (d) => d.toLocaleDateString(undefined, { weekday: "short" });
  const rows = [
    ...T.blocks.map((b) => ({ at: `${today} ${b.start}`, when: `Today ${b.start}`, what: b.label || (b.type === "maker" ? "Bench time" : "Meetings") })),
    ...eventsToday().map((e) => ({ at: e.start, when: `Today ${hm(e.start)}`, what: e.title || "Busy" })),
    ...(on("bookings") ? T.bookings : []).map((b) => { const s = new Date(b.start); return { at: b.start, when: `${s.toDateString() === today ? "Today" : wd(s)} ${hm(b.start)}`, what: `${b.resource}, until ${hm(b.end)}` }; }),
  ].sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  return `<section class="td-side">${sh("Schedule", "calendar")}
    ${rows.length ? rows.map((r) => `<div class="td-sched"><span class="muted">${esc(r.when)}</span>${esc(r.what)}</div>`).join("") : `<p class="small muted">Nothing booked</p>`}
    <details class="plan-edit"><summary>${ico("calendar-cog")}Set my week</summary><div class="td-setup-body">${planEditor()}</div></details>
    <details class="plan-edit cal-edit"><summary>${ico("calendar-plus")}Calendars</summary><div class="td-setup-body">
      ${calendarsEditor()}
      <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:10px">
      ${CALSTATE === "on" ? `<span class="tiny muted">Showing ${SOURCES.filter((x) => x.on && x.name).map((x) => esc(x.name)).join(", ") || "your calendars"}.</span>
        ${T.blocks.filter((b) => b.type === "maker").map((b) => `<button class="ghost sm" data-protect="${b.id}">Hold ${esc(b.start)}–${esc(b.end)} on my calendar</button>`).join("")}
        <span class="tiny muted" id="protect-msg"></span>`
      : `<label class="ghost sm ics-btn">Add a .ics file<input type="file" id="ics" accept=".ics,text/calendar" hidden></label>
        ${EVENTS.length ? `<span class="tiny muted">${EVENTS.length} events loaded on this device.</span>` : ""}
        ${EVENTS.length ? `<button class="link" id="ics-clear">clear</button>` : ""}`}
      </div>
    </div></details>
  </section>`;
}

// Google calendars to show, and calendar links (Outlook included) kept by the helper on this Mac.
function calendarsEditor() {
  const g = SOURCES.filter((x) => x.kind === "google" && x.id);
  const links = SOURCES.filter((x) => x.kind === "link" && x.name);
  const linkErr = SOURCES.find((x) => x.kind === "link" && !x.name && x.error);
  return `<div class="cal-list">
    ${g.length ? `<div class="sub-h">Google</div>${g.map((c) => `<label class="row" style="margin:3px 0;font-weight:400"><input type="checkbox" data-gcal="${esc(c.id)}" ${c.on ? "checked" : ""} style="width:auto"> ${esc(c.name)}</label>`).join("")}`
      : ""}
    <div class="sub-h">Calendar links</div>
    ${links.map((l) => `<div class="row small" style="margin:3px 0">${esc(l.name)}${l.error ? ` <span class="tiny" style="color:var(--amber)">could not be read: ${esc(l.error)}</span>` : ""}<button class="link" data-rmlink="${esc(l.name)}">remove</button></div>`).join("")}
    ${linkErr ? `<p class="tiny muted">Calendar links need the Benchcraft helper on your Mac.</p>` : `
      <div class="row cal-add">
        <input id="cl-name" placeholder="name, e.g. Oxford">
        <input id="cl-url" placeholder="https://… or webcal://… .ics link">
        <button class="ghost" id="cl-add">Add</button>
      </div>`}
    <div class="err tiny" id="cl-err"></div>
  </div>`;
}

function planEditor() {
  const plans = T.allPlans || [];
  return `<div class="plan-list">${plans.length ? plans.map((p) => `<div class="plan-row">
      <span>${DAYS[p.weekday]}</span><span class="conf">${esc(p.start)}–${esc(p.end)}</span>
      <span class="pill ${p.type === "maker" ? "mk" : ""}">${p.type}</span><span class="small">${esc(p.label || "")}</span>
      <button class="link" data-delplan="${p.id}">remove</button></div>`).join("") : ""}</div>
    <div class="row plan-add">
      <select id="pl-day">${DAYS.map((d, i) => `<option value="${i}" ${i === new Date().getDay() ? "selected" : ""}>${d}</option>`).join("")}</select>
      <input id="pl-start" type="time" value="09:00"><input id="pl-end" type="time" value="13:00">
      <select id="pl-type"><option value="maker">maker</option><option value="manager">manager</option></select>
      <input id="pl-label" placeholder="label, optional">
      <button class="ghost" id="pl-add">Add</button>
      <button class="link" id="pl-week">Every weekday</button>
    </div>`;
}

const ico = (name) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const sh = (title, icon, n) => `<h3 class="td-h3">${ico(icon)}${esc(title)}${n ? `<span class="td-n">${n}</span>` : ""}</h3>`;

// What the work is for, as one quiet line under the date. Ends get revisited too.
function purposeLine() {
  const p = T.purpose;
  return `<details class="td-purpose">
    <summary>${p
      ? `<span class="td-purpose-text">${esc(p.text)}</span><span class="td-purpose-act">Revise</span>`
      : `<span class="td-purpose-add">${ico("compass")}Say what this work is for</span>`}</summary>
    <div class="td-purpose-edit">
      ${p ? `<p class="tiny muted">Written ${esc(p.created_at.slice(0, 10))}.</p>` : ""}
      <textarea id="pp-text" rows="2">${esc(p ? p.text : "")}</textarea>
      ${p ? `<input id="pp-why" placeholder="What changed your mind, if anything" style="margin-top:6px">` : ""}
      <button class="sm" id="pp-save" style="margin-top:8px" hidden>Save</button>
    </div>
  </details>`;
}

// Everything in the notebook that is waiting on you, most pressing kind first.
// kind sets the colour (DESIGN.md: colour is meaning): outcome = your call, owed = a debt,
// low/out = stock, next = ready to start, due and admin = neutral.
function focusItems() {
  const t = T, out = [];
  for (const w of t.waiting) out.push({ kind: "outcome", icon: "flag", title: w.title, exp: w.experiment_id, what: "Record the outcome", meta: day(w.since) });
  const owed = t.standing.owed;
  if (owed.length === 1) { const o = owed[0]; out.push({ kind: "owed", icon: "message-circle-question", title: `Answer ${o.by}`, exp: o.experiment_id, tool: o.experiment_id ? "" : "claims", what: o.text.split("\n")[0], meta: day(o.date) }); }
  else if (owed.length) out.push({ kind: "owed", icon: "message-circle-question", title: `${owed.length} to answer`, tool: "claims", what: [...new Set(owed.map((o) => o.by))].join(", "), meta: "Claims" });
  for (const n of t.next) out.push({ kind: "next", icon: "flask-conical", title: n.title, exp: n.experiment_id, what: `Next: ${n.step}`, meta: day(n.since) });
  const low = on("bench") ? t.low_reagents : [], short = on("freezer") ? t.short_lines : [];
  // Reagents count as Bench counts them (low or out); cell lines short of vials are their own row.
  const out_n = low.filter((r) => r.status === "out").length;
  if (low.length) out.push({ kind: out_n ? "out" : "low", icon: "package", title: out_n ? `${low.length} low or out` : `${low.length} running low`, tool: "bench", what: low.map((r) => r.name).join(", "), meta: "Bench" });
  if (short.length) out.push({ kind: "low", icon: "snowflake", title: short.length === 1 ? "1 cell line low" : `${short.length} cell lines low`, tool: "freezer", what: short.map((l) => l.name).join(", "), meta: "Cell lines" });
  if (t.due.length) out.push({ kind: "due", icon: "calendar-clock", title: t.due.length === 1 ? t.due[0].title : `${t.due.length} due this week`, tool: "todo", what: t.due.length === 1 ? "Due this week" : t.due.map((x) => x.title).join(", "), meta: "To-do" });
  const lab = [
    ...t.checklists.filter((k) => !k.done_today).map((k) => k.name),
    ...t.trainings.filter((x) => x.status !== "done").map((x) => x.name),
    ...(on("ordering") ? t.approvals : []).filter((x) => (x.status || "pending") === "pending").map((x) => x.what),
    ...t.rota.map((x) => x.task),
  ];
  if (lab.length) out.push({ kind: "admin", icon: "clipboard-check", title: lab.length === 1 ? lab[0] : `${lab.length} lab tasks`, tool: "lab", what: lab.length === 1 ? "Lab" : lab.join(", "), meta: "Lab" });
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
    <div><div class="td-empty-t">Nothing is waiting on you</div></div>
  </section>`;
  const SHOW = items.length <= 6 ? 6 : 5;
  return `<section class="td-focus">
    <div class="td-sh">${sh("Needs you", "inbox", items.length)}</div>
    <ul class="fi-list">${items.slice(0, SHOW).map(focusRow).join("")}</ul>
    ${items.length > SHOW ? `<details class="fi-more"><summary>${items.length - SHOW} more</summary><ul class="fi-list">${items.slice(SHOW).map(focusRow).join("")}</ul></details>` : ""}
  </section>`;
}

function side(title, icon, body, foot = "") {
  return `<section class="td-side">${sh(title, icon)}${body}${foot}</section>`;
}

function inProgress() {
  if (!T.in_progress.length) return "";
  return side("In progress", "loader", T.in_progress.map((x) => `<div class="td-row small">${esc(x.title)}</div>`).join(""), `<button class="link" data-tool="todo">To-do list</button>`);
}

function draw() {
  const date = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  ROOT.innerHTML = `<div class="td-wrap today">
    <header class="td-top">
      <div class="td-date">${esc(date)}</div>
      <h2 class="td-h">Today</h2>
      ${purposeLine()}
    </header>
    ${focusBlock()}
    <div class="td-sides">${schedule()}${inProgress()}</div>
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
  // Save shows once something has been changed, not as soon as the line is opened.
  const ppText = $("#pp-text"), ppWhy = $("#pp-why");
  if (pp && ppText) {
    const was = ppText.value;
    const changed = () => { pp.hidden = ppText.value.trim() === was.trim() && !(ppWhy && ppWhy.value.trim()); };
    ppText.oninput = changed;
    if (ppWhy) ppWhy.oninput = changed;
  }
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
