// Capture: what voice and typed requests can save outside the notebook, and the dialog that
// asks before anything is saved. The dialog listens for a spoken yes, no or correction.
import * as B from "./lib/backend.js";
import { SECTIONS, describeSave, parsePos, STATUS_NAME, replyKind } from "./lib/voice.js";

const api = B.api;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const safe = async (f) => { try { return await f(); } catch { return []; } };

// ---------- what is already here, for the planner ----------

export async function loadRecords(pid) {
  const lab = Object.entries(SECTIONS).filter(([, d]) => d.plural);
  const [reagents, freezer, lines, ...labLists] = await Promise.all([
    safe(() => api(`/projects/${pid}/reagents`)), safe(() => api(`/projects/${pid}/freezer`)), safe(() => api(`/projects/${pid}/lines`)),
    ...lab.map(([, d]) => safe(() => api(`/projects/${pid}/${d.plural}`))),
  ]);
  const at = (v) => `${String.fromCharCode(65 + v.row)}${v.col + 1}`;
  const out = {
    reagent: reagents.map((r) => ({ id: r.id, raw: r, name: [r.name, r.lot && `lot ${r.lot}`].filter(Boolean).join(", "), label: [r.name, r.lot && `lot ${r.lot}`, r.amount_left != null && `${r.amount_left} ${r.unit || ""} left`.trim(), r.location].filter(Boolean).join(", ") })),
    storage: freezer.map((s) => ({ id: s.id, raw: s, name: s.name, label: `${s.name} (${s.type})` })),
    box: freezer.flatMap((s) => s.boxes.map((b) => ({ id: b.id, raw: b, rows: b.rows, cols: b.cols, taken: b.vials.map(at), name: `${b.label} in ${s.name}`,
      label: `${b.label} in ${s.name}, ${b.rows}x${b.cols}, taken ${b.vials.map(at).join(" ") || "none"}` }))),
    vial: freezer.flatMap((s) => s.boxes.flatMap((b) => b.vials.map((v) => ({ id: v.id, raw: v, box_id: v.box_id, name: `${v.label}, ${b.label} ${at(v)}`, label: `${v.label}, ${s.name}, ${b.label} ${at(v)}` })))),
    line: lines.map((l) => ({ id: l.id, raw: l, label: l.name })),
  };
  out.reagent_use = out.reagent;
  out.vial_thaw = out.vial;
  out.line_event = out.line;
  lab.forEach(([k, d], i) => { out[k] = (labLists[i] || []).map((r) => ({ id: r.id, raw: r, label: [r[d.title], r.name !== r[d.title] && r.name, r.status].filter(Boolean).join(", ") })); });
  return out;
}

// ---------- saving one checked record, and taking it back ----------

const newId = (before, after) => after.find((x) => !before.has(x.id))?.id;
const ids = (list) => new Set(list.map((x) => x.id));
const boxesOf = (fz) => fz.flatMap((s) => s.boxes);
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k] ?? ""]));

