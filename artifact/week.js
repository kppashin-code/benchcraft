// The week page: a summary counted from the record, the week day by day, your own plan for next week,
// and, if agentic help is on, suggestions set beside that plan, each showing what in the record it rests on.
import * as B from "./lib/backend.js";
import { MONTHS, KIND_LABEL, parseDay, shiftDay, today, dayMonth } from "./lib/day_routes.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SPIN = `<span class="spin"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6" opacity=".25"/><path d="M8 2a6 6 0 0 1 6 6"/></svg></span>`;
const SKIND = { next: "Next step", reading: "Reading", question: "Question" };
const GATE = "Write your own plan first. The agent's ideas sit beside yours, not before them.";
const pmc = (q) => `https://europepmc.org/search?query=${encodeURIComponent(q)}`;
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "")) ? String(u) : "");

const CSS = `
.wk-nav { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 4px; }
.wk-arrow { padding: 6px 12px; min-width: 40px; line-height: 1; }
.wk-range { font: 600 15px/1.3 var(--ui); color: var(--ink); }
.wk-note { margin: 4px 0 0; }
.wk-sum { background: var(--sunk); border: 1px solid var(--rule); border-radius: var(--r); padding: 14px 18px; margin: 16px 0 8px; }
.wk-sum ul { margin: 0; padding-left: 18px; }
.wk-sum li { margin: 3px 0; font-size: 15px; line-height: 1.45; overflow-wrap: anywhere; }
.wk-day { border-top: 1px solid var(--rule); padding: 14px 0 10px; }
.wk-dh { font: 600 16.5px/1.3 var(--serif); letter-spacing: -.012em; margin: 0 0 8px; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.wk-dd { font: 500 12.5px var(--ui); color: var(--ink-3); }
.wk-empty { border-top: 1px solid var(--rule); padding: 8px 0; font: 12.5px/1.4 var(--ui); color: var(--ink-3); }
.wk-g { margin: 0 0 10px; }
.wk-g:last-child { margin-bottom: 0; }
.wk-t { background: none; border: none; padding: 0; color: var(--ink); font: 600 15.5px/1.35 var(--serif); text-align: left; cursor: pointer;
  text-decoration: underline; text-decoration-color: var(--rule-2); text-underline-offset: 3px; border-radius: 4px; overflow-wrap: anywhere; }
.wk-t:hover { text-decoration-color: var(--ink-2); opacity: 1; }
.wk-gt { font: 600 12px var(--ui); color: var(--ink-3); letter-spacing: .03em; }
.wk-items { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 4px; }
.wk-items li { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 8px; font-size: 14.5px; line-height: 1.45; }
.wk-k { font: 500 10.5px/2 var(--ui); letter-spacing: .05em; text-transform: uppercase; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wk-x { min-width: 0; overflow-wrap: anywhere; color: var(--ink); }
.wk-sec { margin-top: 24px; border-top: 1px solid var(--rule); padding-top: 16px; }
.wk-h2 { font: 600 18px/1.3 var(--serif); letter-spacing: -.015em; margin: 0 0 6px; }
.wk-next { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; }
.wk-next li { font-size: 14.5px; line-height: 1.45; overflow-wrap: anywhere; }
.wk-plan textarea { min-height: 128px; margin-top: 8px; font-family: var(--text); font-size: 15.5px; }
.wk-saved { font: 12px/1.4 var(--ui); color: var(--ink-3); min-height: 18px; margin-top: 4px; }
.wk-saved.bad { color: var(--rust); }
.wk-gate { margin: 8px 0 0; }
.wk-sl { display: grid; gap: 12px; margin-top: 14px; }
.wk-sg { background: var(--ai-soft); border: 1px solid var(--ai-line); border-radius: var(--r); padding: 14px 16px; min-width: 0; }
.wk-sg.settled { background: var(--raised); border-color: var(--rule); }
.wk-sg-h { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wk-sg-t { font-size: 15.5px; line-height: 1.45; margin: 8px 0 0; overflow-wrap: anywhere; }
.wk-sg p.small { margin: 6px 0 0; line-height: 1.5; overflow-wrap: anywhere; }
.wk-lbl { font: 600 10.5px var(--ui); letter-spacing: .06em; text-transform: uppercase; color: var(--ai); margin-right: 6px; }
.wk-sg.settled .wk-lbl { color: var(--ink-3); }
.wk-rest { margin: 10px 0 0; padding: 7px 11px; border-left: 2px solid var(--ai-line); background: var(--raised); border-radius: 0 7px 7px 0; font-size: 13.5px; line-height: 1.5; overflow-wrap: anywhere; }
.wk-sg.settled .wk-rest { background: var(--sunk); border-left-color: var(--rule-2); }
.wk-rest.unc { border-left-color: var(--amber-line); }
.wk-warn { color: var(--amber); }
.wk-q { font: 13px/1.5 var(--mono); overflow-wrap: anywhere; }
.wk-acts { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 12px; }
.wk-why { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 10px; }
.wk-why input { flex: 1 1 200px; min-width: 0; width: auto; }
.wk-state { font: 12.5px/1.45 var(--ui); color: var(--ink-2); margin-top: 10px; overflow-wrap: anywhere; }
.wk-lit { margin-top: 8px; }
.wk-lit ol { margin: 6px 0 0; padding-left: 20px; display: grid; gap: 6px; }
.wk-lit li { font-size: 13.5px; line-height: 1.4; overflow-wrap: anywhere; }
.wk-lit a { color: var(--cobalt); }
.wk-tools { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-top: 24px; }
.wk-msg { font: 12.5px var(--ui); color: var(--ink-2); overflow-wrap: anywhere; }
.wk-msg a { color: var(--cobalt); }
.wk .err:empty { display: none; }
@media (max-width: 420px) { .wk-items li { grid-template-columns: 1fr; gap: 0; } .wk-k { line-height: 1.6; } }
`;

