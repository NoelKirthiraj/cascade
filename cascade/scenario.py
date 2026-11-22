"""Scenario definitions: which scheme, which starting amounts, which factor level.

A scenario is plain data. `to_dict()` is saved alongside every result so a
run can be repeated exactly.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field

import numpy as np

from cascade import corrections as corr
from cascade.builder import System
from cascade.tables import VARIANTS, load_initial_conditions

# Which column of initial_conditions.csv each scheme uses by default.
# The corrected injury model includes correction 9 (TF preformed as TF-FVIIa).
DEFAULT_IC_SET = {
    "contact_original": "contact",
    "contact_corrected": "contact",
    "injury_original": "injury_nominal",
    "injury_corrected": "injury_preincubated",
}

# Simulated time span (s), matching the authors' run settings.
DEFAULT_T_END = {"contact": 1000.0, "injury": 2500.0}


@dataclass(frozen=True)
class Scenario:
    variant: str
    factor: str | None = None   # species name, e.g. "XI"; None = normal plasma
    level: float = 1.0          # fraction of normal, 0.0 to 1.0
    ic_set: str | None = None   # column of initial_conditions.csv
    t_end: float | None = None
    n_points: int = 1001
    overrides: dict = field(default_factory=dict)  # extra {species: nM}, logged
    # Paper Table 2 correction numbers applied on top of an original scheme.
    corrections: tuple[int, ...] = ()

    def __post_init__(self):
        if self.variant not in VARIANTS:
            raise ValueError(f"unknown variant {self.variant!r}")
        if not 0.0 <= self.level <= 1.0:
            raise ValueError("level must be between 0 and 1")
        if self.factor is None and self.level != 1.0:
            raise ValueError("level set without a factor")
        if self.corrections:
            if not self.variant.endswith("_original"):
                raise ValueError("corrections apply on top of an original scheme only")
            object.__setattr__(self, "corrections", tuple(sorted(set(self.corrections))))
            corr.ic_set_for(self.route, self.corrections)  # validates the numbers

    @property
    def route(self) -> str:
        return self.variant.split("_")[0]

    @property
    def resolved_ic_set(self) -> str:
        if self.ic_set:
            return self.ic_set
        return corr.ic_set_for(self.route, self.corrections) or DEFAULT_IC_SET[self.variant]

    @property
    def resolved_t_end(self) -> float:
        return self.t_end if self.t_end is not None else DEFAULT_T_END[self.route]

    def initial_amounts(self) -> dict[str, float]:
        """Starting amounts in nM. Only the deficient factor is scaled."""
        amounts = dict(load_initial_conditions()[self.resolved_ic_set])
        if self.factor is not None:
            if self.factor not in amounts:
                raise ValueError(f"{self.factor} has no starting amount in {self.resolved_ic_set}")
            amounts[self.factor] *= self.level
        amounts.update(self.overrides)
        return amounts

    def y0(self, system: System) -> np.ndarray:
        y = np.zeros(len(system.species))
        for name, value in self.initial_amounts().items():
            y[system.index(name)] = value
        return y

    def to_dict(self) -> dict:
        d = asdict(self)
        d["ic_set"] = self.resolved_ic_set
        d["t_end"] = self.resolved_t_end
        return d
