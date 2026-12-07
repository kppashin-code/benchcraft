// Settings rows: the marks and row layout, row states, sign-in waits and Google. The Settings
// page itself, and the rows that change the notebook's AI, Zotero and transcription state, are in ui.js.
// Lab features and the Transcription rows' markup are here too.
import * as B from "./lib/backend.js";
import * as platform from "./lib/platform.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const SPIN = `<span class="spin"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round"><circle cx="8" cy="8" r="6" opacity=".25"/>
  <path d="M8 2a6 6 0 0 1 6 6"/></svg></span>`;

async function api(path, method = "GET", body) {
  return B.api(path, method, body);
}

// The official Claude mark (Simple Icons, CC0), in Claude orange.
const CLAUDE_MARK = `<svg class="conn-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="#D97757" d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>`;
// The OpenAI mark (Simple Icons, CC0), in the text colour.
const OPENAI_MARK = `<svg class="conn-mark fg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>`;
// Google's four-colour G.
const GOOGLE_MARK = `<svg class="conn-mark" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`;
// The GitHub mark (Simple Icons, CC0), in the text colour.
const GITHUB_MARK = `<svg class="conn-mark fg" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>`;
// The Zotero Z (Simple Icons, CC0), in Zotero red.
const ZOTERO_MARK = `<svg class="conn-mark" viewBox="0 0 24 24" aria-hidden="true"><path fill="#CC2936" d="M21.231 2.462 7.18 20.923h14.564V24H2.256v-2.462L16.308 3.076H2.975V0h18.256v2.462z"/></svg>`;
const MARKS = { claude: CLAUDE_MARK, openai: OPENAI_MARK, google: GOOGLE_MARK, github: GITHUB_MARK, zotero: ZOTERO_MARK };
// What "Unlink all" covers: the linkable rows of the Connections and AI sections.
const UNLINKABLE = ["github", "zotero", "api", "openai"];
const connRow = (id, icon, name) => `<div class="conn-row" data-conn="${id}">${MARKS[icon] || `<i data-lucide="${icon}"></i>`}<div class="conn-name">${name}</div><div class="conn-state">${SPIN}</div><div class="conn-act"></div></div>`;
// The AI section: the four sources a model call can use; the one picked answers (settings ai_source).
const AI_ROWS = [["claude", "claude", "Claude"], ["chatgpt", "openai", "ChatGPT"], ["api", "key-round", "Anthropic API key"], ["openai", "key-round", "OpenAI API key"]];
const CONN_ROWS = [["google", "google", "Google"], ["github", "github", "GitHub"], ["zotero", "zotero", "Zotero"]];
const aiRow = (id, icon, name) => connRow(id, icon, name).replace('class="conn-row"', 'class="conn-row pickable"')
  .replace(`data-conn="${id}">`, `data-conn="${id}"><button class="conn-pick" role="radio" aria-checked="false" tabindex="-1" aria-label="${name}"></button>`);
const KEY_SPEC = {
  api: { ok: /^sk-ant-/, hint: "sk-ant-…", label: "Anthropic API key", err: "Anthropic API keys start with sk-ant-." },
  openai: { ok: /^sk-(?!ant-)/, hint: "sk-…", label: "OpenAI API key", err: "OpenAI API keys start with sk-." },
  zotero: { ok: /^[A-Za-z0-9]+$/, hint: "Zotero API key", label: "Zotero API key", err: "Zotero API keys are letters and digits." },
};
// The three foldable sections; which are folded is remembered in this browser.
const FOLD_KEY = "benchcraft.settingsFolded";
const folded = () => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || "[]"); } catch { return []; } };
function setFolded(id, shut) {
  const list = folded().filter(x => x !== id);
  try { localStorage.setItem(FOLD_KEY, JSON.stringify(shut ? [...list, id] : list)); } catch { /* storage blocked */ }
}
const keyRow = (spec) => `<div class="row conn-key" id="set-key-row">
        <input id="set-key" type="password" autocomplete="off" spellcheck="false" placeholder="${spec.hint}" aria-label="${spec.label}">
        <button id="set-key-save">Save</button>
      </div>`;
const foldSec = (id, title, inner) => `<details class="set-fold" data-fold="${id}"${folded().includes(id) ? "" : " open"}>
      <summary><span>${title}</span><i data-lucide="chevron-down"></i></summary>
      ${inner}
    </details>`;
const unlinkAll = `<div class="conn-foot"><button class="quiet sm" id="set-unlink-all">Unlink all</button></div>`;

