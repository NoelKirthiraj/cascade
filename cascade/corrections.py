"""Apply the paper's corrections (Table 2) to an original scheme, any subset.

The corrections are data in `reactions/corrections.csv`. Each one either
deletes original rows, swaps in the corrected table's row with the same id, or
switches the starting amounts. Applying all of a route's corrections to its
original table yields exactly the corrected table (`tests/test_corrections.py`).
"""

from __future__ import annotations

import csv
from dataclasses import dataclass

from cascade.tables import REACTIONS_DIR, Reaction, load_table

ACTIONS = ("delete_row", "use_corrected_row", "use_ic_set")


@dataclass(frozen=True)
class Correction:
    number: int
    route: str
    action: str
    target: tuple[str, ...]
    source: str
    summary: str


def load_corrections() -> dict[int, Correction]:
    with (REACTIONS_DIR / "corrections.csv").open(newline="") as f:
        out = {}
        for r in csv.DictReader(f):
            c = Correction(int(r["correction"]), r["route"], r["action"],
                           tuple(r["target"].split()), r["source"], r["summary"])
            if c.action not in ACTIONS:
                raise ValueError(f"correction {c.number}: unknown action {c.action!r}")
            if not c.source:
                raise ValueError(f"correction {c.number}: missing source")
            out[c.number] = c
    return out


def for_route(route: str) -> list[int]:
    return sorted(n for n, c in load_corrections().items() if c.route == route)


def _selected(route: str, numbers) -> list[Correction]:
    all_c = load_corrections()
    chosen = []
    for n in sorted(set(numbers)):
        if n not in all_c:
            raise ValueError(f"no correction {n}")
        if all_c[n].route != route:
            raise ValueError(f"correction {n} applies to the {all_c[n].route} route, not {route}")
        chosen.append(all_c[n])
    return chosen


def apply(route: str, numbers) -> list[Reaction]:
    """Original table for `route` with the given corrections applied."""
    rows = {r.id: r for r in load_table(f"{route}_original")}
    corrected = {r.id: r for r in load_table(f"{route}_corrected")}
    for c in _selected(route, numbers):
        for rid in (c.target if c.action != "use_ic_set" else ()):
            if rid not in rows:
                raise ValueError(f"correction {c.number}: row {rid} not in {route}_original")
            if c.action == "delete_row":
                del rows[rid]
            else:
                rows[rid] = corrected[rid]
    return list(rows.values())


def ic_set_for(route: str, numbers) -> str | None:
    """Starting-amount set implied by the corrections, if any."""
    sets = [c.target[0] for c in _selected(route, numbers) if c.action == "use_ic_set"]
    return sets[-1] if sets else None
