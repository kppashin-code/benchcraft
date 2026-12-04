// The supervisor brief, opened from the Tools menu. (The decision graph is now the decision map, map.js.)
import * as B from "./lib/backend.js";
import { openSlides } from "./slides.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const SPIN = `<span class="spin"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6" opacity=".25"/>
  <path d="M8 2a6 6 0 0 1 6 6"/></svg></span>`;

let PROJECT = null, EXP = null, FOLDERS = [], AI = false;

export function showBrief(ctx) {
  ({ PROJECT, EXP, FOLDERS, AI } = ctx);
  return openBrief();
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