// A row with a muted line under its name; the line is repainted by the row's own state.
const subRow = (id, name, sub) => `<div class="conn-row" data-conn="${id}"><div class="conn-name">${name}<div class="conn-sub">${sub}</div></div><div class="conn-state">${SPIN}</div><div class="conn-act"></div></div>`;
// Settings > Connections > Transcription: the on-device model.
const MODEL_NAME = "Whisper large-v3 turbo";
const modelLine = (mb) => `${MODEL_NAME} · <span class="mono">${esc(mb)} MB</span>`;
const voiceRows = (mb) => `<div class="conn-list" id="set-voice">
      ${subRow("voice", "On-device transcription", modelLine(mb))}
    </div>`;
// Settings > Connections > Terms, a section of its own: the words transcription listens for.
const termsRows = () => `<div class="conn-list" id="set-terms">
      <div class="conn-row" data-conn="terms"><div class="conn-name">Glossary, reagents and entry titles</div><div class="conn-state">${SPIN}</div><div class="conn-act"></div></div>
    </div>`;

// Settings > Lab features: one switch per feature (BenchShell keeps them in this browser).
function featuresBody() {
  const sh = window.BenchShell;
  return `<div class="conn-list" id="set-features">${(sh?.features || []).map(([id, name, sub]) => {
    const on = sh.feature(id);
    return `<div class="conn-row feat-row" data-feat="${id}"><div class="conn-name">${name}<div class="conn-sub">${sub}</div></div>
      <button class="switch" role="switch" aria-checked="${on}" aria-label="${name}" data-feature-pick="${id}"></button></div>`;
  }).join("")}</div>`;
}
function wireFeatures(root) {
  root.querySelectorAll("[data-feat]").forEach(row => row.onclick = () => {
    const id = row.dataset.feat, sw = row.querySelector("[data-feature-pick]");
    const on = !window.BenchShell.feature(id);
    window.BenchShell.setFeature(id, on);
    sw.setAttribute("aria-checked", String(on));
  });
}

const unlinkedNow = async () => (await api("/settings")).unlinked || [];

// Settings > Theme: the mode, then the colour scheme; Custom shows its three picks.
function themeBody(theme) {
  const sh = window.BenchShell, scheme = sh?.scheme() || "", picks = sh?.custom() || {};
  const chip = (attr, v, l, on) => `<button class="chip ${on ? "on" : ""}" role="radio" aria-checked="${on}" ${attr}="${v}">${l}</button>`;
  return `<section class="set-sec">
      <h3>Mode</h3>
      <div class="row" role="radiogroup" aria-label="Mode">
        ${[["", "Match system"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) => chip("data-theme-pick", v, l, theme === v)).join("")}
      </div>
    </section>
    <section class="set-sec">
      <h3>Colours</h3>
      <div class="row" role="radiogroup" aria-label="Colours">
        ${(sh?.schemes || []).map(([v, l]) => chip("data-scheme-pick", v, l, scheme === v)).join("")}
      </div>
      ${scheme === "custom" ? `<div class="set-colours">
        ${[["bg", "Background"], ["fg", "Text"], ["accent", "Accent"]].map(([k, l]) => `<label><input type="color" data-custom="${k}" value="${esc(picks[k] || "")}"><span>${l}</span></label>`).join("")}
      </div>` : ""}
    </section>`;
}

// One row's state and its control. act is one of ACTS or empty, so every row lines up; an
// array of acts gives two buttons and returns both.
const ACTS = {
  unlink: "Unlink", link: "Link", add: "Add", addkey: "Add key", signin: "Sign in", signout: "Sign out",
  remove: "Remove", copy: "Copy", turnon: "Turn on", cancel: "Cancel", download: "Download", setup: "Set up",
  retry: "Retry", view: "View",
};
const QUIET_ACTS = ["unlink", "signout", "remove", "cancel"];
function connState(id, html, act = "") {
  const row = document.querySelector(`[data-conn="${id}"]`);
  if (!row) return null;
  row.querySelector(".conn-state").innerHTML = html;
  const acts = [act].flat().filter(a => ACTS[a]);
  row.querySelector(".conn-act").innerHTML = acts.map(a => `<button class="${QUIET_ACTS.includes(a) ? "quiet" : "ghost"} sm">${ACTS[a]}</button>`).join("");
  syncActs();
  const btns = [...row.querySelectorAll(".conn-act button")];
  return Array.isArray(act) ? btns : btns[0] || null;
}
// When any row holds two buttons, every list widens its button column, so all three sections line up.
function syncActs() {
  const lists = document.querySelectorAll("#modal-body .conn-list");
  const two = [...lists].some(l => [...l.querySelectorAll(".conn-act")].some(a => a.children.length > 1));
  lists.forEach(l => l.classList.toggle("two-act", two));
}
const connOk = (t) => `<span class="conn-ok">${t}</span>`, connOff = (t) => `<span class="conn-off">${t}</span>`;
const connBad = (t) => `<span class="conn-bad">${t}</span>`;
// A row's muted line, or the row's error in its place.
function connSub(id, html, bad = false) {
  const sub = document.querySelector(`[data-conn="${id}"] .conn-sub`);
  if (!sub) return;
  sub.innerHTML = html;
  sub.classList.toggle("bad", bad);
}
const connWait = (t) => `<span class="conn-off">${SPIN} ${t}</span>`;
const settingsOpen = () => modal.open && !!$("#set-conn");
function setErr(t = "") { const err = $("#set-err"); if (err) err.textContent = t; }

