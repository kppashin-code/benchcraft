// Slides from the record: the model lays them out, the page draws charts from the real files.
import * as B from "./lib/backend.js";
import * as platform from "./lib/platform.js";
import { TEMPLATES, templateOf, templateName, shortDate, slideLine, slideCount, suggestionsInput, checkSuggestions, readSuggestions } from "./lib/deck.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const $ = (s, root = document) => root.querySelector(s);
const INK = "021C45", INK2 = "3F5873", PAPER = "F2F6F3", LINE = "D3DFD8";
const SERIES = ["1D6F78", "1A56B8", "5AA9E6", "24664F"];

let DECK = null, CTX = null, DECK_ID = null, BODY = {}, TPL = "plain";

const SPIN = `<span class="spin"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6" opacity=".25"/>
  <path d="M8 2a6 6 0 0 1 6 6"/></svg></span>`;

// Small drawings of each template, in the page's own colours.
const THUMB = {
  plain: `<span class="sl-thumb"><i class="t"></i><i class="r"></i><i class="l"></i><i class="l s"></i></span>`,
  lab: `<span class="sl-thumb two"><i class="t"></i><span><i class="l"></i><i class="l s"></i></span><i class="box"></i></span>`,
};

export function openSlides(project, exp, folders, ai) {
  CTX = { project, exp, folders, ai };
  const modal = document.getElementById("modal");
  modal.classList.add("wide");
  const folder = exp && exp.folder_id ? folders.find((f) => f.id === exp.folder_id) : null;
  $("#modal-body").innerHTML = `<div class="bn sl">
    <div class="bn-head"><h2>Slides</h2>${ai ? `<button class="ai" id="sl-go">Make slides</button>` : `<button class="ghost" id="sl-ai">Turn on assistance</button>`}</div>
    <div class="sl-from"><label for="sl-scope">From</label>
    <select id="sl-scope">
      ${exp ? `<option value="exp">This entry: ${esc(exp.title)}</option>` : ""}
      ${folder ? `<option value="folder">This folder: ${esc(folder.name)}</option>` : ""}
      ${folders.filter((f) => !folder || f.id !== folder.id).map((f) => `<option value="f${f.id}">Folder: ${esc(f.name)}</option>`).join("")}
      <option value="project">Everything in ${esc(project.name)}</option>
    </select></div>
    <h3 class="sl-h">Template</h3>
    <div class="sl-tpls" role="radiogroup" aria-label="Template">
      ${TEMPLATES.map((t) => `<button class="sl-tpl${t.id === TPL ? " on" : ""}" role="radio" aria-checked="${t.id === TPL}" data-tpl="${t.id}">${THUMB[t.id]}<span>${esc(t.name)}</span></button>`).join("")}
    </div>
    <div class="err" id="sl-err"></div>
    <div id="sl-decks"></div>
  </div>`;
  const turnOn = $("#sl-ai");
  if (turnOn) turnOn.onclick = () => {
    const sw = document.getElementById("btn-ai");
    if (sw.disabled) { modal.close(); document.getElementById("btn-settings").click(); return; }
    sw.click();
    setTimeout(() => openSlides(project, exp, folders, sw.getAttribute("aria-pressed") === "true"), 400);
  };
  if (!modal.open) modal.showModal();
  DECK_ID = null;
  document.querySelectorAll("[data-tpl]").forEach((b) => b.onclick = () => {
    TPL = b.dataset.tpl;
    document.querySelectorAll("[data-tpl]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", String(x === b)); });
  });
  B.api(`/projects/${project.id}/decks`).then((ds) => {
    if (!ds.length || !$("#sl-decks")) return;
    $("#sl-decks").innerHTML = `<h3 class="sl-h">Your decks</h3><div class="bn-list">${ds.map((d) => `<button class="bn-row sl-deck" data-deck="${d.id}">
      <span class="bn-name"><span>${esc(d.title)}</span><span class="tiny muted">${esc(templateName(templateOf(d.deck)))}</span></span>
      <span class="sl-date">${esc(shortDate(d.updated_at))}</span></button>`).join("")}</div>`;
    document.querySelectorAll("[data-deck]").forEach((b) => b.onclick = () => {
      const d = ds.find((x) => x.id === +b.dataset.deck);
      DECK = d.deck; DECK_ID = d.id; BODY = d.scope || {};
      preview();
    });
  }).catch(() => {});
  const go = $("#sl-go");
  if (go) go.onclick = async () => {
    const v = $("#sl-scope").value;
    const body = v === "exp" ? { experiment_id: exp.id } : v === "folder" ? { folder_id: folder.id } : v.startsWith("f") ? { folder_id: Number(v.slice(1)) } : {};
    go.disabled = true; go.innerHTML = `${SPIN} Laying them out…`; $("#sl-err").textContent = "";
    try {
      DECK = { ...(await B.api(`/projects/${project.id}/slides`, "POST", body)), template: TPL };
      BODY = body;
      const ds = await B.api(`/projects/${project.id}/decks`, "POST", { deck: DECK, scope: body });
      DECK_ID = ds[0] && ds[0].id;
      return preview();
    }
    catch (e) { $("#sl-err").textContent = e.message; }
    go.disabled = false; go.textContent = "Make slides";
  };
}

