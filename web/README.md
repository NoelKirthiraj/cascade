# Web app

A static page that reads the precomputed cache in `../data/results/`. It does
no modeling; every number comes from the cache.

## Run it locally

From the repository root:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000/web/>. The page must be served over HTTP,
not opened as a file, because browsers block `fetch` on `file://` URLs.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page structure, including the permanent limitation notice |
| `copy.js` | Every user-facing sentence, the presets and the glossary |
| `app.js` | Loading the cache, tabs, controls, charts and verdict sentences |
| `cascade3d.js` | The 3D cascade view (three.js 0.160.0 from jsDelivr, loaded only when that tab opens) |
| `styles.css` | Look and feel, light and dark themes |

Change wording in `copy.js` only. The rules in CLAUDE.md apply: no em dashes,
no Oxford commas, US spelling, explain technical terms and never use
diagnostic, dosing or treatment framing. `tests/test_web.py` checks some of
these.

The 3D view needs WebGL. Without it, the tab shows a short message and the
side list still gives every number. Node brightness comes from
`*.activity.json` in the cache: each active factor as a fraction of its own
peak in healthy plasma.

Links can be shared: the address keeps the current experiment, for example
`/web/#factor=XI&level=5&route=contact&tab=cascade&original=1`.
