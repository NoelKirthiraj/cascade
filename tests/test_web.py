"""Static checks on the web app's copy and presets."""

import json
import re

from cascade.tables import ROOT

WEB = ROOT / "web"
COPY = (WEB / "copy.js").read_text()


def test_no_em_or_en_dashes_in_user_facing_files():
    for name in ("copy.js", "index.html", "app.js", "cascade3d.js"):
        text = (WEB / name).read_text()
        assert "—" not in text and "–" not in text, name


def test_limitation_notice_is_in_the_page_not_a_footer():
    html = (WEB / "index.html").read_text()
    assert 'class="notice"' in html
    assert "<footer" not in html
    assert "Not a medical tool" in COPY


def test_every_glossary_term_has_a_display_name():
    glossary = set(re.findall(r"^  (\w+):\n?\s*\"", COPY.split("export const GLOSSARY")[1].split("};")[0], re.M))
    names = set(re.findall(r"^  (\w+):", COPY.split("export const TERM_NAMES")[1].split("};")[0], re.M))
    assert glossary and glossary == names


def test_presets_point_at_cached_levels():
    manifest = json.loads((ROOT / "data/results/manifest.json").read_text())
    presets = re.findall(r'factor: "(\w+)",\s*level: (\d+),\s*route: "(\w+)"', COPY)
    assert len(presets) == 4
    for factor, level, route in presets:
        assert factor in manifest["factors"][route]
        assert int(level) in manifest["levels_pct"]
    assert [int(p[1]) for p in presets] == [100, 50, 5, 10]


def test_activity_cache_is_relative_to_healthy():
    # The 3D view maps these values straight to brightness; healthy peaks must be 1.
    d = json.loads((ROOT / "data/results/contact_corrected/XI.activity.json").read_text())
    healthy = next(e for e in d["levels"] if e["level_pct"] == 100)
    assert all(abs(v - 1) < 1e-3 for v in healthy["peak"].values())
    five = next(e for e in d["levels"] if e["level_pct"] == 5)
    model = json.loads((ROOT / "data/results/contact_corrected/XI.json").read_text())
    rel_peak = next(e for e in model["levels"] if e["level_pct"] == 5)["relative_pct"]["peak"]
    assert abs(five["peak"]["IIa"] * 100 - rel_peak) < 0.2  # same thrombin number everywhere
