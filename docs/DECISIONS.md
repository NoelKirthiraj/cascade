# Decisions and deviations

Every place we depart from the paper, or pick between sources that disagree, is
logged here with a reason. Newest entries at the bottom.

## Sources

| File | What it is |
|---|---|
| `docs/source/Ranc2023_PLOSONE.pdf` | The paper (PLOS ONE 18(8):e0290531) |
| `docs/source/S1_Text.pdf` | Supplement S1: all four reaction schemes in full |
| `docs/source/S3_Reply_to_reviewers.pdf` | Authors' reply to peer review |
| `reference/` | The authors' GitHub repo, read-only |

Downloaded from journals.plos.org on 2026-11-22. `.txt` copies made with
`pdftotext -layout` sit next to the PDFs for searching.

S1 Text tables, used as citation keys:

- `S1:T1` original contact model (Chatterjee 2010), 57 reactions
- `S1:T2` original injury model (Butenas 2004), 28 reactions
- `S1:T3` corrected contact model, 44 reactions
- `S1:T4` corrected injury model, 28 reactions

When the sources disagree, our order of precedence is: the main paper text and
Table 2, then the authors' published simulation outputs
(`reference/Simulations/Simulation/*.out`), then S1 Text, then the vendored
XML files. Wherever we apply this order, the disagreement is logged below.

## D1. FXII activation rate is 5e-3 s^-1 (open question 1)

Sources disagree:

| Source | Value |
|---|---|
| Paper text, Section 3.1 | `5 x 10^3` (no units) |
| Paper Table 2 | `5e-4` to `5e-3` |
| S1 Text Table 3, row 28 (corrected) | `5e-4` |
| `reference/Simulations/Int_pathway_modified.xml` | `5e-4` |
| All 18 run outputs in `reference/Simulations/Simulation/*/*.out` | `0.005` |

**Decision: 5e-3 s^-1 in `contact_corrected.csv`.** The rate the authors
actually used in their runs agrees with Table 2. The text value is a typo
(probably a missing minus sign). S1 Text and the XML seem to show the value
from before the correction. Original model keeps 5e-4 (S1:T1 row 29).

## D2. FXIIa activation of FXI: kcat is 2e-3 s^-1

S1 Text Table 3 row 36 gives `2x10-4 s-1`. The paper text, Table 2 and the XML
all give `0.002`. **Decision: 2e-3.** Three sources agree against one.

## D3. "Original" contact model omits CTI and fibrin reactions

Paper Section 2.4: the plasmas were collected without corn trypsin inhibitor
(CTI), so S1:T1 reaction 35 (`XIIa + CTI`) was removed. The fibrin reactions
(S1:T1 rows 50 to 57) were removed to save computing time, since they don't
affect thrombin. The paper did this for both the original and corrected runs.

**Decision:** `contact_original.csv` = S1:T1 minus rows 35 and 50 to 57. These
rows are left out of the file, not commented out. This means we need no initial
conditions for CTI or fibrinogen.

## D4. Contact original keeps the FVIIa-only reactions (rows 48 and 49)

The paper says reactions (1) and (2) (`VIIa + IX` and `VIIa + X`) "were deleted
in the original and modified Int models". That conflicts with Fig 2, where the
original model makes thrombin at 0% FXII. The authors' own original-model curve
(`reference/Fig2/Chatterjee_initial_FXII/FXII_0_pt1_IIa.dat`) peaks at about
600 nM at about 543 s, and `reference/Fig3/FXIIPeak.csv` shows the
`Chatterjee_initial` peak at 99.9% for 0% FXII.

**Decision:** keep S1:T1 rows 48 and 49 in `contact_original.csv`. Deleting
them is correction 1. This is the phantom-clotting failure we have to
reproduce.

## D5. Thrombin substrate is included in the contact models

S1:T1 row 28 includes the fluorogenic substrate Boc-VPR-MCA, which competes for
thrombin. The authors' XML has it with an initial concentration of 6670 nM.
S1:T3 leaves it out, but the authors' corrected runs include it. Spec Table 1
(paper Table 1) doesn't list it.

**Decision:** include it in both contact variants at 6670 nM. The value comes
from `reference/Simulations/Int_pathway_modified.in`. The injury model has no
substrate in either S1 table or the authors' files, so it gets none.

## D6. TF-FVIIa + Xa-TFPI reaction (injury, Eq 22)

| Source | Product | Rate |
|---|---|---|
| Paper Eq 22, S1:T2 row 22, S1:T4 row 22 | `TF=VIIa=Xa + TFPI` | 5e7 M^-1 s^-1 |
| Comment in Ext XML, "A Ranc code" | `TF=VIIa=Xa=TFPI` | 5e7 |
| Ext XML, active line ("YALES2BIO") | `TF=VIIa=Xa + TFPI` | 5e-7 |

**Decision:** follow the paper and S1 Text in both injury variants. Once the
solver works we'll also run Ranc's variant against the Fig 6 curves and log
which one matches.

## D7. Injury model initial conditions

The Ext `.in` file notes that the paper's values for IX and VIIa are typos and
that Hockin's values are right (IX 60 nM, VIIa 0.0667 nM). Paper Table 1 and
our spec already use these values. No action needed.

Correction 9 (FVIIa-TF = 1 pM, free TF = 0) applies to the corrected injury
model. The paper's Fig 7 "original" bars also use 1 pM. So we run the original
injury model both ways: nominal TF (to reproduce the ~1600 s peak) and
preincubated TF-FVIIa (to compare with Fig 7).

## D8. Scenario grid (open question 2)

Validation uses the paper's grid: 0, 1, 5, 15, 50, 100%. The precomputed cache
for the web slider uses 1% steps from 0 to 20% and 5% steps from 25 to 100%,
on both routes.

## D9. "On an anti-XI drug" preset

The paper models no drugs. This preset is shown as a lowered FXI level, using
the same deficiency scaling as the other presets. The UI says plainly that this
is a simplification. No new inhibitor reactions are added, since the paper
gives nothing to check them against.
