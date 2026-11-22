"""Validation harness: scenario grid vs published lab data.

    python -m cascade.validate

Runs every model over the paper's grid (100, 50, 15, 5, 1, 0%) for each
published series, applies the same measures to model and lab curves, and
checks that the original models fail in the specific ways the paper reports.
That check is our test that the transcription is right.

Writes `data/validation/validation.json` and `data/validation/REPORT.md`.
Neither has a timestamp, so `git diff` shows exactly when validation error
moves. Exits non-zero if an original model does not reproduce a documented
failure.
"""

from __future__ import annotations

import csv
import json
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from cascade.measures import ASSAY_WINDOW_S, Measures, compute, relative
from cascade.scenario import Scenario
from cascade.solver import solve
from cascade.tables import ROOT

PUBLISHED = ROOT / "data/published"
OUT_DIR = ROOT / "data/validation"
LEVELS = (100, 50, 15, 5, 1, 0)


@dataclass(frozen=True)
class Model:
    key: str
    variant: str
    ic_set: str | None
    label: str
    corrections: tuple[int, ...] = ()


MODELS = {
    "contact": [
        Model("contact_original", "contact_original", None, "contact, original"),
        Model("contact_corrected", "contact_corrected", None, "contact, corrected"),
    ],
    "injury": [
        Model("injury_original", "injury_original", "injury_nominal", "injury, original"),
        Model("injury_original_preinc", "injury_original", "injury_preincubated",
              "injury, original with preformed TF-FVIIa (paper Fig 7)"),
        Model("injury_corrected", "injury_corrected", None, "injury, corrected"),
    ],
}


# --- Lab data -------------------------------------------------------------------

def load_series() -> list[dict]:
    with (PUBLISHED / "series.csv").open(newline="") as f:
        return list(csv.DictReader(f))


def load_lab_curves(filename: str) -> tuple[np.ndarray, dict[int, np.ndarray]]:
    """Return time (s) and {level %: thrombin nM}."""
    lines = (PUBLISHED / filename).read_text().replace(";", ",").strip().splitlines()
    header = lines[0].split(",")
    data = np.array([[float(x) for x in ln.split(",")] for ln in lines[1:] if ln.strip()])
    curves = {int(h.split()[1].rstrip("%")): data[:, i] for i, h in enumerate(header) if i}
    return data[:, 0] * 60.0, curves


# --- Running the grid -----------------------------------------------------------

def run_model(model: Model, factor: str, level: int):
    sc = Scenario(model.variant, factor=factor, level=level / 100, ic_set=model.ic_set,
                  t_end=ASSAY_WINDOW_S, n_points=int(ASSAY_WINDOW_S) + 1,
                  corrections=model.corrections)
    return sc, solve(sc)


def rel_measures(m: Measures, ref: Measures) -> dict:
    return {
        "peak": relative(m.peak, ref.peak),
        "time_to_peak": relative(m.time_to_peak, ref.time_to_peak),
        "etp": relative(m.etp, ref.etp),
    }


def diff(a, b):
    return None if a is None or b is None else a - b


def run_grid(models: dict[str, list[Model]] | None = None) -> list[dict]:
    models = MODELS if models is None else models
    rows = []
    for s in load_series():
        if s["route"] not in models:
            continue
        t_lab, lab = load_lab_curves(s["file"])
        lab_m = {lvl: compute(t_lab, lab[lvl]) for lvl in LEVELS}
        for model in models[s["route"]]:
            results = {lvl: run_model(model, s["factor"], lvl) for lvl in LEVELS}
            mod_m = {lvl: compute(r.t, r.thrombin) for lvl, (_, r) in results.items()}
            for lvl in LEVELS:
                sc, r = results[lvl]
                rel_mod = rel_measures(mod_m[lvl], mod_m[100])
                rel_lab = rel_measures(lab_m[lvl], lab_m[100])
                on_lab_grid = np.interp(t_lab, r.t, r.thrombin)
                rows.append({
                    "series": s["series"], "route": s["route"], "factor": s["factor"],
                    "level": lvl, "model": model.key,
                    "scenario": sc.to_dict(),
                    "model_measures": mod_m[lvl].to_dict(),
                    "lab_measures": lab_m[lvl].to_dict(),
                    "model_relative": rel_mod,
                    "lab_relative": rel_lab,
                    "error": {
                        "peak_pts": diff(rel_mod["peak"], rel_lab["peak"]),
                        "time_to_peak_pts": diff(rel_mod["time_to_peak"], rel_lab["time_to_peak"]),
                        "etp_pts": diff(rel_mod["etp"], rel_lab["etp"]),
                        "lag_time_s": diff(mod_m[lvl].lag_time, lab_m[lvl].lag_time),
                        "curve_rmse_nM": float(np.sqrt(np.mean((on_lab_grid - lab[lvl]) ** 2))),
                    },
                })
    return rows


