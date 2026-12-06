"""Bench calculations: a line-for-line copy of web/lib/calc.js.

Both must give the same answer and step strings for the same inputs; web/test/calc_cases.json holds
the shared cases. Numbers are printed the way JavaScript prints them (js_str), and rounding follows
Math.round and Number.prototype.toPrecision, so the strings match character for character.
"""

import math
import re
from decimal import ROUND_HALF_UP, Decimal

# Units accepted as input.
UNITS = {
    "volume": {"L": 1.0, "mL": 1e-3, "uL": 1e-6, "nL": 1e-9},
    "mass": {"kg": 1e3, "g": 1.0, "mg": 1e-3, "ug": 1e-6, "ng": 1e-9},
    "molar": {"M": 1.0, "mM": 1e-3, "uM": 1e-6, "nM": 1e-9, "pM": 1e-12},
}
# Units an answer may be shown in: one step smaller than the inputs, so tiny results do not read 0.
OUT_UNITS = {
    "volume": {**UNITS["volume"], "pL": 1e-12},
    "mass": {**UNITS["mass"], "pg": 1e-12},
    "molar": {**UNITS["molar"], "fM": 1e-15},
}


class CalcError(ValueError):
    pass


EPS = 1e-9
# Answers at or above this, in their largest unit, are rejected rather than printed.
TOO_BIG = 1e15


class _Undefined:
    """A missing argument, which JavaScript prints as 'undefined' (and null as 'null')."""


UNDEF = _Undefined()


# ---- JavaScript number semantics --------------------------------------------------------------------

def js_str(x) -> str:
    """String(x) as JavaScript gives it: 1 not 1.0, 1e-7 not 1e-07, 1e+21 not 1e+21.0."""
    if x is UNDEF:
        return "undefined"
    if x is None:
        return "null"
    if isinstance(x, bool):
        return "true" if x else "false"
    if isinstance(x, str):
        return x
    x = float(x)
    if math.isnan(x):
        return "NaN"
    if math.isinf(x):
        return "Infinity" if x > 0 else "-Infinity"
    if x == 0:
        return "0"
    sign = "-" if x < 0 else ""
    # repr gives the shortest digits that round-trip, as JavaScript does.
    _, digits, exp = Decimal(repr(abs(x))).normalize().as_tuple()
    ds = "".join(map(str, digits))
    k = len(ds)
    n = exp + k
    if k <= n <= 21:
        body = ds + "0" * (n - k)
    elif 0 < n <= 21:
        body = ds[:n] + "." + ds[n:]
    elif -6 < n <= 0:
        body = "0." + "0" * (-n) + ds
    else:
        e = n - 1
        body = ds[0] + ("." + ds[1:] if k > 1 else "") + "e" + ("+" if e >= 0 else "-") + str(abs(e))
    return sign + body


def js_round(x: float) -> float:
    """Math.round: the nearest integer, halves toward +infinity."""
    if not math.isfinite(x):
        return x
    f = math.floor(x)
    return float(f + 1) if x - f >= 0.5 else float(f)


def _sig(x: float, p: int) -> float:
    """Number(x.toPrecision(p)): p significant figures, halves away from zero."""
    if x == 0 or not math.isfinite(x):
        return x
    d = Decimal(x)
    q = Decimal(1).scaleb(d.adjusted() - p + 1)
    return float(d.quantize(q, rounding=ROUND_HALF_UP))


def _g(x: float) -> str:
    return js_str(_sig(x, 6))


def _r4(x: float) -> float:
    return js_round(x * 1e4) / 1e4


def _nz(x: float) -> float:
    """4 decimals, but 4 significant figures below 1, so a small non-zero value never reads 0."""
    return _sig(x, 4) if x != 0 and abs(x) < 1 else _r4(x)


def _fin(x: float) -> float:
    """A computed number must be finite and small enough to print as plain digits."""
    if not math.isfinite(x):
        raise CalcError("Those inputs do not give a finite answer.")
    if abs(x) >= TOO_BIG:
        raise CalcError("Those inputs give an answer too large to show.")
    return x


def _amt(x: float) -> float:
    """As _fin, for a quantity that cannot be zero: zero here means it underflowed."""
    _fin(x)
    if x == 0:
        raise CalcError("Those inputs give an answer too small to show.")
    return x


def _show(x: float) -> str:
    return _g(_nz(_fin(x)))


def _comma0(x: float) -> str:
    """Whole numbers with commas; below 1, significant figures instead of a misleading 0."""
    _amt(x)
    if abs(x) < 1:
        return _g(x)
    return f"{int(js_round(x)):,}"


_DEC = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[+-]?Infinity")
_RADIX = {"0x": 16, "0X": 16, "0o": 8, "0O": 8, "0b": 2, "0B": 2}


