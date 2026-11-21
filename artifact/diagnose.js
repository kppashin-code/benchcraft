// How it went, and if it did not: what changed, what you suspect, what the agent suspects
// without seeing your list, and what it turned out to be. Reality keeps the score.
import { diffLine, echo, agentTextOf, ECHO_FLAG, scoreCase } from "./lib/runlogic.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const OUT = [["worked", "Worked"], ["partly", "Partly"], ["failed", "Did not work"]];
const SEC = { "Run sheet": "Run sheet", Reagents: "Reagents", Protocol: "Protocol", Plate: "Plate", Cells: "Cells", When: "When" };

let S = { exp: null, compare: null, against: null, diff: null, open: false, loading: false, showSame: false };

export function renderDiagnosis(e, { ai }) {
  if (S.exp !== e.id) S = { exp: e.id, compare: null, against: null, diff: null, open: false, loading: false, showSame: false };
  const st = (e.outcome || {}).status || "";
  const trouble = st === "partly" || st === "failed";
  const mine = e.suspects.filter((s) => s.by === "me");
  const agent = e.suspects.filter((s) => s.by === "agent");
  const firstAgent = agent.map((s) => s.created_at).sort()[0];
  const score = scoreCase(e);
  return `<div class="card dg" id="diagnosis">
    <div class="dg-head">
      <h3 style="margin:0">How it went</h3>
      <div class="dg-out" role="group" aria-label="How it went">${OUT.map(([k, l]) => `<button class="wt ${st === k ? "on" : ""} dg-${k}" data-out="${k}">${l}</button>`).join("")}</div>
    </div>
    ${st ? `<input class="dg-note" id="dg-note" placeholder="${st === "worked" ? "anything worth noting" : "what you saw, in a line"}" value="${esc((e.outcome || {}).note || "")}">` : `<p class="tiny muted" style="margin:6px 0 0">Mark it once you know. A run that did not work opens the comparison and the suspects.</p>`}

    ${st ? `<div class="dg-step">
      <div class="dg-sh"><span class="dg-n">1</span> What changed${S.diff ? ` <span class="tiny muted">against ${esc(S.diff.b.title)}</span>` : ""}</div>
      ${S.open || trouble ? diffBlock(e) : `<button class="link" id="dg-open">compare with another run</button>`}
    </div>` : ""}

    ${trouble || mine.length || e.cause ? `<div class="dg-step">
      <div class="dg-sh"><span class="dg-n">2</span> Your suspects</div>
      ${mine.length ? `<ol class="dg-list">${mine.map((s) => `<li class="${e.cause && (e.cause.suspect_ids || []).includes(s.id) ? "hit" : ""}">
        <span>${esc(s.text)}</span>${s.check ? `<span class="tiny muted"> check: ${esc(s.check)}</span>` : ""}${e.cause && (e.cause.suspect_ids || []).includes(s.id) ? ` <span class="dg-tag hit">the cause</span>` : ""}
        ${s.after_agent ? `<span class="dg-tag">after the agent's</span>` : ""}
        ${s.after_agent && echo(s.text, agent.map((a) => a.text)) >= 0.5 ? `<span class="dg-tag warn">its words</span>` : ""}</li>`).join("")}</ol>` : ""}
      ${e.cause ? "" : `<div class="dg-add"><input id="dg-sus" placeholder="${mine.length ? "another suspect" : "what do you think went wrong?"}" autocomplete="off">
        <input id="dg-chk" placeholder="how you would check (optional)" autocomplete="off"><button class="ghost sm" id="dg-sus-add">Add</button></div>
        <p class="tiny muted" style="margin:4px 0 0">Kept as written, with the time. Suspects cannot be added once the cause is recorded, so the score cannot be hindsight.</p>`}
    </div>` : ""}

    ${trouble && (ai || agent.length) ? `<div class="dg-step">
      <div class="dg-sh"><span class="dg-n">3</span> The agent's suspects ${agent.length ? `<span class="tiny muted">${firstAgent ? firstAgent.slice(0, 10) : ""}, written without seeing yours</span>` : ""}</div>
      ${agent.length ? `<ol class="dg-list agent">${agent.map((s) => `<li class="${e.cause && (e.cause.suspect_ids || []).includes(s.id) ? "hit" : ""}">
        <span><strong>${esc(s.text)}.</strong> ${esc(s.why || "")}</span>${e.cause && (e.cause.suspect_ids || []).includes(s.id) ? ` <span class="dg-tag hit">the cause</span>` : ""}
        ${s.rests_on ? `<div class="dg-rests">rests on: ${esc(s.rests_on)}</div>` : ""}
        ${s.check ? `<div class="tiny">check: ${esc(s.check)}${s.cost ? ` <span class="chip mini">${esc(s.cost)}</span>` : ""}</div>` : ""}</li>`).join("")}</ol>
        ${(e.agent_silent_on || []).length ? `<div class="tiny muted" style="margin-top:6px">It needed and could not find: ${e.agent_silent_on.map(esc).join("; ")}</div>` : ""}
        <p class="tiny muted" style="margin:6px 0 0">Read each one against its "rests on" line. If that line is wrong, the suspect falls with it.</p>`
      : e.cause ? "" : `<button class="ai sm" id="dg-agent" ${mine.length ? "" : "disabled"}>Ask the agent for its suspects</button>
        <div class="tiny muted" style="margin-top:6px">${mine.length ? "It reads the record and the comparison. It does not see your list, so the two can be scored against what it turns out to be." : "Name at least one suspect of your own first. The agent's list sits beside yours, never before it."}</div>`}
    </div>` : ""}

    ${(mine.length || agent.length || e.cause) ? `<div class="dg-step">
      <div class="dg-sh"><span class="dg-n">${trouble && (ai || agent.length) ? 4 : 3}</span> What it turned out to be</div>
      ${e.cause ? `<div class="dg-cause"><div>${esc(e.cause.text)}</div>${e.cause.how ? `<div class="tiny muted">found by: ${esc(e.cause.how)}</div>` : ""}
        <div class="tiny muted">recorded ${esc(e.cause.created_at.slice(0, 10))}</div></div>
        ${score ? `<div class="dg-score">${scoreLine(score)}</div>` : ""}`
      : `<p class="tiny muted" style="margin:0 0 6px">Come back when you know. Tick the suspects that named it, or say what it was if none did.</p>
        <div class="dg-pick">${[...mine, ...agent].map((s) => `<label class="dg-opt"><input type="checkbox" value="${s.id}"> <span class="pill ${s.by === "agent" ? "on" : "mine"}">${s.by === "agent" ? `agent #${s.rank}` : "you"}</span> ${esc(s.text)}</label>`).join("")}</div>
        <input id="dg-cause" placeholder="what it was, if none of these" autocomplete="off">
        <input id="dg-how" placeholder="how you found out" autocomplete="off" style="margin-top:5px">
        <button class="sm" id="dg-cause-go" style="margin-top:8px">Record the cause</button>`}
    </div>` : ""}
    <div class="err tiny" id="dg-err"></div>
  </div>`;
}

