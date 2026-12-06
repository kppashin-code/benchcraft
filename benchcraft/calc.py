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


def _out(x: float):
    """A number in a result, as JSON from JavaScript would carry it: 200, not 200.0, and null (None)
    for one that is not finite, as JSON.stringify writes NaN and Infinity."""
    if isinstance(x, float) and not math.isfinite(x):
        return None
    return int(x) if isinstance(x, float) and x.is_integer() and abs(x) < 2 ** 53 else x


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
    # A unit given as anything but text (a list, a number) is refused; a missing one reads 'undefined'.
    if unit is not UNDEF and unit is not None and not isinstance(unit, str):
        raise CalcError(f"Use one of {', '.join(table)} for the {kind} unit.")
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
    intro = f"V1 = C2 V2 / C1 = ({_g(c2)} {c2_unit} × {_g(v2)} {v2_unit}) / {_g(c1)} {c1_unit}"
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
        "fold": _out(js_round((C1 / C2) * 100) / 100),
    }


def molarity(a: dict) -> dict:
    mw = num(a, "mw", label="molecular weight", above=0)
    m = num(a, "molarity", label="concentration", above=0)
    volume = num(a, "volume", label="volume", above=0)
    m_unit, v_unit = a.get("m_unit", UNDEF), a.get("v_unit", UNDEF)
    grams = mw * _to_base(m, m_unit, "molar") * _to_base(volume, v_unit, "volume")
    amount, unit = tidy(grams, "mass")
    return {
        "formula": "mass = MW × M × V",
        "answer": f"{js_str(amount)} {unit}",
        "steps": [f"mass = {_g(mw)} g/mol × {_g(m)} {js_str(m_unit)} × {_g(volume)} {js_str(v_unit)}",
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
            "steps": [f"{_g(pct)} mL per 100 mL × {_g(mL)} mL / 100 = {_g(litres * 1000)} mL",
                      f"= {js_str(amount)} {unit}"],
        }
    grams = (pct / 100) * mL
    amount, unit = tidy(grams, "mass")
    return {
        "formula": f"w/v: {_g(pct)}% means {_g(pct)} g per 100 mL",
        "answer": f"{js_str(amount)} {unit} in {_g(volume)} {v_unit}",
        "steps": [f"{_g(pct)} g per 100 mL × {_g(mL)} mL / 100 = {_g(grams)} g", f"= {js_str(amount)} {unit}"],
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
    unit = raw.strip() if isinstance(raw, str) else ""
    if not unit:
        raise CalcError("Enter the unit name.")
    total = density * amount
    return {
        "formula": "cells = density × amount",
        "answer": f"{_comma0(total)} cells",
        "steps": [f"{_comma0(density)} per {unit} × {_g(amount)} {unit}", f"= {_comma0(total)} cells"],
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
        "uL of suspension per well = cells wanted / cells per mL × 1000",
        f"= {_comma0(want)} / {_comma0(count)} × 1000 = {_show(per_well)} uL",
    ]
    if well_ul > 0 and per_well > well_ul * (1 + EPS):
        raise CalcError(f"Each well would need {_show(per_well)} uL of suspension but holds {_g(well_ul)} uL. "
                        "The cells are too dilute: spin down, resuspend in less medium and count again.")
    n = _amt(wells * (1 + extra / 100))
    susp = _amt(per_well * n)
    out = {"formula": "uL per well = cells wanted / (cells per mL) × 1000", "steps": lines}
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
             f"× {_g(dil)} dilution × 10,000 = {_comma0(conc)} cells per mL"]
    out = {"formula": "cells per mL = mean per large square × dilution × 10,000",
           "answer": f"{_comma0(conc)} cells per mL", "steps": steps, "value": _out(conc)}
    if dead > 0:
        out["viability"] = _out(js_round((1000 * cells) / (cells + dead)) / 10)
        steps.append(f"viability: {_g(cells)} live of {_g(cells + dead)} = {js_str(out['viability'])}%")
    return out


RCF_K = 1.118e-5


def rcf(a: dict) -> dict:
    r = num(a, "rpm", label="speed (rpm)", above=0)
    radius = num(a, "radius_mm", label="rotor radius", above=0)
    v = RCF_K * (radius / 10) * (r * r)
    return {
        "formula": "RCF = 1.118e-5 × r(cm) × rpm²",
        "answer": f"{_comma0(v)} × g",
        "steps": [f"r = {_g(radius)} mm = {_g(radius / 10)} cm",
                  f"RCF = 1.118e-5 × {_g(radius / 10)} × {_g(r)}² = {_comma0(v)} × g"],
    }


def rpm(a: dict) -> dict:
    force = num(a, "rcf", label="force (× g)", above=0)
    radius = num(a, "radius_mm", label="rotor radius", above=0)
    v = math.sqrt(force / (RCF_K * (radius / 10)))
    return {
        "formula": "rpm = sqrt(RCF / (1.118e-5 × r(cm)))",
        "answer": f"{_comma0(v)} rpm",
        "steps": [f"r = {_g(radius)} mm = {_g(radius / 10)} cm",
                  f"rpm = sqrt({_g(force)} / (1.118e-5 × {_g(radius / 10)})) = {_comma0(v)} rpm"],
    }


# ---- Field toolkits ---------------------------------------------------------------------------------
# Small calculations offered by research field (web/lib/toolkits.js lists them for the page). Each pure
# function takes one dict of inputs and returns a number; the kind below it formats the answer.

AVOGADRO = 6.02214076e23

# Polymer synthesis


def target_dp(a: dict) -> float:
    """DPn = ([M]0/[I]0) x p, for a living or controlled chain growth. Odian, Principles of Polymerization, 4th ed., 3-15."""
    ratio = num(a, "ratio", label="monomer to initiator ratio", above=0)
    p = num(a, "conversion", label="conversion (0 to 1)", above=0, max=1, optional=True, dflt=1)
    return ratio * p


def monomer_to_initiator(a: dict) -> float:
    """[M]0/[I]0 = (Mn - M_end) / (M_monomer x p), the ratio that gives a target Mn (Odian 3-15)."""
    mn = num(a, "mn", label="target Mn (g/mol)", above=0)
    m_mon = num(a, "monomer_mw", label="monomer molar mass", above=0)
    m_end = num(a, "end_mw", label="end group molar mass", min=0, optional=True, dflt=0)
    p = num(a, "conversion", label="conversion (0 to 1)", above=0, max=1, optional=True, dflt=1)
    if not (mn > m_end):
        raise CalcError("The target Mn must be larger than the end group molar mass.")
    return (mn - m_end) / (m_mon * p)


def theoretical_mn(a: dict) -> float:
    """Mn = DPn x M_monomer + M_end, the theoretical number-average molar mass (Odian 3-15)."""
    dp = num(a, "dp", label="degree of polymerisation", above=0)
    m_mon = num(a, "monomer_mw", label="monomer molar mass", above=0)
    m_end = num(a, "end_mw", label="end group molar mass", min=0, optional=True, dflt=0)
    return dp * m_mon + m_end


def initiator_mass(a: dict) -> float:
    """m_I = (m_M / M_M) / ratio x M_I, the initiator (or CTA) mass for a monomer mass and [M]0/[I]0."""
    m_m = num(a, "monomer_g", label="monomer mass (g)", above=0)
    mm = num(a, "monomer_mw", label="monomer molar mass", above=0)
    ratio = num(a, "ratio", label="monomer to initiator ratio", above=0)
    mi = num(a, "initiator_mw", label="initiator molar mass", above=0)
    return (m_m / mm / ratio) * mi


def carothers_dp(a: dict) -> float:
    """Xn = (1 + r) / (1 + r - 2rp), step growth. Odian 2-137 (Carothers 1936)."""
    p = num(a, "conversion", label="extent of reaction (0 to 1)", min=0, max=1)
    r = num(a, "r", label="stoichiometric ratio r (0 to 1)", above=0, max=1, optional=True, dflt=1)
    denom = 1 + r - 2 * r * p
    if not (denom > 0):
        raise CalcError("At full conversion with r = 1 the chain length has no limit.")
    return (1 + r) / denom


def wt_solids(a: dict) -> float:
    """wt% solids = 100 x m_solids / (m_solids + m_solvent). Definition."""
    solids = num(a, "solids_g", label="solids mass (g)", above=0)
    solvent = num(a, "solvent_g", label="solvent mass (g)", min=0)
    return (100 * solids) / (solids + solvent)


def solvent_for_solids(a: dict) -> float:
    """m_solvent = m_solids x (100 / wt% - 1). Rearranged definition."""
    solids = num(a, "solids_g", label="solids mass (g)", above=0)
    wt = num(a, "wt_percent", label="target wt% solids", above=0, max=100)
    return solids * (100 / wt - 1)


def crosslinker_mol(a: dict) -> float:
    """n_XL = n_M x x / (100 - x), crosslinker moles for x mol% of all polymerisable monomer."""
    n_m = num(a, "monomer_mol", label="monomer amount (mol)", above=0)
    x = num(a, "mol_percent", label="crosslinker mol%", above=0)
    if not (x < 100):
        raise CalcError("The crosslinker mol% must be below 100.")
    return (n_m * x) / (100 - x)


def crosslinker_mol_percent(a: dict) -> float:
    """mol% XL = 100 x n_XL / (n_XL + n_M). Definition."""
    n_xl = num(a, "crosslinker_mol", label="crosslinker amount (mol)", above=0)
    n_m = num(a, "monomer_mol", label="monomer amount (mol)", above=0)
    return (100 * n_xl) / (n_xl + n_m)


def dispersity_of(a: dict) -> float:
    """Đ = Mw / Mn. IUPAC Recommendations 2009, Pure Appl. Chem. 81, 351."""
    mw = num(a, "mw", label="Mw", above=0)
    mn = num(a, "mn", label="Mn", above=0)
    return mw / mn


# Cell culture


def doubling_time(a: dict) -> float:
    """Td = t x ln 2 / ln(N / N0), exponential growth. Freshney, Culture of Animal Cells, 7th ed., ch. 19."""
    n0 = num(a, "n0", label="starting cell number", above=0)
    n = num(a, "n", label="final cell number", above=0)
    t = num(a, "hours", label="time (hours)", above=0)
    if not (n > n0):
        raise CalcError("The final count must be above the starting count.")
    return (t * math.log(2)) / math.log(n / n0)


def population_doublings(a: dict) -> float:
    """PD = log2(N / N0), population doublings in one passage. ATCC Animal Cell Culture Guide."""
    n0 = num(a, "n0", label="cells seeded", above=0)
    n = num(a, "n", label="cells harvested", above=0)
    return math.log2(n / n0)


def viability_of(a: dict) -> float:
    """viability % = 100 x live / (live + dead), trypan blue exclusion. Strober, Curr. Protoc. Immunol. 2015, A3.B."""
    live = num(a, "live", label="live cells", min=0)
    dead = num(a, "dead", label="dead cells", min=0)
    if not (live + dead > 0):
        raise CalcError("Count at least one cell.")
    return (100 * live) / (live + dead)


# Molecular biology


def _ds_dna_mw(bp: float) -> float:
    """MW(dsDNA) = bp x 617.96 + 36.04 g/mol. NEB, NEBioCalculator."""
    return bp * 617.96 + 36.04


def ds_dna_pmol(a: dict) -> float:
    """pmol = ng x 1000 / MW. NEB, NEBioCalculator (dsDNA mass to moles)."""
    ng = num(a, "ng", label="DNA mass (ng)", above=0)
    bp = num(a, "bp", label="length (bp)", above=0, integer=True)
    return (ng * 1000) / _ds_dna_mw(bp)


def ligation_insert_ng(a: dict) -> float:
    """insert ng = vector ng x (insert bp / vector bp) x molar ratio. NEB, NEBioCalculator (ligation)."""
    vector_ng = num(a, "vector_ng", label="vector mass (ng)", above=0)
    vector_bp = num(a, "vector_bp", label="vector length (bp)", above=0)
    insert_bp = num(a, "insert_bp", label="insert length (bp)", above=0)
    ratio = num(a, "ratio", label="insert to vector molar ratio", above=0, optional=True, dflt=3)
    return vector_ng * (insert_bp / vector_bp) * ratio


A260 = {"dsDNA": 50, "ssDNA": 33, "RNA": 40}


def _a260_type(a: dict) -> str:
    t = a.get("type")
    t = "dsDNA" if t is None else t
    if not isinstance(t, str) or t not in A260:
        raise CalcError("Use dsDNA, ssDNA or RNA.")
    return t


def a260_concentration(a: dict) -> float:
    """ug/mL = A260 x factor x dilution. Sambrook & Russell, Molecular Cloning, 3rd ed., A8.20."""
    absorb = num(a, "a260", label="A260", min=0)
    dil = num(a, "dilution", label="dilution factor", min=1, optional=True, dflt=1)
    return absorb * A260[_a260_type(a)] * dil


def ds_dna_copies(a: dict) -> float:
    """copies = ng x 1e-9 x N_A / (bp x 617.96 + 36.04), dsDNA copy number (NEB)."""
    ng = num(a, "ng", label="DNA mass (ng)", above=0)
    bp = num(a, "bp", label="length (bp)", above=0, integer=True)
    return (ng * 1e-9 * AVOGADRO) / _ds_dna_mw(bp)


def _primer(a: dict) -> str:
    raw = a.get("sequence")
    seq = re.sub(r"\s+", "", (raw if isinstance(raw, str) else "").upper())
    if not seq:
        raise CalcError("Enter the primer sequence.")
    if not re.fullmatch(r"[ACGT]+", seq):
        raise CalcError("Use only A, C, G and T.")
    return seq


def wallace_tm_of(a: dict) -> int:
    """Tm = 2(A+T) + 4(G+C) degC, for primers under about 14 nt. Wallace et al., Nucleic Acids Res. 1979, 6, 3543."""
    seq = _primer(a)
    gc = len(re.findall(r"[GC]", seq))
    return 2 * (len(seq) - gc) + 4 * gc


# Materials


def archimedes_density(a: dict) -> float:
    """rho = m_air x rho_fluid / (m_air - m_fluid), Archimedes density. ASTM B962 / ISO 3369."""
    air = num(a, "mass_air", label="mass in air (g)", above=0)
    wet = num(a, "mass_fluid", label="mass in fluid (g)", min=0)
    rho = num(a, "fluid_density", label="fluid density (g/cm3)", above=0, optional=True, dflt=0.9982)
    if not (air > wet):
        raise CalcError("The mass in air must be above the mass in the fluid.")
    return (air * rho) / (air - wet)


def porosity_of(a: dict) -> float:
    """porosity % = 100 x (1 - rho_bulk / rho_theoretical). Definition."""
    bulk = num(a, "bulk", label="measured density", above=0)
    theo = num(a, "theoretical", label="theoretical density", above=0)
    if bulk > theo:
        raise CalcError("The measured density cannot be above the theoretical density.")
    return 100 * (1 - bulk / theo)


def youngs_modulus(a: dict) -> float:
    """E = (F / A) / (dL / L0); N and mm2 give MPa. ASTM E111."""
    f = num(a, "force_n", label="force (N)", above=0)
    area = num(a, "area_mm2", label="cross-section (mm2)", above=0)
    dl = num(a, "extension_mm", label="extension (mm)", above=0)
    l0 = num(a, "gauge_mm", label="gauge length (mm)", above=0)
    return f / area / (dl / l0)


def rule_of_mixtures(a: dict) -> float:
    """E_c = Vf x E_f + (1 - Vf) x E_m, rule of mixtures (Voigt). Callister, Materials Science and Engineering, 16.5."""
    vf = num(a, "vf", label="fibre volume fraction (0 to 1)", min=0, max=1)
    ef = num(a, "fibre", label="fibre property", min=0)
    em = num(a, "matrix", label="matrix property", min=0)
    return vf * ef + (1 - vf) * em


def wt_to_mol_percent(a: dict) -> float:
    """x_A = (w_A / M_A) / (w_A / M_A + w_B / M_B) x 100, wt% to mol% for two components."""
    w_a = num(a, "wt_a", label="wt% of A", min=0, max=100)
    m_a = num(a, "mw_a", label="molar mass of A", above=0)
    m_b = num(a, "mw_b", label="molar mass of B", above=0)
    n_a, n_b = w_a / m_a, (100 - w_a) / m_b
    return (100 * n_a) / (n_a + n_b)


# The kinds the Calculator's More tab runs: each formats one function above as formula, answer and steps.

def _opt(a, key, dflt):
    return num(a, key, optional=True, dflt=dflt)


def _k_monomer_to_initiator(a):
    ratio = monomer_to_initiator(a)
    mn, m_mon, m_end, p = num(a, "mn"), num(a, "monomer_mw"), _opt(a, "end_mw", 0), _opt(a, "conversion", 1)
    return {
        "formula": "[M]0/[I]0 = (Mn − M_end) / (M_monomer × p)",
        "answer": f"[M]0 : [I]0 = {_comma0(ratio)} : 1",
        "steps": [f"({_g(mn)} − {_g(m_end)}) / ({_g(m_mon)} × {_g(p)})", f"= {_show(mn - m_end)} / {_show(m_mon * p)}",
                  f"= {_show(ratio)}"],
    }


def _k_target_dp(a):
    dp = target_dp(a)
    return {"formula": "DPn = [M]0/[I]0 × p", "answer": f"DPn = {_show(dp)}",
            "steps": [f"{_g(num(a, 'ratio'))} × {_g(_opt(a, 'conversion', 1))} = {_show(dp)}"]}


def _k_theoretical_mn(a):
    mn = _amt(theoretical_mn(a))
    return {"formula": "Mn = DPn × M_monomer + M_end", "answer": f"Mn = {_comma0(mn)} g/mol",
            "steps": [f"{_g(num(a, 'dp'))} × {_g(num(a, 'monomer_mw'))} + {_g(_opt(a, 'end_mw', 0))}", f"= {_show(mn)} g/mol"]}


def _k_initiator_mass(a):
    grams = initiator_mass(a)
    n_m = num(a, "monomer_g") / num(a, "monomer_mw")
    n_i = n_m / num(a, "ratio")
    amount, unit = tidy(grams, "mass")
    return {
        "formula": "m_I = m_M / M_M / ([M]0/[I]0) × M_I",
        "answer": f"{js_str(amount)} {unit} of initiator",
        "steps": [f"n_M = {_g(num(a, 'monomer_g'))} g / {_g(num(a, 'monomer_mw'))} g/mol = {_show(n_m)} mol",
                  f"n_I = {_show(n_m)} mol / {_g(num(a, 'ratio'))} = {_show(n_i)} mol",
                  f"m_I = {_show(n_i)} mol × {_g(num(a, 'initiator_mw'))} g/mol = {js_str(amount)} {unit}"],
    }


def _k_carothers_dp(a):
    xn = carothers_dp(a)
    r, p = _g(_opt(a, "r", 1)), _g(num(a, "conversion"))
    return {"formula": "Xn = (1 + r) / (1 + r − 2rp)", "answer": f"Xn = {_show(xn)}",
            "steps": [f"(1 + {r}) / (1 + {r} − 2 × {r} × {p})", f"= {_show(xn)}"]}


def _k_wt_solids(a):
    pct = wt_solids(a)
    s = _g(num(a, "solids_g"))
    return {"formula": "wt% = 100 × m_solids / (m_solids + m_solvent)", "answer": f"{_show(pct)} wt% solids",
            "steps": [f"100 × {s} g / ({s} + {_g(num(a, 'solvent_g'))}) g", f"= {_show(pct)} wt%"]}


def _k_solvent_for_solids(a):
    m = solvent_for_solids(a)
    return {"formula": "m_solvent = m_solids × (100 / wt% − 1)", "answer": f"{_show(m)} g of solvent",
            "steps": [f"{_g(num(a, 'solids_g'))} g × (100 / {_g(num(a, 'wt_percent'))} − 1)", f"= {_show(m)} g"]}


def _k_crosslinker_mol(a):
    n = crosslinker_mol(a)
    x = _g(num(a, "mol_percent"))
    return {"formula": "n_XL = n_M × x / (100 − x)", "answer": f"{_show(n)} mol of crosslinker",
            "steps": [f"{_g(num(a, 'monomer_mol'))} mol × {x} / (100 − {x})", f"= {_show(n)} mol"]}


def _k_crosslinker_mol_percent(a):
    pct = crosslinker_mol_percent(a)
    x = _g(num(a, "crosslinker_mol"))
    return {"formula": "mol% = 100 × n_XL / (n_XL + n_M)", "answer": f"{_show(pct)} mol% crosslinker",
            "steps": [f"100 × {x} / ({x} + {_g(num(a, 'monomer_mol'))})", f"= {_show(pct)} mol%"]}


def _k_dispersity(a):
    d = dispersity_of(a)
    return {"formula": "Đ = Mw / Mn", "answer": f"Đ = {_show(d)}", "steps": [f"{_g(num(a, 'mw'))} / {_g(num(a, 'mn'))} = {_show(d)}"]}


def _k_doubling_time(a):
    td = doubling_time(a)
    n, n0 = num(a, "n"), num(a, "n0")
    ln = math.log(n / n0)
    return {"formula": "Td = t × ln 2 / ln(N / N0)", "answer": f"{_show(td)} h per doubling",
            "steps": [f"ln({_g(n)} / {_g(n0)}) = {_show(ln)}", f"{_g(num(a, 'hours'))} h × 0.6931 / {_show(ln)} = {_show(td)} h"]}


def _k_population_doublings(a):
    pd = population_doublings(a)
    return {"formula": "PD = log2(N / N0)", "answer": f"{_show(pd)} population doublings",
            "steps": [f"log2({_g(num(a, 'n'))} / {_g(num(a, 'n0'))}) = {_show(pd)}"]}


def _k_viability(a):
    v = viability_of(a)
    live = _g(num(a, "live"))
    return {"formula": "viability = 100 × live / (live + dead)", "answer": f"{_show(v)}% viable",
            "steps": [f"100 × {live} / ({live} + {_g(num(a, 'dead'))}) = {_show(v)}%"]}


def _k_dsdna_pmol(a):
    pmol = ds_dna_pmol(a)
    mw = _ds_dna_mw(num(a, "bp"))
    return {"formula": "pmol = ng × 1000 / (bp × 617.96 + 36.04)", "answer": f"{_show(pmol)} pmol",
            "steps": [f"MW = {_g(num(a, 'bp'))} × 617.96 + 36.04 = {_show(mw)} g/mol",
                      f"{_g(num(a, 'ng'))} ng × 1000 / {_show(mw)} = {_show(pmol)} pmol"]}


def _k_ligation_insert(a):
    ng = ligation_insert_ng(a)
    return {"formula": "insert ng = vector ng × insert bp / vector bp × ratio", "answer": f"{_show(ng)} ng of insert",
            "steps": [f"{_g(num(a, 'vector_ng'))} × {_g(num(a, 'insert_bp'))} / {_g(num(a, 'vector_bp'))} × "
                      f"{_g(_opt(a, 'ratio', 3))} = {_show(ng)} ng"]}


def _k_a260(a):
    c = a260_concentration(a)
    f = A260[_a260_type(a)]
    return {"formula": f"{_a260_type(a)}: ug/mL = A260 × {f} × dilution", "answer": f"{_show(c)} ug/mL",
            "steps": [f"{_g(num(a, 'a260'))} × {f} × {_g(_opt(a, 'dilution', 1))} = {_show(c)} ug/mL"]}


def _k_dsdna_copies(a):
    copies = ds_dna_copies(a)
    mw = _ds_dna_mw(num(a, "bp"))
    return {"formula": "copies = ng × 1e-9 × N_A / (bp × 617.96 + 36.04)", "answer": f"{_comma0(copies)} copies",
            "steps": [f"MW = {_g(num(a, 'bp'))} × 617.96 + 36.04 = {_show(mw)} g/mol",
                      f"{_g(num(a, 'ng'))} ng × 1e-9 × 6.02214e23 / {_show(mw)} = {_comma0(copies)} copies"]}


def _k_wallace_tm(a):
    tm = wallace_tm_of(a)
    seq = _primer(a)
    gc = len(re.findall(r"[GC]", seq))
    at = len(seq) - gc
    return {"formula": "Tm = 2(A + T) + 4(G + C)", "answer": f"{tm} °C",
            "steps": [f"{at} A or T, {gc} G or C", f"2 × {at} + 4 × {gc} = {tm} °C"]}


def _k_archimedes_density(a):
    rho = archimedes_density(a)
    air = _g(num(a, "mass_air"))
    return {"formula": "ρ = m_air × ρ_fluid / (m_air − m_fluid)", "answer": f"{_show(rho)} g/cm3",
            "steps": [f"{air} × {_g(_opt(a, 'fluid_density', 0.9982))} / ({air} − {_g(num(a, 'mass_fluid'))}) = {_show(rho)} g/cm3"]}


def _k_porosity(a):
    p = porosity_of(a)
    return {"formula": "porosity = 100 × (1 − ρ_bulk / ρ_theoretical)", "answer": f"{_show(p)}% porosity",
            "steps": [f"100 × (1 − {_g(num(a, 'bulk'))} / {_g(num(a, 'theoretical'))}) = {_show(p)}%"]}


def _k_youngs_modulus(a):
    e = youngs_modulus(a)
    stress = num(a, "force_n") / num(a, "area_mm2")
    strain = num(a, "extension_mm") / num(a, "gauge_mm")
    return {"formula": "E = (F / A) / (ΔL / L0)", "answer": f"{_show(e)} MPa",
            "steps": [f"stress = {_g(num(a, 'force_n'))} N / {_g(num(a, 'area_mm2'))} mm2 = {_show(stress)} MPa",
                      f"strain = {_g(num(a, 'extension_mm'))} / {_g(num(a, 'gauge_mm'))} = {_show(strain)}",
                      f"E = {_show(stress)} / {_show(strain)} = {_show(e)} MPa"]}


def _k_rule_of_mixtures(a):
    ec = rule_of_mixtures(a)
    vf = num(a, "vf")
    return {"formula": "E_c = Vf × E_f + (1 − Vf) × E_m", "answer": f"E_c = {_show(ec)}",
            "steps": [f"{_g(vf)} × {_g(num(a, 'fibre'))} + {_g(1 - vf)} × {_g(num(a, 'matrix'))} = {_show(ec)}"]}


def _k_wt_to_mol_percent(a):
    x = wt_to_mol_percent(a)
    w_a = num(a, "wt_a")
    n_a, n_b = w_a / num(a, "mw_a"), (100 - w_a) / num(a, "mw_b")
    return {"formula": "mol% A = (w_A / M_A) / (w_A / M_A + w_B / M_B) × 100", "answer": f"{_show(x)} mol% A",
            "steps": [f"n_A = {_g(w_a)} / {_g(num(a, 'mw_a'))} = {_show(n_a)}",
                      f"n_B = {_g(100 - w_a)} / {_g(num(a, 'mw_b'))} = {_show(n_b)}",
                      f"100 × {_show(n_a)} / ({_show(n_a)} + {_show(n_b)}) = {_show(x)} mol%"]}


TOOLKIT_KINDS = {
    "monomer_to_initiator": _k_monomer_to_initiator, "target_dp": _k_target_dp, "theoretical_mn": _k_theoretical_mn,
    "initiator_mass": _k_initiator_mass, "carothers_dp": _k_carothers_dp, "wt_solids": _k_wt_solids,
    "solvent_for_solids": _k_solvent_for_solids, "crosslinker_mol": _k_crosslinker_mol,
    "crosslinker_mol_percent": _k_crosslinker_mol_percent, "dispersity": _k_dispersity,
    "doubling_time": _k_doubling_time, "population_doublings": _k_population_doublings, "viability": _k_viability,
    "dsdna_pmol": _k_dsdna_pmol, "ligation_insert": _k_ligation_insert, "a260": _k_a260, "dsdna_copies": _k_dsdna_copies,
    "wallace_tm": _k_wallace_tm, "archimedes_density": _k_archimedes_density, "porosity": _k_porosity,
    "youngs_modulus": _k_youngs_modulus, "rule_of_mixtures": _k_rule_of_mixtures, "wt_to_mol_percent": _k_wt_to_mol_percent,
}


KINDS = {"dilution": dilution, "molarity": molarity, "percent": percent, "serial": serial, "seeding": seeding,
         "seed_plate": seed_plate, "count": count, "rcf": rcf, "rpm": rpm, **TOOLKIT_KINDS}


def run(kind: str, args: dict) -> dict:
    fn = KINDS.get(kind) if isinstance(kind, str) else None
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
