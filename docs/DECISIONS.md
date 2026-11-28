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

## D15. Measures are taken over the full 60 minute assay

The lab curves run from 0 to 3600 s. The authors simulated only 1000 s
(corrected contact) or 2500 s (original contact and injury), but their lab
ETP values in Figs 3 and 7 are areas over the full 3600 s. The trapezoid rule
over 0 to 3600 s reproduces their lab peak and time-to-peak columns exactly,
and their lab ETP to within 1 point (`tests/test_measures.py`).

**Decision:** model and lab curves both use the same `measures.compute` over
0 to 3600 s, so validation simulates to 3600 s. Our model values for
low-factor cases can therefore differ from the authors' model columns in
Figs 3 and 7, which used shorter windows. Their model columns also don't
exactly match their own run files. For example, Fig 3 gives the corrected
model's peak at 50% FXI as 100.7% of normal, but their `.out` files give
670.65 / 673.40 = 99.6%. So we compare against curves, not those columns.

## D16. Authors' contact FVIII lab column does not match the lab curves

For the contact FVIII series, the Fig 3 "Experiments" values differ from what
any measure gives on `FVIII_Contact_Donnees_TGT.csv`. At 15% FVIII, for
example, time to peak is 114.6 in the table and 128.8 from the curve. The FXI,
FXII and injury FVIII columns all match. The authors probably used a different
version of that dataset. We use the published curves.

## D17. Time to peak is undefined when there is no peak

If a curve is still rising at the end of the window (its maximum is the last
sample) or never rises above 0.1 nM, time to peak is reported as undefined.
Otherwise the "peak" would just be the end of the assay or numerical noise.
The same rule applies to lab and model curves.

## D18. Finding: 0% FXI and 0% FXII lab plasmas still make thrombin

Both models make no thrombin at 0% FXI on the contact route. The lab plasma
still reaches 56% of normal peak and 85% of normal ETP. At 0% FXII the
corrected model makes none, while the lab reaches 25% of normal peak and 65%
ETP. The paper's Fig 3 shows the same zeros for the modified model, so this
isn't a transcription error. The likely reason is that the lab plasmas are
immunodepleted to "below 1%" activity (paper Section 2.1), not to zero.

**Decision:** report these as known gaps, alongside the FVIII gap in
CLAUDE.md, and don't tune them away. This matters for the FXI headline: the
corrected model tracks the lab well from 1% to 50% FXI (peak within 10 points)
but can't speak to complete FXI absence.

## D19. Baseline validation (2026-11-22)

First full run of `python -m cascade.validate`. Results are in
`data/validation/REPORT.md` and `validation.json`, committed without
timestamps so later changes show up in `git diff`. All five documented
failures of the original models are reproduced, and all five are gone in the
corrected models. Mean absolute error of relative peak over the deficient
levels:

| Series | Original | Corrected |
|---|---|---|
| contact FXI | 32.5 pts | 16.0 pts (6.0 pts excluding 0%) |
| contact FXII | 23.3 | 12.7 |
| contact FVIII | 13.7 | 10.4 |
| injury FVIII | 7.9 | 4.7 |

## D20. Effect of each correction (2026-11-22)

The corrections are data in `reactions/corrections.csv`, and
`python -m cascade.ladder` applies them one at a time. Applying all of a
route's corrections to its original table gives exactly the corrected table
(`tests/test_corrections.py`). Full results are in
`data/validation/CORRECTIONS.md`. Peak errors below are mean absolute
differences from the lab over 1 to 50%.

Findings:

1. **Correction 4 (new FXIIa to FXI constants) does most of the FXI work.**
   Applied alone it cuts the FXI peak error from 26.5 to 7.9 points. All
   seven together reach 6.0.
2. **Correction 7 is a trade-off.** It brings 0% FVIII from 52% to 11% of
   normal peak (lab 28%, so it now undershoots). It also moves the FXI error
   from 4.8 to 6.0 and the FXII error from 4.6 to 9.6 points, compared with
   corrections 1 to 6. On the FXI series alone, stopping after correction 6
   fits better than the full corrected model.
3. **Correction 2 (the disputed FXII rate, D1) barely matters.** Normal-plasma
   time to peak moves from 163 s to 160 s. Most of the earlier peak comes from
   correction 4 (157 s to 121 s). The paper credits correction 2 with reducing
   the time to peak. The 5e-4 vs 5e-3 question therefore has little effect on
   any result.
4. **Corrections 1 and 3 each remove phantom clotting at 0% FXII on their
   own.** The phantom burst needs both the FVIIa-only reactions and thrombin
   activation of FXI (consistent with D13).
5. **Injury route: correction 9 fixes timing and correction 8 fixes low
   FVIII.** Correction 9 alone moves the normal-plasma peak from 1677 s to
   564 s (lab 600 s). Correction 8 alone raises ETP at 1% FVIII from 5% to 22%
   of normal (lab 24%).

The product uses the full corrected models as published. Finding 2 is
reported, not acted on, because picking a subset of corrections to suit one
series would be tuning.

## D21. No FVII slider

The project rule is that a deficiency scenario scales only the deficient
factor. For FVII, that leaves the pre-activated FVIIa (0.0667 nM) untouched,
and the results are misleading:

- **Contact route:** FVII has no effect at all at any level. Tissue factor
  starts at zero, so FVII has nothing to bind to.
