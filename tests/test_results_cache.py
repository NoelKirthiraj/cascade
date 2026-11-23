"""The precomputed cache must match the current chemistry and be reproducible.

If `test_cache_is_current` fails, run `python -m cascade.precompute`.
"""

import json

import pytest

from cascade.precompute import FACTORS, LEVELS, MODELS, RESULTS, file_hashes, solve_one

manifest_path = RESULTS / "manifest.json"
pytestmark = pytest.mark.skipif(not manifest_path.exists(), reason="cache not built")


@pytest.fixture(scope="module")
def manifest():
    return json.loads(manifest_path.read_text())


def test_cache_is_current(manifest):
    assert manifest["built_from"] == file_hashes(), "chemistry changed: rerun cascade.precompute"


def test_every_model_and_factor_is_present(manifest):
    assert manifest["levels_pct"] == list(LEVELS)
    for mk, m in MODELS.items():
        for f in FACTORS[m["route"]]:
            d = json.loads((RESULTS / mk / f"{f}.json").read_text())
            assert [e["level_pct"] for e in d["levels"]] == list(LEVELS)
            assert all({"variant", "factor", "level", "ic_set"} <= e["scenario"].keys()
                       for e in d["levels"])
    for rel in manifest["files"]:
        assert (RESULTS / rel).exists(), rel


def test_limitation_notice_and_gaps_are_in_manifest(manifest):
    assert "not a medical tool" in manifest["about"]
    assert {g["key"] for g in manifest["known_gaps"]} == {
        "severe_hemophilia_contact", "fxi_zero_contact", "fxii_zero_contact"}


@pytest.mark.parametrize("model,factor,level", [("contact_corrected", "XI", 5),
                                                ("injury_original", "VIII", 15)])
def test_cached_entry_matches_a_fresh_solve(model, factor, level):
    d = json.loads((RESULTS / model / f"{factor}.json").read_text())
    cached = next(e for e in d["levels"] if e["level_pct"] == level)
    _, scenario, measures, curve, _activity = solve_one((model, factor, level))
    assert cached["scenario"] == json.loads(json.dumps(scenario))
    assert cached["thrombin_nM"] == curve
    assert cached["measures"]["peak"] == pytest.approx(measures.peak, rel=1e-4)