def _js_number(s: str) -> float:
    """Number(s) for a trimmed, non-blank string; NaN when JavaScript would give NaN."""
    if _DEC.fullmatch(s):
        return float(s.replace("Infinity", "inf"))
    base = _RADIX.get(s[:2])
    if base:
        try:
            return float(int(s[2:], base)) if "_" not in s else math.nan
        except (ValueError, OverflowError):
            return math.nan
    return math.nan


# ---- Inputs -----------------------------------------------------------------------------------------

def num(args: dict, key: str, label=None, min=None, above=None, max=None,
        integer=False, optional=False, dflt=None):
    """Read one input. Blank, missing, non-numeric, negative or out-of-range values raise a short CalcError."""
    label = key if label is None else label
    raw = args.get(key)
    blank = raw is None or (isinstance(raw, str) and raw.strip() == "")
    if blank:
        if optional:
            return dflt
        raise CalcError(f"Enter the {label}.")
    if isinstance(raw, bool):
        v = math.nan
    elif isinstance(raw, (int, float)):
        try:
            v = float(raw)
        except OverflowError:
            v = math.inf
    elif isinstance(raw, str):
        v = _js_number(raw.strip())
    else:
        v = math.nan
    if not math.isfinite(v):
        raise CalcError(f"The {label} must be a number.")
    if above is not None and not (v > above):
        raise CalcError(f"The {label} must be above zero." if above == 0 else f"The {label} must be above {js_str(above)}.")
    if min is not None and v < min:
        raise CalcError(f"The {label} cannot be negative." if min == 0 else f"The {label} must be at least {js_str(min)}.")
    if max is not None and v > max:
        raise CalcError(f"The {label} must be at most {js_str(max)}.")
    if integer and not v.is_integer():
        raise CalcError(f"The {label} must be a whole number.")
    return v


def _to_base(value: float, unit, kind: str) -> float:
    table = UNITS[kind]
    if not isinstance(unit, str) or unit not in table:
        raise CalcError(f"'{js_str(unit)}' is not a {kind} unit. Use one of {', '.join(table)}.")
    return value * table[unit]


def tidy(value: float, kind: str) -> tuple[float, str]:
    """The largest unit whose displayed value is at least 1. Comparing the rounded value absorbs
    floating-point error, so 0.0009999999 L reads 1 mL, never 1000 uL. Below the smallest unit
    the value keeps 4 significant figures, so it never reads 0."""
    if value == 0 or not math.isfinite(value):
        _amt(value)  # the size limit applies to the shown value, below
    entries = sorted(OUT_UNITS[kind].items(), key=lambda kv: -kv[1])
    for unit, factor in entries:
        shown = _r4(abs(value) / factor)
        if shown >= 1:
            return math.copysign(1, value) * _fin(shown), unit
    unit, factor = entries[-1]
    return _nz(value / factor), unit


# ---- Calculations -----------------------------------------------------------------------------------

def dilution(a: dict) -> dict:
    c1 = num(a, "c1", label="stock concentration", above=0)
    c2 = num(a, "c2", label="target concentration", above=0)
    v2 = num(a, "v2", label="final volume", above=0)
    c1_unit, c2_unit, v2_unit = (a.get(k, UNDEF) for k in ("c1_unit", "c2_unit", "v2_unit"))
    C1, C2, V2 = _to_base(c1, c1_unit, "molar"), _to_base(c2, c2_unit, "molar"), _to_base(v2, v2_unit, "volume")
    if C2 > C1 * (1 + EPS):
        raise CalcError("The target is more concentrated than the stock. You cannot dilute up to it.")
    intro = f"V1 = C2 V2 / C1 = ({_g(c2)} {c2_unit} x {_g(v2)} {v2_unit}) / {_g(c1)} {c1_unit}"
    if abs(C2 - C1) <= C1 * EPS:
        return {
            "formula": "C1 V1 = C2 V2",
            "answer": f"{_g(v2)} {v2_unit} of stock as it is; no dilution needed",
            "steps": [intro, "the stock is already at the target concentration",
                      f"take {_g(v2)} {v2_unit} of stock and add no diluent"],
            "fold": 1,
        }
    V1 = (C2 * V2) / C1
    stock, su = tidy(V1, "volume")
    diluent, du = tidy(V2 - V1, "volume")
    return {
        "formula": "C1 V1 = C2 V2",
        "answer": f"{js_str(stock)} {su} of stock, made up to {_g(v2)} {v2_unit}",
        "steps": [intro, f"take {js_str(stock)} {su} of stock",
                  f"add {js_str(diluent)} {du} of diluent to reach {_g(v2)} {v2_unit}"],
        "fold": js_round((C1 / C2) * 100) / 100,
    }