- **Original injury model:** lower FVII gives *more* thrombin (136% of normal
  peak at 0%), because FVII competes with FVIIa for tissue factor.
- **Corrected injury model:** no effect, since all tissue factor starts bound
  to FVIIa (correction 9).

**Decision:** FVII is not offered as a slider. The model is unchanged.
Lowering FVIIa along with FVII would break the scaling rule and has no lab
data to check it against.

## D22. Factors without lab data are flagged as unchecked

The paper has lab curves only for FXI, FXII and FVIII (contact route) and
FVIII (injury route). The cache also covers FIX, FX, FV and FII, which are in
the models, but nothing can validate their responses. Some look unlikely
without being clearly wrong. On the injury route, for example, peak thrombin
at 20% FX or FV exceeds normal (about 116% for FX). This is consistent with
weaker TFPI shutdown of TF-FVIIa when there is less FXa, but we can't confirm
it.

**Decision:** keep these factors and mark them in `manifest.json`
(`lab_validated` lists only the validated factor and route pairs). The web app
must label them "not checked against lab data". This narrows the CLAUDE.md
wording "other factors are modeled in full and validated": they are modeled
in full, but only FXI, FXII and FVIII are validated.

## D23. Result cache format

`python -m cascade.precompute` solves 37 levels (D8) x 4 models x each
route's slider factors = 888 scenarios in about 45 s, and writes 3.4 MB to
`data/results/`. For every scenario it stores the full scenario definition,
absolute and relative measures (computed on the 1 s solution) and the
thrombin curve thinned to 10 s steps. The output is byte-identical whatever
the number of worker processes. `manifest.json` records SHA-256 hashes of
the reaction tables and initial conditions, and `tests/test_results_cache.py`
fails when the cache is out of date. The cache is committed so the static web
app can be served straight from the repo.

## D24. Web app presets and verdict wording (2026-11-22)

Presets (spec section 8), all on the cached grid:

| Preset | FXI | Why |
|---|---|---|
| Healthy blood | 100% | baseline |
| Mild FXI deficiency | 50% | a lab level, so the real curve is shown alongside |
| Severe FXI deficiency | 5% | a lab level; above the 0% known gap; where the model fits well |
| On an anti-XI drug | 10% | illustrative only; labeled as a simplification (D9); no lab data |

The page opens on the severe FXI preset (the worked example).

Verdict sentences come from precomputed percent-of-healthy values, sorted
into plain-English bands in `web/app.js`. Peak at or above 95% reads as
"about as much", 80 to 95% as "a little less", 50 to 80% as "noticeably less",
20 to 50% as "much less" and below 20% as "very little". The chart of peak
thrombin across all levels states the lowest level at which the peak stays
at or above 90% of healthy. The page does no modeling; to keep it that way,
the lab files in the cache also carry precomputed percent-of-normal values.

## D25. Verdicts describe plasma in a test tube; delays in seconds (2026-11-22)

User feedback: "1.1 times as long to reach its peak" invited the reading that
50% FXI blood "clots as effectively as normal blood, 10% slower". Two changes
were made:

1. Verdicts now open with "In this test-tube experiment" and compare against
   "healthy plasma", not "healthy blood". The model and the lab test describe
   thrombin made by plasma in a tube, not clotting in a person.
2. Timing is given as seconds later than healthy ("about 13 s later") instead
   of a ratio, in the verdict and on the time-to-peak and start-time cards. To
   keep the page free of calculation, the cache stores
   `later_than_normal_s` (lag time and time to peak) for every model and lab
   entry. Differences under 5 s read as "about the same time".

## D26. Redesign: one-viewport app with a 3D cascade view (2026-11-22)

User feedback: the single long scroll felt clunky; they asked for a
standout, interactive design. The page is now a one-viewport app on desktop:
the limitation notice and tabs at the top, an always-visible control rail
(presets, a draggable test tube for the factor level, route and comparisons)
and four tabs (Experiment, The cascade in 3D, Dose response, Learn). On
narrow screens it stacks and scrolls.

The 3D view must not be decoration. Each node's glow follows the model's own
amount of that active factor over time, from new cache files
(`<model>/<factor>.activity.json`, built by `precompute.py`). A node groups
the active factor with the complexes in which it is still catalytically active
(`ACTIVITY_GROUPS`). Values are a fraction of the same node's peak in
healthy plasma, sampled every 15 s for animation, plus an exact peak from the
1 s solution for any number shown. Thrombin's exact peak matches the main
results (tested). The layout and links are a display diagram (activation,
cofactor help and thrombin feedback), not chemistry. The original model view
adds the thrombin-to-FXI link that correction 3 removed.

Brightness uses a square-root mapping so small amounts (such as 2% active FXI
at 5% FXI) stay visible. Labels and the side list give the actual percentages.
The cache grew from 3.4 MB to 9.0 MB.

## D27. Public repository and GitHub Pages (2026-11-28)

The repository was made public so GitHub Pages can host the web app (free
plans cannot publish Pages from a private repository). Before publishing,
`docs/Cascade_Executive_Summary.docx` was removed from every commit because it
held personal contact details. It stays on disk for local use and is listed
in `.gitignore`. `.github/workflows/pages.yml` deploys only `web/` and
`data/results/`, with a root page that redirects to `web/`.

`reference/` (the authors' upstream repository) has no license file. It is
now public here, with attribution in `docs/SPEC.md` and `reference/README.md`.
If the authors object or a license turns up that forbids redistribution, remove
it from the history.
