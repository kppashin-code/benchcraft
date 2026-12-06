import test from "node:test";
import assert from "node:assert/strict";

const { check, profile, preview } = await import("../lib/datafiles.js");

test("microscope files are kind microscopy", () => {
  for (const name of ["stack.nd2", "SCAN.CZI", "series.lif"]) assert.equal(check(name, 1024), "microscopy", name);
});

test("pictures stay kind image", () => {
  for (const name of ["gel.png", "blot.jpg", "blot.jpeg", "cells.tif", "CELLS.TIFF"]) assert.equal(check(name, 1024), "image", name);
});

test("an unknown suffix is refused", () => {
  assert.throws(() => check("raw.oib", 10), /not a type Benchcraft stores/);
});

test("microscopy has no profile or preview", () => {
  const raw = "binary,not,a,table\n1,2,3\n";
  assert.deepEqual(profile("stack.nd2", raw), { n_rows: null, n_cols: null, columns: [] });
  assert.deepEqual(preview("stack.nd2", raw), { header: [], rows: [] });
});

test("tables still profile", () => {
  assert.equal(check("plate.csv", 10), "table");
  assert.equal(profile("plate.csv", "well,od\nA1,0.5\nA2,0.7\n").n_rows, 2);
});
