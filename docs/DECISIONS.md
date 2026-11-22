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

**Decision:** follow the paper and S1 Text in all four variants. The
authors' corrected contact runs used Ranc's variant, but on the contact route
TF starts at 0 and never forms, so the reaction does nothing there.

**Result (2026-11-22).** Against the authors' Fig 6 original injury curves
(`reference/Fig6/FVIII_Butenas_*`), the largest difference is:

| Eq 22 variant | 100% FVIII | 5% FVIII |
|---|---|---|
| Paper (our tables) | 0.36% of peak | 0.80% |
| Ranc's code | 0.08% | 0.06% |
| YALES2BIO, 5e-7 | 0.37% | 0.81% |

So the authors made their published original curves with Ranc's variant. The
effect is below 1% and doesn't change any conclusion, so we keep the paper's
version as decided. The curve tests allow for it with a 1% tolerance. Once the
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

## D10. Xa-FVIII complex dissociation is 2.1 s^-1, not 20.1

S1 Text (T1 row 47 and T3 row 44) gives `k-1 = 20.1 s^-1` for
`Xa + VIII <-> Xa=VIII`. The authors' XML and all their run outputs use
`2.1`. Table 2 lists no change to this reaction, so the same value should apply
to both the original and corrected models.

**Decision: 2.1 in both contact tables**, following our order of precedence
(runs before S1 Text).

**Confirmed (2026-11-22).** With 2.1, the original contact model matches the
authors' Fig 2 curves to within 0.01 to 0.13% of peak. With 20.1 it is off by
1.1 to 5.1%. So S1 Text has a typo here.

## D11. Shifted kcat column in S1 T1 rows 29 to 32

In the S1 PDF, the kcat values for the FXII and kallikrein reactions are
printed one row too high. Read literally, `XII -> XIIa` would get a kcat of
0.033 and row 32 would get none. The authors' runs assign them as follows,
and we do the same:

| Row | Reaction | kcat |
|---|---|---|
| 30 | `XIIa + XII -> XIIa + XIIa` | 0.033 s^-1 |
| 31 | `XIIa + PK -> XIIa + K` | 40 s^-1 |
| 32 | `XII + K -> XIIa + K` | 5.7 s^-1 |

## D12. Transcription check against the authors' runs

`tests/test_tables.py` expands `contact_corrected.csv` into its 73 elementary
steps and compares each one with the reaction list printed in
`reference/Simulations/Simulation/FXI/Int_pathway_modified_FXI100.out`. All 72
steps match in species, form and rate (to 1e-9 relative). The 73rd is the D6
reaction. Only the species names differ from the authors' files: `alpha1AT` is
`a1AT`, `alpha2AT` is `a2AP` (alpha-2 antiplasmin, which their code
mislabels), `AMC` is `MCA` as printed in S1, and `K.inhibited` is `Kinh`.

The original contact model and both injury models have no published reaction
list, so they can only be checked through their thrombin curves once the
solver exists.

## D13. Reproduction of the authors' simulations (2026-11-22)

`tests/test_reproduce_authors.py` runs our models against everything the
authors published:

| Model | Reference | Largest difference |
|---|---|---|
| contact corrected | 18 full runs (`Simulations/Simulation/*/*.out`), all 60 species | under 5e-6 of each species' peak |
| contact original | 18 thrombin curves (`Fig2/Chatterjee_initial_*`) | 0.81% of peak (0% FXII); most under 0.1% |
| injury original, nominal TF | 6 thrombin curves (`Fig6/FVIII_Butenas_*`) | 0.80% (see D6) |
| injury corrected | 6 thrombin curves (`Fig6/Hockin_modified_FVIII/*`) | 0.05% |

This confirms the transcription of all four tables. The documented failures of
the original models show up in our output just as they do in the authors':

- contact original at 0% FXII: 600 nM thrombin peak at 543 s (phantom
  clotting). At 0% FXI the model makes no thrombin, so the phantom clotting
  needs both the FVIIa-only reactions and thrombin activation of FXI.
- injury original, normal plasma: peak at 1677 s (paper: "after 1600 seconds").

The comparison against lab data and the measure-level failure checks come in
`validate.py`.

## D14. Fig 5 curve is not reproduced exactly (open)

`reference/Fig5/1200sPeak_pt1_IIa.dat` (original injury model, normal plasma)
peaks at 57.8 nM at 1635 s. Ours peaks at 57.7 nM at 1677 s, 22% of peak off
at the steepest point. The Fig 6 curve for the same scenario
(`FVIII_Butenas_100`) matches ours to 0.4%. So the Fig 5 run used some setting
the repo doesn't record. We use Fig 6 as the reference and leave this open.