def molarity(a: dict) -> dict:
    mw = num(a, "mw", label="molecular weight", above=0)
    m = num(a, "molarity", label="concentration", above=0)
    volume = num(a, "volume", label="volume", above=0)
    m_unit, v_unit = a.get("m_unit", UNDEF), a.get("v_unit", UNDEF)
    grams = mw * _to_base(m, m_unit, "molar") * _to_base(volume, v_unit, "volume")
    amount, unit = tidy(grams, "mass")
    return {
        "formula": "mass = MW x M x V",
        "answer": f"{js_str(amount)} {unit}",
        "steps": [f"mass = {_g(mw)} g/mol x {_g(m)} {js_str(m_unit)} x {_g(volume)} {js_str(v_unit)}",
                  f"= {_g(grams)} g", f"= {js_str(amount)} {unit}"],
    }


def percent(a: dict) -> dict:
    """w/v: grams per 100 mL. v/v: mL per 100 mL."""
    pct = num(a, "percent", label="percent", above=0)
    volume = num(a, "volume", label="volume", above=0)
    v_unit, basis = a.get("v_unit", UNDEF), a.get("basis", "w/v")
    if basis not in ("w/v", "v/v"):
        raise CalcError("Use w/v or v/v.")
    if basis == "v/v" and pct > 100:
        raise CalcError("A v/v percent cannot be above 100.")
    V = _to_base(volume, v_unit, "volume")
    mL = V * 1000
    if basis == "v/v":
        litres = (pct / 100) * V
        amount, unit = tidy(litres, "volume")
        return {
            "formula": f"v/v: {_g(pct)}% means {_g(pct)} mL per 100 mL",
            "answer": f"{js_str(amount)} {unit} in {_g(volume)} {v_unit}",
            "steps": [f"{_g(pct)} mL per 100 mL x {_g(mL)} mL / 100 = {_g(litres * 1000)} mL",
                      f"= {js_str(amount)} {unit}"],
        }
    grams = (pct / 100) * mL
    amount, unit = tidy(grams, "mass")
    return {
        "formula": f"w/v: {_g(pct)}% means {_g(pct)} g per 100 mL",
        "answer": f"{js_str(amount)} {unit} in {_g(volume)} {v_unit}",
        "steps": [f"{_g(pct)} g per 100 mL x {_g(mL)} mL / 100 = {_g(grams)} g", f"= {js_str(amount)} {unit}"],
    }


def serial(a: dict) -> dict:
    start = num(a, "start", label="starting concentration", above=0)
    fold = num(a, "fold", label="fold per step", above=1)
    steps = num(a, "steps", label="number of steps", min=1, max=24, integer=True)
    out = []
    conc = _to_base(start, a.get("unit", UNDEF), "molar")
    for i in range(int(steps) + 1):
        v, u = tidy(conc, "molar")
        out.append(f"step {i}: {js_str(v)} {u}")
        conc /= fold
    return {"formula": f"1 in {_g(fold)} each step", "answer": out[-1].split(": ")[1] + " at the last step", "steps": out}


def seeding(a: dict) -> dict:
    """Total cells for a dish or volume: density per unit x amount. The page's "Cell seeding" form."""
    density = num(a, "density", label="cells per unit", above=0)
    amount = num(a, "area_or_volume", label="amount", above=0)
    raw = a.get("unit")
    unit = ("" if raw is None else js_str(raw)).strip()
    if not unit:
        raise CalcError("Enter the unit name.")
    total = density * amount
    return {
        "formula": "cells = density x amount",
        "answer": f"{_comma0(total)} cells",
        "steps": [f"{_comma0(density)} per {unit} x {_g(amount)} {unit}", f"= {_comma0(total)} cells"],
    }


