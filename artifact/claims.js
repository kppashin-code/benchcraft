// Where I stand: the claims you would defend, set out like an interview with your own record as the references.
import * as B from "./lib/backend.js";
import { evidenceOf, referenceLabels, buildInterview, marginNotes, followUp, totalsLine, toMarkdown, longDate, fmtDate, cleanLabel, refKey, OUTCOME, QSTATUS, KIND } from "./lib/interview.js";

export { evidenceOf };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const paras = (t) => String(t || "").split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean);
const same = (a, b) => a != null && b != null && String(a) === String(b);
const BASIS = { own: "I checked it myself", relied: "I am relying on someone else's result", agent: "First suggested by AI" };
const BY = { me: "Me, arguing the other side", colleague: "A colleague", reviewer: "A reviewer" };
const AGENT_LABEL = "Have the agent ask a follow-up";

// ---------- styles, injected once ----------

const STYLE = `
.iv { container: iv / inline-size; }
.iv [hidden], .iv-card [hidden] { display: none !important; }
.iv.td-wrap { padding: 40px 24px 80px; }
.iv-page { max-width: 68ch; margin: 0 auto; font: 15.5px/1.7 var(--text); color: var(--ink); overflow-wrap: break-word; }
.iv-page p, .iv-card p { margin: 0 0 14px; }
.iv .iv-mast { display: block; padding: 0 0 22px; margin: 0 0 36px; background: none; border-bottom: 1px solid var(--rule); }
.iv-kicker { font: 600 11px/1.4 var(--ui); letter-spacing: .09em; text-transform: uppercase; color: var(--teal); margin-bottom: 10px; }
.iv-title.td-h { font: 650 34px/1.12 var(--serif); letter-spacing: -.025em; margin: 0 0 16px; }
.iv-stand { font: italic 400 20px/1.5 var(--text); color: var(--ink-2); }
.iv-stand.empty { font-size: 15px; color: var(--ink-3); }
.iv-page .iv-dateline { font: 12.5px/1.5 var(--ui); color: var(--ink-3); margin: 0; }
.iv-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin-top: 16px; }
.iv-msg { font: 12.5px/1.4 var(--ui); color: var(--ink-2); }
.iv-msg a, .iv-err a { color: var(--teal); }
.iv-lab { font: 600 11px/1.4 var(--ui); letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3); }
.iv-dek { color: var(--ink-2); font-style: italic; }
.iv-sec + .iv-sec { margin-top: 8px; }
.iv-sh { font: 600 20px/1.3 var(--serif); letter-spacing: -.018em; margin: 52px 0 20px; }
.iv-q { margin: 0 0 48px; }
.iv-qh { font: 650 17px/1.45 var(--text); margin: 0 0 8px; letter-spacing: -.012em; }
.iv-qh .iv-lab, .iv-inans .iv-lab { color: var(--teal); margin-right: 3px; }
.iv-why, .iv-yield { color: var(--ink-2); }
.iv-why .iv-lab, .iv-yield .iv-lab, .iv-fnote .iv-lab, .iv-fans .iv-lab { margin-right: 2px; }
.iv-qtools { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; margin: -4px 0 20px; }
.iv-qtools select { width: auto; min-height: 0; padding: 3px 6px; font: 12px var(--ui); color: var(--ink-2); border-color: transparent; background: transparent; }
.iv-qtools select:hover { border-color: var(--rule-2); }
.iv-none { color: var(--ink-3); font-style: italic; }
.iv-a { position: relative; margin: 0 0 30px; }
.iv-claim { font-weight: 600; }
.iv-inans { font-size: 15px; color: var(--ink-2); margin-bottom: 6px !important; }
.iv-cite { font: 600 11px/0 var(--ui); vertical-align: super; margin-left: 2px; color: var(--teal); white-space: nowrap; }
.iv-cite a { color: var(--teal); text-decoration: none; padding: 0 1px; }
.iv-cite a:hover, .iv-cite a:focus-visible { text-decoration: underline; }
.iv-acct { cursor: text; border-radius: 4px; }
.iv-acct:hover { background: var(--hover); box-shadow: 0 0 0 6px var(--hover); }
.iv-acct.empty p { color: var(--ink-3); font-style: italic; }
.iv-note { font: italic 14px/1.5 var(--text); color: var(--ink-3); border-left: 2px solid var(--amber-line); padding-left: 10px; margin-top: -6px !important; }
@container iv (min-width: 1080px) {
  .iv-page .iv-note { position: absolute; top: 3px; left: calc(100% + 32px); width: 13rem; margin: 0 !important; }
}
.iv-was { font-size: 15px; color: var(--ink-3); }
.iv-was s { text-decoration-thickness: 1px; }
.iv-fu { margin: 18px 0 18px 4px; padding: 2px 0 2px 18px; border-left: 2px solid var(--rule); }
.iv-fu.waiting { border-left-color: var(--amber-line); }
.iv-fu > .iv-lab { display: block; margin-bottom: 6px; }
.iv-fq { font-weight: 700; margin-bottom: 8px !important; }
.iv-fnote { color: var(--ink-2); font-size: 15.5px; }
.iv-fans em { font-style: italic; }
.iv-wait { font-style: italic; color: var(--ink-3); margin-bottom: 8px !important; }
.iv-tools { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 14px; margin: 4px 0 0; }
.iv-tools.inline { display: inline-flex; margin-left: 8px; }
.iv-tools button.link, .iv-qtools button.link { font: 12.5px var(--ui); color: var(--ink-3); text-decoration: none; }
.iv-tools button.link:hover, .iv-tools button.link:focus-visible, .iv-qtools button.link:hover, .iv-qtools button.link:focus-visible { color: var(--ink); text-decoration: underline; }
.iv-tools button.link.iv-ai { color: var(--ai); }
.iv-form { display: grid; gap: 10px; margin: 10px 0 16px; padding: 14px; background: var(--paper); border: 1px solid var(--rule); border-radius: var(--r-sm); font: 15px/1.5 var(--text); }
.iv-form textarea { font: 14.5px/1.6 var(--text); }
.iv-form label, .iv-flab { display: block; margin: 0; font: 600 12px/1.4 var(--ui); color: var(--ink-2); }
.iv-form label > input, .iv-form label > select, .iv-form label > textarea { margin-top: 5px; font-weight: 400; }
.iv-form .iv-err { margin: 0 !important; }
.iv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 10px; }
.iv-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.iv-hint { font: 12px/1.45 var(--ui); color: var(--ink-3); margin: 0 !important; }
.iv-pick { display: flex; flex-wrap: wrap; gap: 6px; }
.iv-pick .chip { text-align: left; white-space: normal; max-width: 100%; line-height: 1.35; }
.iv-pick .chip.on { background: var(--raised); border-color: var(--teal); color: var(--teal); }
.iv-outs { display: flex; flex-wrap: wrap; gap: 6px; }
.iv-err { font: 13px/1.45 var(--ui); color: var(--rust); margin: 4px 0 0 !important; }
.iv-err:empty { display: none; }
.iv-err.ok { color: var(--ink-2); }
.iv-add { margin: 4px 0 0; }
.iv-add button.iv-addbtn { font: 14px var(--ui); color: var(--teal); text-decoration: none; }
.iv-add button.iv-addbtn:hover { text-decoration: underline; }
.iv-gone ul { list-style: none; padding: 0; margin: 0; }
.iv-gone li { margin: 0 0 16px; }
.iv-gone s { color: var(--ink-3); text-decoration-thickness: 1px; }
.iv-reason { color: var(--ink-2); font-size: 15.5px; }
.iv-reason .iv-lab { margin-right: 2px; }
.iv-refs { margin-top: 52px; padding-top: 18px; border-top: 1px solid var(--rule); }
.iv-refs h2 { margin: 0 0 12px; }
.iv-refs ol { margin: 0; padding-left: 1.9em; font: 14.5px/1.55 var(--text); color: var(--ink-2); }
.iv-refs li { margin: 0 0 8px; padding: 1px 4px; border-radius: 4px; transition: background-color .8s; }
.iv-refs li::marker { color: var(--teal); font: 600 12px var(--ui); }
.iv-refs li.hit { background: var(--mark); transition: none; }
.iv-kind { font: 600 10.5px/1.4 var(--ui); letter-spacing: .07em; text-transform: uppercase; color: var(--ink-3); margin-right: 2px; }
.iv-refs button.link { font: 13px var(--ui); color: var(--ink-2); }
.iv-from { font: 12.5px var(--ui); color: var(--ink-3); }
.iv-card { font: 14.5px/1.6 var(--text); overflow-wrap: break-word; }
.iv-card .iv-a { margin-bottom: 20px; }
.iv-card .iv-fu { font-size: 15px; margin-left: 0; padding-left: 14px; }
.iv-card .iv-refs { margin-top: 18px; padding-top: 12px; }
.iv-card .iv-refs ol { font-size: 13.5px; }
.iv-card .iv-gone { margin-top: 18px; }
.iv-card .iv-gone h2 { margin: 0 0 8px; }
@media (max-width: 760px) {
  .iv.td-wrap { padding: 24px 16px 56px; }
  .iv-title.td-h { font-size: 34px; }
  .iv-stand { font-size: 16.5px; }
  .iv-fu { margin-left: 0; padding-left: 12px; }
}
@media (prefers-reduced-motion: reduce) { .iv-refs li { transition: none; } }
`;

