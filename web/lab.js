// Lab admin: the records every lab keeps, in one window opened from the bookmarks bar.
import * as B from "./lib/backend.js";
import { protocolLibrary, findProtocols } from "./lib/labrecords.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const today = () => new Date().toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 && MONTHS[+d[1] - 1] ? `${+d[2]} ${MONTHS[+d[1] - 1]}` : ""; };
const time = (iso) => String(iso || "").slice(11, 16);
const cap = (s) => { s = String(s ?? ""); return s ? s[0].toUpperCase() + s.slice(1) : ""; };
const join = (...xs) => xs.filter(Boolean).join(" · ");
// Pending and to do read the same on every tab: amber, as DESIGN.md says.
const waiting = (st) => st === "to do" || st === "pending";
// Lab features turned off in Settings take their tabs with them (see shell.js).
const feature = (f) => (window.BenchShell?.feature ? window.BenchShell.feature(f) : true);
const TAB_FEATURE = { bookings: "bookings", approvals: "ordering" };
const tabOn = (k) => !TAB_FEATURE[k] || feature(TAB_FEATURE[k]);

// Each tab is a list of records plus a form, described once here.
const TABS = {
  trainings: { label: "Training", plural: "trainings", fields: [
    ["name", "What", "text", "Room induction, hood sign-off, microscope training"],
    ["type", "Kind", ["induction", "training", "sign-off", "access"]],
    ["room", "Room or instrument", "text"],
    ["status", "Status", ["to do", "booked", "done"]],
    ["signed_by", "Signed off by", "text"],
    ["date", "Done on", "date"], ["expires", "Renew by", "date"], ["notes", "Notes", "text"]],
    add: "Add training",
    cells: (r) => ({ t: r.name, s: join(cap(r.type), r.room, r.signed_by && `Signed off by ${r.signed_by}`), state: cap(r.status || "to do"), warn: waiting(r.status || "to do"),
      end: r.expires ? `Renew by ${day(r.expires)}` : day(r.date) }) },
  bookings: { label: "Bookings", plural: "bookings", fields: [
    ["resource", "What", "text", "Stem-cell hood 2, meeting room, confocal"],
    ["start", "From", "datetime-local"], ["end", "To", "datetime-local"],
    ["buffer_min", "Held after (min)", "number", "UV cycle or cleaning"],
    ["purpose", "For", "text"]],
    add: "Add booking",
    // The date sits with the times, so it stays when the last column folds away on a phone.
    cells: (r) => ({ t: r.resource, s: join(r.purpose, Number(r.buffer_min) ? `Held ${r.buffer_min} min after` : ""),
      state: `${day(r.start)}, ${time(r.start)}–${time(r.end)}` }) },
  rotas: { label: "Rota", plural: "rotas", fields: [
    ["task", "Duty", "text", "Hood cleaning, weekend feeding, waste"], ["who", "Who", "text"], ["due", "When", "date"],
    ["repeat", "Repeats", ["", "weekly", "fortnightly", "monthly"]]],
    add: "Add duty",
    cells: (r) => ({ t: r.task, s: join(r.who, cap(r.repeat)), state: day(r.due), warn: !r.done && r.due && r.due < today(),
      end: `<label class="lab-ctl"><input type="checkbox" data-done="${r.id}" ${r.done ? "checked" : ""}> Done</label>`, raw: true }) },
  checklists: { label: "Checks", plural: "checklists", fields: [
    ["name", "Checklist", "text", "Before entering the cell lab"], ["when", "When", "text", "every entry, start of day"],
    ["items", "Items, one per line", "lines"]],
    add: "Add checklist",
    cells: (r) => ({ t: r.name, s: r.when, state: `${(r.items || []).length} items`,
      end: `<button class="link lab-ctl" data-openck="${r.id}">${OPEN_CK === r.id ? "Close" : "Check off"}</button>`, raw: true }) },
  approvals: { label: "Approvals", plural: "approvals", fields: [
    ["what", "What needs approving", "text", "New cell line, out-of-hours access"], ["approver", "Who approves", "text"],
    ["requested_on", "Asked on", "date"], ["status", "Status", ["pending", "approved", "declined"]], ["notes", "Notes", "text"]],
    add: "Add approval",
    cells: (r) => ({ t: r.what, s: r.approver, state: cap(r.status || "pending"), warn: waiting(r.status || "pending"), end: day(r.requested_on) }) },
  contacts: { label: "Contacts", plural: "contacts", fields: [
    ["role", "Role", "text", "lab manager, supervisor, safety officer"], ["name", "Name", "text"], ["email", "Email", "email"]],
    add: "Add contact",
    cells: (r) => ({ t: r.name || cap(r.role), s: r.name ? cap(r.role) : r.email }) },
  protocols: { label: "Protocols", plural: "templates_mine", fields: [
    ["name", "Name", "text", "Matrigel coating, thaw and plate"], ["who", "When to use it", "text"],
    ["protocol", "Steps, one per line", "lines"], ["caution", "Caution shown with it", "text", "Pointer only, follow the lab's current SOP"]],
    add: "Add protocol" },
};
const ORDER = ["trainings", "bookings", "rotas", "checklists", "approvals", "contacts", "labels", "protocols"];

