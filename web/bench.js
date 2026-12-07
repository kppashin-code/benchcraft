// The bench: reagents on the shelf, what is in them and where they were used.
import * as B from "./lib/backend.js";
import { reorderDraft, reagentNames } from "./lib/labrecords.js";
import { day } from "./lib/dates.js";
import { unit } from "./lib/units.js";

const $ = (s) => document.querySelector(s);
const cap = (s) => { s = String(s ?? ""); return s ? s[0].toUpperCase() + s.slice(1) : ""; };
// Ordering turned off under Settings, Lab features hides Reorder and the reorder list (see shell.js).
const ordering = () => (window.BenchShell?.feature ? window.BenchShell.feature("ordering") : true);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// setReagents hands the shelf back to ui.js; refresh reloads and redraws the open entry there.
let PROJECT = null, EXP = null, REAGENTS = [], setReagents = null, refresh = null;

export function showBench(ctx) {
  ({ PROJECT, EXP, setReagents, refresh } = ctx);
  return openBench();
}

async function api(path, method = "GET", body) {
  return B.api(path, method, body);
}

function pctLeft(r) {
  if (!r.amount_total || r.amount_left == null) return null;
  return Math.max(0, Math.min(100, Math.round(100 * r.amount_left / r.amount_total)));
}

async function openBench() {
  REAGENTS = await api(`/projects/${PROJECT.id}/reagents`);
  setReagents(REAGENTS);
  const restock = await api(`/projects/${PROJECT.id}/restock`);
  modal.classList.add("wide");
  const rank = { out: 0, low: 1 };
  const rows = [...REAGENTS].sort((x, y) => (rank[x.status] ?? 2) - (rank[y.status] ?? 2));
  const amount = (r) => r.amount_left == null ? ""
    : `${esc(r.amount_left)}${r.amount_total ? ` of ${esc(r.amount_total)}` : ""}${r.unit ? ` ${esc(unit(r.unit))}` : ""}`;
  $("#modal-body").innerHTML = `
    <div class="bn">
      <div class="bn-head"><h2 tabindex="-1" autofocus>Bench</h2>
        <div class="row">${restock.length && ordering() ? `<button class="ghost sm" id="copy-restock">Copy reorder list</button>` : ""}<button class="sm" id="add-reagent">Add</button></div>
      </div>
      ${rows.length ? `<div class="bn-list">${rows.map(r => {
        const p = pctLeft(r);
        return `<button class="bn-row ${r.status}" data-reagent="${r.id}">
          <span class="bn-name"><span>${esc(r.name)}</span>${r.status !== "ok" ? `<span class="bn-flag">${r.status === "out" ? "Out" : "Low"}</span>` : ""}</span>
          <span class="bn-amt">${p != null ? `<span class="bn-bar"><i style="width:${p}%"></i></span>` : ""}<span>${amount(r)}</span></span>
          <span class="bn-loc">${esc(r.location || "")}</span>
        </button>`;
      }).join("")}</div>` : `<p class="small muted">Nothing on the bench yet.</p>`}
    </div>`;
  modal.showModal();

  const copy = $("#copy-restock");
  if (copy) copy.onclick = async () => {
    const text = restock.map(r =>
      `${r.name}${r.lot ? ` (lot ${r.lot})` : ""}: ${r.status === "out" ? "out" : `${r.amount_left} ${unit(r.unit)}`.trim() + " left"}`
      + `${r.supplier ? `, ${r.supplier} ${r.catalogue}` : ""}`).join("\n");
    try { await navigator.clipboard.writeText(text); copy.textContent = "Copied"; }
    catch { copy.textContent = "Copy failed"; }
    setTimeout(() => { if (copy.isConnected) copy.textContent = "Copy reorder list"; }, 1600);
  };
  $("#modal-body").querySelectorAll("[data-reagent]").forEach(el =>
    el.onclick = () => openReagent(+el.dataset.reagent));
  $("#add-reagent").onclick = () => reagentForm(null, "add");
}

