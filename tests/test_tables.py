"""Checks on the reaction tables and initial conditions.

The strongest check compares our corrected contact table with the reaction
list the authors printed into their own simulation output files.
"""

import re
from collections import Counter

import pytest

from cascade import tables
from cascade.tables import ROOT, VARIANTS, expand, load_initial_conditions, load_table, species_of

AUTHORS_RUN = ROOT / "reference/Simulations/Simulation/FXI/Int_pathway_modified_FXI100.out"

# Authors' species names -> ours.
RENAME = {
    "alpha1AT": "a1AT", "alpha2AT": "a2AP", "AMC": "MCA",
    "K.inhibited": "Kinh", "BocVPRMCAIIa": "BocVPRMCA=IIa",
}


def rename(name):
    name = RENAME.get(name, name)
    return "=".join(RENAME.get(part, part) for part in name.split("="))


# Steps where we knowingly differ from the authors' corrected runs.
KNOWN_DIFFERENCES = {"C22"}  # DECISIONS D6: paper product kept


@pytest.mark.parametrize("variant", VARIANTS)
def test_tables_load_and_cite(variant):
    rows = load_table(variant)
    assert rows
    assert all(r.source for r in rows)


def ids(variant):
    return {r.id for r in load_table(variant)}


def test_contact_correction_deletes_exactly_the_paper_rows():
    # Corrections 1 and 3: FVIIa-only reactions and thrombin activation of FXI.
    assert ids("contact_original") - ids("contact_corrected") == {"C38", "C48", "C49"}
    assert ids("contact_corrected") <= ids("contact_original")


def test_contact_original_omits_cti_and_fibrin():
    # DECISIONS D3: S1 T1 rows 35 and 50 to 57 are not part of the studied model.
    gone = {"C35"} | {f"C{n}" for n in range(50, 58)}
    assert not gone & ids("contact_original")


def test_injury_correction_changes_only_e28():
    orig = {r.id: r for r in load_table("injury_original")}
    corr = {r.id: r for r in load_table("injury_corrected")}
    assert orig.keys() == corr.keys()
    changed = {i for i in orig if (orig[i].kcat, orig[i].km, orig[i].k_forward, orig[i].k_reverse)
               != (corr[i].kcat, corr[i].km, corr[i].k_forward, corr[i].k_reverse)}
    assert changed == {"E28"}
    assert corr["E28"].kcat == pytest.approx(60 * orig["E28"].kcat)


def test_initial_condition_species_exist_in_models():
    ics = load_initial_conditions()
    contact = set(species_of(expand(load_table("contact_original"))))
    injury = set(species_of(expand(load_table("injury_original"))))
    assert set(ics["contact"]) <= contact
    assert set(ics["injury_nominal"]) <= injury
    assert set(ics["injury_preincubated"]) <= injury


def parse_authors_steps(path):
    """Read the '# A + B -- C (rate; in; out)' lines; return SI-unit steps."""
    steps = []
    pat = re.compile(r"^# (.+?) -- (.+?)\s+\((.+?); \[")
    for line in path.read_text().splitlines():
        m = pat.match(line)
        if not m:
            continue
        lhs, rhs, rate = m.groups()
        lhs = tuple(rename(s.strip()) for s in lhs.split(" + "))
        rhs = tuple(rename(s.strip()) for s in rhs.split(" + "))
        scale = 1e9  # their SCALING_FACTOR: concentrations in nM
        if rate.startswith("["):
            km_nM, kcat = (float(x) for x in rate.strip("[]").split(","))
            steps.append((lhs, rhs, "michaelis_menten", kcat, km_nM / scale))
        else:
            k = float(rate) * scale ** (len(lhs) - 1)
            steps.append((lhs, rhs, "mass_action", k, None))
    return steps


def key(reactants, products, law):
    return (tuple(sorted(Counter(reactants).items())),
            tuple(sorted(Counter(products).items())), law)


def test_contact_corrected_matches_authors_runs():
    theirs = {key(r, p, law): (k, km) for r, p, law, k, km in parse_authors_steps(AUTHORS_RUN)}
    assert len(theirs) == 73
    ours = [s for s in expand(load_table("contact_corrected"))
            if s.reaction_id not in KNOWN_DIFFERENCES]
    unmatched = []
    for s in ours:
        k = key(s.reactants, s.products, s.law)
        if k not in theirs:
            unmatched.append((s.reaction_id, "missing in authors' run", s))
            continue
        their_k, their_km = theirs.pop(k)
        if s.k != pytest.approx(their_k, rel=1e-9) or (
                s.km is not None and s.km != pytest.approx(their_km, rel=1e-9)):
            unmatched.append((s.reaction_id, f"rate {s.k}/{s.km} vs {their_k}/{their_km}", s))
    assert not unmatched, unmatched
    # Only the known-difference steps should be left over on their side.
    # DECISIONS D6: their C22 yields TF=VIIa=Xa=TFPI; ours follows the paper.
    assert list(theirs) == [key(("TF=VIIa", "Xa=TFPI"), ("TF=VIIa=Xa=TFPI",), "mass_action")]
