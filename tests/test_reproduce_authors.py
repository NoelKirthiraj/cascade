"""Our corrected contact model must reproduce the authors' own simulation runs.

The authors published full species histories for 18 scenarios
(`reference/Simulations/Simulation/F{XI,XII,VIII}/*.out`). We solve the same
scenarios on their time grid and require every species to agree to within
1e-4 of that species' peak.
"""

import re

import numpy as np
import pytest
from scipy.integrate import solve_ivp

from cascade.scenario import Scenario
from cascade.solver import ATOL, METHOD, RTOL, system_for
from cascade.tables import ROOT

RUNS = ROOT / "reference/Simulations/Simulation"
RENAME = {"alpha1AT": "a1AT", "alpha2AT": "a2AP", "AMC": "MCA", "K.inhibited": "Kinh",
          "BocVPRMCAIIa": "BocVPRMCA=IIa"}
HEADER = re.compile(r"^# \d+: (.+)\(([^()]*)\)\s*$")


def rename(name):
    return "=".join(RENAME.get(p, p) for p in RENAME.get(name, name).split("="))


def read_run(path):
    names, init = [], {}
    for line in path.read_text().splitlines():
        m = HEADER.match(line)
        if m:
            names.append(rename(m.group(1)))
            init[names[-1]] = float(m.group(2))
    return names, init, np.loadtxt(path, comments="#")


CASES = [(f, lvl) for f in ("XI", "XII", "VIII") for lvl in (100, 50, 15, 5, 1, 0)]


@pytest.mark.parametrize("factor,level", CASES, ids=[f"F{f}-{l}" for f, l in CASES])
def test_matches_authors_run(factor, level):
    names, init, data = read_run(RUNS / f"F{factor}/Int_pathway_modified_F{factor}{level}.out")
    scenario = Scenario("contact_corrected", factor=factor, level=level / 100)
    system = system_for(scenario.variant)

    ours_init = scenario.initial_amounts()
    for name, value in init.items():
        assert ours_init.get(name, 0.0) == pytest.approx(value, rel=1e-9, abs=1e-12), name

    t = data[:, 0]
    out = solve_ivp(system.rhs, (0.0, t[-1]), scenario.y0(system), method=METHOD,
                    t_eval=t, jac=system.jac, rtol=RTOL, atol=ATOL)
    assert out.success
    for i, name in enumerate(names):
        theirs = data[:, 1 + i]
        ours = out.y[system.index(name)]
        scale = max(np.max(np.abs(theirs)), 1e-9)
        assert np.max(np.abs(ours - theirs)) / scale < 1e-4, name


# --- Published thrombin curves (no reaction list) -------------------------------
#
# These files hold thrombin only (M) on a 0.05 or 0.1 s grid out to 2500 s.
# They are the only check on the original models and the injury models.
# Tolerance is 1% of peak: the injury original differs by up to 0.8% because
# the authors' curves used Ranc's variant of Eq 22 (DECISIONS D6), and the
# contact original at 0% FXII differs by 0.8%.

LEVELS = (100, 50, 15, 5, 1, 0)
REF = ROOT / "reference"


def read_curve(path, every=10):
    rows = []
    for line in path.read_text().splitlines():
        parts = line.split()
        if not parts or line.startswith("#"):
            continue
        try:
            rows.append((float(parts[0]), float(parts[-1])))
        except ValueError:
            continue
    a = np.array(rows)[::every]
    return a[:, 0], a[:, 1] * 1e9  # s, nM


def thrombin_on(scenario, t):
    system = system_for(scenario.variant)
    out = solve_ivp(system.rhs, (0.0, t[-1]), scenario.y0(system), method=METHOD,
                    t_eval=t, jac=system.jac, rtol=RTOL, atol=ATOL)
    assert out.success
    return out.y[system.index("IIa")]


CURVES = (
    [("contact_original", f, lvl, f"Fig2/Chatterjee_initial_F{f}/F{f}_{lvl}_pt1_IIa.dat")
     for f in ("XII", "XI", "VIII") for lvl in LEVELS]
    + [("injury_original", "VIII", lvl, f"Fig6/FVIII_Butenas_{lvl}_pt1_IIa.dat") for lvl in LEVELS]
    + [("injury_corrected", "VIII", lvl, f"Fig6/Hockin_modified_FVIII/FVIII_{lvl}_pt1_IIa.dat")
       for lvl in LEVELS]
)


@pytest.mark.parametrize("variant,factor,level,path", CURVES,
                         ids=[f"{v}-F{f}-{l}" for v, f, l, _ in CURVES])
def test_matches_published_curve(variant, factor, level, path):
    t, theirs = read_curve(REF / path)
    ours = thrombin_on(Scenario(variant, factor=factor, level=level / 100), t)
    scale = max(theirs.max(), 1e-3)
    assert np.max(np.abs(ours - theirs)) / scale < 0.01