function injectCss() {
  if (typeof document === "undefined" || !document.head || document.head.querySelector('style[data-mod="claims"]')) return;
  const s = document.createElement("style");
  s.dataset.mod = "claims";
  s.textContent = STYLE;
  document.head.appendChild(s);
}

// What each claim's editors need when they open, by "scope:id": p for the page, c for the entry card.
const REG = new Map();
function remember(scope, claims, evidenceFor, questions) {
  for (const k of [...REG.keys()]) if (k.startsWith(scope + ":")) REG.delete(k);
  for (const c of claims) REG.set(`${scope}:${c.id}`, { claim: c, evidence: evidenceFor(c) || [], questions: questions || [] });
}

// ---------- pieces shared by the page and the card ----------

const citesHtml = (ns, scope) => (ns && ns.length
  ? `<sup class="iv-cite">${ns.map((n) => `<a href="#iv-${scope}-ref-${n}" data-ref="${n}" aria-label="Reference ${n}">${n}</a>`).join(",&thinsp;")}</sup>` : "");

function answerBox(c, x) {
  return `<div class="iv-form" data-ansfor="${esc(x.id)}">
    <div class="iv-outs" role="group" aria-label="Where the claim stands now">${Object.entries(OUTCOME).map(([k, l]) => `<button type="button" class="wt" data-out="${k}" aria-pressed="false">${l}</button>`).join("")}</div>
    <label>My answer<textarea rows="2" class="f-reason" placeholder="What it rests on, or what changed"></textarea></label>
    <label class="f-newwrap" hidden>The claim as it now reads<textarea rows="2" class="f-new">${esc(c.text)}</textarea></label>
    <div class="iv-row"><button type="button" class="ghost sm f-send">Answer</button></div>
    <p class="iv-err" aria-live="polite"></p>
  </div>`;
}

