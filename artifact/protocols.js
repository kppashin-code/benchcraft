// The protocols library: every protocol in one place, with its versions, notes on each step,
// and where runs have drifted from what is written. Nothing here calls a model.
import * as B from "./lib/backend.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : ""; };
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const saved = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

const CSS = `
.pr-lede { font: 15.5px/1.6 var(--text); color: var(--ink-2); max-width: 620px; margin: 0 0 18px; }
.pr-empty { max-width: 680px; padding: 18px 0 8px; }
.pr-grid { display: grid; grid-template-columns: minmax(220px, 290px) minmax(0, 1fr); gap: 36px; align-items: start; }
.pr-lib { position: sticky; top: 0; max-height: calc(100vh - 150px); overflow-y: auto; padding: 2px 4px 12px 2px; }
.pr-search { font: 14px var(--ui); padding: 9px 12px; border-color: var(--rule-2); }
.pr-libacts { display: flex; gap: 6px; flex-wrap: wrap; margin: 10px 0 18px; }
.pr-group { margin-bottom: 16px; }
.pr-gh { display: flex; justify-content: space-between; gap: 8px; font: 600 10.5px var(--ui); letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); padding: 0 10px 6px; }
.pr-item { display: block; width: 100%; text-align: left; background: transparent; color: var(--ink); border: 1px solid transparent; border-radius: 10px; padding: 9px 10px; margin: 0; font: 15.5px/1.35 var(--text); }
.pr-item:hover { background: var(--hover); border-color: var(--rule); opacity: 1; }
.pr-item.on { background: var(--sunk); border-color: var(--rule-2); }
.pr-in { display: block; font-weight: 600; overflow-wrap: anywhere; }
.pr-im { display: block; font: 11.5px/1.4 var(--ui); color: var(--ink-3); margin-top: 3px; }
.pr-im.drift, .pr-drift { color: var(--amber); }
.pr-arch { padding: 0 10px; }
.pr-starters { margin-top: 18px; border-top: 1px solid var(--rule); padding-top: 12px; }
.pr-starters summary { font: 600 10.5px var(--ui); letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); cursor: pointer; padding: 0 10px 6px; }
.pr-starter { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px; }
.pr-starter + .pr-starter { border-top: 1px solid var(--rule); }
.pr-sn { font: 600 15px/1.35 var(--text); overflow-wrap: anywhere; }
.pr-main { min-width: 0; max-width: 860px; }
.pr-back { display: none; margin-bottom: 14px; }
.pr-cat { font: 600 10.5px var(--ui); letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); margin-bottom: 6px; }
.pr-name { font: 650 26px/1.2 var(--serif); margin: 0 0 8px; letter-spacing: -.022em; overflow-wrap: anywhere; }
.pr-sum { font: 15.5px/1.6 var(--text); color: var(--ink-2); margin: 0 0 10px; max-width: 640px; overflow-wrap: anywhere; }
.pr-meta { font: 12.5px/1.6 var(--ui); color: var(--ink-3); }
.pr-meta .pr-drift { margin-left: 8px; }
.pr-views { margin: 22px 0 0; }
.pr-acts { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 18px 0 4px; }
.pr-panel { border: 1px solid var(--rule-2); border-radius: var(--r); padding: 16px 18px; margin-top: 12px; background: var(--paper); max-width: 640px; }
.pr-panel label { margin-top: 0; }
.pr-sec { margin-top: 30px; }
.pr-sec > h3 { margin-bottom: 12px; }
.pr-mats { margin: 0; padding-left: 20px; font: 14.5px/1.65 var(--text); columns: 2 220px; column-gap: 32px; }
.pr-mats li { break-inside: avoid; overflow-wrap: anywhere; }
.pr-safety { font: 14.5px/1.6 var(--text); white-space: pre-wrap; overflow-wrap: anywhere; border-left: 3px solid var(--rust); background: var(--rust-soft); padding: 12px 16px; border-radius: 0 var(--r-sm) var(--r-sm) 0; max-width: 720px; }
.pr-safety.none { border-left-color: var(--rule-2); background: var(--paper); color: var(--ink-3); font-size: 14.5px; white-space: normal; }
.pr-steps { list-style: none; margin: 0; padding: 0; }
.pr-step { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto; gap: 0 10px; padding: 14px 0; border-top: 1px solid var(--rule); }
.pr-step:first-child { border-top: 0; padding-top: 4px; }
.pr-num { font: 600 13px/28px var(--ui); color: var(--ink-3); text-align: right; font-variant-numeric: tabular-nums; user-select: none; }
.pr-txt { font: 15px/1.6 var(--text); white-space: pre-wrap; overflow-wrap: anywhere; }
.pr-anno, .pr-dev { font: 14.5px/1.5 var(--text); padding: 7px 12px; margin-top: 8px; border-radius: 0 7px 7px 0; overflow-wrap: anywhere; }
.pr-anno { border-left: 2px solid var(--teal); background: var(--paper); }
.pr-dev { border-left: 2px solid var(--amber-line); background: var(--amber-soft); }
.pr-devn { font: 600 12px var(--ui); color: var(--amber); margin-right: 4px; }
.pr-d8 { font: 11.5px var(--ui); color: var(--ink-3); margin-right: 8px; user-select: none; }
.pr-was { font: 12px var(--ui); color: var(--ink-3); margin-top: 2px; }
.pr-which, .pr-earlier { margin-top: 4px; font: 12.5px/1.6 var(--ui); color: var(--ink-2); }
.pr-which summary, .pr-earlier summary { cursor: pointer; color: var(--ink-3); width: fit-content; }
.pr-which .link, .pr-dev .link { font-size: 12.5px; }
.pr-devacts { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; }
.pr-links { padding-top: 6px; user-select: none; opacity: 0; transition: opacity .12s; white-space: nowrap; }
.pr-step:hover .pr-links, .pr-step:focus-within .pr-links { opacity: 1; }
.pr-noteform { margin-top: 8px; display: grid; gap: 6px; max-width: 640px; }
.pr-x { margin-left: 8px; }
button.link.pr-runlink { font: 600 15.5px/1.4 var(--text); color: var(--ink); text-decoration: none; text-align: left; }
button.link.pr-runlink:hover { text-decoration: underline; opacity: 1; }
.pr-devcount { font: 12px var(--ui); color: var(--amber); white-space: nowrap; }
.pr-foot { margin-top: 40px; padding-top: 14px; border-top: 1px solid var(--rule); display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: baseline; }
.pr-form { max-width: 760px; }
.pr-two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; }
.pr-form textarea.pr-stepsin { font: 14.5px/1.75 var(--text); }
.pr-fold { border-left: 3px solid var(--amber); background: var(--amber-soft); border-radius: 0 var(--r-sm) var(--r-sm) 0; padding: 12px 16px; margin-top: 18px; font: 15px/1.5 var(--text); overflow-wrap: anywhere; }
.pr-fold ul { margin: 6px 0; padding-left: 18px; }
.pr-vers { display: grid; }
.pr-ver { display: grid; grid-template-columns: 92px 112px minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 9px 0; border-top: 1px solid var(--rule); }
.pr-ver:first-child { border-top: 0; }
.pr-vn { font: 600 13px var(--ui); }
.pr-vd { font: 12.5px var(--mono); color: var(--ink-3); }
.pr-vnote { font: 15px/1.5 var(--text); overflow-wrap: anywhere; }
.pr-cmp { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font: 13px var(--ui); color: var(--ink-2); margin-bottom: 14px; }
.pr-cmp select { width: auto; padding: 6px 10px; font: 13px var(--ui); min-height: 0; }
.pr-count { font: 12.5px var(--ui); color: var(--ink-2); margin-bottom: 10px; }
.pr-sub { font: 600 10.5px var(--ui); letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); margin: 20px 0 8px; }
.pr-diff { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; }
.pr-dr { display: grid; grid-template-columns: 18px 30px minmax(0, 1fr); gap: 0 6px; padding: 6px 10px; border-radius: 7px; font: 14.5px/1.55 var(--text); }
.pr-dr.same { color: var(--ink-2); }
.pr-dr.added { background: var(--sage); }
.pr-dr.removed { background: var(--rust-soft); }
.pr-dr.removed .pr-dt { text-decoration: line-through; text-decoration-color: var(--rust); }
.pr-dr.changed { background: var(--amber-soft); }
.pr-ds { font: 600 13px/1.9 var(--ui); user-select: none; }
.pr-dr.added .pr-ds { color: var(--eucalyptus); }
.pr-dr.removed .pr-ds { color: var(--rust); }
.pr-dr.changed .pr-ds { color: var(--amber); }
.pr-dn { font: 12px/2.05 var(--ui); color: var(--ink-3); text-align: right; user-select: none; font-variant-numeric: tabular-nums; }
.pr-dt { overflow-wrap: anywhere; white-space: pre-wrap; }
.pr-dt del { color: var(--rust); background: var(--rust-soft); border-radius: 3px; padding: 0 2px; }
.pr-dt ins { color: var(--eucalyptus); text-decoration: none; background: var(--sage); border-radius: 3px; padding: 0 2px; font-weight: 600; }
.pr-pre { font: 13.5px/1.6 var(--mono); background: var(--paper); border-color: var(--rule); min-height: 280px; margin-top: 14px; }
.pr-msg { min-height: 1.4em; margin-top: 8px; color: var(--ink-2); overflow-wrap: anywhere; }
.pr-msg a { color: var(--teal); }
.pr-file { margin: 0; }
.pr-toast { position: sticky; bottom: 14px; z-index: 5; margin: 24px auto 0; width: fit-content; max-width: 100%; padding: 9px 16px; border-radius: 999px; font: 500 13px/1.4 var(--ui); background: var(--raised); border: 1px solid var(--rule-2); color: var(--ink); overflow-wrap: anywhere; }
.pr-toast.bad { border-color: var(--rust); color: var(--rust); background: var(--rust-soft); }
.pr-toast:empty { display: none; }
.pr-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.pr-pick { padding: 32px 0; max-width: 520px; }
@media (max-width: 760px) {
  .pr-grid { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .pr-lib { position: static; max-height: none; overflow: visible; padding: 0; }
  .pr-grid.open .pr-lib { display: none; }
  .pr-grid:not(.open) .pr-main { display: none; }
  .pr-back { display: inline-block; }
  .pr-name { font-size: 22px; }
  .pr-two { grid-template-columns: minmax(0, 1fr); }
  .pr-step { grid-template-columns: 24px minmax(0, 1fr); gap: 0 8px; }
  .pr-links { grid-column: 2; padding-top: 4px; }
  .pr-ver { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .pr-mats { columns: 1; }
  .pr-dr { grid-template-columns: 14px 22px minmax(0, 1fr); padding: 6px 8px; }
}
@media (pointer: coarse) { .pr-links { opacity: 1; } }
`;

