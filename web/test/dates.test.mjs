import { test } from "node:test";
import assert from "node:assert/strict";
import { day, dayTime, longDay } from "../lib/dates.js";

const now = new Date(2026, 11, 6, 9, 0);

test("a day this year has no year", () => assert.equal(day("2026-12-05", now), "Dec 5"));
test("a day in another year shows its year", () => assert.equal(day("2025-09-28", now), "Sep 28, 2025"));
test("a timestamp is shown in local time", () => {
  const evening = new Date(2026, 8, 28, 20, 0);
  assert.equal(day(evening.toISOString(), now), "Sep 28");
  assert.equal(dayTime(evening.toISOString(), now), "Sep 28, 8:00 PM");
});
test("bad input gives nothing", () => { assert.equal(day("", now), ""); assert.equal(day("nope", now), ""); });
test("Today's title", () => assert.equal(longDay(now), "Sunday, December 6"));
