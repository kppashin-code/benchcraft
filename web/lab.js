// Lab admin: the records every lab keeps, in one window opened from the bookmarks bar.
import * as B from "./lib/backend.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const today = () => new Date().toISOString().slice(0, 10);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const d = String(iso || "").slice(0, 10).split("-"); return d.length === 3 && MONTHS[+d[1] - 1] ? `${+d[2]} ${MONTHS[+d[1] - 1]}` : ""; };
const time = (iso) => String(iso || "").slice(11, 16);
const cap = (s) => { s = String(s ?? ""); return s ? s[0].toUpperCase() + s.slice(1) : ""; };
const join = (...xs) => xs.filter(Boolean).join(" · ");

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
    cells: (r) => ({ t: r.name, s: join(cap(r.type), r.room, r.signed_by && `Signed off by ${r.signed_by}`), state: cap(r.status || "to do"), warn: !r.status || r.status === "to do",
      end: r.expires ? `Renew by ${day(r.expires)}` : day(r.date) }) },
  bookings: { label: "Bookings", plural: "bookings", fields: [
    ["resource", "What", "text", "Stem-cell hood 2, meeting room, confocal"],
    ["start", "From", "datetime-local"], ["end", "To", "datetime-local"],
    ["buffer_min", "Then hold for (min)", "number", "UV cycle or cleaning after"],
    ["purpose", "For", "text"]],
    add: "Add booking",
    cells: (r) => ({ t: r.resource, s: join(r.purpose, Number(r.buffer_min) ? `then ${r.buffer_min} min held` : ""), state: `${time(r.start)} to ${time(r.end)}`, end: day(r.start) }) },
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
    cells: (r) => ({ t: r.what, s: r.approver, state: cap(r.status || "pending"), warn: !r.status || r.status === "pending", end: day(r.requested_on) }) },
  contacts: { label: "Contacts", plural: "contacts", fields: [
    ["role", "Role", "text", "lab manager, supervisor, safety officer"], ["name", "Name", "text"], ["email", "Email", "email"]],
    add: "Add contact",
    cells: (r) => ({ t: cap(r.role), s: join(r.name, r.email) }) },
  templates_mine: { label: "Templates", plural: "templates_mine", fields: [
    ["name", "Name", "text", "Matrigel coating, thaw and plate"], ["who", "When to use it", "text"],
    ["protocol", "Steps, one per line", "lines"], ["caution", "Caution shown with it", "text", "Pointer only, follow the lab's current SOP"]],
    add: "Add template",
    cells: (r) => ({ t: r.name, s: r.who, state: `${(r.protocol || []).length} steps`, warnText: r.caution }) },
};
const ORDER = ["trainings", "bookings", "rotas", "checklists", "approvals", "contacts", "labels", "templates_mine"];

let PID = null, EXP = null, TAB = "trainings", ROWS = [], EDIT = null, OPEN_CK = null;

export async function openLab(projectId, exp, tab) {
  PID = projectId; EXP = exp; TAB = tab || TAB; EDIT = null; OPEN_CK = null;
  const modal = document.getElementById("modal");
  modal.classList.add("wide");
  await load();
  draw();
  if (!modal.open) modal.showModal();
}

async function load() { ROWS = TAB === "labels" ? [] : await B.api(`/projects/${PID}/${TABS[TAB].plural}`); }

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

function row(r) {
  const c = TABS[TAB].cells(r);
  return `<div class="bn-row lab-r" data-edit="${r.id}">
    <button class="lab-open bn-name"><span>${esc(c.t)}</span>${c.s ? `<span class="lab-sub">${esc(c.s)}</span>` : ""}${c.warnText ? `<span class="bn-flag">${esc(c.warnText)}</span>` : ""}</button>
    <span class="lab-state${c.warn ? " warn" : ""}">${esc(c.state || "")}</span>
    <span class="bn-loc">${c.raw ? c.end : esc(c.end || "")}</span>
  </div>${OPEN_CK === r.id ? `<div class="lab-ck">${(r.items || []).map((it, i) => `<label class="row lab-check"><input type="checkbox" data-ck="${r.id}" data-i="${i}"> ${esc(it)}</label>`).join("")}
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
  $("#modal-body").innerHTML = `<div class="bn">
    <div class="bn-head"><h2>Lab</h2>${t && !EDIT ? `<button class="sm" id="lab-new">${t.add}</button>` : ""}</div>
    <div class="chips lab-tabs">${ORDER.map((k) => `<span class="chip fz-tab ${k === TAB ? "on" : ""}" data-lt="${k}">${k === "labels" ? "Labels" : TABS[k].label}</span>`).join("")}</div>
    ${TAB === "labels" ? labels() : `
      ${EDIT ? form(t) : ""}
      ${ROWS.length ? `<div class="bn-list">${ROWS.map(row).join("")}</div>` : EDIT ? "" : `<p class="small muted">Nothing here yet.</p>`}`}
    <div class="err" id="lab-err"></div></div>`;
  wire();
}

async function act(fn) {
  try { await fn(); await load(); EDIT = null; OPEN_CK = null; draw(); }
  catch (e) { $("#lab-err").textContent = e.message; }
}

function wire() {
  const body = $("#modal-body");
  body.querySelectorAll("[data-lt]").forEach((c) => c.onclick = async () => { TAB = c.dataset.lt; EDIT = null; OPEN_CK = null; await load(); draw(); });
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
    EDIT = ROWS.find((r) => r.id === +el.dataset.edit) || null; OPEN_CK = null; draw(); $("#modal-body").scrollTop = 0;
  });
  body.querySelectorAll("[data-openck]").forEach((b) => b.onclick = () => { OPEN_CK = OPEN_CK === +b.dataset.openck ? null : +b.dataset.openck; draw(); });
  body.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => {
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Remove for good?"; return; }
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