// The deck: its slides, the Draft label, and with agentic assistance on, the suggestions beside it.
function preview() {
  const tpl = templateOf(DECK);
  $("#modal-body").innerHTML = `
    <nav class="dc-crumb"><button class="link" id="sl-back">Slides</button><span aria-hidden="true">/</span><span>${esc(DECK.title)}</span></nav>
    <div class="sl-top"><h2>${esc(DECK.title)}</h2><span class="pill">Draft</span></div>
    <p class="small muted sl-meta">${esc(templateName(tpl))} · ${slideCount(DECK)} ${slideCount(DECK) === 1 ? "slide" : "slides"}</p>
    <div class="sl-body${CTX.ai ? "" : " solo"}">
      <div class="bn-list"><div class="sl-row"><span class="sl-n">1</span>
        <span class="bn-name"><span>${esc(DECK.title)}</span><span class="tiny muted">${esc(DECK.subtitle || "Cover")}</span></span></div>${DECK.slides.map((s, i) => `<div class="sl-row"><span class="sl-n">${i + 2}</span>
        <span class="bn-name"><span>${esc(s.title)}</span><span class="tiny muted">${esc(slideLine(s))}</span></span></div>`).join("")}</div>
      ${CTX.ai ? `<aside class="ai-block sl-side" id="sl-side"><div class="who">Suggested</div><div id="sl-sugg" class="small">${SPIN}</div></aside>` : ""}
    </div>
    <div class="sl-acts">
      <button id="sl-dl">Download .pptx</button>
      <button class="ghost" id="sl-drive">Save to Drive</button>
      ${CTX.ai && DECK_ID ? `<button class="quiet" id="sl-upd">Update</button>` : ""}
    </div>
    <p class="tiny muted sl-msg" id="sl-msg"></p>`;
  $("#sl-back").onclick = () => openSlides(CTX.project, CTX.exp, CTX.folders, CTX.ai);
  $("#sl-drive").onclick = async () => {
    const msg = $("#sl-msg");
    msg.textContent = "Saving…";
    try {
      const pptx = await build();
      const out = DECK_ID
        ? await B.api(`/decks/${DECK_ID}/to_drive`, "POST", { base64: await pptx.write({ outputType: "base64" }) })
        : await B.api("/slides/to_drive", "POST", { title: DECK.title, base64: await pptx.write({ outputType: "base64" }) });
      msg.innerHTML = out.url ? `Saved. <a href="${esc(out.url)}" target="_blank" rel="noopener">Open in Google Slides</a>. Any earlier copy moved to "Benchcraft, earlier versions".` : "Saved to your Drive.";
    } catch (e) { msg.textContent = e.message; }
  };
  $("#sl-dl").onclick = async () => {
    const msg = $("#sl-msg");
    try {
      const d = await platform.use("downloads");
      if (!d) { msg.textContent = "Downloads are not available here."; return; }
      const pptx = await build();
      await d.save({ filename: `${DECK.title.replace(/[^\w -]+/g, "").trim() || "slides"}.pptx`, data: await pptx.write({ outputType: "blob" }) });
    } catch (e) { msg.textContent = e.message || "Not saved."; }
  };
  const upd = $("#sl-upd");
  if (upd) upd.onclick = async () => {
    upd.disabled = true; upd.innerHTML = `${SPIN} Updating…`; $("#sl-msg").textContent = "";
    try {
      DECK = { ...(await B.api(`/projects/${CTX.project.id}/slides`, "POST", { ...BODY, deck_id: DECK_ID })), template: tpl };
      await B.api(`/projects/${CTX.project.id}/decks`, "POST", { id: DECK_ID, deck: DECK, scope: BODY });
      return preview();
    } catch (e) { $("#sl-msg").textContent = e.message; upd.disabled = false; upd.textContent = "Update"; }
  };
  if (CTX.ai) suggest();
}