function followUpHtml(c, x) {
  const f = followUp(x);
  const open = !f.answer && c.status !== "withdrawn";
  return `<div class="iv-fu${open ? " waiting" : ""}">
    <div class="iv-lab">Follow-up from ${esc(f.who)}${f.date ? ` · ${esc(f.date)}` : ""}</div>
    ${f.questions.map((q) => `<p class="iv-fq">${esc(q)}</p>`).join("")}
    ${f.notes.map((n) => `<p class="iv-fnote"><span class="iv-lab">${esc(n.label)}</span> ${esc(n.text)}</p>`).join("")}
    ${f.earlier.length ? `<p class="iv-fnote"><span class="iv-lab">On its earlier questions</span> ${f.earlier.map(esc).join(" ")}</p>` : ""}
    ${f.answer ? `<p class="iv-fans"><span class="iv-lab">My answer</span> <em>${esc(f.answer.label)}.</em> ${esc(f.answer.text)}${f.answer.new_text ? ` Now reads: “${esc(f.answer.new_text)}”` : ""}</p>`
      : open ? `<p class="iv-wait">Not yet answered.</p>${answerBox(c, x)}` : `<p class="iv-wait">Not answered before it was withdrawn.</p>`}
  </div>`;
}

// One claim as an answer: the sentence and its citations, then the account in prose, then the follow-ups.
function answerHtml(c, o) {
  const notes = marginNotes(c);
  const acct = paras(c.my_account);
  const q = o.showQuestion && (o.questions || []).find((x) => same(x.id, c.question_id));
  const rev = [...(c.events || [])].reverse().find((e) => e.type === "revised");
  return `<div class="iv-a" data-claim="${esc(c.id)}">
    ${q ? `<p class="iv-inans"><span class="iv-lab">Q.</span> ${esc(q.text)}</p>` : ""}
    <p class="iv-claim"><span class="iv-ctext">${esc(c.text)}</span>${citesHtml(o.cites, o.scope)}</p>
    <div data-slot="claim"></div>
    ${notes.length ? `<p class="iv-note">${notes.map(esc).join("<br>")}</p>` : ""}
    <div class="iv-acct${acct.length ? "" : " empty"}" data-act="edit" title="Click to edit">${acct.length
      ? acct.map((p) => `<p>${esc(p)}</p>`).join("") : `<p>Say why it holds and how it works.</p>`}</div>
    <div data-slot="acct"></div>
    ${rev && rev.old_text ? `<p class="iv-was">Earlier I put it as <s>${esc(rev.old_text)}</s>${rev.text ? ` (${esc(rev.text)})` : ""}</p>` : ""}
    ${(c.challenges || []).map((x) => followUpHtml(c, x)).join("")}
    <div class="iv-tools">
      ${o.entryLink && c.experiment_id ? `<button class="link" data-goexp="${esc(c.experiment_id)}">From ${esc(c.entry_title || "the entry")}</button>` : ""}
      <button class="link" data-act="edit">Edit</button>
      <button class="link" data-act="cite">Cite</button>
      <button class="link" data-act="reword">Reword</button>
      <button class="link" data-act="followup">Add a follow-up</button>
      <button class="link" data-act="ask">Ask a colleague</button>
      ${o.ai ? `<button class="link iv-ai" data-act="agent">${AGENT_LABEL}</button>` : ""}
      <button class="link" data-act="withdraw">Withdraw</button>
      ${(c.challenges || []).length ? "" : `<button class="link" data-act="remove">Remove</button>`}
    </div>
    <div data-slot="end"></div>
    <p class="iv-err" aria-live="polite"></p>
  </div>`;
}

function goneHtml(gone, scope) {
  const when = (c) => { const e = [...(c.events || [])].reverse().find((x) => x.type === "withdrawn" || (x.type === "answered" && x.outcome === "withdrawn")); return e ? fmtDate(e.created_at) : ""; };
  return `<section class="iv-sec iv-gone">
    ${scope === "p" ? `<h2 class="iv-sh">What I no longer claim</h2><p class="iv-dek">Kept here because changing my mind is part of the record.</p>` : `<h2 class="iv-lab">No longer claimed</h2>`}
    <ul>${gone.map((c) => `<li data-claim="${esc(c.id)}"><s>${esc(c.text)}</s>
      <div class="iv-reason"><span class="iv-lab">Withdrawn${when(c) ? ` ${esc(when(c))}` : ""}</span> ${esc(c.withdrawn_reason || "")}
      <span class="iv-tools inline"><button class="link" data-act="restate">Stand by it again</button></span></div>
      <div data-slot="end"></div><p class="iv-err" aria-live="polite"></p></li>`).join("")}</ul>
  </section>`;
}