function injectCss() {
  if (document.head.querySelector('style[data-mod="week"]')) return;
  const s = document.createElement("style");
  s.dataset.mod = "week";
  s.textContent = CSS;
  document.head.appendChild(s);
}

// "14 to 20 November 2026", "28 November to 4 December 2026", across a new year in full.
export function rangeLabel(from, to) {
  const a = parseDay(from), b = parseDay(to);
  if (!a || !b) return `${from} to ${to}`;
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()} to ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${MONTHS[a.getMonth()]} to ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  return `${a.getDate()} to ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
}

// A day's items, grouped by entry in the order they first appear; things outside any entry come last.
export function groups(items) {
  const out = new Map();
  for (const it of items) {
    const k = it.experiment_id ? `e${it.experiment_id}` : "other";
    if (!out.has(k)) out.set(k, { experiment_id: it.experiment_id || null, title: it.experiment_id ? it.title : "", items: [] });
    out.get(k).items.push(it);
  }
  const all = [...out.values()];
  return [...all.filter((g) => g.experiment_id), ...all.filter((g) => !g.experiment_id)];
}

// Runs of days that follow each other, so empty stretches fold into one line.
function runs(days) {
  const out = [];
  for (const d of days) {
    const empty = !d.items.length;
    const last = out[out.length - 1];
    if (empty && last && last.empty) last.days.push(d);
    else out.push({ empty, days: [d] });
  }
  return out;
}
const dayName = (d) => `${d.weekday} ${dayMonth(d.date)}`;
function emptyLine(ds) {
  if (ds.length === 1) return `${dayName(ds[0])}, nothing recorded`;
  const a = ds[0], b = ds[ds.length - 1], A = parseDay(a.date), Bd = parseDay(b.date);
  const first = A.getMonth() === Bd.getMonth() ? `${a.weekday} ${A.getDate()}` : dayName(a);
  return `${first} to ${dayName(b)}, nothing recorded`;
}

// The week as markdown, by day, in the researcher's voice, for copying or saving to Drive.
export function weekMarkdown(w, plan = "", sugg = []) {
  const L = [`# The week, ${rangeLabel(w.from, w.to)}`, "", ...w.summary.map((s) => `- ${s}`), ""];
  for (const r of runs(w.days)) {
    if (r.empty) { L.push(`_${emptyLine(r.days)}._`, ""); continue; }
    const d = r.days[0];
    L.push(`## ${dayName(d)}`, "");
    for (const g of groups(d.items)) {
      if (g.experiment_id) {
        L.push(`- **${g.title || "Untitled entry"}**`, ...g.items.map((it) => `  - ${KIND_LABEL[it.kind] || it.kind}: ${it.text}`));
      } else {
        L.push(...g.items.map((it) => `- ${KIND_LABEL[it.kind] || it.kind}: ${it.text}`));
      }
    }
    L.push("");
  }
  if (w.next.length) L.push("## Next, as I wrote it", "", ...w.next.map((n) => `- ${n.title}: ${n.step}`), "");
  if (String(plan).trim()) L.push("## My plan for next week", "", String(plan).trim(), "");
  const taken = sugg.filter((s) => s.status === "accepted");
  if (taken.length) {
    L.push("## Taken from the agent's suggestions", "");
    for (const s of taken) L.push(`- ${s.kind === "reading" ? `Search: ${s.query}` : s.text}`, `  - rests on: ${s.rests_on || "nothing cited"}`);
    L.push("");
  }
  return L.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// ---------- the page ----------

