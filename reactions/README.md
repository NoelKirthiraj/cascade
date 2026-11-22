# Reaction tables

Each file is one kinetic scheme. Rows are transcribed from S1 Text of Ranc et
al. 2023 (see `docs/source/S1_Text.pdf`). Wherever sources disagree, the
reason is logged in `docs/DECISIONS.md`.

| File | Scheme | S1 Text table |
|---|---|---|
| `contact_original.csv` | Chatterjee 2010, minus CTI and fibrin rows | T1 |
| `contact_corrected.csv` | Ranc 2023 corrected contact model | T3 |
| `injury_original.csv` | Butenas 2004 | T2 |
| `injury_corrected.csv` | Ranc 2023 corrected injury model | T4 |

## Columns

`id,reactants,products,kind,k_forward,k_reverse,kcat,km,source,notes`

- **id** stays stable across a scheme's two versions. Contact ids follow the
  S1 T1 numbering (`C06` is T1 row 6) and injury ids follow T2 (`E28`). A gap
  in the numbering means a reaction was deleted. Comparing two files by id
  shows exactly what each correction changed.
- **reactants, products** are species separated by ` + `. A complex is named
  by joining its parts with `=`, for example `TF=VIIa=Xa`. Repeat a species to
  give it a stoichiometric coefficient of 2 (`K + K`).
- **Units are the paper's:** M^-1 s^-1 for second-order rates, s^-1 for
  first-order rates and M for `km`. The builder converts everything to nM.
- **source** cites the row (`S1Text:T1:row6`), plus Table 2 of the paper for
  corrected rows. Several citations are separated by `; `.

## Kinds

| kind | Meaning | Constants used |
|---|---|---|
| `mass_action` | `reactants -> products` at `k_forward`. If `k_reverse` is set, it also runs `products -> reactants` at that rate. | `k_forward`, optional `k_reverse` |
| `enzymatic_complex` | `E + S <-> E=S -> products`. The complex is named by joining the reactants with `=`, in the order listed. | `k_forward` (binding), `k_reverse` (unbinding), `kcat` |
| `michaelis_menten` | `E + S -> E + P` at rate `kcat * E * S / (km + S)`. The enzyme is the species that appears on both sides. | `kcat`, `km` |
