// The week, in the researcher's own time zone: Monday 00:00 to the next Monday 00:00, local.
// Record timestamps are stored in UTC, so every comparison goes through real instants,
// and every date shown is read back with local getters, never toISOString.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n) => String(n).padStart(2, "0");

// A Date as a local calendar day, YYYY-MM-DD.
export const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "2026-12-02" as local midnight; anything else falls back to now.
function parseDay(s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

// The Monday-to-Sunday week holding `day` (a YYYY-MM-DD string or a Date; default today).
// start is inclusive, stop is exclusive; from and to are the seven days' first and last.
export function weekOf(day) {
  const d = typeof day === "string" ? parseDay(day) || new Date() : day instanceof Date ? new Date(day) : new Date();
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  const stop = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  const last = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const days = Array.from({ length: 7 }, (_, i) => localDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
  return {
    start, stop, days,
    from: localDay(start), to: localDay(last),
    title: `Week of ${start.getDate()} ${MONTHS[start.getMonth()]} ${start.getFullYear()}`,
  };
}

// Whether a record time falls in the week. A bare YYYY-MM-DD is a local day the
// researcher typed, so it is compared as a day, not shifted through UTC.
export function inWeek(w, t) {
  if (!t) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t >= w.from && t <= w.to;
  const ms = Date.parse(t);
  return Number.isFinite(ms) && ms >= w.start.getTime() && ms < w.stop.getTime();
}