// VIEW is the page open inside a tab: a contact's id or a protocol's id ("wet-culture", "u12").
// LIB is the protocol library; NAV holds openEntry(id) and newEntry(templateId) from ui.js.
let PID = null, EXP = null, TAB = "trainings", ROWS = [], EDIT = null, OPEN_CK = null, VIEW = null;
let LIB = [], FIND = "", WHICH = "all", ALL_STEPS = false, NAV = {};

export async function openLab(projectId, exp, tab, nav) {
  PID = projectId; EXP = exp; TAB = tab || TAB; EDIT = null; OPEN_CK = null; VIEW = null; NAV = nav || NAV;
  if ((!TABS[TAB] && TAB !== "labels") || !tabOn(TAB)) TAB = "trainings";
  const modal = document.getElementById("modal");
  modal.classList.add("wide");
  await load();
  draw();
  if (!modal.open) modal.showModal();
}

async function load() {
  ROWS = TAB === "labels" ? [] : await B.api(`/projects/${PID}/${TABS[TAB].plural}`);
  if (TAB === "bookings") ROWS = [...ROWS].sort((a, b) => String(a.start || "").localeCompare(String(b.start || "")));
  if (TAB === "protocols") LIB = protocolLibrary(await B.api("/templates"), await B.api(`/projects/${PID}/experiments`));
}

function input([key, label, type, hint], value) {
  const v = value ?? "";
  if (Array.isArray(type)) return `<div><label>${label}</label><select data-f="${key}">${type.map((o) => `<option value="${o}" ${o === v ? "selected" : ""}>${o || "none"}</option>`).join("")}</select></div>`;
  if (type === "lines") return `<div class="lab-wide"><label>${label}</label><textarea data-f="${key}" rows="4">${esc(Array.isArray(v) ? v.join("\n") : v)}</textarea></div>`;
  return `<div><label>${label}</label><input data-f="${key}" type="${type}" value="${esc(v)}"${hint ? ` placeholder="${esc(hint)}"` : ""}></div>`;
}

function labels() {
  const line = EXP && (EXP.context || {})["cell line"];
  const passage = EXP && (EXP.context || {}).passage;
  return `<div class="ctx-row lab-form">
      <div><label>Kind</label><select id="lb-kind"><option value="plate">Plate or flask</option><option value="vial">Frozen vial</option><option value="waste">Waste bottle</option></select></div>
      <div><label>Name or initials</label><input id="lb-name"></div>
      <div><label>Date</label><input id="lb-date" type="date" value="${today()}"></div>
      <div><label>Cell line</label><input id="lb-line" value="${esc(line || "")}"></div>
      <div><label>Passage</label><input id="lb-p" value="${esc(passage || "")}"></div>
      <div><label>Coating or medium</label><input id="lb-coat" placeholder="e.g. Matrigel, hESC grade"></div>
      <div class="lab-wide"><label>For waste: contents and hazards</label><input id="lb-waste" placeholder="e.g. 70% ethanol, flammable"></div>
    </div>
    <pre class="label-out" id="lb-out"></pre>
    <div class="row"><button class="ghost sm" id="lb-copy">Copy</button><span class="tiny muted" id="lb-msg"></span></div>`;
}

function labelText() {
  const v = (id) => $(id).value.trim();
  const kind = $("#lb-kind").value;
  if (kind === "waste") return ["WASTE", v("#lb-waste") || "contents:", `${v("#lb-name")}  ${v("#lb-date")}`].filter(Boolean).join("\n");
  const top = [v("#lb-line"), v("#lb-p") && `P${v("#lb-p").replace(/^p/i, "")}`].filter(Boolean).join(" ");
  return [top, v("#lb-coat"), `${v("#lb-name")}  ${v("#lb-date")}`].filter(Boolean).join("\n");
}