function injectCss() {
  if (document.head.querySelector('style[data-mod="protocols"]')) return;
  const s = document.createElement("style");
  s.dataset.mod = "protocols";
  s.textContent = CSS;
  document.head.appendChild(s);
}

const blankDraft = () => ({ name: "", category: "", summary: "", materials: "", safety: "", steps: "", note: "" });
const draftOf = (p) => ({ name: p.name, category: p.category, summary: p.summary, materials: p.materials.join("\n"), safety: p.safety, steps: p.steps.join("\n"), note: "" });

export async function showProtocols(root, pid, { openEntry, ai } = {}) {
  injectCss();
  root.innerHTML = `<div class="td-wrap pr-wrap"><h1 class="td-h">Protocols</h1><p class="small muted">Opening the library.</p></div>`;
  const wrap = root.firstElementChild;
  const KEY = `bc.protocols.open.${pid}`;
  const S = {
    list: [], starters: [], cur: null, mode: "read", query: "", showArchived: false,
    draft: null, fold: null, noteAt: null, runOpen: false, confirmDelete: false,
    cmp: null, diff: null, share: null, msg: "", importText: "", url: null,
    err: "", ok: "", busy: false, focus: null,
  };
  const $ = (sel) => wrap.querySelector(sel);
  const narrow = () => { try { return window.matchMedia("(max-width: 760px)").matches; } catch { return false; } };

  // ---------- loading ----------

  async function loadList() {
    const [list, starters] = await Promise.all([
      B.api(`/projects/${pid}/protocols?include_archived=true`),
      B.api(`/projects/${pid}/protocols/starters`).catch(() => []),
    ]);
    S.list = list || [];
    S.starters = starters || [];
  }
  function reset(mode = "read") {
    Object.assign(S, { mode, draft: null, fold: null, noteAt: null, runOpen: false, confirmDelete: false, cmp: null, diff: null, share: null, msg: "" });
  }
  async function open(id) {
    reset();
    S.cur = id ? await B.api(`/protocols/${id}`) : null;
    saved.set(KEY, S.cur ? String(S.cur.id) : null);
  }
  const setCur = (view) => { S.cur = view; saved.set(KEY, String(view.id)); S.diff = null; S.cmp = null; S.share = null; };
  async function loadDiff(from, to) {
    S.cmp = { from: Number(from), to: Number(to) };
    S.diff = await B.api(`/protocols/${S.cur.id}/diff?from=${S.cmp.from}&to=${S.cmp.to}`);
  }

  // ---------- the library on the left ----------

  function matches(p, words) {
    if (!words.length) return true;
    const hay = norm([p.name, p.summary, p.category, ...p.steps, ...p.materials].join(" "));
    return words.every((w) => hay.includes(w));
  }
  function listHtml() {
    const words = norm(S.query).split(" ").filter(Boolean);
    const shown = S.list.filter((p) => (S.showArchived || !p.archived) && matches(p, words));
    const groups = new Map();
    for (const p of shown) {
      const g = p.category || "Other";
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(p);
    }
    const names = [...groups.keys()].sort((a, b) => (a === "Other") - (b === "Other") || a.localeCompare(b));
    const archived = S.list.filter((p) => p.archived).length;
    return `${names.map((g) => `<div class="pr-group">
        <div class="pr-gh"><span>${esc(g)}</span><span>${groups.get(g).length}</span></div>
        ${groups.get(g).map((p) => `<button class="pr-item ${S.cur && S.cur.id === p.id ? "on" : ""}" data-act="open" data-id="${p.id}" ${S.cur && S.cur.id === p.id ? 'aria-current="true"' : ""}>
          <span class="pr-in">${esc(p.name)}</span>
          <span class="pr-im">version ${p.version}${p.run_count ? ` &middot; ${plural(p.run_count, "run")}` : ""}${p.archived ? " &middot; archived" : ""}</span>
          ${p.drift_steps ? `<span class="pr-im drift">runs differ on ${plural(p.drift_steps, "step")}</span>` : ""}
        </button>`).join("")}
      </div>`).join("")}
      ${!shown.length && S.query ? `<p class="small muted" style="padding:0 10px">Nothing matches &ldquo;${esc(S.query)}&rdquo;.</p>` : ""}
      ${!shown.length && !S.query && S.list.length ? `<p class="small muted" style="padding:0 10px">Every protocol here is archived.</p>` : ""}
      ${archived ? `<div class="pr-arch"><button class="link" data-act="toggle-archived">${S.showArchived ? "Hide archived" : `Show archived (${archived})`}</button></div>` : ""}
      ${S.starters.length ? `<details class="pr-starters"><summary>Starters (${S.starters.length})</summary>${startersHtml()}</details>` : ""}`;
  }
  const startersHtml = () => S.starters.map((s) => `<div class="pr-starter">
      <div><div class="pr-sn">${esc(s.name)}</div><div class="tiny muted">${s.who ? `${esc(s.who)} ` : ""}${plural(s.step_count, "step")}</div></div>
      ${s.in_library ? `<span class="tiny muted">in the library</span>` : `<button class="ghost sm" data-act="starter" data-key="${esc(s.key)}">${s.from_runs ? "Bring in" : "Copy in"}</button>`}
    </div>`).join("");

  function libHtml() {
    return `<input type="search" class="pr-search" data-in="query" placeholder="Search names, steps, materials" aria-label="Search protocols" value="${esc(S.query)}">
      <div class="pr-libacts"><button class="sm" data-act="new">New protocol</button><button class="ghost sm" data-act="import">Import</button></div>
      <div class="pr-list">${listHtml()}</div>`;
  }

  // ---------- the open protocol ----------

  const back = () => `<button class="ghost sm pr-back" data-act="back">All protocols</button>`;

  function headHtml(p) {
    const drifting = p.step_info.filter((s) => s.drift.items.length).length;
    return `<div class="pr-head">
      ${p.category ? `<div class="pr-cat">${esc(p.category)}</div>` : ""}
      <h2 class="pr-name">${esc(p.name)}</h2>
      ${p.summary ? `<p class="pr-sum">${esc(p.summary)}</p>` : ""}
      <div class="pr-meta">Version ${p.version}, ${day(p.version_at)}${p.versions.length > 1 && p.version_note ? `: ${esc(p.version_note)}` : ""}${p.archived ? " &middot; archived" : ""}
        ${drifting ? `<span class="pr-drift">Runs differ from it on ${plural(drifting, "step")}</span>` : ""}</div>
    </div>
    <div class="td-views pr-views">
      ${[["read", "Protocol"], ["history", `History (${p.versions.length})`], ["share", "Share"]].map(([m, l]) =>
        `<button class="td-view ${S.mode === m ? "on" : ""}" ${S.mode === m ? 'aria-current="true"' : ""} data-act="mode" data-mode="${m}">${l}</button>`).join("")}
    </div>`;
  }

  function driftHtml(d, i, p) {
    const out = d.items.map((it, k) => `<div class="pr-dev">
        <span class="pr-devn">${d.of <= 1 && it.count === 1 ? "In the one run" : `In ${it.count} of ${Math.max(d.of, it.count)} runs`}:</span>${esc(it.body)}
        <div class="pr-devacts">
          <details class="pr-which"><summary>which ${it.count === 1 ? "run" : "runs"}</summary>
            ${it.runs.map((r) => `<div><button class="link" data-act="entry" data-id="${r.id}">${esc(r.title)}</button> <span class="tiny muted">${day(r.date)}</span></div>`).join("")}
          </details>
          ${k === 0 && !p.archived ? `<button class="link" data-act="fold" data-i="${i}">fold into the protocol</button>` : ""}
        </div>
      </div>`).join("");
    const n = d.earlier.reduce((s, it) => s + it.count, 0);
    const earlier = d.earlier.length ? `<details class="pr-earlier"><summary>${plural(n, "note")} from runs before this step last changed</summary>
        ${d.earlier.map((it) => `<div>${esc(it.body)} <span class="tiny muted">(${it.runs.map((r) => esc(r.title)).join(", ")})</span></div>`).join("")}
      </details>` : "";
    return out + earlier;
  }

  function stepHtml(text, i, p) {
    const inf = p.step_info[i];
    return `<li class="pr-step" id="pr-step-${i}">
      <span class="pr-num" aria-hidden="true">${i + 1}</span>
      <div>
        <div class="pr-txt">${esc(text)}</div>
        ${inf.notes.map((n) => `<div class="pr-anno"><span class="pr-d8">${day(n.created_at)}</span>${esc(n.body)}<button class="link pr-x" data-act="note-del" data-id="${n.id}">remove</button>
          ${n.was ? `<div class="pr-was">Written when the step read: ${esc(n.was)}</div>` : ""}</div>`).join("")}
        ${driftHtml(inf.drift, i, p)}
        ${S.noteAt === i ? `<div class="pr-noteform">
            <textarea rows="2" id="pr-note-in" data-enter="note-save" aria-label="Note on step ${i + 1}" placeholder="What to remember at this step"></textarea>
            <div class="row"><button class="ghost sm" data-act="note-save">Save note</button><button class="link" data-act="note-cancel">cancel</button></div>
          </div>` : ""}
      </div>
      ${S.noteAt === i ? "" : `<div class="pr-links"><button class="link" data-act="note-open" data-i="${i}">add a note</button></div>`}
    </li>`;
  }

  function readHtml(p) {
    const today = day(new Date().toISOString());
    return `<div class="pr-acts">
        ${p.archived ? `<button data-act="archive" data-on="0">Restore to the library</button>`
          : `<button data-act="run-open" ${p.steps.length ? "" : "disabled title=\"Write the steps first\""}>Start a run</button>`}
        <button class="ghost" data-act="edit">Edit</button>
      </div>
      ${S.runOpen ? `<div class="pr-panel">
          <label for="pr-run-title">Title of the entry</label>
          <input id="pr-run-title" data-enter="run-start" value="${esc(`${p.name}, ${today}`)}">
          <p class="tiny muted">Makes a notebook entry from version ${p.version}, with each step as a line you can annotate, and files it in the folder ${esc(p.name)}${ai ? " so the second opinion reads it alongside earlier runs" : " with earlier runs"}.</p>
          <div class="row"><button data-act="run-start">Start the run</button><button class="link" data-act="run-cancel">cancel</button></div>
        </div>` : ""}

      <section class="pr-sec"><h3>Materials</h3>
        ${p.materials.length ? `<ul class="pr-mats">${p.materials.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : `<p class="small muted">None listed yet.</p>`}
      </section>

      <section class="pr-sec"><h3>Safety and hazards</h3>
        ${p.safety ? `<div class="pr-safety">${esc(p.safety)}</div>`
          : `<div class="pr-safety none">No hazards written down yet. Add the risks, the PPE and where the risk assessment is kept, so they are read before the run.</div>`}
      </section>

      <section class="pr-sec"><h3>Steps</h3>
        ${p.steps.length ? `<ol class="pr-steps">${p.steps.map((s, i) => stepHtml(s, i, p)).join("")}</ol>`
          : `<p class="small muted">No steps yet. Edit the protocol to write them, one per line.</p>`}
      </section>

      ${p.loose_notes.length ? `<section class="pr-sec"><h3>Notes on steps since removed</h3>
        ${p.loose_notes.map((n) => `<div class="pr-anno"><span class="pr-d8">${day(n.created_at)}, version ${n.version}</span>${esc(n.body)}<button class="link pr-x" data-act="note-del" data-id="${n.id}">remove</button>
          <div class="pr-was">On: ${esc(n.step_text)}</div></div>`).join("")}
      </section>` : ""}

      ${p.loose_drift.length ? `<section class="pr-sec"><h3>From runs, on steps no longer here</h3>
        ${p.loose_drift.map((d) => `<div class="pr-dev">${esc(d.body)}
          <div class="pr-was">On: ${esc(d.step_text)} &middot; <button class="link" data-act="entry" data-id="${d.run.id}">${esc(d.run.title)}</button></div></div>`).join("")}
      </section>` : ""}

      <section class="pr-sec"><h3>Used in</h3>
        ${p.runs.length ? `<div class="lab-rows">${p.runs.map((r) => `<div class="lab-row">
            <div><button class="link pr-runlink" data-act="entry" data-id="${r.id}">${esc(r.title)}</button>
              <div class="tiny muted">${day(r.created_at)} &middot; version ${r.version}${r.older ? ", an earlier one" : ""}</div></div>
            ${r.deviations ? `<span class="pr-devcount">${plural(r.deviations, "note")} on steps</span>` : ""}
          </div>`).join("")}</div>`
          : `<p class="small muted">No runs yet. A run started here is filed with the others, so you can compare them.</p>`}
      </section>

      <div class="pr-foot">
        ${p.archived
          ? (p.runs.length ? `<span class="tiny muted">It keeps its runs, so it stays here, archived.</span>`
            : S.confirmDelete ? `<span class="small">Delete ${esc(p.name)} and its notes for good? This cannot be undone.</span>
                <button class="ghost sm" data-act="delete">Delete</button><button class="link" data-act="delete-keep">keep it</button>`
            : `<button class="link" data-act="delete-ask">delete for good</button>`)
          : `<button class="link" data-act="archive" data-on="1">archive</button><span class="tiny muted">Archived protocols leave the list but keep their runs and history.</span>`}
      </div>`;
  }

  function editHtml(isNew) {
    const d = S.draft || (S.draft = blankDraft());
    const p = S.cur;
    const cats = [...new Set(S.list.map((x) => x.category).filter(Boolean))].sort();
    const rows = Math.min(30, Math.max(6, d.steps.split("\n").length + 2));
    return `${back()}
      <div class="pr-head"><div class="pr-cat">${isNew ? "New protocol" : `Editing version ${p.version}`}</div>
        <h2 class="pr-name">${isNew ? "Write a protocol" : esc(p.name)}</h2></div>
      <div class="pr-form">
        <label for="pr-f-name">Name</label>
        <input id="pr-f-name" data-draft="name" value="${esc(d.name)}">
        <div class="pr-two">
          <div><label for="pr-f-cat">Category <span class="hint">Groups it in the library, like Imaging or Cell culture.</span></label>
            <input id="pr-f-cat" data-draft="category" list="pr-cats" value="${esc(d.category)}"></div>
          <div><label for="pr-f-sum">Summary <span class="hint">One line on what it is for.</span></label>
            <input id="pr-f-sum" data-draft="summary" value="${esc(d.summary)}"></div>
        </div>
        <datalist id="pr-cats">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
        <label for="pr-f-mat">Materials <span class="hint">One per line: reagents, kits, equipment.</span></label>
        <textarea id="pr-f-mat" data-draft="materials" rows="4">${esc(d.materials)}</textarea>
        <label for="pr-f-safe">Safety and hazards <span class="hint">Hazards, PPE, waste, and where the risk assessment is kept.</span></label>
        <textarea id="pr-f-safe" data-draft="safety" rows="3">${esc(d.safety)}</textarea>
        ${S.fold ? `<div class="pr-fold"><div class="pr-cat">Folding into step ${S.fold.i + 1}</div>
            What the runs did:<ul>${S.fold.items.map((it) => `<li>${esc(it.body)} <span class="tiny muted">(${plural(it.count, "run")})</span></li>`).join("")}</ul>
            <div class="tiny">Step ${S.fold.i + 1} is selected below. Rewrite it to match, then save.</div></div>` : ""}
        <label for="pr-f-steps">Steps <span class="hint">One step per line. Numbers at the start of a line are dropped.</span></label>
        <textarea id="pr-f-steps" class="pr-stepsin" data-draft="steps" rows="${rows}">${esc(d.steps)}</textarea>
        ${isNew ? "" : `<label for="pr-f-note">What changed <span class="hint">One line, kept in the history. Needed when the steps, materials or safety change, which saves version ${p.version + 1}.</span></label>
          <input id="pr-f-note" data-draft="note" data-enter="save" value="${esc(d.note)}" placeholder="incubation down to 5 min, as done in practice">`}
        <div class="pr-acts"><button data-act="save">${isNew ? "Add to the library" : "Save"}</button><button class="ghost" data-act="cancel-edit">Cancel</button></div>
      </div>`;
  }

  function diffHtml(d) {
    const sign = { same: "", added: "+", removed: "−", changed: "~" };
    const row = (r) => {
      const n = r.b != null ? r.b + 1 : r.a + 1;
      const text = r.type === "changed" ? r.words.map(([t, w]) => (t === "same" ? esc(w) : t === "added" ? `<ins>${esc(w)}</ins>` : `<del>${esc(w)}</del>`)).join("")
        : esc(r.type === "removed" ? r.old : r.new);
      return `<li class="pr-dr ${r.type}"><span class="pr-ds" aria-hidden="true">${sign[r.type]}</span><span class="pr-dn">${n}</span>
        <span class="pr-dt">${r.type === "same" ? "" : `<span class="pr-sr">${r.type}: </span>`}${text}</span></li>`;
    };
    const c = d.counts;
    const said = [c.changed && `${c.changed} changed`, c.added && `${c.added} added`, c.removed && `${c.removed} removed`].filter(Boolean);
    const matsMoved = d.materials.some((r) => r.type !== "same");
    return `${d.from.version === d.to.version ? `<p class="small muted">That is the same version twice. Pick two different ones.</p>` : ""}
      ${d.name.changed ? `<p class="small">Renamed from ${esc(d.name.old)} to ${esc(d.name.new)}.</p>` : ""}
      <div class="pr-sub">Steps</div>
      <div class="pr-count">${said.length ? `${said.join(", ")}.`.replace(/^./, (x) => x.toUpperCase()) : "The steps are the same."}</div>
      <ol class="pr-diff">${d.steps.map(row).join("")}</ol>
      ${matsMoved ? `<div class="pr-sub">Materials</div><ul class="pr-diff">${d.materials.map(row).join("")}</ul>` : ""}
      ${d.safety.changed ? `<div class="pr-sub">Safety and hazards</div><ul class="pr-diff">
          ${d.safety.old ? `<li class="pr-dr removed"><span class="pr-ds" aria-hidden="true">−</span><span></span><span class="pr-dt"><span class="pr-sr">before: </span>${esc(d.safety.old)}</span></li>` : ""}
          ${d.safety.new ? `<li class="pr-dr added"><span class="pr-ds" aria-hidden="true">+</span><span></span><span class="pr-dt"><span class="pr-sr">after: </span>${esc(d.safety.new)}</span></li>` : ""}
        </ul>` : ""}`;
  }

  function historyHtml(p) {
    const vs = [...p.versions].reverse();
    const opts = (sel) => p.versions.map((v) => `<option value="${v.version}" ${v.version === sel ? "selected" : ""}>version ${v.version}</option>`).join("");
    return `<section class="pr-sec"><h3>Versions</h3>
        <div class="pr-vers">${vs.map((v) => `<div class="pr-ver">
          <span class="pr-vn">Version ${v.version}</span><span class="pr-vd">${day(v.at)}</span><span class="pr-vnote">${esc(v.note)}</span>
          ${v.version === p.version ? `<span class="tiny muted">current</span>` : `<button class="link" data-act="cmp" data-from="${v.version}" data-to="${p.version}">compare with current</button>`}
        </div>`).join("")}</div>
      </section>
      ${p.versions.length < 2 ? `<p class="small muted">Only one version so far. Each saved change to the steps, materials or safety adds one here, with a line on what changed.</p>`
        : `<section class="pr-sec"><h3>Compare</h3>
          <div class="pr-cmp">Version <select data-cmp="from" aria-label="Older version">${opts(S.cmp ? S.cmp.from : null)}</select>
            with <select data-cmp="to" aria-label="Newer version">${opts(S.cmp ? S.cmp.to : null)}</select></div>
          ${S.diff ? diffHtml(S.diff) : `<p class="small muted">Comparing.</p>`}
        </section>`}`;
  }

  function shareHtml() {
    return `<section class="pr-sec">
      <p class="small muted" style="max-width:620px">Send this protocol to someone in the lab. Either form can be imported into their own library; the JSON brings its version history too.</p>
      <div class="pr-acts"><button data-act="copy">Copy as text</button><button class="ghost" data-act="export">Export JSON</button></div>
      <div class="small pr-msg" role="status">${S.msg}</div>
      <textarea class="pr-pre" id="pr-share-text" readonly rows="14" aria-label="The protocol as text">${esc(S.share ? S.share.markdown : "")}</textarea>
    </section>`;
  }

  function importHtml() {
    return `${back()}
      <div class="pr-head"><div class="pr-cat">Import</div><h2 class="pr-name">Bring in a protocol</h2>
        <p class="pr-sum">Paste what a colleague sent you, either the JSON from Export or the text from Copy as text, or choose the file.</p></div>
      <textarea id="pr-imp" rows="12" aria-label="Protocol to import" placeholder="Paste here">${esc(S.importText)}</textarea>
      <div class="pr-acts">
        <button data-act="import-go">Import</button>
        <label class="ics-btn pr-file">Choose a file<input type="file" id="pr-imp-file" accept=".json,.md,.txt,application/json,text/plain,text/markdown" hidden></label>
        <button class="ghost" data-act="cancel-edit">Cancel</button>
      </div>`;
  }

  function mainHtml() {
    if (S.mode === "new") return editHtml(true);
    if (S.mode === "import") return importHtml();
    const p = S.cur;
    if (!p) return `<div class="pr-pick"><p class="pr-lede">Pick a protocol from the library, or write a new one.</p></div>`;
    if (S.mode === "edit") return editHtml(false);
    return `${back()}${headHtml(p)}${S.mode === "history" ? historyHtml(p) : S.mode === "share" ? shareHtml() : readHtml(p)}`;
  }

  function emptyHtml() {
    return `<div class="pr-empty">
      <p class="pr-lede">Write each protocol down once, here, and it keeps its versions, your notes on every step, and where your runs have drifted from it.</p>
      <div class="pr-acts"><button data-act="new">Write a protocol</button><button class="ghost" data-act="import">Import one</button></div>
      ${S.starters.length ? `<section class="pr-sec"><h3>Starters</h3>
        <p class="tiny muted">Protocols already written into your entries or templates. Bring one in and it keeps the runs it came from.</p>${startersHtml()}</section>` : ""}
    </div>`;
  }

  // ---------- drawing ----------

  function draw() {
    const opened = !!S.cur || S.mode === "new" || S.mode === "import";
    wrap.innerHTML = `<h1 class="td-h">Protocols</h1>
      ${!S.list.length && !opened ? emptyHtml() : `<div class="pr-grid ${opened ? "open" : ""}">
        <aside class="pr-lib" aria-label="Protocol library">${libHtml()}</aside>
        <section class="pr-main" aria-live="off">${mainHtml()}</section>
      </div>`}
      <div class="pr-toast ${S.err ? "bad" : ""}" role="status" aria-live="polite">${esc(S.err || S.ok)}</div>`;
    const f = S.focus;
    S.focus = null;
    if (f) {
      const el = $(f.sel);
      if (el) {
        el.focus({ preventScroll: true });
        if (f.range) el.setSelectionRange(f.range[0], f.range[1]);
        if (f.select) el.select();
        el.scrollIntoView({ block: f.block || "nearest" });
      }
    }
  }
  function toast() {
    const t = $(".pr-toast");
    if (!t) return;
    t.classList.toggle("bad", !!S.err);
    t.textContent = S.err || S.ok;
  }
  function say(msg) {
    S.ok = msg; S.err = "";
    toast();
    setTimeout(() => { if (S.ok === msg) { S.ok = ""; toast(); } }, 4000);
  }
  function flash(e) {
    S.err = (e && e.message) || String(e);
    S.ok = "";
    toast();
  }
  const top = () => { try { wrap.scrollIntoView({ block: "start" }); } catch { /* not attached */ } };

  // ---------- actions ----------

  async function saveFile(filename, text) {
    const blob = new Blob([text], { type: "application/json" });
    try {
      const d = window.claude ? await window.claude.use("downloads") : null;
      if (d) { await d.save({ filename, data: blob }); return null; }
    } catch { /* fall back to a link */ }
    if (S.url) URL.revokeObjectURL(S.url);
    S.url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = S.url; a.download = filename; a.hidden = true;
    document.body.appendChild(a); a.click(); a.remove();
    return S.url;
  }

  const ACTIONS = {
    async open(el) { await open(Number(el.dataset.id)); draw(); if (narrow()) top(); },
    back() { reset(); S.cur = null; saved.set(KEY, null); draw(); top(); },
    new() { reset("new"); S.draft = blankDraft(); S.focus = { sel: "#pr-f-name" }; draw(); if (narrow()) top(); },
    import() { reset("import"); S.focus = { sel: "#pr-imp" }; draw(); if (narrow()) top(); },
    "toggle-archived"() { S.showArchived = !S.showArchived; const l = $(".pr-list"); if (l) l.innerHTML = listHtml(); },

    edit() { reset("edit"); S.draft = draftOf(S.cur); S.focus = { sel: "#pr-f-steps", block: "center" }; draw(); },
    fold(el) {
      const i = Number(el.dataset.i), items = S.cur.step_info[i].drift.items;
      reset("edit");
      S.draft = draftOf(S.cur);
      const t = items[0];
      S.draft.note = `Step ${i + 1} now matches what ${t.count === 1 ? "a run" : `${t.count} runs`} did: ${t.body}`.slice(0, 300);
      S.fold = { i, items };
      const lines = S.draft.steps.split("\n");
      const start = lines.slice(0, i).reduce((n, l) => n + l.length + 1, 0);
      S.focus = { sel: "#pr-f-steps", range: [start, start + lines[i].length], block: "center" };
      draw();
    },
    "cancel-edit"() { reset(); draw(); },
    async save() {
      const d = S.draft, isNew = S.mode === "new";
      const body = { name: d.name, category: d.category, summary: d.summary, materials: d.materials, safety: d.safety, steps: d.steps, note: d.note };
      const v = isNew ? await B.api(`/projects/${pid}/protocols`, "POST", body) : await B.api(`/protocols/${S.cur.id}`, "PUT", body);
      const before = isNew ? 0 : S.cur.version;
      reset();
      setCur(v);
      await loadList();
      draw();
      say(isNew ? "Added to the library." : v.version > before ? `Saved as version ${v.version}.` : "Saved.");
      top();
    },

    async mode(el) {
      const m = el.dataset.mode;
      S.mode = m; S.noteAt = null; S.runOpen = false; S.msg = "";
      const vs = S.cur.versions;
      const wantDiff = m === "history" && vs.length > 1 && !S.diff;
      if (wantDiff) S.cmp = { from: vs[vs.length - 2].version, to: S.cur.version };
      draw();
      if (wantDiff) {
        await loadDiff(S.cmp.from, S.cmp.to);
        if (S.mode === "history") draw();
      }
      if (m === "share" && !S.share) {
        S.share = await B.api(`/protocols/${S.cur.id}/markdown`);
        if (S.mode === "share") draw();
      }
    },
    async cmp(el) {
      await loadDiff(el.dataset.from, el.dataset.to);
      draw();
      const c = $(".pr-cmp");
      if (c && el.nodeType) c.scrollIntoView({ block: "start" });
    },

    "note-open"(el) { S.noteAt = Number(el.dataset.i); S.focus = { sel: "#pr-note-in" }; draw(); },
    "note-cancel"() { S.noteAt = null; draw(); },
    async "note-save"() {
      const body = ($("#pr-note-in") || {}).value || "";
      const i = S.noteAt;
      setCur(await B.api(`/protocols/${S.cur.id}/notes`, "POST", { step_index: i, body }));
      S.noteAt = null;
      draw();
      loadList().then(() => { const l = $(".pr-list"); if (l) l.innerHTML = listHtml(); }).catch(() => {});
    },
    async "note-del"(el) { setCur(await B.api(`/protocol_notes/${el.dataset.id}`, "DELETE")); draw(); },

    "run-open"() { S.runOpen = true; S.focus = { sel: "#pr-run-title", select: true }; draw(); },
    "run-cancel"() { S.runOpen = false; draw(); },
    async "run-start"() {
      const title = ($("#pr-run-title") || {}).value || "";
      const out = await B.api(`/protocols/${S.cur.id}/runs`, "POST", { title });
      S.runOpen = false;
      if (typeof openEntry === "function") { await openEntry(out.experiment_id); return; }
      setCur(await B.api(`/protocols/${S.cur.id}`));
      draw();
      say(`Started. It is in the notebook, in the folder ${out.folder_name}.`);
    },
    async entry(el) {
      if (typeof openEntry !== "function") throw new Error("Open it from the notebook.");
      await openEntry(Number(el.dataset.id));
    },

    async archive(el) {
      const on = el.dataset.on === "1";
      setCur(await B.api(`/protocols/${S.cur.id}/archive`, "PUT", { archived: on }));
      if (on) S.showArchived = true;
      await loadList();
      draw();
      say(on ? "Archived. It keeps its runs and history." : "Back in the library.");
    },
    "delete-ask"() { S.confirmDelete = true; draw(); },
    "delete-keep"() { S.confirmDelete = false; draw(); },
    async delete() {
      const name = S.cur.name;
      await B.api(`/protocols/${S.cur.id}`, "DELETE");
      reset(); S.cur = null; saved.set(KEY, null);
      await loadList();
      draw();
      say(`Deleted ${name}.`);
    },

    async starter(el) {
      setCur(await B.api(`/projects/${pid}/protocols/starters`, "POST", { key: el.dataset.key }));
      reset();
      await loadList();
      draw();
      say("Copied into the library. Edit it to make it yours.");
    },

    async copy() {
      if (!S.share) S.share = await B.api(`/protocols/${S.cur.id}/markdown`);
      try {
        await navigator.clipboard.writeText(S.share.markdown);
        S.msg = "Copied. Paste it into an email, a message or a document.";
        draw();
      } catch {
        S.msg = "Copying is blocked in this view. The text below is selected; copy it with your keyboard.";
        S.focus = { sel: "#pr-share-text", select: true };
        draw();
      }
    },
    async export() {
      const data = await B.api(`/protocols/${S.cur.id}/export`);
      const { filename, ...rest } = data;
      const url = await saveFile(filename, JSON.stringify(rest, null, 2));
      S.msg = url ? `Saved as ${esc(filename)}. If nothing downloaded, <a href="${esc(url)}" download="${esc(filename)}">use this link</a>.`
        : `Saved as ${esc(filename)}.`;
      draw();
    },
    async "import-go"() {
      const v = await B.api(`/projects/${pid}/protocols/import`, "POST", { data: S.importText });
      reset();
      S.importText = "";
      setCur(v);
      await loadList();
      draw();
      say(v.origin && v.origin.kind === "import" && v.versions.length > 1 ? `Imported with ${plural(v.versions.length, "version")} of history.` : "Imported.");
      top();
    },
  };

  // One handler each for the whole page; every action's failure lands in the toast.
  function act(name, el) {
    const fn = ACTIONS[name];
    if (!fn || S.busy) return;
    S.busy = true; S.err = "";
    toast();
    Promise.resolve().then(() => fn(el)).catch(flash).finally(() => { S.busy = false; });
  }
  wrap.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-act]");
    if (!el || !wrap.contains(el) || el.disabled) return;
    act(el.dataset.act, el);
  });
  wrap.addEventListener("input", (ev) => {
    const t = ev.target;
    if (t.dataset.in === "query") { S.query = t.value; const l = $(".pr-list"); if (l) l.innerHTML = listHtml(); }
    else if (t.dataset.draft && S.draft) S.draft[t.dataset.draft] = t.value;
    else if (t.id === "pr-imp") S.importText = t.value;
  });
  wrap.addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.dataset.cmp) {
      const from = $('[data-cmp="from"]').value, to = $('[data-cmp="to"]').value;
      act("cmp", { dataset: { from, to } });
    } else if (t.id === "pr-imp-file" && t.files && t.files[0]) {
      const file = t.files[0];
      file.text().then((txt) => { S.importText = txt; draw(); say(`Read ${file.name}. Check it, then import.`); }).catch(flash);
    }
  });
  wrap.addEventListener("keydown", (ev) => {
    const t = ev.target, name = t.dataset && t.dataset.enter;
    if (!name || ev.key !== "Enter" || ev.isComposing) return;
    if (t.tagName === "TEXTAREA" && !(ev.metaKey || ev.ctrlKey)) return;
    ev.preventDefault();
    act(name, t);
  });

  try {
    await loadList();
    let id = Number(saved.get(KEY)) || null;
    if (id && !S.list.some((p) => p.id === id)) id = null;
    if (!id && !narrow()) id = (S.list.find((p) => !p.archived) || {}).id || null;
    if (id) await open(id).catch(() => { S.cur = null; });
  } catch (e) {
    S.err = e.message || String(e);
  }
  draw();
}
