# Cascade

A reproducible model of the blood coagulation cascade, rebuilt from Ranc et al.,
PLOS ONE 2023 (`10.1371/journal.pone.0290531`), with a browser front end aimed at
non-specialists.

**Primary scientific focus: Factor XI.** Other factors are modeled in full and
validated, but Factor XI is the headline scenario.

Read `docs/SPEC.md` before writing code. It is the build contract.
`docs/Cascade_Executive_Summary.docx` is the human-facing explainer, not a spec.

## Non-negotiables

- **This is not a medical tool.** No diagnostic, dosing or treatment framing
  anywhere in the code, UI copy, README or commit messages. The limitation
  notice stays visible in the UI, not in a footer.
- **Chemistry lives in data, not code.** Reactions and rate constants belong in
  `reactions/*.csv`. Never hard-code a reaction or a rate in a `.py` file.
- **Every rate cites its source.** Each row in a reaction table carries a
  citation back to the paper (section, table or equation number).
- **Reproduce before correcting.** The uncorrected models must be run first and
  must reproduce the specific failures the paper reports. That is the check that
  our transcription is right. Do not skip to the corrected version.
- **Deterministic.** Same inputs, same outputs. Scenario definitions are saved
  alongside their results.

## Layout

```
reactions/            # the chemistry, as data
  contact_original.csv   contact_corrected.csv
  injury_original.csv    injury_corrected.csv
initial_conditions.csv   # Appendix B of the spec
cascade/
  builder.py          # reaction tables -> mass-action ODEs
  scenario.py         # factor levels and trigger route
  solver.py           # stiff integration over time
  measures.py         # lag, time to peak, peak thrombin, ETP
  validate.py         # scenario grid vs published lab data
  precompute.py       # solve the whole grid, write static results
  report.py           # charts and plain-language output
data/published/       # the authors' experimental curves (reference only)
data/results/         # generated scenario cache; do not hand-edit
web/                  # static browser app, reads data/results/
reference/            # upstream repo, read-only, never edited
tests/
```

## Commands

```bash
python -m cascade.validate            # full scenario grid vs published data
python -m cascade.ladder              # apply corrections one at a time, record each
python -m cascade.precompute          # rebuild data/results/
pytest
```

Run `validate` after any change to `reactions/` or the solver. A change that
moves validation error is a finding, not a nuisance: record it.

## Conventions

- Python, SciPy for integration. Use a stiff solver (`BDF` or `LSODA`); the
  system is stiff and non-stiff solvers will silently mislead.
- Concentrations in nM internally. The paper's initial conditions already
  account for the assay dilution steps. Do not re-dilute.
- Deficiency scenarios scale only the deficient factor.
- The web app does no math. It reads precomputed JSON from `data/results/`.
- Keep `reference/` pristine. It is the authors' published material.

## Writing style for any prose output (README, UI copy, docs)

- No em dashes. No Oxford commas. US spelling.
- Explain every technical term on first use.
- Plain-English verdict before any chart.

## Open questions, resolve before trusting results

1. **Factor XII activation rate.** The paper's text gives the new value as
   `5e3`; its Table 2 lists a change from `5e-4` to `5e-3`. Check the authors'
   code in `reference/` and record which is right in `docs/DECISIONS.md`.
2. **Scenario grid resolution.** The study used 0, 1, 5, 15, 50, 100%. For a
   usable slider, propose 1% steps from 0 to 20% and 5% above.
3. **Known gaps.** Expected to fail. Do not tune them away. `tests/test_validate.py`
   asserts they stay open, so closing one is a finding to record.
   - Severe hemophilia (FVIII < 1%) on the contact route is not reproduced by
     the original or corrected model.
   - 0% FXI on the contact route: the lab plasma still reaches about 56% of
     normal peak thrombin; both models make none (DECISIONS D18).
   - 0% FXII on the contact route: the lab reaches about 25% of normal peak;
     the corrected model makes none (DECISIONS D18).
   The lab "0%" plasmas are immunodepleted to below 1%, not to zero. Say so
   wherever 0% results are shown.

Log every deviation from the paper in `docs/DECISIONS.md` with a reason.