let CURRENT = null;

export async function showWeek(root, pid, { openEntry, ai } = {}) {
  injectCss();
  const st = { root, pid, openEntry: typeof openEntry === "function" ? openEntry : null, ai: !!ai, end: today(), w: null, note: null, sugg: [], tok: 0, lit: {}, open: {} };
  CURRENT = st;
  root.innerHTML = `<div class="td-wrap wk"><h1 class="td-h">The week</h1><p class="small muted">${SPIN} Gathering the week from your record.</p></div>`;
  await load(st);
}

async function load(st) {
  const tok = ++st.tok, end = st.end;
  try {
    const [w, note, sugg] = await Promise.all([
      B.api(`/projects/${st.pid}/days?end=${end}`),
      B.api(`/projects/${st.pid}/week_note?end=${end}`),
      st.ai ? B.api(`/projects/${st.pid}/suggestions_for?end=${end}`) : Promise.resolve([]),
    ]);
    if (tok !== st.tok || CURRENT !== st) return;
    Object.assign(st, { w, note, sugg: sugg || [], lit: {}, open: {} });
    draw(st);
  } catch (e) {
    if (tok !== st.tok || CURRENT !== st) return;
    st.root.innerHTML = `<div class="td-wrap wk"><h1 class="td-h">The week</h1>
      <p class="err">${esc(e.message || "The week could not be read.")}</p>
      <button class="ghost sm" data-wk-retry>Try again</button></div>`;
    st.root.querySelector("[data-wk-retry]").onclick = () => load(st);
  }
}

function dayHtml(d) {
  return `<section class="wk-day" aria-label="${esc(dayName(d))}">
    <h2 class="wk-dh">${esc(d.weekday)} <span class="wk-dd">${esc(dayMonth(d.date))}</span></h2>
    ${groups(d.items).map((g) => `<div class="wk-g">
      ${g.experiment_id ? `<button class="wk-t" data-open="${esc(g.experiment_id)}">${esc(g.title || "Untitled entry")}</button>` : `<div class="wk-gt">Outside an entry</div>`}
      <ul class="wk-items">${g.items.map((it) => `<li><span class="wk-k">${esc(KIND_LABEL[it.kind] || it.kind)}</span><span class="wk-x">${esc(it.text)}</span></li>`).join("")}</ul>
    </div>`).join("")}
  </section>`;
}