function scoreLine(c) {
  const you = c.you ? "You had it." : c.you_after ? "You named it, but only after the agent's list." : "Your list did not have it.";
  const agent = !c.asked_agent ? "The agent was not asked." : c.agent ? `The agent had it${c.agent_rank ? ` at number ${c.agent_rank}` : ""}.` : "The agent's list did not have it.";
  const blind = c.blind || (!c.you && !c.agent && !c.you_after) ? " Nobody suspected it. That makes it the most useful kind of finding: add it to the run sheet or the protocol so it is checked next time." : "";
  return `${you} ${agent}${blind}`;
}

function diffBlock(e) {
  if (!S.compare) return `<div class="tiny muted">loading the runs to compare with…</div>`;
  if (!S.compare.candidates.length) return `<p class="tiny muted">This is the only run so far, so there is nothing to compare it with.</p>`;
  const opts = S.compare.candidates.map((c) => `<option value="${c.id}" ${c.id === S.against ? "selected" : ""}>${esc(c.title)} (${c.date}${c.outcome ? `, ${c.outcome}` : ""})${c.same_series ? "" : " · other series"}</option>`).join("");
  const d = S.diff;
  let body = `<div class="tiny muted">${S.loading ? "comparing…" : ""}</div>`;
  if (d && !S.loading) {
    const changed = d.rows.filter((r) => !r.same && !r.info);
    const same = d.rows.filter((r) => r.same);
    const parts = Object.entries(d.by).map(([k, n]) => `${n} in ${(SEC[k] || k).toLowerCase()}`);
    body = `<p class="dg-sum">${changed.length ? `<strong>${changed.length} thing${changed.length === 1 ? "" : "s"} differ</strong>: ${parts.join(", ")}.` : "<strong>Nothing recorded differs.</strong> If the runs really were the same, the difference is in something not on the run sheet."}
        ${d.unrecorded ? ` ${d.unrecorded} of them are a blank in one run, which is itself worth knowing.` : ""}</p>
      ${changed.length ? `<div class="dscroll"><table class="dg-diff"><thead><tr><th></th><th>this run</th><th>${esc(d.b.title)}${d.b.outcome ? ` <span class="tiny muted">(${esc(d.b.outcome)})</span>` : ""}</th><th></th></tr></thead><tbody>
        ${changed.map((r, i) => `<tr class="${r.missing ? "miss" : ""}"><th><span class="dg-sec">${esc(SEC[r.section] || r.section)}</span>${esc(r.key)}</th>
          <td>${r.a ? esc(r.a) : `<span class="muted">not recorded</span>`}</td><td>${r.b ? esc(r.b) : `<span class="muted">not recorded</span>`}</td>
          <td>${e.cause ? "" : `<button class="link" data-sus="${i}">suspect this</button>`}</td></tr>`).join("")}
      </tbody></table></div>` : ""}
      ${same.length ? `<button class="link" id="dg-same">${S.showSame ? "hide" : "show"} the ${same.length} that match</button>
        ${S.showSame ? `<div class="dg-same">${same.map((r) => `<span><span class="muted">${esc(r.key)}:</span> ${esc(r.a)}</span>`).join("")}</div>` : ""}` : ""}`;
  }
  return `<div class="dg-pickrun"><select id="dg-against" aria-label="Run to compare with">${opts}</select></div>${body}`;
}

