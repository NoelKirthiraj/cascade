import numpy as np
import pytest

from cascade import corrections as corr
from cascade.scenario import Scenario
from cascade.solver import solve
from cascade.tables import load_table


def constants(rows):
    return {r.id: (r.reactants, r.products, r.kind, r.k_forward, r.k_reverse, r.kcat, r.km)
            for r in rows}


@pytest.mark.parametrize("route", ["contact", "injury"])
def test_all_corrections_give_the_corrected_table(route):
    applied = corr.apply(route, corr.for_route(route))
    assert constants(applied) == constants(load_table(f"{route}_corrected"))


def test_every_table2_correction_is_listed_once():
    assert sorted(corr.load_corrections()) == list(range(1, 10))
    assert corr.for_route("contact") == [1, 2, 3, 4, 5, 6, 7]
    assert corr.for_route("injury") == [8, 9]


def test_correction_9_switches_starting_amounts():
    full = Scenario("injury_original", corrections=(8, 9))
    assert full.resolved_ic_set == Scenario("injury_corrected").resolved_ic_set
    assert Scenario("injury_original", corrections=(8,)).resolved_ic_set == "injury_nominal"


def test_fully_corrected_original_solves_like_the_corrected_scheme():
    a = solve(Scenario("contact_original", factor="XI", level=0.05, corrections=range(1, 8)))
    b = solve(Scenario("contact_corrected", factor="XI", level=0.05))
    assert np.max(np.abs(a.thrombin - b.thrombin)) < 1e-6


def test_wrong_route_is_rejected():
    with pytest.raises(ValueError):
        Scenario("contact_original", corrections=(8,))
    with pytest.raises(ValueError):
        Scenario("contact_corrected", corrections=(1,))