function draw(st) {
  const { w, note } = st;
  const isNow = st.end >= today();
  const hasRecord = w.days.some((d) => d.items.length);
  const plan = note.body || "";
  st.root.innerHTML = `<div class="td-wrap wk">
    <h1 class="td-h">The week</h1>
    <div class="wk-nav">
      <button class="ghost sm wk-arrow" data-wk-prev aria-label="Previous week" title="Previous week">&#8249;</button>
      <span class="wk-range">${esc(rangeLabel(w.from, w.to))}</span>
      <button class="ghost sm wk-arrow" data-wk-next aria-label="Next week" title="Next week" ${isNow ? "disabled" : ""}>&#8250;</button>
      ${isNow ? "" : `<button class="link" data-wk-now>Back to this week</button>`}
    </div>
    <p class="small muted wk-note">Compiled from your record; nothing is written for you.</p>

    <section class="wk-sum" aria-label="Summary"><ul>${w.summary.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></section>

    <div class="wk-days">${runs(w.days).map((r) => (r.empty ? `<div class="wk-empty">${esc(emptyLine(r.days))}</div>` : dayHtml(r.days[0]))).join("")}</div>

    ${w.next.length ? `<section class="wk-sec">
      <h2 class="wk-h2">Next, as you wrote it</h2>
      <p class="small muted">From the readings on entries you worked on this week.</p>
      <ul class="wk-next">${w.next.map((n) => `<li><button class="wk-t" data-open="${esc(n.experiment_id)}">${esc(n.title || "Untitled entry")}</button>: ${esc(n.step)}</li>`).join("")}</ul>
    </section>` : ""}

    <section class="wk-sec wk-plan">
      <h2 class="wk-h2">Your plan for next week</h2>
      <p class="small muted">Write it however you write. It is saved when you click away.</p>
      <textarea data-wk-plan rows="5" aria-label="Your plan for next week" placeholder="What you mean to do next week, and why">${esc(plan)}</textarea>
      <div class="wk-saved" data-wk-saved aria-live="polite">${note.updated_at ? "Saved" : ""}</div>
    </section>

    ${st.ai ? `<section class="wk-sec wk-ai">
      <h2 class="wk-h2">Suggestions</h2>
      <p class="small muted">An agent reads the week and your plan, and offers a few things to weigh beside it. Each one shows what in your record it rests on. Take what helps; say why when you leave one. Asking again replaces only the ones still open.</p>
      <div class="wk-acts">
        <button class="ai sm" data-wk-suggest>${st.sugg.length ? "Ask again" : "Ask for suggestions"}</button>
        <span class="wk-msg" data-wk-smsg aria-live="polite"></span>
      </div>
      <p class="small muted wk-gate" data-wk-gate></p>
      <div class="err" data-wk-serr></div>
      <div class="wk-sl" data-wk-sl></div>
    </section>` : ""}

    <div class="wk-tools">
      <button class="ghost sm" data-wk-copy>Copy as text</button>
      <button class="ghost sm" data-wk-drive>Save to Google Drive</button>
      <span class="wk-msg" data-wk-msg aria-live="polite"></span>
    </div>
  </div>`;

  const $ = (s) => st.root.querySelector(s);
  const ta = $("[data-wk-plan]"), saved = $("[data-wk-saved]");
  const end = st.end;
  let savedBody = plan, chain = Promise.resolve();

  // The plan is saved on blur, and before anything that leaves the page or asks the agent. Saves run one at a time.
  const savePlan = () => {
    chain = chain.catch(() => {}).then(async () => {
      const body = ta.value;
      if (body === savedBody) return;
      saved.classList.remove("bad");
      saved.textContent = "Saving…";
      try {
        st.note = await B.api(`/projects/${st.pid}/week_note?end=${end}`, "PUT", { body });
        savedBody = body;
        if (ta.value === body) saved.textContent = "Saved";
      } catch (e) {
        saved.classList.add("bad");
        saved.textContent = `Not saved: ${e.message}`;
        throw e;
      }
    });
    return chain;
  };
  ta.addEventListener("input", () => {
    saved.classList.remove("bad");
    saved.textContent = ta.value === savedBody ? (st.note.updated_at ? "Saved" : "") : "Not saved yet";
    gate();
  });
  ta.addEventListener("blur", () => { savePlan().catch(() => {}); });

  // Leaving the week waits for the plan to save, and stays put if it could not.
  const go = async (to) => {
    try { await savePlan(); } catch { ta.focus(); return; }
    st.end = to;
    $(".wk-range").innerHTML = `${SPIN} ${esc(rangeLabel(shiftDay(to, -6), to))}`;
    await load(st);
  };
  $("[data-wk-prev]").onclick = () => go(shiftDay(st.end, -7));
  $("[data-wk-next]").onclick = () => { if (st.end < today()) go(shiftDay(st.end, 7) > today() ? today() : shiftDay(st.end, 7)); };
  const now = $("[data-wk-now]");
  if (now) now.onclick = () => go(today());

  st.root.querySelector(".wk").addEventListener("click", (e) => {
    const b = e.target.closest("[data-open]");
    if (b && st.openEntry) { savePlan().catch(() => {}); st.openEntry(Number(b.dataset.open)); }
  });

  const msg = $("[data-wk-msg]");
  $("[data-wk-copy]").onclick = async () => {
    try { await navigator.clipboard.writeText(weekMarkdown(st.w, ta.value, st.sugg)); msg.textContent = "Copied."; }
    catch { msg.textContent = "Copying did not work here."; }
  };
  $("[data-wk-drive]").onclick = async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    msg.innerHTML = `${SPIN} Saving`;
    try {
      const out = await B.api(`/projects/${st.pid}/brief/to_drive`, "POST", { markdown: weekMarkdown(st.w, ta.value, st.sugg), title: `week, ${st.w.from} to ${st.w.to}` });
      const url = safeUrl(out && out.url);
      msg.innerHTML = url ? `Saved. <a href="${esc(url)}" target="_blank" rel="noopener">Open in Google Docs</a>` : "Saved to Google Drive.";
    } catch (err) { msg.textContent = err.message; }
    finally { btn.disabled = false; }
  };

  function gate() {
    if (!st.ai) return;
    const g = $("[data-wk-gate]"), btn = $("[data-wk-suggest]");
    const why = !hasRecord ? "There is nothing in this week's record for the agent to read." : !ta.value.trim() ? GATE : "";
    g.textContent = why;
    g.hidden = !why;
    if (!btn.dataset.busy) btn.disabled = !!why;
  }

  if (st.ai) {
    const btn = $("[data-wk-suggest]"), smsg = $("[data-wk-smsg]"), serr = $("[data-wk-serr]");
    btn.onclick = async () => {
      serr.textContent = "";
      btn.dataset.busy = "1";
      btn.disabled = true;
      smsg.innerHTML = `${SPIN} Reading your week and your plan`;
      try {
        await savePlan();
        const list = await B.api(`/projects/${st.pid}/days/suggest`, "POST", { end });
        if (CURRENT !== st || st.end !== end) return;
        st.sugg = list || [];
        st.lit = {}; st.open = {};
        smsg.textContent = st.sugg.some((s) => s.status === "open") ? "" : "The agent had nothing to add to your plan.";
        btn.textContent = "Ask again";
        drawSugg(st);
      } catch (e) {
        smsg.textContent = "";
        serr.textContent = e.message;
      } finally {
        delete btn.dataset.busy;
        gate();
      }
    };
    drawSugg(st);
  }
  gate();
}