// A row with no control of its own is one button, like a protocol row; Rota and Checks rows hold
// a Done box or Check off, so their name is the button.
function row(r) {
  const c = TABS[TAB].cells(r);
  const name = `<span>${esc(c.t)}</span>${c.s ? `<span class="lab-sub">${esc(c.s)}</span>` : ""}${c.warnText ? `<span class="bn-flag">${esc(c.warnText)}</span>` : ""}`;
  const rest = `<span class="lab-state${c.warn ? " warn" : ""}">${esc(c.state || "")}</span>
    <span class="bn-loc">${c.raw ? c.end : esc(c.end || "")}</span>`;
  return `${c.raw ? `<div class="bn-row lab-r" data-edit="${r.id}">
    <button class="lab-open bn-name">${name}</button>${rest}
  </div>` : `<button class="bn-row lab-r" data-edit="${r.id}"><span class="bn-name">${name}</span>${rest}</button>`}${OPEN_CK === r.id ? `<div class="lab-ck">${(r.items || []).map((it, i) => `<label class="row lab-check"><input type="checkbox" data-ck="${r.id}" data-i="${i}"> ${esc(it)}</label>`).join("")}
    <button class="sm" data-logck="${r.id}">Done for today</button></div>` : ""}`;
}

function form(t) {
  const isNew = EDIT === "new";
  return `<div class="fz-panel lab-edit">
    <div class="ctx-row lab-form">
      ${t.fields.map((f) => input(f, !isNew ? EDIT[f[0]] : f[2] === "date" && ["requested_on", "due"].includes(f[0]) ? today() : f[0] === "buffer_min" ? 30 : undefined)).join("")}
    </div>
    <div class="row" style="margin-top:12px"><button id="lab-save">${isNew ? "Add" : "Save"}</button><button class="ghost" id="lab-cancel">Cancel</button>
      ${isNew ? "" : `<span style="flex:1"></span><button class="link" data-del="${EDIT.id}">Remove</button>`}</div>
  </div>`;
}

function draw() {
  const t = TABS[TAB];
  if (VIEW != null) return drawView(t);
  $("#modal-body").innerHTML = `<div class="bn">
    <div class="bn-head"><h2>Lab</h2>${t && !EDIT ? `<button class="sm" id="lab-new">${t.add}</button>` : ""}</div>
    <div class="chips lab-tabs">${ORDER.filter(tabOn).map((k) => `<span class="chip fz-tab ${k === TAB ? "on" : ""}" data-lt="${k}">${k === "labels" ? "Labels" : TABS[k].label}</span>`).join("")}</div>
    ${TAB === "labels" ? labels() : TAB === "protocols" ? `${EDIT ? form(t) : ""}${protocolList()}` : `
      ${EDIT ? form(t) : ""}
      ${ROWS.length ? `<div class="bn-list">${ROWS.map(row).join("")}</div>` : EDIT ? "" : `<p class="small muted">Nothing here yet.</p>`}`}
    <div class="err" id="lab-err"></div></div>`;
  wire();
}

const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const usedTimes = (n) => (n ? `Used ${n === 1 ? "once" : `${n} times`}` : "Not used");
const ctxLine = (e) => Object.entries(e.context || {}).filter(([, v]) => String(v || "").trim()).slice(0, 2)
  .map(([k, v]) => `${cap(k)} ${v}`).join(" · ");
const done = (e) => (e.commitments || []).some((c) => c.resolution);

function protocolList() {
  return `<div class="row pr-find"><input id="pr-find" placeholder="Find a protocol" value="${esc(FIND)}">
      <div class="chips pr-which">${[["all", "All"], ["lab", "Lab"], ["builtin", "Built-in"]].map(([k, l]) =>
        `<span class="chip fz-tab ${k === WHICH ? "on" : ""}" data-which="${k}">${l}</span>`).join("")}</div></div>
    <div id="pr-list">${protocolRows()}</div>`;
}

function protocolRows() {
  const list = findProtocols(LIB, FIND, WHICH);
  if (!list.length) return `<p class="small muted">${LIB.length ? "No match." : "Nothing here yet."}</p>`;
  return `<div class="bn-list">${list.map((p) => `<button class="bn-row lab-r pr-row" data-proto="${esc(p.id)}">
      <span class="bn-name"><span>${esc(p.name)}</span><span class="lab-sub">${esc(join(p.lab ? "Lab" : "Built-in", p.who))}</span></span>
      <span class="lab-state">${(p.protocol || []).length ? plural(p.protocol.length, "step") : "Context"}</span>
      <span class="bn-loc">${(p.protocol || []).length ? usedTimes(p.used.length) : ""}</span>
    </button>`).join("")}</div>`;
}

