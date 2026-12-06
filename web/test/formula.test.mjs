import test from "node:test";
import assert from "node:assert/strict";

const { parse, evaluate, show, label, FormulaError } = await import("../lib/formula.js");
const fails = (fn, re) => assert.throws(fn, (e) => e instanceof FormulaError && (!re || re.test(e.message)));

test("fields are the names used, in order, once each", () => {
  assert.deepEqual(parse("wells * volume_per_well * spare + wells").fields, ["wells", "volume_per_well", "spare"]);
  assert.deepEqual(parse("sqrt(a) * pi").fields, ["a"]);
});

test("precedence, brackets, powers and signs", () => {
  assert.equal(evaluate("a + b * c", { a: 1, b: 2, c: 3 }), 7);
  assert.equal(evaluate("(a + b) * c", { a: 1, b: 2, c: 3 }), 9);
  assert.equal(evaluate("a ^ 2 ^ 3", { a: 2 }), 256); // right-associative: 2^(2^3)
  assert.equal(evaluate("-a ^ 2", { a: 3 }), -9); // the power binds before the sign
  assert.equal(evaluate("a / b / c", { a: 24, b: 2, c: 3 }), 4); // (24/2)/3
  assert.equal(evaluate("a × b ÷ c", { a: 6, b: 4, c: 8 }), 3);
  assert.equal(evaluate("a * 1e-3", { a: 2500 }), 2.5);
  assert.equal(evaluate("a * .5", { a: 4 }), 2);
});

test("functions and pi", () => {
  assert.equal(evaluate("sqrt(x)", { x: 16 }), 4);
  assert.equal(evaluate("log(x)", { x: 1000 }), 3);
  assert.equal(evaluate("abs(x - 5)", { x: 2 }), 3);
  assert.ok(Math.abs(evaluate("pi * r ^ 2", { r: 1 }) - Math.PI) < 1e-12);
});

test("bad formulas give a plain message, never run code", () => {
  fails(() => parse(""), /Enter a formula/);
  fails(() => parse("a +"), /not complete/);
  fails(() => parse("(a + b"), /not closed/);
  fails(() => parse("a + b)"), /too many/);
  fails(() => parse("a b"), /missing/);
  fails(() => parse("2 * 3"), /field name/);
  fails(() => parse("foo(a)"), /no function/);
  fails(() => parse("sqrt"), /needs brackets/);
  fails(() => parse("a; alert(1)"), /can't use/);
  fails(() => parse("constructor.constructor('x')()"), /can't use/);
  fails(() => parse("a[0]"), /can't use/);
});

test("missing values and no-answer results are refused", () => {
  fails(() => evaluate("a / b", { a: 1, b: 0 }), /division by zero/);
  fails(() => evaluate("a + b", { a: 1 }), /number for b/);
  fails(() => evaluate("sqrt(a)", { a: -1 }), /No answer/);
  fails(() => evaluate("a * volume_per_well", { a: 1, volume_per_well: NaN }), /volume per well/);
});

test("answers show four significant figures", () => {
  assert.equal(show(6.6), "6.6");
  assert.equal(show(2 / 3), "0.6667");
  assert.equal(show(123456), "123,500");
  assert.equal(show(0), "0");
  assert.equal(show(1.5e-6), "1.5e-6");
  assert.equal(show(-0.25), "-0.25");
  assert.equal(label("volume_per_well"), "volume per well");
});
