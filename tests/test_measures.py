import csv

import numpy as np
import pytest

from cascade.measures import compute, lag_time, relative
from cascade.tables import ROOT
from cascade.validate import load_lab_curves


def test_lag_time_interpolates_the_10_nM_crossing():
    t = np.array([0.0, 10.0, 20.0])
    c = np.array([0.0, 5.0, 15.0])
    assert lag_time(t, c) == pytest.approx(15.0)
    assert lag_time(t, c * 0.5) is None


def test_triangle_curve():
    t = np.linspace(0, 200, 201)
    c = np.where(t <= 100, t, 200 - t)  # peak 100 nM at 100 s
    m = compute(t, c)
    assert m.peak == pytest.approx(100.0)
    assert m.time_to_peak == pytest.approx(100.0)
    assert m.etp == pytest.approx(100.0 * 200 / 2)
    assert m.lag_time == pytest.approx(10.0)


def test_time_to_peak_undefined_when_still_rising_or_flat():
    t = np.linspace(0, 100, 101)
    assert compute(t, t).time_to_peak is None          # max at the last sample
    assert compute(t, np.zeros_like(t)).time_to_peak is None
    assert compute(t, np.zeros_like(t)).etp == 0.0


def test_window_cuts_the_curve():
    t = np.linspace(0, 100, 101)
    assert compute(t, np.ones_like(t), window=50).etp == pytest.approx(50.0)


def test_relative():
    assert relative(50.0, 200.0) == 25.0
    assert relative(None, 1.0) is None
    assert relative(1.0, 0.0) is None


# The authors' Fig 3 and Fig 7 tables give lab values as percent of normal.
# Our measures on the raw lab curves must reproduce them. The contact FVIII
# column is excluded: it does not match the published curves (DECISIONS D16).
AUTHOR_TABLES = [
    ("FXI_Contact_Donnees_TGT.csv", "Fig3/FXI"),
    ("FXII_Contact_Donnees_TGT.csv", "Fig3/FXII"),
    ("FVIII_FT_Donnees_TGT.csv", "Fig7/FVIII_"),
]


def read_author_column(path):
    with path.open(newline="") as f:
        rows = list(csv.reader(f))
    return {int(r[0]): float(r[1]) for r in rows[1:]}


@pytest.mark.parametrize("lab_file,prefix", AUTHOR_TABLES)
def test_reproduces_authors_lab_measures(lab_file, prefix):
    t, curves = load_lab_curves(lab_file)
    m = {lvl: compute(t, c) for lvl, c in curves.items()}
    ref = ROOT / "reference" / prefix
    peak = read_author_column(ref.with_name(ref.name + "Peak.csv"))
    ttp = read_author_column(ref.with_name(ref.name + "Ttpeak.csv"))
    etp = read_author_column(ref.with_name(ref.name + "ETP.csv"))
    for lvl in peak:
        assert relative(m[lvl].peak, m[100].peak) == pytest.approx(peak[lvl], abs=0.06)
        assert relative(m[lvl].time_to_peak, m[100].time_to_peak) == pytest.approx(ttp[lvl], abs=0.15)
        assert relative(m[lvl].etp, m[100].etp) == pytest.approx(etp[lvl], abs=1.0)