async function openReagent(id) {
  const r = await api(`/reagents/${id}`);
  const p = pctLeft(r);
  modal.classList.add("wide");
  $("#modal-body").innerHTML = `
    <button class="link" id="back-bench">Bench</button>
    <div class="rec-head"><h2>${esc(r.name)}</h2>${ordering() ? `<button class="sm" id="reorder-reagent">Reorder</button>` : ""}</div>
    <div class="rec-sub">${esc(cap(r.kind))}${r.status !== "ok"
      ? ` · <span class="rec-state ${r.status}">${r.status === "out" ? "Out" : "Low"}</span>` : ""}</div>

    <dl class="kv" style="margin-top:16px">
      ${r.supplier ? `<dt>Supplier</dt><dd>${esc(r.supplier)} <span class="rec-mono">${esc(r.catalogue)}</span></dd>` : ""}
      ${r.lot ? `<dt>Lot</dt><dd class="rec-mono">${esc(r.lot)}</dd>` : ""}
      ${r.concentration ? `<dt>Concentration</dt><dd class="rec-mono">${esc(r.concentration)}</dd>` : ""}
      ${r.amount_left != null ? `<dt>Left</dt><dd><span class="rec-mono">${r.amount_left}${
        r.amount_total ? ` of ${r.amount_total}` : ""}${r.unit ? ` ${esc(unit(r.unit))}` : ""}</span>${
        p != null ? ` <span class="muted">(${p}%)</span>` : ""}</dd>` : ""}
      ${r.location ? `<dt>Where</dt><dd>${esc(r.location)}</dd>` : ""}
      ${r.opened_at ? `<dt>Opened</dt><dd>${esc(day(r.opened_at))}</dd>` : ""}
      ${r.expires_at ? `<dt>Expires</dt><dd>${esc(day(r.expires_at))}</dd>` : ""}
    </dl>
    ${r.notes ? `<p class="small" style="margin-top:14px">${esc(r.notes)}</p>` : ""}

    ${r.components.length ? `<h3 style="margin-top:22px">What is in it</h3>
      <dl class="kv">${r.components.map(c => `
        <dt style="text-transform:none;font-weight:400;font-size:13px;color:var(--ink)">
          ${esc(c.name)}</dt>
        <dd>${esc(c.final_conc)}
          ${c.source_name ? `<span class="muted">from ${esc(c.source_name)}${
            c.source_lot ? `, lot ${esc(c.source_lot)}` : ""}</span>` : ""}
          <button class="link" data-delcomp="${c.id}">remove</button></dd>`).join("")}</dl>`
      : ""}
    <button class="quiet sm" id="comp-open" style="margin-top:8px">Add component</button>
    <div class="rg-line rg-comp" id="comp-form" hidden>
      <input id="comp-name" placeholder="Component" aria-label="Component">
      <input id="comp-conc" placeholder="Final concentration" aria-label="Final concentration">
      <select id="comp-src" aria-label="Made from">
        <option value="">Made from</option>
        ${REAGENTS.filter(x => x.id !== r.id).map(x =>
          `<option value="${x.id}">${esc(x.name)}</option>`).join("")}
      </select>
      <button class="ghost" id="comp-add">Add</button>
    </div>

    ${r.used_in.length ? `<div class="small muted" style="margin-top:12px">
      Goes into: ${r.used_in.map(u => esc(u.name)).join(", ")}.</div>` : ""}

    <h3 style="margin-top:24px">Used in</h3>
    ${r.uses.length ? r.uses.map(u => `<div class="small" style="margin-bottom:5px">${[
      u.experiment_title ? `<strong>${esc(u.experiment_title)}</strong>` : "<em>No entry</em>",
      u.amount ? `<span class="rec-mono">${esc(u.amount)}${r.unit ? ` ${esc(unit(r.unit))}` : ""}</span>` : "",
      u.note ? esc(u.note) : ""].filter(Boolean).join(", ")}
      <span class="muted tiny">${esc(day(u.created_at))}</span>
      <button class="link" data-deluse="${u.id}">Undo</button>
    </div>`).join("") : `<div class="small muted">Not logged against anything yet.</div>`}

    <button class="quiet sm" id="use-open" style="margin-top:8px">Log use</button>
    <div class="rg-line rg-use" id="use-form" hidden>
      <input id="use-amt" type="number" step="any" placeholder="Amount${r.unit ? ` (${esc(unit(r.unit))})` : ""}" aria-label="Amount">
      <input id="use-note" placeholder="What for" aria-label="What for">
      <button class="ghost" id="use-add">${EXP ? "Log here" : "Log"}</button>
    </div>

    <div class="row" style="margin-top:22px">
      <button class="ghost sm" id="edit-reagent">Edit details</button>
      <button class="ghost sm" id="archive-reagent">Archive</button>
    </div>
    <div class="err" id="r-err"></div>`;

  $("#back-bench").onclick = openBench;
  // Each form stays folded until its button is pressed; the button gives way to the form.
  const unfold = (btn, form, first) => { $(btn).onclick = () => { $(btn).hidden = true; $(form).hidden = false; $(first).focus(); }; };
  unfold("#comp-open", "#comp-form", "#comp-name");
  unfold("#use-open", "#use-form", "#use-amt");
  $("#comp-add").onclick = async () => {
    const name = $("#comp-name").value.trim();
    if (!name) return;
    await api(`/reagents/${id}/components`, "POST", {
      name, final_conc: $("#comp-conc").value.trim(),
      source_reagent_id: $("#comp-src").value ? +$("#comp-src").value : null,
    });
    openReagent(id);
  };
  $("#modal-body").querySelectorAll("[data-delcomp]").forEach(el => el.onclick = async () => {
    await api(`/components/${el.dataset.delcomp}`, "DELETE"); openReagent(id);
  });
  $("#use-add").onclick = async () => {
    const amt = $("#use-amt").value;
    await api(`/reagents/${id}/use`, "POST", {
      experiment_id: EXP ? EXP.id : null,
      amount: amt ? +amt : null, note: $("#use-note").value.trim(),
    });
    await refresh();
    openReagent(id);
  };
  $("#modal-body").querySelectorAll("[data-deluse]").forEach(el => el.onclick = async () => {
    await api(`/uses/${el.dataset.deluse}`, "DELETE");
    if (EXP) await refresh();
    openReagent(id);
  });
  $("#edit-reagent").onclick = () => reagentForm(r, "edit");
  if ($("#reorder-reagent")) $("#reorder-reagent").onclick = () => reagentForm(reorderDraft(r), "reorder");
  $("#archive-reagent").onclick = async () => {
    await api(`/reagents/${id}`, "DELETE"); openBench();
  };
}