// Loads the comparison lazily, then repaints just the card.
async function loadDiff(e, api, repaint, against) {
  if (!S.compare) {
    S.compare = await api(`/experiments/${e.id}/compare`);
    S.against = S.compare.reference_id;
  }
  if (against) S.against = against;
  if (!S.against) { repaint(); return; }
  S.loading = true; repaint();
  S.diff = await api(`/experiments/${e.id}/diff?against=${S.against}`);
  S.loading = false; repaint();
}

export function wireDiagnosis(root, e, { api, ai, done }) {
  const card = root.querySelector("#diagnosis");
  if (!card) return;
  const err = (x) => { const el = card.querySelector("#dg-err"); if (el) el.textContent = x.message || x; };
  const repaint = () => {
    const fresh = card.ownerDocument.querySelector("#diagnosis");
    if (!fresh) return;
    const tmp = document.createElement("div");
    tmp.innerHTML = renderDiagnosis(e, { ai });
    fresh.replaceWith(tmp.firstElementChild);
    wireDiagnosis(root, e, { api, ai, done });
  };
  const run = async (fn) => { try { await fn(); } catch (x) { err(x); } };
  card.querySelectorAll("[data-out]").forEach((b) => b.onclick = () => run(async () => {
    const status = e.outcome && e.outcome.status === b.dataset.out ? "" : b.dataset.out;
    if (!status && (e.suspects.length || e.cause)) { err("This run has suspects recorded, so its outcome stays marked."); return; }
    await done(await api(`/experiments/${e.id}/outcome`, "PUT", { status, note: (card.querySelector("#dg-note") || {}).value || "" }));
  }));
  const note = card.querySelector("#dg-note");
  if (note) note.onchange = () => run(async () => { e = await api(`/experiments/${e.id}/outcome`, "PUT", { status: e.outcome.status, note: note.value }); });
  const st = (e.outcome || {}).status || "";
  const showDiff = st === "partly" || st === "failed" || S.open;
  if (st && showDiff && !S.compare) run(() => loadDiff(e, api, repaint));
  const open = card.querySelector("#dg-open");
  if (open) open.onclick = () => { S.open = true; run(() => loadDiff(e, api, repaint)); };
  const ag = card.querySelector("#dg-against");
  if (ag) ag.onchange = () => run(() => loadDiff(e, api, repaint, +ag.value));
  const same = card.querySelector("#dg-same");
  if (same) same.onclick = () => { S.showSame = !S.showSame; repaint(); };
  const addSus = (text, check, fromDiff) => run(async () => done(await api(`/experiments/${e.id}/suspects`, "POST", { text, check, from_diff: fromDiff })));
  card.querySelectorAll("[data-sus]").forEach((b) => b.onclick = () => {
    const r = S.diff.rows.filter((x) => !x.same && !x.info)[+b.dataset.sus];
    addSus(diffLine(r), "", true);
  });
  const sa = card.querySelector("#dg-sus-add");
  if (sa) {
    const go = () => { const t = card.querySelector("#dg-sus").value.trim(); if (t) addSus(t, card.querySelector("#dg-chk").value.trim(), false); };
    sa.onclick = go;
    card.querySelector("#dg-sus").onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); go(); } };
  }
  const agb = card.querySelector("#dg-agent");
  if (agb) agb.onclick = () => run(async () => {
    agb.disabled = true; agb.textContent = "Reading the record…";
    try { await done(await api(`/experiments/${e.id}/agent_suspects`, "POST")); }
    catch (x) { agb.disabled = false; agb.textContent = "Ask the agent for its suspects"; throw x; }
  });
  const cg = card.querySelector("#dg-cause-go");
  if (cg) cg.onclick = () => run(async () => {
    const ids = [...card.querySelectorAll(".dg-pick input:checked")].map((x) => +x.value);
    done(await api(`/experiments/${e.id}/cause`, "POST", { suspect_ids: ids, text: card.querySelector("#dg-cause").value, how: card.querySelector("#dg-how").value }));
  });
}

// Before a reading is saved: how much of it is the agent's wording.
export function echoOf(e, text) {
  const theirs = agentTextOf(e).map((t) => t.text);
  return theirs.length ? echo(text, theirs) : 0;
}
export { ECHO_FLAG };