# --- Documented failures (spec section 7) -------------------------------------

def pick(rows, series, model, level):
    for r in rows:
        if (r["series"], r["model"], r["level"]) == (series, model, level):
            return r
    raise KeyError((series, model, level))


def failure_checks(rows) -> list[dict]:
    """Each check states a failure the paper reports for an original model.

    `reproduced` must be true for the original model. The corrected model's
    value is reported alongside to show whether the correction fixed it.
    """
    checks = []

    def add(key, claim, original, corrected, held_orig, held_corr, detail):
        checks.append({"key": key, "claim": claim, "original": original,
                       "corrected": corrected, "reproduced": bool(held_orig),
                       "still_present_after_correction": bool(held_corr), "detail": detail})

    # 1. Thrombin at 0% FXII.
    o = pick(rows, "contact_FXII", "contact_original", 0)
    c = pick(rows, "contact_FXII", "contact_corrected", 0)
    po, pc = o["model_relative"]["peak"], c["model_relative"]["peak"]
    add("phantom_clotting", "Contact route makes near-normal thrombin at 0% FXII",
        "contact_original", "contact_corrected", po >= 90, (pc or 0) >= 90,
        f"peak at 0% FXII, percent of normal: original {po:.1f}, corrected {pc:.1f}, "
        f"lab {o['lab_relative']['peak']:.1f}")

    # 2. Contact route time to peak longer than experiment (normal plasma).
    lab_ttp = max(pick(rows, s, "contact_original", 100)["lab_measures"]["time_to_peak"]
                  for s in ("contact_FXI", "contact_FXII", "contact_FVIII"))
    to = pick(rows, "contact_FXII", "contact_original", 100)["model_measures"]["time_to_peak"]
    tc = pick(rows, "contact_FXII", "contact_corrected", 100)["model_measures"]["time_to_peak"]
    add("contact_late_peak", "Contact route peaks later than the lab in normal plasma",
        "contact_original", "contact_corrected", to > lab_ttp, tc > lab_ttp,
        f"time to peak: original {to:.0f} s, corrected {tc:.0f} s, "
        f"latest lab normal-plasma peak {lab_ttp:.0f} s")

    # 3. FXI deficiency depresses thrombin faster than experiment.
    gaps_o, gaps_c = [], []
    for lvl in (15, 5, 1):
        o = pick(rows, "contact_FXI", "contact_original", lvl)
        c = pick(rows, "contact_FXI", "contact_corrected", lvl)
        gaps_o.append(o["lab_relative"]["peak"] - o["model_relative"]["peak"])
        gaps_c.append(c["lab_relative"]["peak"] - c["model_relative"]["peak"])
    add("fxi_too_sensitive", "Peak thrombin falls faster with FXI deficiency than in the lab",
        "contact_original", "contact_corrected", min(gaps_o) > 10, min(gaps_c) > 10,
        "lab minus model peak (percent of normal) at FXI 15/5/1%: original "
        + "/".join(f"{g:.1f}" for g in gaps_o) + ", corrected "
        + "/".join(f"{g:.1f}" for g in gaps_c))

    # 4. Excess thrombin at FVIII below 1% (contact route).
    o = pick(rows, "contact_FVIII", "contact_original", 0)
    c = pick(rows, "contact_FVIII", "contact_corrected", 0)
    eo = o["model_relative"]["peak"] - o["lab_relative"]["peak"]
    ec = c["model_relative"]["peak"] - c["lab_relative"]["peak"]
    add("fviii_excess", "Too much thrombin at 0% FVIII on the contact route",
        "contact_original", "contact_corrected", eo > 10, ec > 10,
        f"model minus lab peak (percent of normal) at 0% FVIII: original {eo:.1f}, "
        f"corrected {ec:.1f}")

    # 5. Injury route peak near 1600 s against about 550 s measured.
    o = pick(rows, "injury_FVIII", "injury_original", 100)
    c = pick(rows, "injury_FVIII", "injury_corrected", 100)
    to, tc = o["model_measures"]["time_to_peak"], c["model_measures"]["time_to_peak"]
    tl = o["lab_measures"]["time_to_peak"]
    add("injury_late_peak", "Injury route peaks near 1600 s against about 550 s in the lab",
        "injury_original", "injury_corrected", to > 1400 and tl < 800, tc > 1400,
        f"time to peak: original {to:.0f} s, corrected {tc:.0f} s, lab {tl:.0f} s")
    return checks


