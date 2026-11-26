// What the app needs from the Benchcraft server: the model, file storage and downloads.
// Records go through store.js. Under node (the tests) there is no server, so every service
// is absent and the app keeps its records in memory, as it does in a private window.

export const ON_SERVER = typeof location !== "undefined" && /^https?:$/.test(location.protocol);

const KEY = "benchcraft.anthropicKey";
export function apiKey() { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } }
export function setApiKey(k) {
  try { if (k) localStorage.setItem(KEY, k.trim()); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
const keyHeader = () => (apiKey() ? { "X-Anthropic-Key": apiKey() } : {});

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
    headers: { "Content-Type": "application/json", ...keyHeader() },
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
  try { return await call("/api/web/ai", { headers: keyHeader() }); } catch { return { ready: false, source: "" }; }
}

// Connectors (Drive, GitHub, Zotero and the rest) came from claude.ai and have no web
// equivalent yet, so "mcp" is absent and those features say so where they are used.
let stand_in = null;
// Tests hand in their own services (a fake model, say); null puts the real ones back.
export function setServicesForTest(fn) { stand_in = fn; }

export async function use(name) {
  if (stand_in) return stand_in(name);
  if (!ON_SERVER) return null;
  if (name === "sample") return sampler();
  if (name === "assets") return assets;
  if (name === "downloads") return downloads;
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