function refsHtml(refs, scope, withEntry) {
  const where = (r) => {
    if (!withEntry) return "";
    if (r.experiment_id) return ` <button class="link" data-goexp="${esc(r.experiment_id)}">${esc(r.entry_title || "open the entry")}</button>`;
    return r.from_entry ? ` <span class="iv-from">from a deleted entry, ${esc(r.from_entry)}</span>` : "";
  };
  return `<section class="iv-refs" aria-labelledby="iv-${scope}-refh">
    <h2 class="iv-lab" id="iv-${scope}-refh">From the record</h2>
    <ol>${refs.map((r) => `<li id="iv-${scope}-ref-${r.n}" data-refn="${r.n}"><span class="iv-kind">${esc(r.kind)}</span> ${esc(r.label)}${where(r)}</li>`).join("")}</ol>
  </section>`;
}

function jump(root, n) {
  const li = root.querySelector(`[data-refn="${String(n).replace(/\D/g, "")}"]`);
  if (!li) return;
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  li.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
  li.classList.add("hit");
  setTimeout(() => li.classList.remove("hit"), 1400);
}

// An inline form in a slot. onGo(form, errEl) resolves true when saved; the caller redraws.
// hide is shown again when the form closes, or when another form in the same group opens.
function closeSlot(s) {
  s.innerHTML = "";
  if (s._hid) { s._hid.hidden = false; s._hid = null; }
}
function openForm(slot, html, onGo, { hide = null, label = "Save", clear = [] } = {}) {
  for (const s of clear) if (s !== slot) closeSlot(s);
  closeSlot(slot);
  slot.innerHTML = `<div class="iv-form">${html}<div class="iv-row"><button type="button" class="ghost sm f-go">${esc(label)}</button><button type="button" class="link f-x">Cancel</button></div><p class="iv-err" aria-live="polite"></p></div>`;
  if (hide) { hide.hidden = true; slot._hid = hide; }
  const go = $(".f-go", slot);
  $(".f-x", slot).onclick = () => closeSlot(slot);
  go.onclick = async () => { go.disabled = true; const ok = await onGo(slot, $(".iv-form > .iv-err", slot)); if (!ok && go.isConnected) go.disabled = false; };
  slot.onkeydown = (e) => {
    if (e.key === "Escape") { e.preventDefault(); closeSlot(slot); }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go.click(); }
  };
  const first = slot.querySelector("textarea, input, select, .chip");
  if (first) first.focus();
  return slot;
}

// Runs a change, then redraws. Errors stay next to what was being edited.
const runner = (done) => async (fn, errEl, after) => {
  if (errEl) { errEl.textContent = ""; errEl.classList.remove("ok"); }
  try { const out = await fn(); await done(); if (after) after(out); return true; }
  catch (e) { if (errEl && errEl.isConnected) errEl.textContent = e.message || String(e); return false; }
};

function wireAnswers(root, o) {
  root.querySelectorAll("[data-ref]").forEach((a) => { a.onclick = (e) => { e.preventDefault(); jump(root, a.dataset.ref); }; });
  root.querySelectorAll("[data-goexp]").forEach((b) => { b.onclick = () => { if (o.openEntry) o.openEntry(+b.dataset.goexp); }; if (!o.openEntry) b.hidden = true; });
  root.querySelectorAll("[data-claim]").forEach((row) => wireRow(root, row, o));
}