export async function runSave(a, ctx, pid, eid) {
  const d = SECTIONS[a.section], f = a.fields;
  const old = a.id ? (ctx.records[a.section] || []).find((r) => String(r.id) === a.id)?.raw : null;
  const done = (undo) => ({ ...a, ...describeSave(a, ctx), undo, state: "done" });
  switch (a.section) {
    case "reagent":
      if (old) { await api(`/reagents/${old.id}`, "PUT", { ...old, ...f }); return done({ put: `/reagents/${old.id}`, body: old }); }
      { const r = await api(`/projects/${pid}/reagents`, "POST", f); return done({ del: `/reagents/${r.id}` }); }
    case "reagent_use": {
      const r = await api(`/reagents/${a.parent}/use`, "POST", { amount: f.amount ?? null, note: f.note || "", experiment_id: eid || null });
      return done(r.uses?.[0] ? { del: `/uses/${r.uses[0].id}` } : null);
    }
    case "storage":
      if (old) { await api(`/storages/${old.id}`, "PUT", { ...old, ...f }); return done({ put: `/storages/${old.id}`, body: old }); }
      { const before = ids(await api(`/projects/${pid}/freezer`)); const id = newId(before, await api(`/projects/${pid}/storages`, "POST", f)); return done(id ? { del: `/storages/${id}` } : null); }
    case "box":
      if (old) { await api(`/boxes/${old.id}`, "PUT", { label: f.label ?? old.label, position: f.position ?? old.position }); return done({ put: `/boxes/${old.id}`, body: pick(old, ["label", "position"]) }); }
      { const before = ids(boxesOf(await api(`/projects/${pid}/freezer`))); const id = newId(before, boxesOf(await api(`/storages/${a.parent}/boxes`, "POST", f))); return done(id ? { del: `/boxes/${id}` } : null); }
    case "vial": {
      const body = pick(f, ["contents", "passage", "frozen_on", "frozen_by", "notes"]);
      if (f.position) Object.assign(body, parsePos(f.position));
      if (f.line) body.cell_line_id = Number(f.line);
      if (old) {
        await api(`/vials/${old.id}`, "PUT", body);
        return done({ put: `/vials/${old.id}`, body: { ...pick(old, Object.keys(body).filter((k) => !["row", "col", "cell_line_id"].includes(k))), ...(f.position ? { box_id: old.box_id, row: old.row, col: old.col } : {}) } });
      }
      await api(`/boxes/${a.parent}/vials`, "POST", { ...body, experiment_id: eid || null });
      return done(null); // there is no way to delete a vial, only to thaw it
    }
    case "vial_thaw":
      await api(`/vials/${a.parent}/thaw`, "POST", { note: f.note || "", experiment_id: eid || null });
      return done(null);
    case "line":
      if (old) { await api(`/lines/${old.id}`, "PUT", f); return done({ put: `/lines/${old.id}`, body: pick(old, Object.keys(f)) }); }
      await api(`/projects/${pid}/lines`, "POST", f);
      return done(null);
    case "line_event": {
      const before = ids((await api(`/projects/${pid}/lines`)).find((l) => l.id === Number(a.parent))?.events || []);
      const after = (await api(`/lines/${a.parent}/events`, "POST", { ...f, experiment_id: eid || null })).find((l) => l.id === Number(a.parent))?.events || [];
      const id = newId(before, after);
      return done(id ? { del: `/line_events/${id}` } : null);
    }
    default: {
      if (!d?.plural) throw new Error("Not something Benchcraft can do yet.");
      if (old) { await api(`/${d.plural}/${old.id}`, "PUT", f); return done({ put: `/${d.plural}/${old.id}`, body: pick(old, Object.keys(f)) }); }
      const before = ids(await api(`/projects/${pid}/${d.plural}`));
      const id = newId(before, await api(`/projects/${pid}/${d.plural}`, "POST", f));
      return done(id ? { del: `/${d.plural}/${id}` } : null);
    }
  }
}

export async function undoSave(a) {
  if (!a.undo) return;
  if (a.undo.del) await api(a.undo.del, "DELETE");
  else await api(a.undo.put, "PUT", a.undo.body);
}

// ---------- the confirm dialog ----------

// What each change looks like in the dialog: an icon, a heading and field rows.
export function describeAction(a, ctx) {
  const entry = (id) => id === "new" ? "the new entry" : (ctx.entries || []).find((e) => String(e.id) === String(id))?.title || "";
  const todo = (id) => (ctx.todos || []).find((t) => String(t.id) === String(id))?.title || "";
  const day = (d) => d ? new Date(d + "T12:00").toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }) : "";
  switch (a.type) {
    case "save": return describeSave(a, ctx);
    case "new_entry": return { icon: "notebook-pen", head: "Notebook · new entry", rows: [["Title", a.title]] };
    case "note": return { icon: "text", head: `Note · ${entry(a.entry)}`, rows: [["Note", a.text]] };
    case "entry_question": return { icon: "circle-help", head: `Question · ${entry(a.entry)}`, rows: [["Question", a.text]] };
    case "new_folder": return { icon: "folder-plus", head: "Research log · new folder", rows: [["Name", a.name]] };
    case "entry_folder": return { icon: "folder-input", head: `Move · ${entry(a.entry)}`, rows: [["Folder", a.folder === "none" ? "None" : a.folder === "new" ? "The new folder" : (ctx.folders || []).find((f) => String(f.id) === a.folder)?.name || ""]] };
    case "todo": return { icon: "list-todo", head: "To-do · new", rows: [["Title", a.title], ...(a.due ? [["Due", day(a.due)]] : [])] };
    case "todo_status": return { icon: "list-checks", head: `To-do · ${todo(a.id)}`, rows: [["Status", STATUS_NAME[a.status]]] };
    case "todo_edit": return { icon: "pencil", head: `To-do · ${todo(a.id)}`, rows: [...(a.title ? [["Title", a.title]] : []), ...(a.due !== undefined ? [["Due", a.due ? day(a.due) : "None"]] : [])] };
    case "todo_trash": return { icon: "trash-2", head: "To-do · delete", rows: [["Title", todo(a.id)]] };
    default: return null;
  }
}

const LEVELS = 9;
let OPEN = null;

