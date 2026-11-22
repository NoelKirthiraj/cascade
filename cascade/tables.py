"""Load reaction tables and expand them into elementary steps.

No chemistry lives here. This module only reads `reactions/*.csv` and
`initial_conditions.csv` and checks that they are well formed. See
`reactions/README.md` for the conventions.
"""

from __future__ import annotations

import csv
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REACTIONS_DIR = ROOT / "reactions"
INITIAL_CONDITIONS = ROOT / "initial_conditions.csv"

VARIANTS = ("contact_original", "contact_corrected", "injury_original", "injury_corrected")
KINDS = ("mass_action", "michaelis_menten", "enzymatic_complex")
COLUMNS = ["id", "reactants", "products", "kind", "k_forward", "k_reverse",
           "kcat", "km", "source", "notes"]


@dataclass(frozen=True)
class Reaction:
    """One row of a reaction table, in the paper's units (M, s)."""
    id: str
    reactants: tuple[str, ...]
    products: tuple[str, ...]
    kind: str
    k_forward: float | None
    k_reverse: float | None
    kcat: float | None
    km: float | None
    source: str
    notes: str

    @property
    def complex(self) -> str:
        """Intermediate complex name for `enzymatic_complex` rows."""
        return "=".join(self.reactants)


@dataclass(frozen=True)
class Step:
    """An elementary step. `law` is 'mass_action' or 'michaelis_menten'.

    For mass action, rate = k * prod(reactants), with k in M^-(n-1) s^-1.
    For Michaelis-Menten, rate = kcat * E * S / (km + S), with
    `reactants = (E, S)`, `k = kcat` and `km` in M.
    """
    reaction_id: str
    reactants: tuple[str, ...]
    products: tuple[str, ...]
    law: str
    k: float
    km: float | None = None


def _species(field: str) -> tuple[str, ...]:
    parts = tuple(p.strip() for p in field.split(" + "))
    if not all(parts) or any(" " in p for p in parts):
        raise ValueError(f"bad species list: {field!r}")
    return parts


def _num(field: str) -> float | None:
    return float(field) if field.strip() else None


def load_table(variant: str) -> list[Reaction]:
    path = REACTIONS_DIR / f"{variant}.csv"
    with path.open(newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != COLUMNS:
            raise ValueError(f"{path.name}: columns {reader.fieldnames} != {COLUMNS}")
        rows = [Reaction(
            id=r["id"], reactants=_species(r["reactants"]), products=_species(r["products"]),
            kind=r["kind"], k_forward=_num(r["k_forward"]), k_reverse=_num(r["k_reverse"]),
            kcat=_num(r["kcat"]), km=_num(r["km"]), source=r["source"].strip(),
            notes=r["notes"].strip(),
        ) for r in reader]
    _check(path.name, rows)
    return rows


def _check(name: str, rows: list[Reaction]) -> None:
    ids = Counter(r.id for r in rows)
    dupes = [i for i, n in ids.items() if n > 1]
    if dupes:
        raise ValueError(f"{name}: duplicate ids {dupes}")
    for r in rows:
        where = f"{name}:{r.id}"
        if not r.source:
            raise ValueError(f"{where}: missing source")
        if r.kind == "mass_action":
            ok = r.k_forward is not None and r.kcat is None and r.km is None
        elif r.kind == "enzymatic_complex":
            ok = None not in (r.k_forward, r.k_reverse, r.kcat) and r.km is None \
                and len(r.reactants) == 2
        elif r.kind == "michaelis_menten":
            ok = None not in (r.kcat, r.km) and r.k_forward is None and r.k_reverse is None \
                and len(r.reactants) == 2 and r.reactants[0] in r.products
        else:
            raise ValueError(f"{where}: unknown kind {r.kind!r}")
        if not ok:
            raise ValueError(f"{where}: constants or species do not fit kind {r.kind}")
        for v in (r.k_forward, r.k_reverse, r.kcat, r.km):
            if v is not None and not v > 0:
                raise ValueError(f"{where}: non-positive constant {v}")


def expand(rows: list[Reaction]) -> list[Step]:
    """Turn table rows into elementary steps, still in the paper's units."""
    steps: list[Step] = []
    for r in rows:
        if r.kind == "mass_action":
            steps.append(Step(r.id, r.reactants, r.products, "mass_action", r.k_forward))
            if r.k_reverse is not None:
                steps.append(Step(r.id, r.products, r.reactants, "mass_action", r.k_reverse))
        elif r.kind == "enzymatic_complex":
            c = (r.complex,)
            steps += [
                Step(r.id, r.reactants, c, "mass_action", r.k_forward),
                Step(r.id, c, r.reactants, "mass_action", r.k_reverse),
                Step(r.id, c, r.products, "mass_action", r.kcat),
            ]
        else:
            steps.append(Step(r.id, r.reactants, r.products, "michaelis_menten", r.kcat, r.km))
    return steps


def species_of(steps: list[Step]) -> list[str]:
    seen: dict[str, None] = {}
    for s in steps:
        for x in s.reactants + s.products:
            seen.setdefault(x, None)
    return sorted(seen)


def load_initial_conditions() -> dict[str, dict[str, float]]:
    """Return {condition_set: {species: nM}}. Blank cells are omitted (zero)."""
    with INITIAL_CONDITIONS.open(newline="") as f:
        reader = csv.DictReader(f)
        sets = [c for c in reader.fieldnames if c not in ("species", "source", "notes")]
        out: dict[str, dict[str, float]] = {s: {} for s in sets}
        for r in reader:
            if not r["source"].strip():
                raise ValueError(f"initial_conditions.csv:{r['species']}: missing source")
            for s in sets:
                if r[s].strip():
                    out[s][r["species"]] = float(r[s])
    return out