# Mismatches present in both the original and corrected models, as in the
# paper's own figures. Expected; reported, never tuned away.
KNOWN_GAPS = [
    ("severe_hemophilia_contact", "contact_FVIII", 0,
     "Severe FVIII deficiency (below 1%) on the contact route is not reproduced"),
    ("fxi_zero_contact", "contact_FXI", 0,
     "At 0% FXI the lab plasma still makes thrombin; the models make none"),
    ("fxii_zero_contact", "contact_FXII", 0,
     "At 0% FXII the lab plasma still makes some thrombin; the corrected model makes none"),
]


def known_gaps(rows) -> list[dict]:
    out = []
    for key, series, level, claim in KNOWN_GAPS:
        for model in ("contact_original", "contact_corrected"):
            r = pick(rows, series, model, level)
            out.append({
                "key": key, "series": series, "level": level, "model": model, "claim": claim,
                "model_relative": r["model_relative"], "lab_relative": r["lab_relative"],
                "peak_error_pts": r["error"]["peak_pts"],
                "time_to_peak_error_pts": r["error"]["time_to_peak_pts"],
                "etp_error_pts": r["error"]["etp_pts"],
            })
    return out


def summarize(rows) -> list[dict]:
    """Mean absolute error per model and series, over the deficient levels."""
    out = []
    keys = sorted({(r["series"], r["model"]) for r in rows})
    for series, model in keys:
        rs = [r for r in rows if r["series"] == series and r["model"] == model]
        deficient = [r for r in rs if r["level"] != 100]

        def mae(field, group):
            vals = [abs(r["error"][field]) for r in group if r["error"][field] is not None]
            return float(np.mean(vals)) if vals else None

        out.append({
            "series": series, "model": model,
            "peak_mae_pts": mae("peak_pts", deficient),
            "peak_mae_1to50_pts": mae("peak_pts", [r for r in deficient if r["level"] != 0]),
            "time_to_peak_mae_pts": mae("time_to_peak_pts", deficient),
            "etp_mae_pts": mae("etp_pts", deficient),
            "lag_time_mae_s": mae("lag_time_s", rs),
            "curve_rmse_nM": float(np.mean([r["error"]["curve_rmse_nM"] for r in rs])),
            "n_undefined": sum(r["error"][f] is None for r in deficient
                               for f in ("peak_pts", "time_to_peak_pts", "etp_pts")),
        })
    return out


# --- Output ---------------------------------------------------------------------

def _rounded(x, nd=4):
    if isinstance(x, float):
        return float(f"{x:.{nd}g}") if x != 0 else 0.0
    if isinstance(x, dict):
        return {k: _rounded(v, nd) for k, v in x.items()}
    if isinstance(x, list):
        return [_rounded(v, nd) for v in x]
    return x


def fmt(x, nd=1):
    return "n/a" if x is None else f"{x:.{nd}f}"


