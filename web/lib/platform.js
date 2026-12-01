// What the app needs from the Benchcraft server: the model, file storage and downloads.
// Records go through store.js. Under node (the tests) there is no server, so every service
// is absent and the app keeps its records in memory, as it does in a private window.

export const ON_SERVER = typeof location !== "undefined" && /^https?:$/.test(location.protocol);

// API keys stay in this browser and go to the server with each model call, never stored there.
const KEYS = { api: "benchcraft.anthropicKey", openai: "benchcraft.openaiKey" };
export function apiKey(kind = "api") { try { return localStorage.getItem(KEYS[kind]) || ""; } catch { return ""; } }
export function setApiKey(k, kind = "api") {
  try { if (k) localStorage.setItem(KEYS[kind], k.trim()); else localStorage.removeItem(KEYS[kind]); } catch { /* storage blocked */ }
}
// Accounts the researcher unlinked in Settings. A local preference: nothing is signed out or
// deleted, the page just stops using them. backend.js hands in the live list.
let unlinkedOf = () => [];
export function setUnlinked(fn) { unlinkedOf = fn; }
// The two plans sign out instead of unlinking, so an old entry for them no longer counts.
export const isUnlinked = (id) => id !== "claude" && id !== "chatgpt" && unlinkedOf().includes(id);

// Which source answers model calls, the settings key ai_source: "claude" (Claude plan),
// "api" (Anthropic key), "chatgpt" (ChatGPT plan) or "openai" (OpenAI key). Unset, it is the
// Anthropic key when one is saved and linked; otherwise "" and the server answers with the
// backend it was started with (BENCHCRAFT_BACKEND, ANTHROPIC_API_KEY or the Claude plan).
export const SOURCES = ["claude", "api", "chatgpt", "openai"];
const KEYED = { api: "X-Anthropic-Key", openai: "X-OpenAI-Key" };
const LABELS = { claude: "Claude", api: "Claude", chatgpt: "ChatGPT", openai: "OpenAI" };
let sourceOf = () => "";
export function setSourceOf(fn) { sourceOf = fn; }
export function aiSource() {
  const s = sourceOf();
  if (SOURCES.includes(s)) return s;
  return apiKey("api") && !isUnlinked("api") ? "api" : "";
}
// The source that answers, for showing it: the chosen one, else the server's own backend as
// /api/web/ai last reported it ("claude" or "api"), else the Claude plan.
let serverDefault = "";
export const shownSource = () => aiSource() || serverDefault || "claude";
// The name of the model family that answers, for records and messages.
export const aiLabel = () => LABELS[shownSource()];
// The chosen source is linked, and holds a key if it needs one. Whether a plan is signed in
// is asked of the server (aiStatus).
export const modelLinked = () => {
  const s = aiSource();
  if (!s) return !isUnlinked(shownSource());
  return !isUnlinked(s) && (!(s in KEYED) || !!apiKey(s));
};

// No source chosen and no key saved: no headers, so the server's configured backend answers.
const sourceHeaders = (s = aiSource(), key = KEYED[s] ? apiKey(s) : "") =>
  (s ? { "X-AI-Source": s, ...(KEYED[s] && key ? { [KEYED[s]]: key } : {}) } : {});

class ServiceError extends Error {
  constructor(code, detail) { super(detail || code); this.code = code; this.detail = detail; }
}

async function call(url, init = {}) {
  let res;
  try { res = await fetch(url, init); } catch { throw new ServiceError("offline", "Could not reach the Benchcraft server."); }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = body.detail;
    if (d && typeof d === "object") throw new ServiceError(d.code, d.detail);
    throw new ServiceError("http_" + res.status, typeof d === "string" ? d : `The server answered ${res.status}.`);
  }
  return body;
}

function sampler() {
  const post = (prompt, json) => call("/api/web/sample", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...sourceHeaders() },
    body: JSON.stringify({ prompt, json }),
  });
  const sample = async (prompt) => ({ text: (await post(prompt, false)).text });
  sample.json = async (prompt) => (await post(prompt, true)).json;
  return sample;
}

const assets = {
  async upload(file) {
    const fd = new FormData();
    fd.append("file", file, file.name || "file");
    return call("/api/web/assets", { method: "POST", body: fd });
  },
  async delete(id) { await call(`/api/web/assets/${encodeURIComponent(id)}`, { method: "DELETE" }); },
};

