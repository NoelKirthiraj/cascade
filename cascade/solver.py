"""Stiff time integration of a scenario."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache

import numpy as np
from scipy.integrate import solve_ivp

from cascade import corrections as corr
from cascade.builder import System, build, build_from_steps
from cascade.scenario import Scenario
from cascade.tables import expand

# Same tolerances as the authors' compute_biochem.py (concentrations in nM).
RTOL = 1e-10
ATOL = 1e-10
METHOD = "BDF"


@dataclass
class Result:
    scenario: Scenario
    species: list[str]
    t: np.ndarray        # s
    y: np.ndarray        # (n_species, n_times), nM

    def __getitem__(self, name: str) -> np.ndarray:
        return self.y[self.species.index(name)]

    @property
    def thrombin(self) -> np.ndarray:
        """Free thrombin (IIa), nM."""
        return self["IIa"]


@lru_cache(maxsize=None)
def system_for(variant: str, corrections: tuple[int, ...] = ()) -> System:
    if not corrections:
        return build(variant)
    route = variant.split("_")[0]
    name = f"{variant}+" + ",".join(map(str, corrections))
    return build_from_steps(name, expand(corr.apply(route, corrections)))


def solve(scenario: Scenario) -> Result:
    system = system_for(scenario.variant, scenario.corrections)
    t_end = scenario.resolved_t_end
    t_eval = np.linspace(0.0, t_end, scenario.n_points)
    out = solve_ivp(system.rhs, (0.0, t_end), scenario.y0(system), method=METHOD,
                    t_eval=t_eval, jac=system.jac, rtol=RTOL, atol=ATOL)
    if not out.success:
        raise RuntimeError(f"integration failed for {scenario}: {out.message}")
    return Result(scenario, system.species, out.t, out.y)
