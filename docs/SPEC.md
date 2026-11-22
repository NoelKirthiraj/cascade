# Cascade build spec

Source study: Ranc A, Bru S, Mendez S, Giansily-Blaizot M, Nicoud F, Mendez
Rojano R. *Critical evaluation of kinetic schemes for coagulation.* PLOS ONE
2023;18(8):e0290531.

Upstream data and code: `github.com/rodrigomrxvi/CriticalEvaluationCoagulation`
(vendored read-only into `reference/`).

The paper's supplementary **S1 Text** holds the full original and modified
reaction schemes (Table 2 of the paper lists only the changes). It is saved in
`docs/source/S1_Text.pdf`. Conflicts between sources are resolved in
`docs/DECISIONS.md`.

## 1. What the model computes

A closed, well-mixed reactor. No flow, no vessel wall, no platelets. Each
reaction becomes a mass-action term; the result is one ODE per species,
integrated over time. The observable is thrombin (IIa) concentration.

Two kinetic schemes:

| Name | Route | Origin | Trigger |
|---|---|---|---|
| `contact` | intrinsic / contact pathway | Chatterjee et al. 2010 | FXII contact activation |
| `injury` | extrinsic / TF pathway | Hockin 2002, Butenas 2004 | TF-FVIIa complex |

Each in `original` and `corrected` form. Four variants total, four data files.

## 2. Components

| # | Component | Module | Responsibility |
|---|---|---|---|
| 1 | Reaction library | `reactions/*.csv` | Reactions, rate constants, citations |
| 2 | Equation builder | `cascade/builder.py` | Mass-action ODE system from a reaction table |
| 3 | Scenario builder | `cascade/scenario.py` | Initial conditions, factor level, trigger route |
| 4 | Solver | `cascade/solver.py` | Stiff integration, full species history |
| 5 | Measures | `cascade/measures.py` | Lag, time to peak, peak thrombin, ETP |
| 6 | Validation harness | `cascade/validate.py` | Scenario grid vs published curves, error per scenario |
| 7 | Scenario cache | `cascade/precompute.py` | Solve the grid, write static JSON to `data/results/` |
| 8 | Web application | `web/` | Static page, reads the cache, does no math |

Component 2 must generate equations automatically from the tables. Hand-written
ODEs defeat the purpose and make the original/corrected comparison dishonest.

## 3. Reaction table schema

```csv
id,reactants,products,kind,k_forward,k_reverse,kcat,km,source,notes
```

- `kind`: `mass_action` | `michaelis_menten` | `enzymatic_complex`
- `source`: paper reference, e.g. `Table2:contact:row4` or `S1Text:rxn37`
- Rows present in `*_original.csv` but deleted in the corrected scheme are
  omitted from `*_corrected.csv`, not commented out.

## 4. Initial conditions (paper Table 1, nM)

| Species | contact | injury |
|---|---|---|
| VII | 6.67 | 6.67 |
| VIIa | 0.0667 | 0.0667 |
| X | 106.67 | 106.67 |
| IX | 60.0 | 60.0 |
| II (prothrombin) | 933.0 | 933.0 |
| VIII | 0.4667 | 0.4667 |
| V | 13.33 | 13.33 |
| TFPI | 1.667 | 1.667 |
| AT | 2267.0 | 2267.0 |
| XII | 226.7 | n/a |
| PK | 300.0 | n/a |
| C1INH | 1667.0 | n/a |
| a1AT | 30000.0 | n/a |
| a2AP | 667.0 | n/a |
| XI | 20.67 | n/a |
| TF | n/a | 0.001 (nominal) |

These already reflect the assay dilution. Deficiency scenarios scale only the
deficient factor.

## 5. Corrections to apply (paper Table 2)

Apply one at a time, recording the effect of each.

**Contact model (Chatterjee 2010)**

1. Delete `VIIa + IX -> VIIa + IXa` and `VIIa + X -> VIIa + Xa`. These describe
   recombinant FVIIa (a drug), not physiology without TF. Their presence causes
   thrombin generation at 0% FXII, which is impossible.
2. FXII activation by reagent: raise `k1`. **See open question 1.**
3. Delete `XI + IIa -> XIa + IIa`. Thrombin activation of FXI requires
   platelets; the assay used platelet-poor plasma.
4. `XIIa + XI -> XIIa + XIa`: `K1 = 7e8 M^-1 s^-1`, `K_-1 = 200 s^-1`,
   `kcat = 0.002 s^-1`.
5. `XIa + XI -> XIa + XIa` (auto-activation): `K1 = 0.7975e6 M^-1 s^-1`.
6. `IXa:VIIIa + X -> IXa:VIIIa + Xa`: `KM = 0.19e-6 M`, `kcat = 29 s^-1`.
7. `IXa + X -> IXa + Xa`: `KM = 2e-6 M`, `kcat = 0.000667 s^-1`.

**Injury model (Butenas 2004)**

8. `IXa + X -> IXa + Xa`: `kcat = 4.8e-2 s^-1` (was `8.0e-4`).
9. Initial `FVIIa-TF` complex = 1 pM, free TF = 0. Motivated by complex
   formation during the assay preincubation. This is what fixes the ~1600 s vs
   ~550 s peak-time discrepancy.

Note that correction 7 and correction 8 set the same reaction differently in the
two models. That is in the paper and is intentional. The corrections are not
universal.

## 6. Measures

| Measure | Definition |
|---|---|
| Lag time | time to reach 10 nM thrombin |
| Time to peak | time of maximum thrombin |
| Peak thrombin | maximum thrombin concentration |
| ETP | area under the thrombin curve |

Apply the identical implementation to our output and to the published curves.

## 7. Validation targets

Factor ranges: 100, 50, 15, 5, 1, 0%.

| Scenario | Role |
|---|---|
| Both routes, normal plasma | baseline |
| Contact route, FXI range | **primary** |
| Contact route, FXII range | cross-check (catches the phantom-clotting bug) |
| Contact route, FVIII range | cross-check (catches overestimated FIX activity) |
| Injury route, FVIII range | cross-check |

Before corrections, the original models must reproduce these known failures:

- thrombin generated at 0% FXII on the contact route
- contact-route time to peak longer than experiment
- FXI deficiency depressing thrombin faster than experiment
- excess thrombin at FVIII below 1%
- injury-route peak near 1600 s against ~550 s measured

If they do not fail in these specific ways, the transcription is wrong.

## 8. Web app requirements

- Static page. No backend. Reads `data/results/*.json`.
- Opens with a worked example loaded. Never a blank state.
- Named presets before sliders: Healthy blood, Mild FXI deficiency, Severe FXI
  deficiency, On an anti-XI drug.
- Plain-English verdict sentence above every chart.
- Glossary definition on hover or tap for every technical term.
- Keyboard navigable, colorblind-safe chart colors, every chart duplicated as
  text and numbers for screen readers.
- Permanent visible notice: education and research model, not a medical tool.
- Target: a high-school student runs a meaningful experiment within a minute,
  with no install and no account.

## 9. Build order

1. Vendor source material into `reference/`. Obtain S1 Text.
2. Encode reaction tables, one per variant, every row cited.
3. Equation builder and scenario builder.
4. Solver and measures.
5. Reproduce the original models' documented failures.
6. Apply corrections one at a time.
7. Run the validation harness across the full grid. Document the fit.
8. Precompute the cache, build and host the web app. Test on someone with no
   biology background before release.
