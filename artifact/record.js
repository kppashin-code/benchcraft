// Track record: who named what actually went wrong, you or the agent, scored against what it turned
// out to be rather than against what sounded right. And the quiet signs of handing your judgement over.
import * as B from "./lib/backend.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function showRecord(root, pid, { openEntry, ai }) {
  root.innerHTML = `<div class="td-wrap"><h1 class="td-h">Track record</h1><p class="small muted">Adding it up…</p></div>`;
  let t, folders = [];
  try { [t, folders] = await Promise.all([B.api(`/projects/${pid}/track_record`), B.api(`/projects/${pid}/folders`)]); }
  catch (e) { root.innerHTML = `<div class="td-wrap"><h1 class="td-h">Track record</h1><div class="err">${esc(e.message)}</div></div>`; return; }
  const frac = (a, b) => (b ? `${a}<span class="tr-of"> of ${b}</span>` : `<span class="tr-of">none yet</span>`);
  const s = t.signals;
  const sig = [];
  const link = (xs) => xs.slice(0, 6).map((x) => `<button class="link" data-go="${x.experiment_id}">${esc(x.title)}</button>`).join(", ") + (xs.length > 6 ? ` and ${xs.length - 6} more` : "");
  if (s.thin_sheets.length) sig.push(["attn", `${s.thin_sheets.length} run${s.thin_sheets.length === 1 ? "" : "s"} in the last 30 days ${s.thin_sheets.length === 1 ? "has" : "have"} fewer than three things on the run sheet. When one fails, there will be little to compare.`, link(s.thin_sheets)]);
  if (s.one_suspect_then_agent.length) sig.push(["attn", `In ${s.one_suspect_then_agent.length} run${s.one_suspect_then_agent.length === 1 ? "" : "s"} you named a single suspect, then asked the agent. One is the minimum, not the habit.`, link(s.one_suspect_then_agent)]);
  if (s.adopted.length) sig.push(["attn", `${s.adopted.length} of your suspects, written after the agent's, repeat its words. They are scored as the agent's, not yours.`, link(s.adopted)]);
  if (s.echoes.length) sig.push(["attn", `${s.echoes.length} reading${s.echoes.length === 1 ? "" : "s"} share a third or more of their wording with the agent's opinion.`, link(s.echoes)]);
  if (s.own_per_run.earlier != null && s.own_per_run.recent != null && s.own_per_run.runs >= 4 && s.own_per_run.recent < s.own_per_run.earlier - 0.4)
    sig.push(["attn", `You are naming fewer suspects of your own: ${s.own_per_run.earlier} a run earlier on, ${s.own_per_run.recent} lately.`, ""]);
  if (s.unreasoned) sig.push(["attn", `${s.unreasoned} second-opinion point${s.unreasoned === 1 ? "" : "s"} weighed without a reason. The reason is the part worth keeping.`, ""]);
  const m = s.moved_by_model;
  if (m && m.weighed >= 5 && m.moved / m.weighed >= 0.8) sig.push(["attn", `The agent's points moved you ${m.moved} times out of ${m.weighed}. Agreeing that often is worth a second look, whoever it is.`, ""]);
  if (!sig.length) sig.push(["ok", "Nothing to flag. Your own suspects come first, your reasons are written down, and your readings are in your own words.", ""]);

  const caseRow = (c) => `<tr>
    <td class="tr-d">${esc(c.date)}</td>
    <td><button class="link tr-t" data-go="${c.experiment_id}">${esc(c.title)}</button><div class="small">${esc(c.cause)}</div></td>
    <td class="tr-m">${c.you ? `<span class="tr-hit">named it</span>` : c.you_after ? `<span class="tr-late">after the agent</span>` : `<span class="tr-miss">missed</span>`}</td>
    <td class="tr-m">${!c.asked_agent ? `<span class="tr-na">not asked</span>` : c.agent ? `<span class="tr-hit">#${c.agent_rank || "?"}</span>` : `<span class="tr-miss">missed</span>`}</td>
  </tr>`;

  root.innerHTML = `<div class="td-wrap tr">
    <h1 class="td-h">Track record</h1>
    <p class="tr-lede">Who named what actually went wrong: you, the agent, or nobody. Scored against the cause once you found it,
      never against what sounded convincing. Suspects are sealed when written, so none of this can be hindsight.</p>

    <div class="tr-board">
      <div class="tr-cell"><div class="tr-k">You named the cause</div><div class="tr-v">${frac(t.you, t.total)}</div>
        <div class="tiny muted">before seeing the agent's list</div></div>
      <div class="tr-cell"><div class="tr-k">The agent named it</div><div class="tr-v">${frac(t.agent, t.asked)}</div>
        <div class="tiny muted">${t.asked ? `of the runs it was asked about${t.mean_agent_rank ? `, at number ${t.mean_agent_rank} on average` : ""}` : "ask it on a run that did not work"}</div></div>
      <div class="tr-cell"><div class="tr-k">Nobody suspected it</div><div class="tr-v">${frac(t.nobody, t.total)}</div>
        <div class="tiny muted">blind spots, the most useful list here</div></div>
    </div>

    ${t.asked ? `<p class="tr-honest">${t.only_agent ? `The agent named <strong>${t.only_agent}</strong> cause${t.only_agent === 1 ? "" : "s"} you did not.` : "The agent has not yet named a cause you missed."}
      ${t.only_you ? ` You named <strong>${t.only_you}</strong> it did not.` : ""} That difference, on your own bench, is the only measure of what it adds.
      A good record earns it a hearing, not your agreement: being right before is also how persuasion works.</p>` : ""}

    <section class="tr-sec"><h2 class="tr-h">Thinking for yourself</h2>
      <p class="small muted" style="margin-top:-4px">What the notebook notices about how you are using the agent. Each line says what it saw.</p>
      <ul class="tr-sig">${sig.map(([k, text, l]) => `<li class="${k}"><span>${text}</span>${l ? `<div class="tiny">${l}</div>` : ""}</li>`).join("")}</ul>
    </section>

    <section class="tr-sec"><h2 class="tr-h">Causes found</h2>
      ${t.cases.length ? `<div class="dscroll"><table class="tr-tab"><thead><tr><th>found</th><th>run and cause</th><th>you</th><th>agent</th></tr></thead>
        <tbody>${t.cases.map(caseRow).join("")}</tbody></table></div>`
        : `<p class="small muted">None yet. When a run does not work, mark it on the entry, name your suspects, and record the cause once you know. It builds into a record of what goes wrong in your hands and why, which is the record no paper and no model has.</p>`}
    </section>

    ${t.blind_spots.length ? `<section class="tr-sec"><h2 class="tr-h">Blind spots</h2>
      <p class="small muted" style="margin-top:-4px">Causes neither of you suspected. Each is a line worth adding to a run sheet or a protocol so it gets checked next time.</p>
      <ul class="tr-blind">${t.blind_spots.map((c) => `<li><strong>${esc(c.cause)}</strong> <span class="tiny muted">${esc(c.title)}, ${esc(c.date)}</span></li>`).join("")}</ul></section>` : ""}

    <section class="tr-sec"><h2 class="tr-h">Take it with you</h2>
      <p class="small muted" style="margin-top:-4px">Your runs as an ASTRA analysis, the schema Lightcone Research uses for transparent research: each run sheet variable a decision, each run a universe file, each cause you found a finding, and the run table as its input. It passes the astra validator, reads alongside computational work, and is structured enough for a robot or a lab system to use.</p>
      <div class="row" style="flex-wrap:wrap;gap:8px">
        <select id="tr-series" style="width:auto;min-width:220px"><option value="">the whole project</option>${folders.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join("")}</select>
        <button class="ghost sm" id="tr-astra">Download for ASTRA (.zip)</button>
        <button class="ghost sm" id="tr-lib">Download the failure library (JSON)</button>
        <span class="tiny muted" id="tr-msg"></span>
      </div>
    </section>
  </div>`;

  root.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => openEntry(+b.dataset.go));
  const msg = (x) => { root.querySelector("#tr-msg").textContent = x; };
  root.querySelector("#tr-astra").onclick = async () => {
    try {
      const f = root.querySelector("#tr-series").value;
      const out = await B.api(`/projects/${pid}/astra${f ? `?folder=${f}` : ""}`);
      await B.saveAstra(out);
      msg(`${out.runs} run${out.runs === 1 ? "" : "s"} exported`);
    } catch (e) { msg(e.message); }
  };
  root.querySelector("#tr-lib").onclick = async () => {
    try {
      const lib = { benchcraft_failure_library: 1, exported_at: new Date().toISOString(), causes: t.cases.map((c) => ({ run: c.title, found: c.date, cause: c.cause, named_by_researcher: c.you, named_by_agent: c.agent, agent_rank: c.agent_rank, blind_spot: c.blind || (!c.you && !c.agent && !c.you_after) })) };
      await B.saveText("failure-library.json", JSON.stringify(lib, null, 2), "application/json");
      msg(`${t.cases.length} cause${t.cases.length === 1 ? "" : "s"} exported`);
    } catch (e) { msg(e.message); }
  };
}