// Signing in happens in the browser; the row polls until the account reports signed in, for
// up to three minutes. LOGIN holds each wait's deadline, so a newer wait or a sign-out ends it.
const LOGIN = {};
function waitFor(id, done, repaint, ms = 180_000) {
  const until = Date.now() + ms;
  LOGIN[id] = until;
  const poll = async () => {
    if (LOGIN[id] !== until) return;
    const ok = await done();
    if (LOGIN[id] !== until) return;
    if (!ok && Date.now() < until) return setTimeout(poll, 2000);
    delete LOGIN[id];
    if (settingsOpen()) repaint();
  };
  setTimeout(poll, 2000);
}
// A quiet sign-out: the row waits, then shows whatever the account now says.
function wireSignOut(btn, id, out, repaint) {
  if (!btn) return;
  btn.onclick = async () => {
    setErr();
    btn.disabled = true;
    connState(id, connWait(""));
    try { await out(); } catch (e) { setErr(e.detail || e.message); }
    if (settingsOpen()) repaint();
  };
}

// Google: Benchcraft's own sign-in for Calendar and Gmail. The server opens Google's page.
async function paintGoogle() {
  if (LOGIN.google) return connState("google", connWait("Waiting for browser"));
  const st = await platform.google.status();
  if (LOGIN.google) return;
  if (st && !st.configured) {
    const b = connState("google", connOff("Not set up"), "setup");
    if (b) b.onclick = googleSetup;
    return;
  }
  if (!st) return connState("google", connOff("Not set up"));
  if (st.connected) {
    const scopes = (st.scopes || []).join(" ");
    const what = [/calendar/.test(scopes) && "Calendar", /gmail|mail\.google/.test(scopes) && "Gmail"].filter(Boolean).join(", ") || "Connected";
    return wireSignOut(connState("google", connOk(what), "signout"), "google", platform.google.logout, paintGoogle);
  }
  const b = connState("google", connOff("Not signed in"), "signin");
  if (b) b.onclick = async () => {
    setErr();
    connState("google", connWait("Waiting for browser"));
    try { await platform.google.login(); } catch (e) {
      if (e.code !== "not_configured") setErr(e.detail || e.message);
      return paintGoogle();
    }
    waitFor("google", async () => !!(await platform.google.status())?.connected, paintGoogle);
  };
}

// No Google client on this computer: the steps to make one, then the downloaded JSON is handed
// to the server, which checks and keeps it. The row then offers Sign in.
function googleSetup() {
  const dlg = $("#gsetup"), file = $("#gs-file"), err = $("#gs-err"), choose = $("#gs-choose");
  err.textContent = "";
  choose.disabled = false;
  file.value = "";
  $("#gs-cancel").onclick = () => dlg.close();
  choose.onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0];
    if (!f) return;
    err.textContent = "";
    choose.disabled = true;
    try {
      await platform.google.setClient(await f.text());
      dlg.close();
      if (settingsOpen()) paintGoogle();
    } catch (e) {
      err.textContent = e.detail || e.message;
    }
    choose.disabled = false;
    file.value = "";
  };
  dlg.showModal();
}

export { subRow, voiceRows, termsRows, modelLine, featuresBody, wireFeatures, connBad, connSub };
export { UNLINKABLE, connRow, AI_ROWS, CONN_ROWS, aiRow, KEY_SPEC, setFolded, keyRow, foldSec, unlinkAll, unlinkedNow, themeBody, connState, syncActs, connOk, connOff, connWait, settingsOpen, setErr, LOGIN, waitFor, wireSignOut, paintGoogle };
