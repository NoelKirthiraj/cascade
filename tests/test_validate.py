"""The validation harness must reproduce every failure the paper reports."""

import pytest

from cascade.validate import failure_checks, known_gaps, run_grid


@pytest.fixture(scope="module")
def rows():
    return run_grid()


def test_original_models_fail_as_published(rows):
    checks = failure_checks(rows)
    assert len(checks) == 5
    assert all(c["reproduced"] for c in checks), [c["key"] for c in checks if not c["reproduced"]]


def test_corrections_remove_the_documented_failures(rows):
    assert not any(c["still_present_after_correction"] for c in failure_checks(rows))


def test_known_gaps_stay_gaps(rows):
    # If one of these closes, a change has altered the model. Record it as a
    # finding in docs/DECISIONS.md and update this test deliberately.
    for g in known_gaps(rows):
        if g["key"] == "fxii_zero_contact" and g["model"] == "contact_original":
            continue  # the original overshoots here (phantom clotting), checked above
        assert abs(g["peak_error_pts"]) > 10, g


def test_scenario_definitions_are_saved(rows):
    r = rows[0]
    assert {"variant", "factor", "level", "ic_set", "t_end"} <= r["scenario"].keys()
