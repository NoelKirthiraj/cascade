"""Solve the full slider grid and write the static cache the web app reads.

    python -m cascade.precompute

Output in `data/results/` (generated; do not hand-edit):

- `manifest.json`: models, factors, levels, units, known gaps, which factors
  have lab data, and hashes of the chemistry files the cache was built from.
- `<model>/<factor>.json`: one entry per level, with the scenario definition,
  measures (absolute and percent of normal) and the thrombin curve.
- `lab/<series>.json`: the published lab curves, for overlays.

Measures are computed on the 1 s solution. Stored curves are thinned to
`CURVE_STEP_S` for plotting. Output is deterministic: no timestamps, fixed
ordering and fixed rounding, whatever the number of worker processes.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor

from cascade.measures import ASSAY_WINDOW_S, LAG_THRESHOLD_NM, compute, relative
from cascade.scenario import Scenario
from cascade.solver import solve
from cascade.tables import INITIAL_CONDITIONS, REACTIONS_DIR, ROOT
from cascade.validate import KNOWN_GAPS, LEVELS as LAB_LEVELS, load_lab_curves, load_series

RESULTS = ROOT / "data/results"
VALIDATION = ROOT / "data/validation/validation.json"

# Slider grid (DECISIONS D8): 1% steps to 20%, 5% steps above.
LEVELS = tuple(range(0, 21)) + tuple(range(25, 101, 5))

# Coagulation factors each route models, primary focus first. Inhibitors
# (antithrombin, TFPI, C1 inhibitor and so on) are not offered as sliders.
# FVII is left out: scaling it alone leaves FVIIa unchanged, which gives
# misleading results (DECISIONS D21).
FACTORS = {
    "contact": ("XI", "XII", "VIII", "IX", "X", "V", "II"),
    "injury": ("VIII", "IX", "X", "V", "II"),
}

MODELS = {
    "contact_original": {"variant": "contact_original", "route": "contact", "corrected": False,
                         "label": "Contact route, original model (Chatterjee 2010)"},
    "contact_corrected": {"variant": "contact_corrected", "route": "contact", "corrected": True,
                          "label": "Contact route, corrected model (Ranc 2023)"},
    "injury_original": {"variant": "injury_original", "route": "injury", "corrected": False,
                        "label": "Injury route, original model (Butenas 2004)"},
    "injury_corrected": {"variant": "injury_corrected", "route": "injury", "corrected": True,
                         "label": "Injury route, corrected model (Ranc 2023)"},
}

CURVE_STEP_S = 10
SIG = 5  # significant digits kept in the cache

# For the 3D cascade view: how much of each step's active enzyme exists over
# time. A node is the active factor plus the complexes in which it is still
# catalytically active. These are display groupings of model species, not
# chemistry: no rate or reaction is defined here. Values are stored as a
# fraction of the same group's peak in normal plasma (same model), so the
# page only maps them to brightness.
ACTIVITY_GROUPS = {
    "contact": {
        "XIIa": ("XIIa", "XIIa=XII", "XIIa=PK", "XIIa=XI"),
        "XIa": ("XIa", "XIa=IX"),
        "IXa": ("IXa", "IXa=VIIIa", "IXa=VIIIa=X", "IXa=X"),
        "VIIIa": ("VIIIa", "IXa=VIIIa", "IXa=VIIIa=X"),
        "Xa": ("Xa", "Xa=Va", "Xa=Va=II", "Xa=VIII"),
        "Va": ("Va", "Xa=Va", "Xa=Va=II"),
        "IIa": ("IIa",),
    },
    "injury": {
        "TF=VIIa": ("TF=VIIa", "TF=VIIa=X", "TF=VIIa=IX", "TF=VIIa=Xa"),
        "IXa": ("IXa", "IXa=VIIIa", "IXa=VIIIa=X"),
        "VIIIa": ("VIIIa", "IXa=VIIIa", "IXa=VIIIa=X"),
        "Xa": ("Xa", "Xa=Va", "Xa=Va=II"),
        "Va": ("Va", "Xa=Va", "Xa=Va=II"),
        "IIa": ("IIa",),
    },
}
ACTIVITY_STEP_S = 15
ACTIVITY_WINDOW_S = {"contact": 1200, "injury": 3600}
ACTIVITY_SIG = 3


def ra(x):
    return 0.0 if x <= 0 else float(f"{x:.{ACTIVITY_SIG}g}")


def r(x):
    if x is None:
        return None
    return 0.0 if x == 0 else float(f"{x:.{SIG}g}")


def solve_one(task):
    model_key, factor, level = task
    m = MODELS[model_key]
    sc = Scenario(m["variant"], factor=factor, level=level / 100,
                  t_end=ASSAY_WINDOW_S, n_points=int(ASSAY_WINDOW_S) + 1)
    res = solve(sc)
    dt = res.t[1] - res.t[0]
    every = int(round(CURVE_STEP_S / dt))
    a_every = int(round(ACTIVITY_STEP_S / dt))
    a_end = int(round(ACTIVITY_WINDOW_S[m["route"]] / dt)) + 1
    activity = {}
    for node, members in ACTIVITY_GROUPS[m["route"]].items():
        full = sum(res[sp] for sp in members if sp in res.species)
        # (sampled curve for animation, exact peak from the 1 s solution)
        activity[node] = (full[:a_end:a_every], float(full.max()))
    return (task, sc.to_dict(), compute(res.t, res.thrombin),
            [r(v) for v in res.thrombin[::every]], activity)


def file_hashes() -> dict:
    paths = sorted(REACTIONS_DIR.glob("*.csv")) + [INITIAL_CONDITIONS]
    return {str(p.relative_to(ROOT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}


def lab_validated() -> dict:
    """{route: {factor: summary}} for factors with published lab curves."""
    out: dict = {}
    summary = []
    if VALIDATION.exists():
        summary = json.loads(VALIDATION.read_text())["summary"]
    for s in load_series():
        rows = [x for x in summary if x["series"] == s["series"]]
        out.setdefault(s["route"], {})[s["factor"]] = {
            "series": s["series"],
            "lab_levels_pct": list(LAB_LEVELS),
            "error_vs_lab": {x["model"]: {k: x[k] for k in ("peak_mae_pts", "peak_mae_1to50_pts",
                                                          "time_to_peak_mae_pts", "etp_mae_pts")}
                             for x in rows},
        }
    return out


def known_gaps_for_manifest() -> list[dict]:
    series = {s["series"]: s for s in load_series()}
    out = []
    for key, ser, level, claim in KNOWN_GAPS:
        s = series[ser]
        out.append({"key": key, "route": s["route"], "factor": s["factor"],
                    "levels_pct": [level] if key != "severe_hemophilia_contact" else [0],
                    "below_pct": 1 if key == "severe_hemophilia_contact" else None,
                    "text": claim})
    return out


def later_than_normal(m, normal) -> dict:
    """Seconds later (positive) or earlier (negative) than normal plasma."""
    def d(a, b):
        return None if a is None or b is None else r(a - b)
    return {"lag_time": d(m.lag_time, normal.lag_time),
            "time_to_peak": d(m.time_to_peak, normal.time_to_peak)}


def entry(scenario, m, normal, curve):
    return {
        "level_pct": round(scenario["level"] * 100),
        "scenario": scenario,
        "measures": {k: r(v) for k, v in m.to_dict().items()},
        "relative_pct": {
            "lag_time": r(relative(m.lag_time, normal.lag_time)),
            "time_to_peak": r(relative(m.time_to_peak, normal.time_to_peak)),
            "peak": r(relative(m.peak, normal.peak)),
            "etp": r(relative(m.etp, normal.etp)),
        },
        "later_than_normal_s": later_than_normal(m, normal),
        "thrombin_nM": curve,
    }


def write_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, separators=(",", ":"), sort_keys=False) + "\n")


def main(workers: int | None = None) -> int:
    tasks = [(mk, f, lvl) for mk, m in MODELS.items() for f in FACTORS[m["route"]]
             for lvl in LEVELS]
    workers = workers or os.cpu_count() or 1
    print(f"solving {len(tasks)} scenarios on {workers} processes ...", flush=True)
    with ProcessPoolExecutor(max_workers=workers) as pool:
        # {task: (scenario dict, measures, thrombin curve)}
        results = {task: rest for task, *rest in pool.map(solve_one, tasks, chunksize=8)}

    if RESULTS.exists():
        shutil.rmtree(RESULTS)
    files = []
    for mk, m in MODELS.items():
        for f in FACTORS[m["route"]]:
            normal = results[(mk, f, 100)][1]
            entries = [entry(*results[(mk, f, lvl)][:2], normal, results[(mk, f, lvl)][2])
                       for lvl in LEVELS]
            healthy_act = results[(mk, f, 100)][3]
            act_rel = f"{mk}/{f}.activity.json"
            write_json(RESULTS / act_rel, {
                "model": mk, "factor": f, "route": m["route"],
                "nodes": list(ACTIVITY_GROUPS[m["route"]]),
                "step_s": ACTIVITY_STEP_S, "t_end_s": ACTIVITY_WINDOW_S[m["route"]],
                "units": "fraction of the same node's peak in normal plasma",
                "levels": [{
                    "level_pct": lvl,
                    "peak": {node: ra(pk / healthy_act[node][1])
                             for node, (_, pk) in results[(mk, f, lvl)][3].items()},
                    "activity": {node: [ra(v / healthy_act[node][1]) for v in arr]
                                 for node, (arr, _) in results[(mk, f, lvl)][3].items()},
                } for lvl in LEVELS],
            })
            files.append(act_rel)
            rel = f"{mk}/{f}.json"
            write_json(RESULTS / rel, {"model": mk, "factor": f, "route": m["route"],
                                       "levels": entries})
            files.append(rel)

    for s in load_series():
        t, curves = load_lab_curves(s["file"])
        lab_m = {lvl: compute(t, curves[lvl]) for lvl in LAB_LEVELS}
        rel = f"lab/{s['series']}.json"
        write_json(RESULTS / rel, {
            "series": s["series"], "route": s["route"], "factor": s["factor"],
            "source": s["source"], "time_s": [r(x) for x in t],
            "levels": [{
                "level_pct": lvl,
                "measures": {k: r(v) for k, v in lab_m[lvl].to_dict().items()},
                "relative_pct": {k: r(relative(getattr(lab_m[lvl], k), getattr(lab_m[100], k)))
                                 for k in ("lag_time", "time_to_peak", "peak", "etp")},
                "later_than_normal_s": later_than_normal(lab_m[lvl], lab_m[100]),
                "thrombin_nM": [r(x) for x in curves[lvl]],
            } for lvl in LAB_LEVELS],
        })
        files.append(rel)

    manifest = {
        "about": "Precomputed thrombin generation scenarios. Education and research model, "
                 "not a medical tool.",
        "source_study": "Ranc et al., PLOS ONE 2023, doi:10.1371/journal.pone.0290531",
        "units": {"time": "s", "thrombin": "nM", "etp": "nM*s", "relative": "percent of normal"},
        "measures": {
            "lag_time": f"first time thrombin reaches {LAG_THRESHOLD_NM:g} nM",
            "time_to_peak": "time of maximum thrombin",
            "peak": "maximum thrombin",
            "etp": f"area under the thrombin curve from 0 to {ASSAY_WINDOW_S:g} s",
        },
        "curve": {"t0_s": 0, "step_s": CURVE_STEP_S, "t_end_s": ASSAY_WINDOW_S},
        "levels_pct": list(LEVELS),
        "factors": {k: list(v) for k, v in FACTORS.items()},
        "primary_factor": "XI",
        "models": MODELS,
        "lab_validated": lab_validated(),
        "known_gaps": known_gaps_for_manifest(),
        "zero_percent_note": "Lab plasmas labeled 0% are immunodepleted to below 1% activity. "
                             "A 0% model scenario has none of the factor at all.",
        "built_from": file_hashes(),
        "files": files,
    }
    (RESULTS / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    size = sum(p.stat().st_size for p in RESULTS.rglob("*.json"))
    print(f"wrote {len(files) + 1} files, {size / 1e6:.1f} MB, to {RESULTS.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