async function suggest() {
  const deck = DECK, id = DECK_ID, box = () => (DECK === deck && DECK_ID === id ? $("#sl-sugg") : null);
  let s = deck.suggested;
  if (!s) {
    try { s = readSuggestions(await B.askJSON(suggestionsInput(deck), checkSuggestions)); }
    catch (e) { if (box()) box().textContent = e.message; return; }
    // Saved only if this is still the deck on screen, unchanged since the request started.
    if (DECK !== deck || DECK_ID !== id) return;
    deck.suggested = s;
    if (id) B.api(`/projects/${CTX.project.id}/decks`, "POST", { id, deck, scope: BODY }).catch(() => {});
  }
  const el = box();
  if (!el) return;
  const part = (t, xs) => (xs.length ? `<div class="sl-sub">${t}</div><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "");
  el.innerHTML = part("Visualisations", s.visualisations) + part("Questions to ask", s.questions) || "Nothing to suggest.";
}

async function chartData(c) {
  const rows = await B.datasetRows(c.dataset_id);
  const header = rows[0] || [];
  const idx = c.columns.map((n) => header.indexOf(n)).filter((i) => i >= 0);
  const body = rows.slice(1);
  const nums = (i) => body.map((r) => Number(r[i])).filter(Number.isFinite);
  if (c.kind === "line") {
    const n = Math.min(200, body.length);
    return idx.map((i) => ({ name: header[i], labels: Array.from({ length: n }, (_, k) => String(k + 1)), values: body.slice(0, n).map((r) => Number(r[i]) || 0) }));
  }
  const means = idx.map((i) => { const v = nums(i); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; });
  return [{ name: "mean", labels: idx.map((i) => header[i]), values: means.map((m) => Math.round(m * 1000) / 1000) }];
}

// The .pptx, in the deck's template. Plain: white, one typeface, a rule under each title.
// Lab meeting: the paper ground, a navy band on the cover, and the project and slide number in each footer.
async function build() {
  if (!window.PptxGenJS) throw new Error("The slide library did not load.");
  const pptx = new window.PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = DECK.title;
  const lab = templateOf(DECK) === "lab";
  const ground = lab ? PAPER : "FFFFFF";
  const head = { fontFace: lab ? "Georgia" : "Arial", color: INK, bold: true };
  const body = { fontFace: "Arial", color: INK };

  const cover = pptx.addSlide();
  cover.background = { color: ground };
  if (lab) cover.addShape(pptx.ShapeType.rect, { x: 0, y: 6.9, w: 13.33, h: 0.6, fill: { color: INK } });
  cover.addText(DECK.title, { ...head, x: 0.8, y: 2.4, w: 11.7, h: 1.4, fontSize: 40 });
  if (DECK.subtitle) cover.addText(DECK.subtitle, { ...body, color: INK2, x: 0.8, y: 3.8, w: 11.7, h: 0.6, fontSize: 18 });

  let n = 1;
  for (const s of DECK.slides) {
    const sl = pptx.addSlide();
    sl.background = { color: ground };
    n += 1;
    if (lab) {
      sl.addText(CTX.project.name, { ...body, color: INK2, x: 0.6, y: 7.0, w: 10, h: 0.3, fontSize: 10 });
      sl.addText(String(n), { ...body, color: INK2, x: 11.9, y: 7.0, w: 0.8, h: 0.3, fontSize: 10, align: "right" });
    }
    sl.addText(s.title, { ...head, x: 0.6, y: 0.35, w: 12.1, h: 0.9, fontSize: 28 });
    sl.addShape(pptx.ShapeType.line, { x: 0.6, y: 1.25, w: 12.1, h: 0, line: { color: LINE, width: 1 } });
    const hasChart = !!s.chart || !!s.figure;
    if (s.bullets.length) {
      sl.addText(s.bullets.map((b) => ({ text: b, options: { bullet: { indent: 18 }, paraSpaceAfter: 8 } })),
        { ...body, x: 0.6, y: 1.5, w: hasChart ? 5.8 : 12.1, h: 5.2, fontSize: 18, valign: "top" });
    }
    if (s.figure) {
      try {
        const blob = await (await fetch(s.figure.url)).blob();
        const data = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
        const dims = await new Promise((r) => { const im = new Image(); im.onload = () => r([im.naturalWidth, im.naturalHeight]); im.onerror = () => r([4, 3]); im.src = data; });
        const box = { w: 6.0, h: 4.9 }, ratio = dims[0] / dims[1];
        const w = Math.min(box.w, box.h * ratio), h = w / ratio;
        sl.addImage({ data, x: 6.7 + (box.w - w) / 2, y: 1.5 + (box.h - h) / 2, w, h });
        sl.addText(s.figure.source, { ...body, color: INK2, x: 6.7, y: 6.45, w: 6.0, h: 0.35, fontSize: 10 });
      } catch (e) {
        sl.addText(`Figure not placed: ${e.message}`, { ...body, color: INK2, x: 6.7, y: 1.5, w: 6.0, h: 0.5, fontSize: 12 });
      }
    } else if (hasChart) {
      try {
        const data = await chartData(s.chart);
        sl.addChart(s.chart.kind === "line" ? pptx.ChartType.line : pptx.ChartType.bar, data, {
          x: 6.7, y: 1.5, w: 6.0, h: 4.9, chartColors: SERIES, showLegend: data.length > 1, legendPos: "b",
          catAxisLabelColor: INK2, valAxisLabelColor: INK2, valGridLine: { color: LINE, size: 0.5 }, catAxisLabelFontFace: "Arial", valAxisLabelFontFace: "Arial",
        });
        sl.addText(`From ${s.chart.dataset}${s.chart.kind === "line" ? "" : ", column means"}`, { ...body, color: INK2, x: 6.7, y: 6.45, w: 6.0, h: 0.35, fontSize: 11 });
      } catch (e) {
        sl.addText(`Chart not drawn: ${e.message}`, { ...body, color: INK2, x: 6.7, y: 1.5, w: 6.0, h: 0.5, fontSize: 12 });
      }
    }
    if (s.notes) sl.addNotes(s.notes);
  }
  return pptx;
}