function wireRow(root, row, o) {
  const id = row.dataset.claim;
  const reg = REG.get(`${o.scope}:${id}`) || { claim: { id, text: $(".iv-ctext", row)?.textContent || "", rests_on: [] }, evidence: [], questions: [] };
  const c = reg.claim;
  const err = $(":scope > .iv-err", row);
  const run = runner(o.done);
  const slots = [...row.querySelectorAll("[data-slot]")];
  const slot = (name) => row.querySelector(`[data-slot="${name}"]`);
  const form = (name, html, onGo, opts = {}) => openForm(slot(name), html, onGo, { clear: slots, ...opts });
  const on = (act, fn) => row.querySelectorAll(`[data-act="${act}"]`).forEach((b) => { b.onclick = fn; });

  on("edit", (e) => {
    if (e.currentTarget.classList.contains("iv-acct") && String(window.getSelection ? window.getSelection() : "")) return;
    const qs = reg.questions;
    const f = form("acct", `
      <label>In your own words: why it holds, and how it works<textarea class="f-acct" rows="5">${esc(c.my_account || "")}</textarea></label>
      <div class="iv-grid">
        <label>Where it comes from<select class="f-basis">${Object.entries(BASIS).map(([k, l]) => `<option value="${k}"${(c.basis || "own") === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        ${qs.length ? `<label>Answers which question<select class="f-q"><option value="">None of them</option>${qs.map((q) => `<option value="${esc(q.id)}"${same(q.id, c.question_id) ? " selected" : ""}>${esc(q.text)}</option>`).join("")}</select></label>` : ""}
      </div>
      <div class="iv-grid f-relied"${c.basis === "relied" ? "" : " hidden"}>
        <label>Whose result, or which paper<input class="f-who" value="${esc(c.relied_on || "")}"></label>
        <label>Why you trust it<input class="f-trust" value="${esc(c.why_trust || "")}"></label>
      </div>`,
    (f, e2) => run(() => B.api(`/claims/${id}`, "PUT", {
      my_account: $(".f-acct", f).value, basis: $(".f-basis", f).value,
      relied_on: $(".f-who", f).value, why_trust: $(".f-trust", f).value,
      ...($(".f-q", f) ? { question_id: $(".f-q", f).value || null } : {}),
    }), e2), { hide: $(".iv-acct", row) });
    $(".f-basis", f).onchange = (ev) => { $(".f-relied", f).hidden = ev.target.value !== "relied"; };
  });

  on("cite", () => {
    const items = new Map();
    for (const x of reg.evidence) items.set(refKey(x), x);
    for (const r of c.rests_on || []) if (!items.has(refKey(r))) items.set(refKey(r), { k: r.k, id: String(r.id), label: r.label || "" });
    const picked = new Set((c.rests_on || []).map(refKey));
    const list = [...items.entries()];
    const f = form("claim", `<div class="iv-flab">What it rests on</div>
      ${list.length ? `<div class="iv-pick">${list.map(([key, x]) => `<button type="button" class="chip${picked.has(key) ? " on" : ""}" aria-pressed="${picked.has(key)}" data-ev="${esc(key)}"><span class="iv-kind">${esc(KIND[x.k] || x.k)}</span> ${esc(cleanLabel(x.k, x.label) || x.id)}</button>`).join("")}</div>`
        : `<p class="iv-hint">${c.experiment_id ? "Nothing in this entry to cite yet. Add a note, data or a reading to the entry first." : "This claim is not tied to an entry, so there is nothing here to cite."}</p>`}`,
    (f2, e2) => run(() => B.api(`/claims/${id}`, "PUT", {
      rests_on: [...f2.querySelectorAll(".iv-pick .chip.on")].map((ch) => { const x = items.get(ch.dataset.ev); return { k: x.k, id: x.id, label: x.label }; }),
    }), e2));
    f.querySelectorAll(".iv-pick .chip").forEach((ch) => { ch.onclick = () => { const v = !ch.classList.contains("on"); ch.classList.toggle("on", v); ch.setAttribute("aria-pressed", String(v)); }; });
  });

  on("reword", () => form("claim", `<label>The claim, reworded<textarea class="f-text" rows="2">${esc(c.text)}</textarea></label>
      <label>What changed<input class="f-why" placeholder="Optional"></label>`,
  (f, e2) => run(() => B.api(`/claims/${id}/revise`, "POST", { text: $(".f-text", f).value, reason: $(".f-why", f).value }), e2),
  { hide: $(".iv-claim", row) }));

  on("withdraw", () => form("end", `<label>Why you no longer stand behind it<textarea class="f-why" rows="2"></textarea></label>
      <p class="iv-hint">It stays on the record with your reason, and you can stand by it again later.</p>`,
  (f, e2) => run(() => B.api(`/claims/${id}/withdraw`, "POST", { reason: $(".f-why", f).value }), e2), { label: "Withdraw" }));

  on("followup", () => form("end", `<div class="iv-grid">
      <label>Who is asking<select class="f-by">${Object.entries(BY).map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
      <label>Name<input class="f-name" placeholder="Optional"></label></div>
      <label>The question, as they put it<textarea class="f-text" rows="2"></textarea></label>`,
  (f, e2) => run(() => B.api(`/claims/${id}/challenges`, "POST", { by_type: $(".f-by", f).value, by_name: $(".f-name", f).value, text: $(".f-text", f).value }), e2),
  { label: "Add" }));

  on("ask", () => {
    const people = (o.contacts || []).filter((x) => x.email);
    form("end", `${people.length ? `<label>Who<select class="f-who"><option value="">Pick a contact</option>${people.map((x) => `<option value="${esc(x.id)}">${esc(x.name || x.role)} (${esc(x.email)})</option>`).join("")}</select></label>` : ""}
      <label>${people.length ? "Or an email address" : "Their email address"}<input class="f-email" type="email" autocomplete="off"></label>
      <p class="iv-hint">Makes a Gmail draft asking where the claim is weakest. Nothing is sent until you send it.</p>`,
    (f, e2) => run(() => B.api(`/claims/${id}/ask`, "POST", { contact_id: $(".f-who", f) ? $(".f-who", f).value || null : null, email: $(".f-email", f).value }), e2, (out) => {
      const url = out && /^https:\/\//.test(out.url || "") ? out.url : "";
      // The card is redrawn with the whole entry, so look for the row afresh.
      const host = o.scope === "c" ? document.getElementById("claims-card") || root : root;
      const line = host.querySelector(`[data-claim="${String(id).replace(/"/g, "")}"] > .iv-err`);
      if (line) { line.classList.add("ok"); line.innerHTML = `Draft saved in Gmail${out && out.to ? ` for ${esc(out.to)}` : ""}.${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener">Open the draft</a>` : ""}`; }
    }), { label: "Make the draft" });
  });

  on("agent", async (e) => {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = "Asking the agent";
    const ok = await run(() => B.api(`/claims/${id}/agent_challenge`, "POST"), err);
    if (!ok && b.isConnected) { b.disabled = false; b.textContent = AGENT_LABEL; }
  });

  on("remove", (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Click again to remove it"; return; }
    run(() => B.api(`/claims/${id}`, "DELETE"), err);
  });

  on("restate", async () => {
    if (o.ask) {
      const r = await o.ask("What changed, that you stand by it again?");
      if (r) run(() => B.api(`/claims/${id}/restate`, "POST", { reason: r }), err);
      return;
    }
    form("end", `<label>What changed, that you stand by it again<textarea class="f-why" rows="2"></textarea></label>`,
      (f, e2) => run(() => B.api(`/claims/${id}/restate`, "POST", { reason: $(".f-why", f).value }), e2), { label: "Stand by it" });
  });

  row.querySelectorAll("[data-ansfor]").forEach((box) => {
    let out = "";
    box.querySelectorAll("[data-out]").forEach((b) => {
      b.onclick = () => {
        out = b.dataset.out;
        box.querySelectorAll("[data-out]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
        $(".f-newwrap", box).hidden = out !== "revised";
      };
    });
    const send = $(".f-send", box);
    send.onclick = async () => {
      send.disabled = true;
      const ok = await run(() => B.api(`/claim_events/${box.dataset.ansfor}/answer`, "POST", { outcome: out, reason: $(".f-reason", box).value, new_text: $(".f-new", box).value }), $(".iv-err", box));
      if (!ok && send.isConnected) send.disabled = false;
    };
  });
}

// ---------- the per-entry card ----------

export function renderClaimsCard(exp, ctx = {}) {
  injectCss();
  const claims = (exp.claims || []).map((c) => ({ ...c, entry_title: exp.title }));
  const evidence = ctx.evidence || evidenceOf(exp, {});
  const labels = referenceLabels([exp], evidence);
  const m = buildInterview({ claims, questions: [], labels });
  const qs = ctx.questions || [];
  remember("c", claims, () => evidence, qs);
  return `<div class="card iv-card" id="claims-card">
    <h3>Claims from this entry</h3>
    ${m.other.length ? "" : `<p class="iv-dek">Nothing claimed from this entry yet. A claim is one sentence you would defend if asked.</p>`}
    ${m.other.map((c) => answerHtml(c, { scope: "c", cites: m.citesOf[c.id], ai: ctx.ai, questions: qs, showQuestion: true })).join("")}
    <div class="iv-add"><button type="button" class="link iv-addbtn" id="cl-open">Add a claim</button>
      <div class="iv-form" id="cl-form" hidden>
        <label>The claim<textarea id="cl-new" rows="2" placeholder="One sentence you would defend if asked"></textarea></label>
        ${qs.length ? `<label>Answers which question<select id="cl-q"><option value="">None of them</option>${qs.map((q) => `<option value="${esc(q.id)}">${esc(q.text)}</option>`).join("")}</select></label>` : ""}
        <div class="iv-row"><button type="button" class="ghost sm" id="cl-add">Add</button><button type="button" class="link" id="cl-cancel">Cancel</button></div>
      </div>
    </div>
    <div class="err tiny" id="cl-add-err"></div>
    ${m.gone.length ? goneHtml(m.gone, "c") : ""}
    ${m.refs.length ? refsHtml(m.refs, "c", false) : ""}
  </div>`;
}

// Wires the card (or any root holding claim rows); done runs after each change.
export function wireClaims(root, { pid, experimentId, ask, contacts, done, openEntry } = {}) {
  injectCss();
  const err = $("#cl-add-err", root);
  const open = $("#cl-open", root), box = $("#cl-form", root), add = $("#cl-add", root);
  if (open && box) {
    open.onclick = () => { box.hidden = false; open.hidden = true; $("#cl-new", root).focus(); };
    $("#cl-cancel", root).onclick = () => { box.hidden = true; open.hidden = false; if (err) err.textContent = ""; };
  }
  if (add) {
    add.onclick = async () => {
      add.disabled = true;
      if (err) err.textContent = "";
      const q = $("#cl-q", root);
      try {
        await B.api(`/projects/${pid}/claims`, "POST", { text: $("#cl-new", root).value, experiment_id: experimentId || null, ...(q && q.value ? { question_id: q.value } : {}) });
        await done();
      } catch (e) { add.disabled = false; if (err) err.textContent = e.message; }
    };
  }
  wireAnswers(root, { scope: "c", ask, contacts, done, openEntry });
}

// ---------- the page ----------

let PAGE = null;

export async function showClaims(root, pid, { openEntry, ai, ask, tab } = {}) {
  injectCss();
  const P = { root, pid, openEntry, ai: !!ai, ask };
  PAGE = P;
  root.innerHTML = shell(`<p class="iv-dateline">Loading</p>`);
  await drawPage(P);
  if (tab === "questions" && PAGE === P) {
    const s = root.querySelector("#iv-questions");
    if (s) s.scrollIntoView({ block: "start" });
  }
}

const shell = (inner) => `<div class="td-wrap iv"><article class="iv-page"><header class="iv-mast"><h1 class="td-h iv-title">Where I stand</h1>${inner}</header></article></div>`;

async function load(pid) {
  const soft = (p, fallback) => B.api(p).catch(() => fallback);
  const [claims, questions, purpose, contacts, projects, entries] = await Promise.all([
    B.api(`/projects/${pid}/claims`), B.api(`/projects/${pid}/questions`), soft(`/projects/${pid}/purpose`, { current: null }),
    soft(`/projects/${pid}/contacts`, []), soft("/projects", []), soft(`/projects/${pid}/experiments`, []),
  ]);
  return { claims, questions, purpose: purpose && purpose.current ? purpose.current.text || "" : "", contacts, project: projects.find((p) => same(p.id, pid)) || null, entries };
}

async function drawPage(P) {
  let d;
  try { d = await load(P.pid); }
  catch (e) { if (PAGE === P) P.root.innerHTML = shell(`<p class="iv-err">Could not load your claims: ${esc(e.message)}</p>`); return; }
  if (PAGE !== P) return;
  const evOf = new Map(d.entries.map((e) => [String(e.id), evidenceOf(e, {})]));
  const labels = referenceLabels(d.entries);
  P.data = d;
  P.model = buildInterview({ claims: d.claims, questions: d.questions, labels });
  remember("p", d.claims, (c) => evOf.get(String(c.experiment_id)), d.questions);
  const top = P.root.scrollTop;
  P.root.innerHTML = pageHtml(P);
  P.root.scrollTop = top;
  wirePage(P);
}

function questionHtml(s, ans, claims) {
  const q = s.question;
  const used = claims.some((c) => same(c.question_id, q.id));
  return `<div class="iv-q" data-q="${esc(q.id)}">
    <h2 class="iv-qh"><span class="iv-lab">Q.</span> ${esc(q.text)}</h2>
    <div data-qslot="edit"></div>
    ${q.why ? `<p class="iv-why"><span class="iv-lab">Why it matters to me</span> ${esc(q.why)}</p>` : ""}
    <div class="iv-qtools">
      <select class="iv-qst" aria-label="Where this question stands">${QSTATUS.map((st) => `<option${st === (q.status || "open") ? " selected" : ""}>${st}</option>`).join("")}</select>
      <button class="link" data-qx="edit">Edit</button>
      <button class="link" data-qx="yield">${q.yielded ? "Change what it gave me" : "What it gave me"}</button>
      ${used ? "" : `<button class="link" data-qx="remove">Remove</button>`}
    </div>
    <div data-qslot="yield"></div>
    ${q.yielded ? `<p class="iv-yield"><span class="iv-lab">What it gave me</span> ${esc(q.yielded)}</p>` : ""}
    ${s.claims.map(ans).join("") || `<p class="iv-none">No answer yet.</p>`}
    <div class="iv-add"><button type="button" class="link iv-addbtn" data-addclaim="${esc(q.id)}">Add an answer</button><div data-qslot="add"></div></div>
    <p class="iv-err iv-qerr" aria-live="polite"></p>
  </div>`;
}

function pageHtml(P) {
  const { data: d, model: m } = P;
  const totals = totalsLine(m.totals);
  const ans = (c) => answerHtml(c, { scope: "p", cites: m.citesOf[c.id], ai: P.ai, entryLink: true });
  const empty = !d.claims.length && !d.questions.length;
  return `<div class="td-wrap iv">
  <article class="iv-page">
    <header class="iv-mast">
      ${d.project ? `<div class="iv-kicker">${esc(d.project.name)}</div>` : ""}
      <h1 class="td-h iv-title">Where I stand</h1>
      ${d.purpose ? `<p class="iv-stand">${esc(d.purpose)}</p>` : `<p class="iv-stand empty">What this work is for has not been written down yet.</p>`}
      <p class="iv-dateline">${esc(longDate())}${totals ? ` · ${esc(totals)}` : ""}</p>
      ${d.claims.length ? `<div class="iv-actions"><button type="button" class="ghost sm" data-x="copy">Copy as text</button><button type="button" class="ghost sm" data-x="drive">Save to Google Drive</button><span class="iv-msg" aria-live="polite"></span></div><div data-xslot></div>` : ""}
    </header>
    ${empty ? `<p class="iv-dek">Nothing here yet. Start with a question you are pursuing and why it matters to you. Then write down what you would stand behind in answer to it, cite what it rests on, and put it in your own words.</p>` : ""}
    <section id="iv-questions" class="iv-sec" aria-label="Questions">
      ${m.sections.map((s) => questionHtml(s, ans, d.claims)).join("")}
      <div class="iv-add"><button type="button" class="link iv-addbtn" data-addq>Add a question</button><div data-qslot="addq"></div></div>
    </section>
    <section class="iv-sec">
      ${m.other.length || m.sections.length ? `<h2 class="iv-sh">${m.sections.length ? "Other things I would stand behind" : "What I would stand behind"}</h2>` : ""}
      ${m.other.map(ans).join("")}
      <div class="iv-add"><button type="button" class="link iv-addbtn" data-addclaim="">${m.sections.length ? "Add a claim not tied to a question" : "Add a claim"}</button><div data-qslot="add"></div></div>
    </section>
    ${m.gone.length ? goneHtml(m.gone, "p") : ""}
    ${m.refs.length ? refsHtml(m.refs, "p", true) : ""}
  </article></div>`;
}

function wirePage(P) {
  const { root, data: d } = P;
  const done = () => (PAGE === P && root.querySelector(":scope > .iv") ? drawPage(P) : null);
  const run = runner(done);
  wireAnswers(root, { scope: "p", ask: P.ask, contacts: d.contacts, done, openEntry: P.openEntry });

  const md = () => toMarkdown(P.model, { purpose: d.purpose, date: longDate(), project: d.project ? d.project.name : "" });
  const msg = $(".iv-msg", root);
  const copy = $('[data-x="copy"]', root), drive = $('[data-x="drive"]', root);
  if (copy) copy.onclick = async () => {
    const text = md();
    try { await navigator.clipboard.writeText(text); msg.textContent = "Copied as text."; }
    catch {
      msg.textContent = "Copying is blocked here, so the text is below to select by hand.";
      const s = $("[data-xslot]", root);
      s.innerHTML = `<textarea class="iv-export" rows="10" readonly aria-label="The page as text">${esc(text)}</textarea>`;
      s.firstChild.select();
    }
  };
  if (drive) drive.onclick = async () => {
    drive.disabled = true; msg.textContent = "Saving to Google Drive";
    try {
      const out = await B.api(`/projects/${P.pid}/brief/to_drive`, "POST", { markdown: md() });
      const url = out && /^https:\/\//.test(out.url || "") ? out.url : "";
      msg.innerHTML = `Saved to Google Drive.${url ? ` <a href="${esc(url)}" target="_blank" rel="noopener">Open it</a>` : ""}`;
    } catch (e) { msg.textContent = e.message; }
    drive.disabled = false;
  };

  const entryField = () => (d.entries.length ? `<label>From which entry<select class="f-exp"><option value="">Not tied to one entry</option>${d.entries.map((e) => `<option value="${esc(e.id)}">${esc(e.title)}${e.created_at ? `, ${esc(fmtDate(e.created_at))}` : ""}</option>`).join("")}</select></label>
      <p class="iv-hint">Tie it to an entry to cite that entry's notes, data and readings.</p>` : "");
  root.querySelectorAll("[data-addclaim]").forEach((b) => {
    b.onclick = () => openForm(b.nextElementSibling, `<label>The claim<textarea class="f-text" rows="2" placeholder="One sentence you would defend if asked"></textarea></label>${entryField()}`,
      (f, e) => run(() => B.api(`/projects/${P.pid}/claims`, "POST", {
        text: $(".f-text", f).value, question_id: b.dataset.addclaim || null, experiment_id: $(".f-exp", f) ? $(".f-exp", f).value || null : null,
      }), e), { hide: b, label: "Add" });
  });
  const addq = $("[data-addq]", root);
  if (addq) addq.onclick = () => openForm(addq.nextElementSibling, `<label>The question<input class="f-text"></label><label>Why it matters to you<input class="f-why"></label>`,
    (f, e) => run(() => B.api(`/projects/${P.pid}/questions`, "POST", { text: $(".f-text", f).value, why: $(".f-why", f).value, status: "open" }), e),
    { hide: addq, label: "Add" });

  root.querySelectorAll("[data-q]").forEach((box) => {
    const id = box.dataset.q;
    const q = d.questions.find((x) => same(x.id, id)) || {};
    const err = $(".iv-qerr", box);
    const qslots = [...box.querySelectorAll(":scope > [data-qslot]")];
    const put = (body, e) => run(() => B.api(`/questions/${id}`, "PUT", body), e);
    $(".iv-qst", box).onchange = (e) => put({ status: e.target.value }, err);
    const act = (k, fn) => { const b = $(`.iv-qtools [data-qx="${k}"]`, box); if (b) b.onclick = fn; };
    act("edit", () => openForm($('[data-qslot="edit"]', box), `<label>The question<input class="f-text" value="${esc(q.text || "")}"></label>
        <label>Why it matters to you<input class="f-why" value="${esc(q.why || "")}"></label>`,
    (f, e) => put({ text: $(".f-text", f).value, why: $(".f-why", f).value }, e), { hide: $(".iv-qh", box), clear: qslots }));
    act("yield", () => openForm($('[data-qslot="yield"]', box), `<label>What following this question gave you<textarea class="f-text" rows="3">${esc(q.yielded || "")}</textarea></label>`,
      (f, e) => put({ yielded: $(".f-text", f).value }, e), { clear: qslots }));
    act("remove", (e) => {
      const b = e.currentTarget;
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Click again to remove it"; return; }
      run(() => B.api(`/questions/${id}`, "DELETE"), err);
    });
  });
}

// Kept so older callers still work; it shows the page inside the shared dialog. ui.js should call showClaims.
export async function openClaims(projectId, opts = {}) {
  const modal = document.getElementById("modal");
  const body = document.getElementById("modal-body");
  if (!modal || !body) return;
  modal.classList.add("wide");
  const openEntry = opts.openEntry ? (id) => { modal.close(); opts.openEntry(id); } : null;
  if (!modal.open) modal.showModal();
  await showClaims(body, projectId, { ...opts, openEntry });
}
