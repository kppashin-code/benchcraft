// Your own calculations: a formula over named fields, read by a small parser (no eval).
// Numbers, field names, + - * / ^ (also × ÷), brackets, and sqrt ln log exp abs, and pi.

export class FormulaError extends Error {}

const FUNCS = { sqrt: Math.sqrt, ln: Math.log, log: Math.log10, exp: Math.exp, abs: Math.abs };
const CONSTS = { pi: Math.PI };
const MAX_FIELDS = 12;

function tokens(src) {
  const out = [];
  const s = String(src ?? "").replace(/×/g, "*").replace(/÷/g, "/");
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
    if (num) { out.push({ t: "num", v: parseFloat(num[0]) }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
    if ("+-*/^(),".includes(c)) { out.push({ t: c }); i++; continue; }
    throw new FormulaError(`The formula can't use "${c}".`);
  }
  return out;
}

// Parses into a tree; fields are the names that are not functions or constants, in order of use.
export function parse(src) {
  const ts = tokens(src);
  if (!ts.length) throw new FormulaError("Enter a formula.");
  let i = 0;
  const fields = [];
  const peek = () => ts[i] || { t: "end" };
  const take = (t) => {
    if (peek().t !== t) throw new FormulaError(t === ")" ? "A bracket is not closed." : "The formula is not complete.");
    return ts[i++];
  };
  // sum := term (('+'|'-') term)* ; term := unary (('*'|'/') unary)* ; unary := '-' unary | power ; power := atom ('^' unary)?
  function sum() {
    let n = term();
    while (peek().t === "+" || peek().t === "-") n = { op: ts[i++].t, a: n, b: term() };
    return n;
  }
  function term() {
    let n = unary();
    while (peek().t === "*" || peek().t === "/") n = { op: ts[i++].t, a: n, b: unary() };
    return n;
  }
  function unary() {
    if (peek().t === "-") { i++; return { op: "neg", a: unary() }; }
    if (peek().t === "+") { i++; return unary(); }
    return power();
  }
  function power() {
    const n = atom();
    if (peek().t === "^") { i++; return { op: "^", a: n, b: unary() }; }
    return n;
  }
  function atom() {
    const k = peek();
    if (k.t === "num") { i++; return { num: k.v }; }
    if (k.t === "(") { i++; const n = sum(); take(")"); return n; }
    if (k.t === "id") {
      i++;
      const name = k.v;
      if (peek().t === "(") {
        const f = FUNCS[name.toLowerCase()];
        if (!f) throw new FormulaError(`There is no function called ${name}.`);
        i++; const a = sum(); take(")");
        return { fn: name.toLowerCase(), a };
      }
      if (name.toLowerCase() in CONSTS) return { num: CONSTS[name.toLowerCase()] };
      if (name.toLowerCase() in FUNCS) throw new FormulaError(`${name} needs brackets, like ${name}(x).`);
      if (!fields.includes(name)) fields.push(name);
      return { field: name };
    }
    throw new FormulaError("The formula is not complete.");
  }
  const tree = sum();
  if (i < ts.length) throw new FormulaError(ts[i].t === ")" ? "There is a bracket too many." : "Something is missing between two parts of the formula.");
  if (!fields.length) throw new FormulaError("Use at least one field name, like volume * 2.");
  if (fields.length > MAX_FIELDS) throw new FormulaError(`Use at most ${MAX_FIELDS} fields.`);
  return { tree, fields };
}

function evalTree(n, v) {
  if ("num" in n) return n.num;
  if ("field" in n) return v[n.field];
  if (n.fn) return FUNCS[n.fn](evalTree(n.a, v));
  const a = evalTree(n.a, v);
  if (n.op === "neg") return -a;
  const b = evalTree(n.b, v);
  if (n.op === "+") return a + b;
  if (n.op === "-") return a - b;
  if (n.op === "*") return a * b;
  if (n.op === "/") return a / b;
  return a ** b;
}

// The answer for the given field values (numbers keyed by field name).
export function evaluate(src, values) {
  const { tree, fields } = typeof src === "string" ? parse(src) : src;
  for (const f of fields) {
    if (typeof values[f] !== "number" || !Number.isFinite(values[f])) throw new FormulaError(`Enter a number for ${label(f)}.`);
  }
  const out = evalTree(tree, values);
  if (!Number.isFinite(out)) throw new FormulaError("No answer for these numbers, for example a division by zero.");
  return out;
}

// A field name as a label: volume_per_well -> volume per well.
export const label = (name) => name.replace(/_/g, " ");

// Four significant figures, without trailing zeros; very large or small numbers in powers of ten.
export function show(n) {
  if (n === 0) return "0";
  const a = Math.abs(n);
  if (a >= 1e9 || a < 1e-4) return n.toExponential(3).replace(/\.?0+e/, "e");
  return parseFloat(n.toPrecision(4)).toLocaleString("en-US", { maximumFractionDigits: 8 });
}