// mode is add, edit or reorder; a reorder starts from reorderDraft and saves as a new lot.
async function reagentForm(r, mode) {
  const v = (k, d = "") => esc(r && r[k] != null ? r[k] : d);
  const names = mode === "edit" ? [] : reagentNames(await api(`/projects/${PROJECT.id}/reagents?include_archived=true`));
  $("#modal-body").innerHTML = `
    <button class="link" id="back-bench2">Bench</button>
    <h2 style="margin-top:8px">${{ add: "Add", edit: "Edit", reorder: "Reorder" }[mode]}</h2>
    <label>Name</label><input id="f-name" value="${v("name")}"${names.length ? ` list="f-names" autocomplete="off"` : ""}>
    ${names.length ? `<datalist id="f-names">${names.map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist>` : ""}
    <div class="ctx-row rg-2">
      <div><label>Supplier</label><input id="f-supplier" value="${v("supplier")}"></div>
      <div><label>Catalogue</label><input id="f-cat" value="${v("catalogue")}"></div>
    </div>
    <div class="ctx-row rg-2">
      <div><label>Lot</label><input id="f-lot" value="${v("lot")}"></div>
      <div><label>Concentration</label><input id="f-conc" value="${v("concentration")}"></div>
    </div>
    <div class="ctx-row rg-4">
      <div><label>Total</label><input id="f-total" type="number" step="any" value="${v("amount_total")}"></div>
      <div><label>Left</label><input id="f-left" type="number" step="any" value="${v("amount_left")}"></div>
      <div><label>Unit</label><input id="f-unit" value="${v("unit")}"></div>
      <div><label>Warn at</label><input id="f-low" type="number" step="any" value="${v("low_at")}"></div>
    </div>
    <label>Where you left it</label>
    <input id="f-loc" value="${v("location")}">
    <div class="ctx-row rg-2">
      <div><label>Opened</label><input id="f-opened" type="date" value="${v("opened_at")}"></div>
      <div><label>Expires</label><input id="f-exp" type="date" value="${v("expires_at")}"></div>
    </div>
    <label>Notes</label><textarea id="f-notes" rows="2">${v("notes")}</textarea>
    <div class="form-acts"><button id="f-save">Save</button></div>
    <div class="err" id="f-err"></div>`;
  $("#back-bench2").onclick = openBench;
  if (mode === "reorder") $("#f-lot").focus();
  $("#f-save").onclick = async () => {
    const num = (id) => $(id).value === "" ? null : +$(id).value;
    const body = {
      name: $("#f-name").value.trim(), kind: (r && r.kind) || "reagent",
      supplier: $("#f-supplier").value.trim(), catalogue: $("#f-cat").value.trim(),
      lot: $("#f-lot").value.trim(), concentration: $("#f-conc").value.trim(),
      unit: $("#f-unit").value.trim(), amount_total: num("#f-total"),
      amount_left: num("#f-left"), low_at: num("#f-low"),
      location: $("#f-loc").value.trim(), opened_at: $("#f-opened").value,
      expires_at: $("#f-exp").value, notes: $("#f-notes").value.trim(),
    };
    if (!body.name) { $("#f-err").textContent = "A name, at least."; return; }
    try {
      if (mode === "edit") await api(`/reagents/${r.id}`, "PUT", body);
      else await api(`/projects/${PROJECT.id}/reagents`, "POST", body);
      openBench();
    } catch (e) { $("#f-err").textContent = e.message; }
  };
}