function contactView(t) {
  const r = ROWS.find((x) => x.id === VIEW);
  if (!r) { VIEW = null; return draw(); }
  return `<button class="link" id="lab-back">Contacts</button>
    <div class="rec-head"><h2>${esc(r.name || cap(r.role))}</h2>${EDIT ? "" : `<button class="ghost sm" id="lab-edit">Edit</button>`}</div>
    <div class="rec-sub">${esc(cap(r.role))}${r.email ? ` · <span class="rec-mono">${esc(r.email)}</span>` : ""}</div>
    ${EDIT ? form(t) : ""}`;
}

function protocolView(t) {
  const p = LIB.find((x) => x.id === VIEW);
  if (!p) { VIEW = null; return draw(); }
  const steps = p.protocol || [];
  const shown = ALL_STEPS || steps.length <= 5 ? steps : steps.slice(0, 4);
  const ctx = Object.keys(p.context || {});
  const added = p.lab && (ROWS.find((r) => `u${r.id}` === p.id) || {}).created_at;
  return `<button class="link" id="lab-back">Protocols</button>
    <div class="rec-head"><h2>${esc(p.name)}</h2><div class="row">
      ${p.lab && !EDIT ? `<button class="ghost sm" id="lab-edit">Edit</button>` : ""}
      ${NAV.newEntry ? `<button class="sm" id="pr-new">New entry</button>` : ""}</div></div>
    <div class="rec-sub">${esc(join(p.lab ? "Lab" : "Built-in", steps.length ? plural(steps.length, "step") : ""))}${
      added ? ` · added <span class="rec-mono">${esc(added.slice(0, 10))}</span>` : ""}</div>
    ${p.caution ? `<div class="rec-caution">${esc(p.caution)}</div>` : ""}
    ${EDIT ? form(t) : ""}
    ${steps.length ? `<div class="rec-label">Steps</div><div class="bn-list pr-steps">${shown.map((st, i) =>
      `<div class="pr-step"><span class="rec-mono">${i + 1}</span><span>${esc(st)}</span></div>`).join("")}${
      shown.length < steps.length ? `<button class="link pr-more" id="pr-more">${steps.length - shown.length} more steps</button>` : ""}</div>`
      : ctx.length ? `<div class="rec-label">Context</div><div class="bn-list pr-steps">${ctx.map((k) =>
      `<div class="pr-step pr-ctx">${esc(cap(k))}</div>`).join("")}</div>` : ""}
    ${steps.length ? `<div class="rec-head pr-used"><h3>Used in</h3>${p.used.length ? `<span class="tiny muted">${p.used.length} ${p.used.length === 1 ? "entry" : "entries"}</span>` : ""}</div>
    ${p.used.length ? `<div class="bn-list">${p.used.map((e) => `<button class="bn-row lab-r" data-entry="${e.id}">
      <span class="bn-name"><span>${esc(e.title)}</span>${ctxLine(e) ? `<span class="lab-sub">${esc(ctxLine(e))}</span>` : ""}</span>
      <span class="lab-state">${done(e) ? "Done" : "Running"}</span>
      <span class="bn-loc rec-mono">${esc(String(e.created_at || "").slice(0, 10))}</span>
    </button>`).join("")}</div>` : `<p class="small muted">Not used yet.</p>`}` : ""}`;
}

function drawView(t) {
  const html = TAB === "contacts" ? contactView(t) : protocolView(t);
  if (html === undefined) return;
  $("#modal-body").innerHTML = `<div class="bn">${html}<div class="err" id="lab-err"></div></div>`;
  wire();
}

async function act(fn) {
  try { await fn(); await load(); EDIT = null; OPEN_CK = null; draw(); }
  catch (e) { $("#lab-err").textContent = e.message; }
}