// Shows the changes and resolves with { answer: "yes" | "no" } or { answer: "fix", text }.
// With `listen`, the microphone opens on its own and a spoken reply answers it.
export function confirmChanges({ said, items, listen, paint }) {
  OPEN?.finish({ answer: "no" });
  let dlg = document.getElementById("cap-confirm");
  if (!dlg) { dlg = document.createElement("dialog"); dlg.id = "cap-confirm"; dlg.className = "cap-confirm"; document.body.appendChild(dlg); }
  dlg.innerHTML = `<h2>Save these?</h2>
    ${said ? `<div class="cap-said">“${esc(said)}”</div>` : ""}
    ${items.map((it) => `<div class="cap-grp">
      <div class="cap-head"><i data-lucide="${it.icon}"></i>${esc(it.head)}</div>
      ${it.rows.map(([k, v]) => `<div class="cap-row"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join("")}
    </div>`).join("")}
    <div class="cap-listen" id="cap-listen" ${listen ? "" : "hidden"}><span class="cap-lvl" aria-hidden="true">${"<i></i>".repeat(LEVELS)}</span><span id="cap-state">Listening</span></div>
    <div class="cap-acts"><button class="ghost" id="cap-no">Cancel</button><button id="cap-yes">Save</button></div>`;
  paint?.(dlg);
  return new Promise((resolve) => {
    const state = { done: false };
    const finish = (r) => {
      if (state.done) return;
      state.done = true; OPEN = null;
      state.stop?.();
      dlg.close();
      resolve(r);
    };
    OPEN = { finish };
    dlg.querySelector("#cap-yes").onclick = () => finish({ answer: "yes" });
    dlg.querySelector("#cap-no").onclick = () => finish({ answer: "no" });
    dlg.oncancel = (e) => { e.preventDefault(); finish({ answer: "no" }); };
    dlg.onclose = () => finish({ answer: "no" }); // closed some other way: nothing is saved
    dlg.showModal();
    dlg.querySelector("#cap-yes").focus();
    if (listen) hear(dlg, state, finish);
  });
}

async function hear(dlg, state, finish) {
  const label = dlg.querySelector("#cap-state"), wrap = dlg.querySelector("#cap-listen");
  const quiet = (text) => { wrap.classList.add("off"); label.textContent = text; };
  for (let tries = 0; tries < 3 && !state.done; tries++) {
    const file = await listenOnce(dlg, state);
    if (state.done) return;
    if (!file) return quiet("Not listening");
    label.textContent = "Transcribing";
    let text = "";
    try { const clip = await B.transcribeClip(file); text = clip.text.trim(); B.dropClip(clip).catch(() => {}); }
    catch { return quiet("Not listening"); }
    if (state.done) return;
    const kind = replyKind(text);
    if (kind === "yes") return finish({ answer: "yes" });
    if (kind === "no") return finish({ answer: "no" });
    if (kind === "fix") return finish({ answer: "fix", text });
    label.textContent = "Listening";
  }
  quiet("Not listening");
}

// One spoken reply: starts at once, stops after a second of quiet once someone has spoken, and
// gives up after 8 seconds of nothing. Resolves with an audio file, or null.
async function listenOnce(dlg, state) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return null;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return null; }
  if (state.done) { stream.getTracks().forEach((t) => t.stop()); return null; }
  return new Promise((resolve) => {
    const mr = new MediaRecorder(stream), chunks = [];
    let ctx, an, spoke = 0, lastLoud = 0, timer;
    const start = Date.now();
    try { ctx = new AudioContext(); an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an); } catch { an = null; }
    const stop = () => { clearInterval(timer); if (mr.state !== "inactive") mr.stop(); };
    state.stop = stop;
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => {});
      const type = (mr.mimeType || "audio/webm").split(";")[0];
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      resolve(spoke && !state.done ? new File(chunks, `reply.${ext}`, { type }) : null);
    };
    mr.start(200);
    const buf = new Uint8Array(512), bars = dlg.querySelectorAll(".cap-lvl i"), levels = Array(LEVELS).fill(0);
    timer = setInterval(() => {
      const t = Date.now();
      if (an) {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += (v - 128) * (v - 128);
        const lvl = Math.min(1, Math.sqrt(sum / buf.length) / 40);
        levels.push(lvl); levels.shift();
        bars.forEach((b, i) => { b.style.height = `${3 + Math.round(levels[i] * 13)}px`; });
        if (lvl > 0.12) { if (!spoke) spoke = t; lastLoud = t; }
      } else if (t - start > 3000) { spoke = start; lastLoud = start; }
      if (spoke && t - lastLoud > 1000) stop();
      else if (!spoke && t - start > 8000) stop();
      else if (t - start > 15000) stop();
    }, 100);
  });
}
