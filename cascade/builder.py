"""Reaction tables -> mass-action ODE system.

The equations are generated from the elementary steps in `cascade.tables`.
No reaction or rate is written here. Internally, concentrations are in nM and
time is in seconds.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from cascade.tables import Step, expand, load_table, species_of

M_TO_NM = 1e9


@dataclass
class System:
    """dy/dt = S @ rate(y), with y in nM.

    Mass-action rate of step j: k[j] * prod_i y[i] ** order[j, i].
    Michaelis-Menten rate of step j: k[j] * E * S / (km[j] + S).
    """
    variant: str
    species: list[str]
    steps: list[Step]
    S: np.ndarray          # (n_species, n_steps) net stoichiometry
    order: np.ndarray      # (n_steps, n_species) reactant orders (mass action rows only)
    k: np.ndarray          # (n_steps,) rate constants in nM / s units
    km: np.ndarray         # (n_steps,) Michaelis constants in nM, 0 for mass action
    mm: np.ndarray         # (n_steps,) bool, Michaelis-Menten step
    mm_enzyme: np.ndarray  # (n_steps,) species index of E, -1 otherwise
    mm_substrate: np.ndarray

    def index(self, name: str) -> int:
        return self.species.index(name)

    def rates(self, y: np.ndarray) -> np.ndarray:
        r = self.k * np.prod(np.where(self.order > 0, y ** self.order, 1.0), axis=1)
        if self.mm.any():
            e = y[self.mm_enzyme[self.mm]]
            s = y[self.mm_substrate[self.mm]]
            r[self.mm] = self.k[self.mm] * e * s / (self.km[self.mm] + s)
        return r

    def rhs(self, t: float, y: np.ndarray) -> np.ndarray:
        return self.S @ self.rates(y)

    def jac(self, t: float, y: np.ndarray) -> np.ndarray:
        """Analytic Jacobian d(dy/dt)/dy = S @ d(rate)/dy."""
        n_steps, n_sp = self.order.shape
        dr = np.zeros((n_steps, n_sp))
        for j in np.flatnonzero(~self.mm):
            idx = np.flatnonzero(self.order[j])
            for i in idx:
                term = self.k[j] * self.order[j, i] * y[i] ** (self.order[j, i] - 1)
                for m in idx:
                    if m != i:
                        term *= y[m] ** self.order[j, m]
                dr[j, i] = term
        for j in np.flatnonzero(self.mm):
            e, s = self.mm_enzyme[j], self.mm_substrate[j]
            denom = self.km[j] + y[s]
            dr[j, e] += self.k[j] * y[s] / denom
            dr[j, s] += self.k[j] * y[e] * self.km[j] / denom ** 2
        return self.S @ dr


def build(variant: str) -> System:
    return build_from_steps(variant, expand(load_table(variant)))


def build_from_steps(variant: str, steps: list[Step]) -> System:
    species = species_of(steps)
    pos = {s: i for i, s in enumerate(species)}
    n_sp, n_st = len(species), len(steps)
    S = np.zeros((n_sp, n_st))
    order = np.zeros((n_st, n_sp))
    k = np.zeros(n_st)
    km = np.zeros(n_st)
    mm = np.zeros(n_st, dtype=bool)
    mm_e = np.full(n_st, -1)
    mm_s = np.full(n_st, -1)
    for j, st in enumerate(steps):
        for x in st.reactants:
            S[pos[x], j] -= 1
        for x in st.products:
            S[pos[x], j] += 1
        if st.law == "mass_action":
            for x in st.reactants:
                order[j, pos[x]] += 1
            n = len(st.reactants)
            k[j] = st.k / M_TO_NM ** (n - 1)  # M^-(n-1) s^-1 -> nM^-(n-1) s^-1
        else:
            mm[j] = True
            mm_e[j], mm_s[j] = pos[st.reactants[0]], pos[st.reactants[1]]
            k[j] = st.k                        # kcat, s^-1
            km[j] = st.km * M_TO_NM            # M -> nM
    return System(variant, species, steps, S, order, k, km, mm, mm_e, mm_s)