// ---------- suggestions, redrawn on their own so the plan keeps its place ----------

function sgHtml(st, s) {
  const settled = s.status !== "open";
  const rests = s.cited
    ? `<div class="wk-rest"><span class="wk-lbl">Rests on</span>${esc(s.rests_on)}${s.experiment_id ? ` <button class="link" data-open="${esc(s.experiment_id)}">Open the entry</button>` : ""}</div>`
    : `<div class="wk-rest unc"><span class="wk-lbl">Rests on</span><span class="wk-warn">Nothing that could be found in this week's record.</span>${s.rests_on ? ` The agent quoted: “${esc(s.rests_on)}”` : ""}</div>`;
  const lit = st.lit[s.id];
  const state = s.status === "accepted"
    ? `<div class="wk-state">Accepted${s.kind === "next" && s.todo_id ? ". Added to your to-dos." : "."}${s.reason ? ` ${esc(s.reason)}` : ""}</div>`
    : s.status === "declined" ? `<div class="wk-state">Not now: ${esc(s.reason)}</div>` : "";
  return `<article class="wk-sg${settled ? " settled" : ""}" data-sg="${esc(s.id)}">
    <div class="wk-sg-h"><span class="pill on">${esc(SKIND[s.kind] || s.kind)}</span></div>
    ${s.kind === "reading"
      ? `<p class="wk-sg-t"><span class="wk-lbl">Search</span><span class="wk-q">${esc(s.query)}</span></p>${s.text && s.text !== s.query ? `<p class="small">${esc(s.text)}</p>` : ""}`
      : `<p class="wk-sg-t">${esc(s.text)}</p>`}
    ${s.because ? `<p class="small"><span class="wk-lbl">Because</span>${esc(s.because)}</p>` : ""}
    ${s.differs ? `<p class="small"><span class="wk-lbl">Beside your plan</span>${esc(s.differs)}</p>` : ""}
    ${s.echoes_plan ? `<p class="small wk-warn">Much of this is already in your plan.</p>` : ""}
    ${rests}
    ${s.kind === "reading" ? `<div class="wk-lit" data-sg-lit>${lit || ""}</div>` : ""}
    ${state}
    <div class="wk-acts">
      ${s.kind === "reading" ? `<button class="link" data-sg-search>Search</button>` : ""}
      ${settled ? "" : `<button class="ghost sm" data-sg-accept>${s.kind === "next" ? "Accept, add to to-dos" : "Accept"}</button>
      <button class="ghost sm" data-sg-no ${st.open[s.id] ? "hidden" : ""}>Not now</button>`}
    </div>
    ${settled ? "" : `<div class="wk-why" data-sg-why ${st.open[s.id] ? "" : "hidden"}>
      <input data-sg-reason placeholder="A few words on why not" aria-label="Why not, in a few words" autocomplete="off">
      <button class="ghost sm" data-sg-decline>Save</button>
      <button class="link" data-sg-cancel>Cancel</button>
    </div>`}
    <div class="err" data-sg-err></div>
  </article>`;
}