def seed_plate(a: dict) -> dict:
    """From a count to a pipette: uL of suspension per well, and how to make it up as one master mix."""
    count = num(a, "count", label="cell concentration (cells per mL)", above=0)
    want = num(a, "want", label="cells per well", above=0)
    wells = num(a, "wells", label="number of wells", min=1, integer=True, optional=True, dflt=1)
    well_ul = num(a, "well_ul", label="volume per well", min=0, optional=True, dflt=0)
    extra = num(a, "extra", label="spare percent", min=0, max=100, optional=True, dflt=10)
    per_well = _amt((want / count) * 1000)
    lines = [
        "uL of suspension per well = cells wanted / cells per mL x 1000",
        f"= {_comma0(want)} / {_comma0(count)} x 1000 = {_show(per_well)} uL",
    ]
    if well_ul > 0 and per_well > well_ul * (1 + EPS):
        raise CalcError(f"Each well would need {_show(per_well)} uL of suspension but holds {_g(well_ul)} uL. "
                        "The cells are too dilute: spin down, resuspend in less medium and count again.")
    n = _amt(wells * (1 + extra / 100))
    susp = _amt(per_well * n)
    out = {"formula": "uL per well = cells wanted / (cells per mL) x 1000", "steps": lines}
    spare = f" plus {_g(extra)}% spare ({_show(n)} wells' worth)" if extra else ""
    plural = "" if wells == 1 else "s"
    if well_ul > 0:
        medium = max(0.0, (well_ul - per_well) * n)
        lines.append(f"top up each well with {_show(max(0.0, well_ul - per_well))} uL of medium to reach {_g(well_ul)} uL")
        sv, su = tidy(susp * 1e-6, "volume")
        mv, mu = tidy(medium * 1e-6, "volume") if medium > 0 else (0, "uL")
        lines.append(f"for {js_str(wells)} well{plural}{spare}, mix {js_str(sv)} {su} of suspension with {js_str(mv)} {mu} of medium")
        lines.append(f"then put {_g(well_ul)} uL of the mix in each well; the mix holds {_comma0((want / well_ul) * 1000)} cells per mL")
        out["answer"] = f"{_show(per_well)} uL of suspension per well, or {js_str(sv)} {su} suspension + {js_str(mv)} {mu} medium as one mix"
    else:
        sv, su = tidy(susp * 1e-6, "volume")
        lines.append(f"for {js_str(wells)} well{plural}{spare}: {js_str(sv)} {su} of suspension")
        out["answer"] = f"{_show(per_well)} uL of suspension per well"
    lines.append(f"cells needed in all: {_comma0(want * n)}")
    return out


def count(a: dict) -> dict:
    """A haemocytometer count to cells per mL. Each large square of an improved Neubauer chamber holds
    0.1 uL (1e-4 mL). `cells` is the live count; `dead` (optional, e.g. trypan blue) adds a viability line."""
    cells = num(a, "cells", label="cells counted", above=0)
    squares = num(a, "squares", label="large squares counted", above=0, integer=True, optional=True, dflt=4)
    dil = num(a, "dilution", label="dilution factor", min=1, optional=True, dflt=1)
    dead = num(a, "dead", label="dead cells counted", min=0, optional=True, dflt=0)
    per = cells / squares
    conc = per * dil * 1e4
    steps = [f"{_g(cells)} cells / {_g(squares)} squares = {_show(per)} per square",
             f"x {_g(dil)} dilution x 10,000 = {_comma0(conc)} cells per mL"]
    out = {"formula": "cells per mL = mean per large square x dilution x 10,000",
           "answer": f"{_comma0(conc)} cells per mL", "steps": steps, "value": conc}
    if dead > 0:
        out["viability"] = js_round((1000 * cells) / (cells + dead)) / 10
        steps.append(f"viability: {_g(cells)} live of {_g(cells + dead)} = {js_str(out['viability'])}%")
    return out


RCF_K = 1.118e-5


def rcf(a: dict) -> dict:
    r = num(a, "rpm", label="speed (rpm)", above=0)
    radius = num(a, "radius_mm", label="rotor radius", above=0)
    v = RCF_K * (radius / 10) * (r * r)
    return {
        "formula": "RCF = 1.118e-5 x r(cm) x rpm^2",
        "answer": f"{_comma0(v)} x g",
        "steps": [f"r = {_g(radius)} mm = {_g(radius / 10)} cm",
                  f"RCF = 1.118e-5 x {_g(radius / 10)} x {_g(r)}^2 = {_comma0(v)} x g"],
    }


def rpm(a: dict) -> dict:
    force = num(a, "rcf", label="force (x g)", above=0)
    radius = num(a, "radius_mm", label="rotor radius", above=0)
    v = math.sqrt(force / (RCF_K * (radius / 10)))
    return {
        "formula": "rpm = sqrt(RCF / (1.118e-5 x r(cm)))",
        "answer": f"{_comma0(v)} rpm",
        "steps": [f"r = {_g(radius)} mm = {_g(radius / 10)} cm",
                  f"rpm = sqrt({_g(force)} / (1.118e-5 x {_g(radius / 10)})) = {_comma0(v)} rpm"],
    }


KINDS = {"dilution": dilution, "molarity": molarity, "percent": percent, "serial": serial, "seeding": seeding,
         "seed_plate": seed_plate, "count": count, "rcf": rcf, "rpm": rpm}


def run(kind: str, args: dict) -> dict:
    fn = KINDS.get(kind)
    if not fn:
        raise CalcError(f"No calculation called '{kind}'.")
    try:
        out = fn(args or {})
    except (ZeroDivisionError, OverflowError):
        # JavaScript gives Infinity here, which fin() turns into this message.
        raise CalcError("Those inputs do not give a finite answer.")
    # Every computed number passes _fin() or _amt() on its way into a string; this is a last guard.
    for s in [out["answer"], *out["steps"]]:
        if re.search(r"NaN|Infinity|∞", s):
            raise CalcError("Those inputs do not give a finite answer.")
    return {**out, "kind": kind}
