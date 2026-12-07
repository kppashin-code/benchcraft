// One date style for the whole app: "Dec 5", local time, with the year only when it isn't this year,
// and "Dec 5, 8:00 PM" when the time matters. A bare day ("2026-12-05") is that day where you are;
// a timestamp is turned into local time first, so an evening entry does not show as tomorrow.

const asDate = (v) => {
  if (v instanceof Date) return v;
  const s = String(v || "");
  if (!s) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T12:00") : new Date(s);
  return Number.isFinite(d.getTime()) ? d : null;
};

export function day(v, now = new Date()) {
  const d = asDate(v);
  if (!d) return "";
  const opts = { month: "short", day: "numeric" };
  if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("en-US", opts);
}

export function time(v) {
  const d = asDate(v);
  return d ? d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
}

export function dayTime(v, now = new Date()) {
  const d = asDate(v);
  return d ? `${day(d, now)}, ${time(d)}` : "";
}

// "Sunday, December 6", the title of Today.
export function longDay(v = new Date()) {
  const d = asDate(v);
  return d ? d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : "";
}
