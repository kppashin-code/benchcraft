// Filing: a suggested folder for an unfiled entry, by the words it shares with each folder's name
// and with the titles already filed there. Rule-based, not the model's, so it is shown neutral.

const STOP = new Set(("a an and are as at be by does do for from has have how in into is it its of on or run runs " +
  "test the this to vs what when which why with without new first second third again").split(" "));

// Lowercase words of two or more letters or digits, with a trailing plural s dropped. A hyphenated
// name ("KC-2", "TGF-beta") also counts as one word, so it matches itself first.
export function words(text) {
  const out = new Set();
  for (const raw of String(text || "").toLowerCase().split(/[^a-z0-9-]+/)) {
    if (!raw) continue;
    const joined = raw.replace(/-/g, "");
    if (raw.includes("-") && joined.length >= 2) out.add(joined);
    for (const w of raw.split("-")) {
      const s = w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
      if (s.length >= 2 && !STOP.has(s)) out.add(s);
    }
  }
  return out;
}

const entryText = (e) => [e.title, e.question, ...Object.values(e.context || {})].join(" ");

// Each folder's words, built once per render: the words of its name, and for the titles filed in it
// how many titles carry each word (so an entry's own title can be left out of its own folder).
export function filingIndex(folders, entries = []) {
  return folders.map((f) => {
    const filed = new Map();
    for (const e of entries) if (e.folder_id === f.id) for (const w of words(e.title)) filed.set(w, (filed.get(w) || 0) + 1);
    return { f, name: words(f.name), filed };
  });
}

// The folder an entry most likely belongs in, or null when nothing is shared. A word in the folder's
// name counts 3, a word in a title filed there 1, each once. Pass filingIndex(folders, entries) when
// asking for many entries, so the word sets are built once, not once per entry.
export function suggestFolder(entry, folders, entries = [], index = filingIndex(folders, entries)) {
  const mine = words(entryText(entry));
  if (!mine.size) return null;
  const own = entries.find((e) => e.id === entry.id);
  const ownWords = own && own.folder_id != null ? words(own.title) : null;
  let best = null, top = 0;
  for (const { f, name, filed } of index) {
    const self = ownWords && own.folder_id === f.id;
    const has = (w) => (filed.get(w) || 0) - (self && ownWords.has(w) ? 1 : 0) > 0;
    let score = 0;
    for (const w of mine) score += name.has(w) ? 3 : has(w) ? 1 : 0;
    if (score > top || (score === top && score && best && f.name.localeCompare(best.name) < 0)) { best = f; top = score; }
  }
  return top >= 2 ? best : null;
}