function drawSugg(st) {
  const box = st.root.querySelector("[data-wk-sl]");
  if (!box) return;
  box.innerHTML = st.sugg.map((s) => sgHtml(st, s)).join("");
  box.onclick = async (e) => {
    const card = e.target.closest("[data-sg]");
    if (!card) return;
    const s = st.sugg.find((x) => String(x.id) === card.dataset.sg);
    if (!s) return;
    const err = card.querySelector("[data-sg-err]");
    const put = async (body, btn) => {
      err.textContent = "";
      if (btn) btn.disabled = true;
      try {
        st.sugg = await B.api(`/suggestions/${s.id}`, "PUT", body);
        delete st.open[s.id];
        drawSugg(st);
      } catch (x) {
        err.textContent = x.message;
        if (btn) btn.disabled = false;
      }
    };
    if (e.target.closest("[data-sg-accept]")) return put({ status: "accepted" }, e.target.closest("button"));
    if (e.target.closest("[data-sg-no]")) {
      st.open[s.id] = true;
      card.querySelector("[data-sg-why]").hidden = false;
      e.target.closest("button").hidden = true;
      card.querySelector("[data-sg-reason]").focus();
      return;
    }
    if (e.target.closest("[data-sg-cancel]")) {
      delete st.open[s.id];
      card.querySelector("[data-sg-why]").hidden = true;
      card.querySelector("[data-sg-no]").hidden = false;
      err.textContent = "";
      return;
    }
    if (e.target.closest("[data-sg-decline]")) {
      const reason = card.querySelector("[data-sg-reason]").value.trim();
      if (reason.split(/\s+/).filter(Boolean).length < 3) { err.textContent = "Say in a few words why not. The reason stays with the suggestion."; return; }
      return put({ status: "declined", reason }, e.target.closest("button"));
    }
    if (e.target.closest("[data-sg-search]")) return search(st, s, card, e.target.closest("button"));
  };
  box.onkeydown = (e) => {
    if (e.key !== "Enter" || !e.target.matches("[data-sg-reason]")) return;
    e.preventDefault();
    e.target.closest("[data-sg]").querySelector("[data-sg-decline]").click();
  };
}

// Literature search through the local helper; Europe PMC in the browser when the helper is not there.
async function search(st, s, card, btn) {
  const out = card.querySelector("[data-sg-lit]");
  const q = s.query || s.text;
  btn.disabled = true;
  out.innerHTML = `<p class="small muted">${SPIN} Searching</p>`;
  let html;
  try {
    const r = await B.api("/literature/search", "POST", { query: q, include_preprints: false, reviews_only: false });
    const res = (r && r.results) || [];
    const who = (a) => (Array.isArray(a) ? a.slice(0, 3).join(", ") + (a.length > 3 ? " and others" : "") : String(a || ""));
    html = res.length
      ? `<ol>${res.slice(0, 8).map((p) => {
          const url = safeUrl(p.url);
          const meta = [who(p.authors), p.year, p.journal, p.in_my_library ? "in your library" : ""].filter(Boolean).join(", ");
          return `<li>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(p.title || "Untitled")}</a>` : esc(p.title || "Untitled")}${meta ? `<div class="tiny muted">${esc(meta)}</div>` : ""}</li>`;
        }).join("")}</ol>${r.query_used && r.query_used !== q ? `<p class="tiny muted">Searched for: ${esc(r.query_used)}</p>` : ""}`
      : `<p class="small muted">Nothing came back for that query. <a href="${esc(pmc(q))}" target="_blank" rel="noopener">Try it on Europe PMC</a></p>`;
  } catch (e) {
    html = `<p class="small muted">${esc(e.message)} <a href="${esc(pmc(q))}" target="_blank" rel="noopener">Search Europe PMC instead</a></p>`;
  }
  btn.disabled = false;
  if (CURRENT !== st) return;
  st.lit[s.id] = html;
  out.innerHTML = html;
}
