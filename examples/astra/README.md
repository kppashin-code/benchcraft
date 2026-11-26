# Benchcraft runs as ASTRA

[ASTRA](https://github.com/astra-project/astra-spec) is Lightcone Research's schema for transparent research analysis. Benchcraft exports a series of wet-lab runs in that format, so they can be read with the same tools as computational work.

How a lab notebook maps onto it:

| Benchcraft | ASTRA |
|---|---|
| A run sheet variable (passage, reagent lot, plate layout, operator) | a `decision`, with each value seen as an `option` |
| A run | a `universe` file in `universes/` |
| A blank on a run sheet | the option `not_recorded`, because a blank is worth knowing when a run fails |
| The cause found when a run failed | a `finding`, saying who named it beforehand |
| The run table | the `run_record` input, `data/runs.csv` |

`mx-12-viability-screen/` is the example project that ships with Benchcraft, exported unchanged. Its runs are a worked example, not real bench data.

To check an export:

```bash
uv tool install --prerelease allow astra-tools
```

```bash
cd mx-12-viability-screen && astra validate
```

Checked with astra 0.2.18 (astra-spec 0.0.14). The spec is still alpha, so a newer astra may ask for changes.