function wire() {
  const body = $("#modal-body");
  body.querySelectorAll("[data-lt]").forEach((c) => c.onclick = async () => { TAB = c.dataset.lt; EDIT = null; OPEN_CK = null; VIEW = null; await load(); draw(); });
  const back = $("#lab-back");
  if (back) back.onclick = () => { VIEW = null; EDIT = null; ALL_STEPS = false; draw(); };
  const edit = $("#lab-edit");
  if (edit) edit.onclick = () => {
    const id = TAB === "protocols" ? +String(VIEW).slice(1) : VIEW;
    EDIT = ROWS.find((r) => r.id === id) || null; draw();
  };
  const more = $("#pr-more");
  if (more) more.onclick = () => { ALL_STEPS = true; draw(); };
  const nwEntry = $("#pr-new");
  if (nwEntry) nwEntry.onclick = () => { document.getElementById("modal").close(); NAV.newEntry(VIEW); };
  body.querySelectorAll("[data-entry]").forEach((b) => b.onclick = () => {
    if (!NAV.openEntry) return;
    document.getElementById("modal").close(); NAV.openEntry(+b.dataset.entry);
  });
  const openProto = (el) => el.onclick = () => { VIEW = el.dataset.proto; ALL_STEPS = false; draw(); $("#modal-body").scrollTop = 0; };
  body.querySelectorAll("[data-proto]").forEach(openProto);
  const find = $("#pr-find");
  if (find) find.oninput = () => { FIND = find.value; $("#pr-list").innerHTML = protocolRows(); $("#pr-list").querySelectorAll("[data-proto]").forEach(openProto); };
  body.querySelectorAll("[data-which]").forEach((c) => c.onclick = () => { WHICH = c.dataset.which; draw(); });
  if (TAB === "labels") {
    const paint = () => { $("#lb-out").textContent = labelText(); };
    body.querySelectorAll("input,select").forEach((el) => el.oninput = paint);
    paint();
    $("#lb-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(labelText()); $("#lb-msg").textContent = "copied"; }
      catch { $("#lb-msg").textContent = "copy did not work here"; }
    };
    return;
  }
  const t = TABS[TAB];
  const read = () => Object.fromEntries(t.fields.map(([k, , type]) => {
    const v = body.querySelector(`[data-f="${k}"]`).value;
    return [k, type === "lines" ? v.split("\n").map((x) => x.trim()).filter(Boolean) : type === "number" ? (v === "" ? null : Number(v)) : v];
  }));
  const nw = $("#lab-new");
  if (nw) nw.onclick = () => { EDIT = "new"; OPEN_CK = null; draw(); const f = body.querySelector("[data-f]"); if (f) f.focus(); };
  const save = $("#lab-save");
  if (save) save.onclick = () => act(() => EDIT !== "new" ? B.api(`/${t.plural}/${EDIT.id}`, "PUT", read()) : B.api(`/projects/${PID}/${t.plural}`, "POST", read()));
  const cancel = $("#lab-cancel");
  if (cancel) cancel.onclick = () => { EDIT = null; draw(); };
  body.querySelectorAll("[data-edit]").forEach((el) => el.onclick = (e) => {
    if (e.target.closest(".lab-ctl")) return;
    if (TAB === "contacts") { VIEW = +el.dataset.edit; EDIT = null; draw(); $("#modal-body").scrollTop = 0; return; }
    EDIT = ROWS.find((r) => r.id === +el.dataset.edit) || null; OPEN_CK = null; draw(); $("#modal-body").scrollTop = 0;
  });
  body.querySelectorAll("[data-openck]").forEach((b) => b.onclick = () => { OPEN_CK = OPEN_CK === +b.dataset.openck ? null : +b.dataset.openck; draw(); });
  body.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => {
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Remove for good?"; return; }
    VIEW = null;
    act(() => B.api(`/${t.plural}/${b.dataset.del}`, "DELETE"));
  });
  body.querySelectorAll("[data-done]").forEach((cb) => cb.onchange = () => act(async () => {
    const r = ROWS.find((x) => x.id === +cb.dataset.done);
    await B.api(`/rotas/${r.id}`, "PUT", { done: cb.checked });
    const step = { weekly: 7, fortnightly: 14, monthly: 30 }[r.repeat];
    if (cb.checked && step && r.due) {
      const next = new Date(Date.parse(r.due) + step * 86400000).toISOString().slice(0, 10);
      await B.api(`/projects/${PID}/rotas`, "POST", { task: r.task, who: r.who, due: next, repeat: r.repeat });
    }
  }));
  body.querySelectorAll("[data-logck]").forEach((b) => b.onclick = () => act(async () => {
    const id = +b.dataset.logck;
    const done = [...body.querySelectorAll(`[data-ck="${id}"]`)].filter((x) => x.checked).map((x) => +x.dataset.i);
    await B.api(`/projects/${PID}/check_logs`, "POST", { checklist_id: id, date: today(), done });
    OPEN_CK = null;
  }));
}