def write_report(rows, checks, gaps, summary) -> str:
    n_ok = sum(c["reproduced"] for c in checks)
    lines = ["# Validation report", "",
             "Generated by `python -m cascade.validate`. Do not edit by hand.", ""]
    verdict = ("All five failures the paper reports for the original models are reproduced, "
               "so the transcription of the original schemes behaves as published."
               if n_ok == len(checks) else
               f"Only {n_ok} of {len(checks)} documented failures are reproduced. "
               "The transcription of the original schemes needs checking before any "
               "result can be trusted.")
    lines += ["## Verdict", "", verdict, ""]

    lines += ["## Documented failures of the original models", "",
              "| Failure | Reproduced in original | Still present after correction | Detail |",
              "|---|---|---|---|"]
    for c in checks:
        lines.append(f"| {c['claim']} | {'yes' if c['reproduced'] else '**NO**'} | "
                     f"{'yes' if c['still_present_after_correction'] else 'no'} | {c['detail']} |")

    lines += ["", "## Known gaps (expected, not tuned away)", "",
              "These mismatches show up in the paper's own figures for both models. The lab "
              "\"0%\" plasmas are immunodepleted to below 1% activity, not to zero, while a "
              "0% model scenario has none of the factor at all.", "",
              "| Gap | Model | Peak model/lab (%) | ETP model/lab (%) |",
              "|---|---|---|---|"]
    for g in gaps:
        mr, lr = g["model_relative"], g["lab_relative"]
        lines.append(f"| {g['claim']} | {g['model']} | {fmt(mr['peak'])} / {fmt(lr['peak'])} | "
                     f"{fmt(mr['etp'])} / {fmt(lr['etp'])} |")

    lines += ["", "## Error summary", "",
              "Errors compare model and lab values expressed as percent of normal plasma, as in "
              "paper Figs 3 and 7. One point (pt) is one percentage point. Mean absolute error "
              "is over the deficient levels (50, 15, 5, 1, 0%). Curve RMSE (root mean square "
              "error) compares absolute thrombin in nM over the 60 minute assay, all levels.", "",
              "| Series | Model | Peak MAE (pts) | Peak MAE, 1 to 50% (pts) | "
              "Time to peak MAE (pts) | ETP MAE (pts) | Lag time MAE (s) | Curve RMSE (nM) |",
              "|---|---|---|---|---|---|---|---|"]
    for s in summary:
        lines.append(f"| {s['series']} | {s['model']} | {fmt(s['peak_mae_pts'])} | "
                     f"{fmt(s['peak_mae_1to50_pts'])} | "
                     f"{fmt(s['time_to_peak_mae_pts'])} | {fmt(s['etp_mae_pts'])} | "
                     f"{fmt(s['lag_time_mae_s'], 0)} | {fmt(s['curve_rmse_nM'])} |")
    lines.append("")
    lines += ["Undefined values (n/a) mean the curve never reaches 10 nM (lag time) or "
              "has no peak within the assay (time to peak).", "",
              "How to read this:", "",
              "- **Relative errors are the fair comparison.** Absolute lab curves do not fall "
              "back to zero after the burst, so lab ETP is about twice model ETP in normal plasma. "
              "The paper compares relative values for this reason (Section 2.5).",
              "- **Lag time is reported but the paper does not compare it.** Normal lab plasma "
              "reaches 10 nM at about 42 s, while the corrected contact model takes about 119 s "
              "even though its peak time matches the lab."]

    lines += ["", "## Every scenario", "",
              "| Series | Level | Model | Peak model/lab (%) | Time to peak model/lab (%) | "
              "ETP model/lab (%) | Lag model/lab (s) |",
              "|---|---|---|---|---|---|---|"]
    for r in rows:
        mr, lr, mm, lm = r["model_relative"], r["lab_relative"], r["model_measures"], r["lab_measures"]
        lines.append(
            f"| {r['series']} | {r['level']}% | {r['model']} | "
            f"{fmt(mr['peak'])} / {fmt(lr['peak'])} | "
            f"{fmt(mr['time_to_peak'])} / {fmt(lr['time_to_peak'])} | "
            f"{fmt(mr['etp'])} / {fmt(lr['etp'])} | "
            f"{fmt(mm['lag_time'], 0)} / {fmt(lm['lag_time'], 0)} |")
    return "\n".join(lines) + "\n"


def main() -> int:
    rows = run_grid()
    checks = failure_checks(rows)
    gaps = known_gaps(rows)
    summary = summarize(rows)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "settings": {"levels_pct": list(LEVELS), "assay_window_s": ASSAY_WINDOW_S,
                     "models": {k: [m.__dict__ for m in v] for k, v in MODELS.items()}},
        "failure_checks": checks, "known_gaps": gaps, "summary": summary, "scenarios": rows,
    }
    (OUT_DIR / "validation.json").write_text(json.dumps(_rounded(payload), indent=1) + "\n")
    report = write_report(rows, checks, gaps, summary)
    (OUT_DIR / "REPORT.md").write_text(report)

    print(report.split("## Every scenario")[0])
    missing = [c["key"] for c in checks if not c["reproduced"]]
    if missing:
        print(f"FAIL: original models do not reproduce: {', '.join(missing)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
