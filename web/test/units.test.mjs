import { test } from "node:test";
import assert from "node:assert/strict";
import { unit, units } from "../lib/units.js";

test("a stored micro unit shows with µ", () => {
  assert.equal(unit("uL"), "µL");
  assert.equal(unit("ul"), "µL");
  assert.equal(unit("uM"), "µM");
  assert.equal(unit("ug"), "µg");
  assert.equal(unit("µL"), "µL");
});

test("other units are left as they are", () => {
  assert.equal(unit("mL"), "mL");
  assert.equal(unit("g"), "g");
  assert.equal(unit("units"), "units");
  assert.equal(unit(""), "");
  assert.equal(unit(null), "");
});

test("units inside text change, words do not", () => {
  assert.equal(units("250 uL of 1 uM stock"), "250 µL of 1 µM stock");
  assert.equal(units("uL per well = cells wanted"), "µL per well = cells wanted");
  assert.equal(units("use the upper well"), "use the upper well");
  assert.equal(units("5 mL"), "5 mL");
});
