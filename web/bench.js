// The bench: reagents on the shelf, what is in them and where they were used.
import * as B from "./lib/backend.js";

const $ = (s) => document.querySelector(s);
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
  $("#modal-body").innerHTML = `
    <h2>The bench</h2>

    ${restock.length ? `<div class="card" style="background:var(--amber-soft);border-color:var(--amber-line)">
      <h3 style="color:var(--amber)">Tell the lab manager</h3>
      ${restock.map(r => `<div class="small" style="margin-bottom:5px">
        <strong>${esc(r.name)}</strong>
        ${r.status === "out" ? "is out" : `is down to ${r.amount_left}${esc(r.unit)}`}
        ${r.percent_left != null ? `<span class="muted">(${r.percent_left}%)</span>` : ""}
        ${r.supplier ? `<span class="muted">, ${esc(r.supplier)} ${esc(r.catalogue)}</span>` : ""}
      </div>`).join("")}
      <button class="ghost sm" id="copy-restock" style="margin-top:8px">Copy as a list</button>
      <span class="tiny muted" id="copied" style="margin-left:8px"></span>
    </div>` : ""}

    <div class="shelf">
      ${REAGENTS.map(r => {
        const p = pctLeft(r);
        return `<div class="vial ${r.status}" data-reagent="${r.id}">
          ${r.status !== "ok" ? `<div class="flag">${r.status === "out" ? "out" : "low"}</div>` : ""}
          ${p != null ? `<div class="fill" style="height:${p}%"></div>` : ""}
          <div class="nm">${esc(r.name)}</div>
          <div class="sub">${esc(r.supplier || r.kind)}${r.lot ? `, lot ${esc(r.lot)}` : ""}</div>
          <div class="amt">${r.amount_left != null
            ? `${r.amount_left}${esc(r.unit)}${r.amount_total ? ` of ${r.amount_total}` : ""}`
            : `<span class="muted">no amount tracked</span>`}</div>
          ${r.location ? `<div class="loc">${esc(r.location)}</div>` : ""}
        </div>`;
      }).join("")}
      <div class="vial" id="add-reagent" style="border-style:dashed;justify-content:center;
        align-items:center;color:var(--ink-3)">+ Add something</div>
    </div>`;
  modal.showModal();

  const copy = $("#copy-restock");
  if (copy) copy.onclick = async () => {
    const text = restock.map(r =>
      `${r.name}${r.lot ? ` (lot ${r.lot})` : ""}: ${r.status === "out" ? "out" : `${r.amount_left}${r.unit} left`}`
      + `${r.supplier ? `, ${r.supplier} ${r.catalogue}` : ""}`).join("\n");
    try { await navigator.clipboard.writeText(text); $("#copied").textContent = "copied"; }
    catch { $("#copied").textContent = "copy did not work here"; }
  };
  $("#modal-body").querySelectorAll("[data-reagent]").forEach(el =>
    el.onclick = () => openReagent(+el.dataset.reagent));
  $("#add-reagent").onclick = () => reagentForm(null);
}

async function openReagent(id) {
  const r = await api(`/reagents/${id}`);
  const p = pctLeft(r);
  modal.classList.add("wide");
  $("#modal-body").innerHTML = `
    <button class="link" id="back-bench">back to the bench</button>
    <h2 style="margin-top:8px">${esc(r.name)}</h2>
    <div class="small muted">${esc(r.kind)}${r.status !== "ok"
      ? ` <span class="pill ${r.status === "out" ? "" : "on"}">${r.status}</span>` : ""}</div>

    <dl class="kv" style="margin-top:16px">
      ${r.supplier ? `<dt>Supplier</dt><dd>${esc(r.supplier)} ${esc(r.catalogue)}</dd>` : ""}
      ${r.lot ? `<dt>Lot</dt><dd>${esc(r.lot)}</dd>` : ""}
      ${r.concentration ? `<dt>Concentration</dt><dd>${esc(r.concentration)}</dd>` : ""}
      ${r.amount_left != null ? `<dt>Left</dt><dd>${r.amount_left}${esc(r.unit)}${
        r.amount_total ? ` of ${r.amount_total}${esc(r.unit)}` : ""}${
        p != null ? ` <span class="muted">(${p}%)</span>` : ""}</dd>` : ""}
      ${r.location ? `<dt>Where</dt><dd>${esc(r.location)}</dd>` : ""}
      ${r.opened_at ? `<dt>Opened</dt><dd>${esc(r.opened_at)}</dd>` : ""}
      ${r.expires_at ? `<dt>Expires</dt><dd>${esc(r.expires_at)}</dd>` : ""}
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
    <div class="rg-line rg-comp">
      <input id="comp-name" placeholder="component">
      <input id="comp-conc" placeholder="final conc.">
      <select id="comp-src">
        <option value="">made from</option>
        ${REAGENTS.filter(x => x.id !== r.id).map(x =>
          `<option value="${x.id}">${esc(x.name)}</option>`).join("")}
      </select>
      <button class="ghost" id="comp-add">Add</button>
    </div>

    ${r.used_in.length ? `<div class="small muted" style="margin-top:12px">
      Goes into: ${r.used_in.map(u => esc(u.name)).join(", ")}.</div>` : ""}

    <h3 style="margin-top:24px">Used in</h3>
    ${r.uses.length ? r.uses.map(u => `<div class="small" style="margin-bottom:5px">
      ${u.experiment_title ? `<strong>${esc(u.experiment_title)}</strong>` : "<em>no entry</em>"}
      ${u.amount ? `, ${u.amount}${esc(r.unit)}` : ""}
      ${u.note ? `, ${esc(u.note)}` : ""}
      <span class="muted tiny">${u.created_at.slice(0, 10)}</span>
      <button class="link" data-deluse="${u.id}">undo</button>
    </div>`).join("") : `<div class="small muted">Not logged against anything yet.</div>`}

    <div class="rg-line rg-use">
      <input id="use-amt" type="number" step="any" placeholder="amount">
      <input id="use-note" placeholder="what for">
      <button class="ghost" id="use-add">Log use${EXP ? " here" : ""}</button>
    </div>

    <div class="row" style="margin-top:22px">
      <button class="ghost sm" id="edit-reagent">Edit details</button>
      <button class="ghost sm" id="archive-reagent">Archive</button>
    </div>
    <div class="err" id="r-err"></div>`;

  $("#back-bench").onclick = openBench;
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
  $("#edit-reagent").onclick = () => reagentForm(r);
  $("#archive-reagent").onclick = async () => {
    await api(`/reagents/${id}`, "DELETE"); openBench();
  };
}

function reagentForm(r) {
  const v = (k, d = "") => esc(r && r[k] != null ? r[k] : d);
  $("#modal-body").innerHTML = `
    <button class="link" id="back-bench2">back to the bench</button>
    <h2 style="margin-top:8px">${r ? "Edit" : "Add"}</h2>
    <label>Name</label><input id="f-name" value="${v("name")}">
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
      if (r) await api(`/reagents/${r.id}`, "PUT", body);
      else await api(`/projects/${PROJECT.id}/reagents`, "POST", body);
      openBench();
    } catch (e) { $("#f-err").textContent = e.message; }
  };
}
