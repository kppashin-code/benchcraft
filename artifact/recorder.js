// Record a voice memo without leaving the notebook. A bar along the bottom stays while you work,
// and the memo is filed against the entry you started it from. Audio is kept as recorded; nothing summarises it.

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];
const EXT = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

let ACTIVE = null;
export const recording = () => !!ACTIVE;
export const supported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

function bar() { return document.getElementById("recbar"); }

function show(html, cls = "") {
  const b = bar();
  b.className = `recbar ${cls}`;
  b.innerHTML = html;
  b.hidden = false;
}
function hideSoon(ms = 4000) { setTimeout(() => { if (!ACTIVE) bar().hidden = true; }, ms); }

// save(file, seconds) stores the memo; it runs once, after Stop.
export async function startMemo({ where, save, onEnd = () => {} }) {
  if (ACTIVE) return;
  if (!supported()) {
    show(`<span>This browser cannot record here. Record on your phone and drop the file into Voice.</span>`, "err");
    return hideSoon(6000);
  }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) {
    show(`<span>${e && e.name === "NotAllowedError"
      ? "Benchcraft is not allowed to use the microphone here. Allow it in the artifact's permissions, or record on your phone and drop the file into Voice."
      : `The microphone did not start (${esc(e && (e.name || e.message))}).`}</span><button class="link" data-x>close</button>`, "err");
    bar().querySelector("[data-x]").onclick = () => { bar().hidden = true; };
    return;
  }
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize);
  const t0 = Date.now();
  let raf = 0, cancelled = false;

  show(`<span class="rb-dot" aria-hidden="true"></span><span class="rb-time" id="rb-time">0:00</span>
    <span class="rb-level" aria-hidden="true"><i id="rb-lv"></i></span>
    <span class="rb-where">into <strong>${esc(where)}</strong></span>
    <button class="rb-stop" id="rb-stop">Stop and save</button><button class="link" id="rb-cancel">discard</button>`, "on");
  const tick = () => {
    an.getByteTimeDomainData(buf);
    let peak = 0;
    for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
    const lv = document.getElementById("rb-lv"), tm = document.getElementById("rb-time");
    if (lv) lv.style.transform = `scaleX(${Math.min(1, peak / 64).toFixed(3)})`;
    if (tm) tm.textContent = mmss((Date.now() - t0) / 1000);
    raf = requestAnimationFrame(tick);
  };
  tick();
  rec.start(1000);

  const finish = () => new Promise((resolve) => {
    rec.onstop = resolve;
    rec.stop();
  }).then(() => {
    cancelAnimationFrame(raf);
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
  });
  ACTIVE = { cancel: () => { cancelled = true; return finish(); } };

  document.getElementById("rb-cancel").onclick = async () => {
    await ACTIVE.cancel(); ACTIVE = null;
    show(`<span>Discarded. Nothing was saved.</span>`); hideSoon(2500); onEnd();
  };
  document.getElementById("rb-stop").onclick = async () => {
    const seconds = Math.round((Date.now() - t0) / 1000);
    await finish();
    ACTIVE = null;
    if (cancelled) return;
    const base = (rec.mimeType || type || "audio/webm").split(";")[0];
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "");
    const file = new File(chunks, `memo ${stamp}.${EXT[base] || "webm"}`, { type: base });
    show(`<span>Saving ${mmss(seconds)} of audio…</span>`);
    try {
      await save(file, seconds);
      show(`<span>Saved to <strong>${esc(where)}</strong>, kept word for word. Transcribe it in Voice.</span>`, "ok");
      hideSoon(4500);
    } catch (e) {
      show(`<span>Not saved: ${esc(e.message)}</span><button class="link" data-x>close</button>`, "err");
      bar().querySelector("[data-x]").onclick = () => { bar().hidden = true; };
    }
    onEnd();
  };
}