const downloads = {
  async save({ filename, data }) {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
    const a = Object.assign(document.createElement("a"), { href: url, download: filename || "download" });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
};

export async function aiStatus() {
  if (!ON_SERVER) return { ready: false, source: "" };
  try {
    const st = await call("/api/web/ai", { headers: sourceHeaders() });
    if (!aiSource() && SOURCES.includes(st.default)) serverDefault = st.default;
    return st;
  } catch { return { ready: false, source: "" }; }
}
// A plan signed in on this computer ("claude" or "chatgpt"), whatever source is chosen.
export async function accountStatus(provider) {
  if (!ON_SERVER) return { ready: false, installed: false, source: "" };
  try { return await call("/api/web/ai", { headers: { "X-AI-Source": provider } }); } catch { return { ready: false, installed: false, source: "" }; }
}
// Starts the provider's own sign-in, which opens the browser.
export const startLogin = (provider) => call(`/api/web/ai/${encodeURIComponent(provider)}/login`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
});
// Signs a plan out of Benchcraft only (its own sign-in folder).
export const signOut = (provider) => call(`/api/web/ai/${encodeURIComponent(provider)}/logout`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
});
// Checks a key that is not saved yet by listing the provider's models (no model is run, so a
// key without access to one model still passes); throws the provider's error when it fails.
export async function testKey(kind, key) {
  const out = await call("/api/web/ai?check=1", { headers: sourceHeaders(kind, key) });
  if (!out.ready) throw new ServiceError("bad_key", "That key was not accepted.");
  return out.source;
}

// What the server reaches on this computer (Zotero, GitHub through `gh`, literature
// search, calendar links), in the shape the page used for the claude.ai helper:
// callTool(server, tool, args) -> { payload }. Drive and the other claude.ai connectors
// have no equivalent yet, so those features still say they are not connected.
const helper = {
  async callTool(_server, tool, args = {}) {
    try {
      return await call(`/api/web/helper/${encodeURIComponent(tool)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args),
      });
    } catch (e) {
      if (e instanceof ServiceError && e.code === "offline") throw Object.assign(new Error(e.detail), { code: "server_not_connected" });
      throw Object.assign(new Error(e.detail || e.message), { code: e.code || "helper_error" });
    }
  },
};

// Voice memos, transcribed word for word on this computer.
const postJSON = (url, body = {}) => call(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const transcription = {
  async status() {
    if (stand_in || !ON_SERVER) return { ready: false, installing: false, missing: [] };
    try { return await call("/api/web/transcription"); } catch { return { ready: false, installing: false, missing: [] }; }
  },
  turnOn: () => postJSON("/api/web/transcription/turn-on"),
  cancel: () => postJSON("/api/web/transcription/cancel"),
  // `prompt`: words to listen for, so names and reagents are spelled right. Never added to the text.
  run: (assetId, prompt = "") => postJSON(`/api/web/transcribe/${encodeURIComponent(assetId)}`, { prompt }),
};

// Accounts Benchcraft signs in to itself (Settings > Connections). A status is null when this
// server has no such endpoint yet, so the row can say so instead of failing.
const statusOf = async (url) => {
  if (stand_in || !ON_SERVER) return null;
  try { return await call(url); } catch { return null; }
};
export const google = {
  status: () => statusOf("/api/web/google"),
  login: () => postJSON("/api/web/google/login"),
  logout: () => postJSON("/api/web/google/logout"),
  // One plain-text email, sent only when the user presses Send on a draft they can see.
  send: (to, subject, body) => postJSON("/api/web/google/send", { to, subject, body }),
  // The Desktop client JSON chosen in Settings, sent as read; the server checks and keeps it.
  setClient: (text) => call("/api/web/google/client", { method: "PUT", headers: { "Content-Type": "application/json" }, body: text }),
};
export const github = {
  status: () => statusOf("/api/web/github"),
  login: () => postJSON("/api/web/github/login"),
  logout: () => postJSON("/api/web/github/logout"),
};
// A Zotero web API key, for when the Zotero app is not on this computer. Kept by the server.
export const zotero = {
  setKey: (key) => call("/api/web/zotero/key", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) }),
  removeKey: () => call("/api/web/zotero/key", { method: "DELETE" }),
};

let stand_in = null;
// Tests hand in their own services (a fake model, say); null puts the real ones back.
export function setServicesForTest(fn) { stand_in = fn; }

export async function use(name) {
  if (stand_in) return stand_in(name);
  if (!ON_SERVER) return null;
  if (name === "sample") return modelLinked() ? sampler() : null;
  if (name === "assets") return assets;
  if (name === "downloads") return downloads;
  if (name === "mcp") return helper;
  return null;
}

// ---------- records ----------

export const records = {
  all: () => call("/api/web/records"),
  put: (rec) => call(`/api/web/records/${rec._t}/${encodeURIComponent(String(rec.id))}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rec),
  }),
  remove: (rec) => call(`/api/web/records/${rec._t}/${encodeURIComponent(String(rec.id))}`, { method: "DELETE" }),
};
