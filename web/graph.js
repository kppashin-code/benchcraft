// The supervisor brief and the decision graph, opened from the Tools menu.
import * as B from "./lib/backend.js";
import { openSlides } from "./slides.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const SPIN = `<span class="spin"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6" opacity=".25"/>
  <path d="M8 2a6 6 0 0 1 6 6"/></svg></span>`;

let PROJECT = null, EXP = null, FOLDERS = [], AI = false, openExperiment = null;

export function showBrief(ctx) {
  ({ PROJECT, EXP, FOLDERS, AI } = ctx);
  return openBrief();
}

export function showGraph(ctx) {
  ({ PROJECT, openExperiment } = ctx);
  return openGraph();
}

async function api(path, method = "GET", body) {
  return B.api(path, method, body);
}

const openBrief = async () => {
  $("#modal-body").innerHTML = `<h2>Supervisor brief</h2>
    <p class="small muted">${SPIN} Assembling from your record</p>`;
  modal.showModal();
  try {
    const { markdown } = await api(`/projects/${PROJECT.id}/brief`);
    $("#modal-body").innerHTML = `<h2>Supervisor brief</h2>
      <div class="brief">${esc(markdown).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</div>
      <div class="row" style="margin-top:14px;flex-wrap:wrap">
        <button id="brief-drive">Save to Google Drive</button>
        <button class="ghost" id="brief-slides">Make slides</button>
        <span class="tiny muted" id="brief-msg"></span>
      </div>`;
    $("#brief-drive").onclick = async () => {
      $("#brief-msg").textContent = "Saving…";
      try {
        const out = await api(`/projects/${PROJECT.id}/brief/to_drive`, "POST", { markdown });
        $("#brief-msg").innerHTML = out.url ? `Saved. <a href="${esc(out.url)}" target="_blank" rel="noopener">Open in Google Docs</a>` : "Saved to your Drive.";
      } catch (e) { $("#brief-msg").textContent = e.message; }
    };
    $("#brief-slides").onclick = () => openSlides(PROJECT, EXP, FOLDERS, AI);
  } catch (e) {
    $("#modal-body").innerHTML = `<h2>Supervisor brief</h2><div class="err">${esc(e.message)}</div>`;
  }
};

const openGraph = async () => {
  const [g, cal] = await Promise.all([
    api(`/projects/${PROJECT.id}/graph`),
    api(`/projects/${PROJECT.id}/calibration`),
  ]);
  const byParent = {};
  g.nodes.forEach(n => (byParent[n.parent || 0] ||= []).push(n));
  const draw = (pid, depth) => (byParent[pid] || []).map(n => {
    const move = n.confidence_after != null && n.confidence_after !== n.confidence
      ? ` <span class="chip mini">${n.confidence} to ${n.confidence_after}</span>` : "";
    return `<div style="margin-left:${depth * 20}px;padding:7px 0;${depth ? "border-left:1px solid var(--rule);padding-left:13px" : ""}">
      <strong>${esc(n.title)}</strong>${n.confidence != null
        ? ` <span class="conf muted small">confidence ${n.confidence}</span>` : ""}${move}
      ${n.stance ? ` <span class="chip mini">${esc(n.stance)}</span>` : ""}
      ${!n.challenged ? ` <span class="chip mini">unchallenged</span>` : ""}
    </div>${draw(n.id, depth + 1)}`;
  }).join("");

  const stances = Object.entries(cal.stance_counts || {});
  const pending = g.awaiting_verdict || [];
  $("#modal-body").innerHTML = `<h2>Decision graph</h2>
    ${draw(0, 0) || "<div class='small muted'>No experiments yet.</div>"}
    <h3 style="margin-top:22px">Calibration</h3>
    ${cal.resolved_n
      ? `<div class="small">${cal.resolved_n} resolved call${cal.resolved_n > 1 ? "s" : ""}.
         Brier score <strong>${cal.brier_score}</strong></div>
         ${Object.entries(cal.buckets).map(([k, b]) =>
           `<div class="small">Said ${k}: right ${b.mean_actual}% of the time
            <span class="muted">(n=${b.n}, gap ${b.gap > 0 ? "+" : ""}${b.gap})</span></div>`).join("")}`
      : `<div class="small muted">Nothing resolved yet.</div>`}
    ${stances.length ? `<h3 style="margin-top:18px">After being challenged</h3>
      <div class="small">${stances.map(([s, n]) => `${s}: ${n}`).join(", ")}</div>` : ""}
    ${pending.length ? `<h3 style="margin-top:22px">Awaiting a verdict</h3>
      ${pending.map(x => `<div class="small" style="padding:4px 0">
        <button class="link" data-goto="${x.commitment_id}">${esc(x.title)}</button>
        <span class="muted">stated ${x.confidence}</span>
      </div>`).join("")}` : ""}`;
  $("#modal-body").querySelectorAll("[data-goto]").forEach(el => el.onclick = async () => {
    const node = g.nodes.find(n => n.commitment_id === +el.dataset.goto);
    modal.close();
    if (node) await openExperiment(node.id);
  });
  modal.showModal();
};
