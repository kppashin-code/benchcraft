// What Benchcraft runs on: on its own in a browser, or inside Claude. Models, files and downloads go through here.

export const inClaude = () => typeof window !== "undefined" && !!window.claude;

// ---------- the agent ----------

const AGENT_KEY = "bc.agent";
export const AGENT_KINDS = {
  none: "None, notebook only",
  claude: "Claude, through the account Benchcraft is open in",
  anthropic: "Claude, with an API key",
  openai: "OpenAI-compatible endpoint",
  ollama: "Local model (Ollama, LM Studio)",
};
const DEFAULTS = {
  anthropic: { model: "claude-opus-5-5" },
  openai: { base: "https://api.openai.com/v1", model: "" },
  ollama: { base: "http://localhost:11434/v1", model: "llama3.1" },
};

export const agentDefaults = (kind) => ({ kind, ...(DEFAULTS[kind] || {}) });

export function agentConfig() {
  let c = null;
  try { c = JSON.parse(localStorage.getItem(AGENT_KEY) || "null"); } catch { c = null; }
  if (!c || !AGENT_KINDS[c.kind] || (c.kind === "claude" && !inClaude())) c = { kind: inClaude() ? "claude" : "none" };
  return { ...(DEFAULTS[c.kind] || {}), ...c };
}
export function setAgentConfig(c) {
  try { localStorage.setItem(AGENT_KEY, JSON.stringify(c)); } catch { /* storage blocked */ }
}
export const agentReady = (c = agentConfig()) => c.kind === "claude" || (c.kind === "anthropic" && !!c.key) || ((c.kind === "openai" || c.kind === "ollama") && !!c.base && !!c.model);

// The name stored on every record an agent wrote, so the record says which model it was.
export function agentLabel(c = agentConfig()) {
  if (c.kind === "claude") return "claude.ai, complex tier";
  if (c.kind === "anthropic") return `${c.model} (Claude API)`;
  if (c.kind === "openai" || c.kind === "ollama") { let host = c.base; try { host = new URL(c.base).host; } catch { /* keep as typed */ } return `${c.model} at ${host}`; }
  return "none";
}

const err = (code, message) => Object.assign(new Error(message || code), { code });

export function parseJson(text) {
  const t = String(text || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try { return JSON.parse(t); } catch { /* look for the object inside */ }
  const i = t.indexOf("{"), j = t.lastIndexOf("}");
  if (i >= 0 && j > i) { try { return JSON.parse(t.slice(i, j + 1)); } catch { /* fall through */ } }
  throw err("invalid_json");
}

let sdk = null;
async function anthropicClient(key) {
  sdk ||= import("https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.6.0/+esm");
  const Anthropic = (await sdk).default;
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
}

// One prompt in, text or parsed JSON out, from whichever agent is connected.
export async function complete(input, { json = true } = {}) {
  const c = agentConfig();
  if (c.kind === "none") throw err("no_agent");
  if (c.kind === "claude") {
    const sample = await window.claude.use("sample");
    if (!sample) throw err("no_agent");
    return json ? sample.json(input, { modelTier: "complex" }) : (await sample(input, { modelTier: "complex" })).text;
  }
  if (c.kind === "anthropic") {
    if (!c.key) throw err("no_key");
    const client = await anthropicClient(c.key);
    let res;
    try {
      res = await client.beta.messages.create({
        model: c.model || DEFAULTS.anthropic.model,
        max_tokens: 16000,
        output_config: { effort: "high" },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages: [{ role: "user", content: input + (json ? "\n\nAnswer with the JSON object only." : "") }],
      });
    } catch (e) {
      if (e.status === 401) throw err("bad_key");
      if (e.status === 429) throw err("rate_limited");
      if (e.status === 413) throw err("prompt_too_large");
      throw err("agent_error", e.message);
    }
    if (res.stop_reason === "refusal") throw err("refused");
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    return json ? parseJson(text) : text;
  }
  // OpenAI-compatible: OpenAI, Ollama, LM Studio, vLLM, a lab's own gateway.
  const r = await fetch(c.base.replace(/\/+$/, "") + "/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", ...(c.key ? { authorization: `Bearer ${c.key}` } : {}) },
    body: JSON.stringify({ model: c.model, messages: [{ role: "user", content: input }], ...(json ? { response_format: { type: "json_object" } } : {}) }),
  }).catch(() => { throw err("unreachable"); });
  if (r.status === 401 || r.status === 403) throw err("bad_key");
  if (r.status === 429) throw err("rate_limited");
  if (!r.ok) throw err("agent_error", `${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`);
  const text = (await r.json()).choices?.[0]?.message?.content || "";
  return json ? parseJson(text) : text;
}

// ---------- files, in Claude's asset store or in this browser ----------

const FILE_DB = "benchcraft-files";
const urls = new Map();
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(FILE_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function req(mode, fn) {
  return idb().then((db) => new Promise((res, rej) => {
    const q = fn(db.transaction("files", mode).objectStore("files"));
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  }));
}

// Object URLs for every file kept in this browser, so pages can show them straight away.
export async function loadFiles() {
  if (inClaude() || typeof indexedDB === "undefined") return;
  try {
    const keys = await req("readonly", (s) => s.getAllKeys());
    const blobs = await req("readonly", (s) => s.getAll());
    keys.forEach((k, i) => urls.set(String(k), URL.createObjectURL(blobs[i])));
  } catch { /* storage blocked: files just will not show */ }
}

export async function putFile(file) {
  if (inClaude()) {
    const a = await window.claude.use("assets");
    if (a) return a.upload(file);
  }
  const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()).replace(/[^0-9a-f]/gi, "");
  await req("readwrite", (s) => s.put(file, id));
  urls.set(id, URL.createObjectURL(file));
  return { id };
}

export async function dropFile(id) {
  if (!id) return;
  if (inClaude()) { const a = await window.claude.use("assets").catch(() => null); if (a) await a.delete(id).catch(() => {}); return; }
  await req("readwrite", (s) => s.delete(id)).catch(() => {});
  if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
}

export const fileUrl = (id) => (!id ? "" : inClaude() ? "/_blob/" + id : urls.get(id) || "");

// ---------- downloads ----------

export async function saveBlob(filename, blob) {
  const d = inClaude() ? await window.claude.use("downloads").catch(() => null) : null;
  if (d) { await d.save({ filename, data: blob }); return; }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: filename, hidden: true });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
