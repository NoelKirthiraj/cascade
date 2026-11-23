// Cascade web app. Reads the precomputed cache in data/results/ and draws it.
// The page does no modeling: every number shown comes from the cache.
// Only formatting happens here (units, rounding, axis scaling).

import {
  ABOUT, DEFAULT_PRESET, FACTOR_NAMES, GLOSSARY, LIMITS, NOTICE, PRESETS, ROUTES,
  ROUTE_SWITCH_NOTE, SECTIONS, SOURCE, TERM_NAMES,
} from "./copy.js";

const DATA = new URL("../data/results/", import.meta.url);
const SVG_NS = "http://www.w3.org/2000/svg";
const X_RANGE_MIN = { contact: 20, injury: 60 };
const FAST_ENOUGH = 90; // dose chart verdict: "peak stays above 90% of healthy"

const state = { factor: "XI", level: 5, route: "contact", showOriginal: false, showLab: true };
let manifest = null;
const cache = new Map();

// ---------------------------------------------------------------- data access

async function getJSON(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(new URL(path, DATA)).then((r) => {
      if (!r.ok) throw new Error(`could not load ${path}`);
      return r.json();
    }));
  }
  return cache.get(path);
}

const modelKey = (route, corrected) => `${route}_${corrected ? "corrected" : "original"}`;
const byLevel = (file) => new Map(file.levels.map((e) => [e.level_pct, e]));

function labInfo(route, factor) {
  return manifest.lab_validated?.[route]?.[factor] ?? null;
}

async function loadView() {
  const { route, factor } = state;
  const [corr, orig] = await Promise.all([
    getJSON(`${modelKey(route, true)}/${factor}.json`),
    getJSON(`${modelKey(route, false)}/${factor}.json`),
  ]);
  const info = labInfo(route, factor);
  const lab = info ? await getJSON(`lab/${info.series}.json`) : null;
  return { corr: byLevel(corr), orig: byLevel(orig), lab, labByLevel: lab ? byLevel(lab) : null };
}

// ---------------------------------------------------------------- formatting

const fname = (f) => FACTOR_NAMES[f] ?? `F${f}`;
const shortName = (f) => fname(f).split(" ")[0];
const pct = (x, digits = 0) => (x == null ? "n/a" : `${x.toFixed(digits)}%`);
const nM = (x) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2));

function duration(s) {
  if (s == null) return "never";
  if (s < 90) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  const r = Math.round(s - m * 60);
  return r === 0 ? `${m} min` : `${m} min ${r} s`;
}

// Verdicts say "plasma", not "blood": the model and the lab test describe
// plasma in a tube, not clotting in a person.
function amountPhrase(rel) {
  if (rel >= 105) return "more thrombin than healthy plasma";
  if (rel >= 95) return "about as much thrombin as healthy plasma";
  if (rel >= 80) return "a little less thrombin than healthy plasma";
  if (rel >= 50) return "noticeably less thrombin than healthy plasma";
  if (rel >= 20) return "much less thrombin than healthy plasma";
  return "very little thrombin compared with healthy plasma";
}

const SAME_TIME_S = 5; // differences smaller than this read as "about the same time"

function when(seconds) {
  if (seconds == null) return null;
  if (Math.abs(seconds) < SAME_TIME_S) return "at about the same time";
  return `about ${duration(Math.abs(seconds))} ${seconds > 0 ? "later" : "earlier"}`;
}

function laterThanHealthy(seconds) {
  if (seconds == null) return "n/a";
  if (Math.abs(seconds) < SAME_TIME_S) return "same as healthy";
  return `${duration(Math.abs(seconds))} ${seconds > 0 ? "later" : "earlier"} than healthy`;
}

function timePhrase(laterS, relPeak) {
  const w = when(laterS);
  if (w == null) return "";
  const join = relPeak >= 95 && Math.abs(laterS) >= SAME_TIME_S ? "but" : "and";
  return ` ${join} reaches its peak ${w}`;
}

function el(tag, attrs = {}, parent) {
  const isSvg = ["svg", "g", "path", "line", "circle", "rect", "text", "polyline"].includes(tag);
  const node = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") node.textContent = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  if (parent) parent.appendChild(node);
  return node;
}

function termButton(key, label) {
  return el("button", { type: "button", class: "term", "data-term": key, text: label ?? TERM_NAMES[key] });
}

// Wrap the first mention of known technical terms in glossary buttons.
const RICH_TERMS = [
  ["immunodepleted", "immunodepleted"], ["contact route", "contact"], ["injury route", "injury"],
  ["lab data", "lab"], ["plasma", "plasma"], ["tissue factor", "injury"],
  ["deficiency", "deficiency"], ["corrected model", "corrected"], ["original model", "original"],
];

function richText(text) {
  const frag = document.createDocumentFragment();
  const used = new Set();
  let rest = text;
  for (;;) {
    let best = null;
    for (const [phrase, key] of RICH_TERMS) {
      if (used.has(key)) continue;
      const i = rest.toLowerCase().indexOf(phrase);
      if (i >= 0 && (!best || i < best.i)) best = { i, phrase, key };
    }
    if (!best) break;
    frag.append(rest.slice(0, best.i), termButton(best.key, rest.slice(best.i, best.i + best.phrase.length)));
    rest = rest.slice(best.i + best.phrase.length);
    used.add(best.key);
  }
  frag.append(rest);
  return frag;
}

// ---------------------------------------------------------------- glossary popover

function setupGlossary() {
  const pop = document.getElementById("term-pop");
  let current = null;

  function show(btn) {
    const key = btn.dataset.term;
    if (!GLOSSARY[key]) return;
    pop.replaceChildren(el("strong", { text: TERM_NAMES[key] }), document.createTextNode(GLOSSARY[key]));
    pop.hidden = false;
    btn.setAttribute("aria-describedby", "term-pop");
    const r = btn.getBoundingClientRect();
    const w = Math.min(320, window.innerWidth - 24);
    pop.style.maxWidth = `${w}px`;
    const left = Math.max(12, Math.min(window.scrollX + r.left, window.scrollX + window.innerWidth - w - 12));
    pop.style.left = `${left}px`;
    pop.style.top = `${window.scrollY + r.bottom + 8}px`;
    current = btn;
  }
  function hide() {
    if (current) current.removeAttribute("aria-describedby");
    pop.hidden = true;
    current = null;
  }

  document.addEventListener("mouseover", (e) => {
    const b = e.target.closest?.(".term");
    if (b) show(b);
  });
  document.addEventListener("mouseout", (e) => {
    if (e.target.closest?.(".term") && !e.relatedTarget?.closest?.(".term")) hide();
  });
  document.addEventListener("focusin", (e) => {
    const b = e.target.closest?.(".term");
    if (b) show(b); else hide();
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".term");
    if (b) { e.preventDefault(); current === b && !pop.hidden ? hide() : show(b); }
    else hide();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
}

// ---------------------------------------------------------------- controls

function buildStatic() {
  document.getElementById("notice-text").textContent = NOTICE;
  document.getElementById("presets-title").textContent = SECTIONS.presetsTitle;
  document.getElementById("presets-intro").replaceChildren(richText(SECTIONS.presetsIntro));
  document.getElementById("controls-title").textContent = SECTIONS.controlsTitle;
  document.getElementById("curve-title").textContent = SECTIONS.curveTitle;
  document.getElementById("dose-title").textContent = SECTIONS.doseTitle;
  document.getElementById("measures-title").textContent = SECTIONS.measuresTitle;
  document.getElementById("curve-table-summary").textContent = SECTIONS.tableSummary;
  document.getElementById("dose-table-summary").textContent = SECTIONS.tableSummary;

  const row = document.getElementById("preset-row");
  for (const p of PRESETS) {
    const b = el("button", { type: "button", class: "preset", "data-preset": p.id, "aria-pressed": "false" }, row);
    el("span", { class: "p-label", text: p.label }, b);
    el("span", { class: "p-level", text: `${shortName(p.factor)} at ${p.level}%` }, b);
    b.addEventListener("click", () => applyPreset(p.id));
  }

  const routes = document.getElementById("route-group");
  for (const [id, r] of Object.entries(ROUTES)) {
    const lab = el("label", {}, routes);
    const input = el("input", { type: "radio", name: "route", value: id }, lab);
    el("span", { text: r.label }, lab);
    input.addEventListener("change", () => {
      state.route = id;
      state.switchNote = null;
      if (!manifest.factors[id].includes(state.factor)) {
        const from = state.factor;
        state.factor = manifest.factors[id][0];
        state.switchNote = ROUTE_SWITCH_NOTE(shortName(from), ROUTES[id].label, shortName(state.factor));
      }
      update();
    });
  }

  document.getElementById("factor").addEventListener("change", (e) => { state.factor = e.target.value; state.switchNote = null; update(); });
  document.getElementById("level").addEventListener("input", (e) => {
    state.level = manifest.levels_pct[Number(e.target.value)];
    update();
  });
  document.getElementById("show-original").addEventListener("change", (e) => { state.showOriginal = e.target.checked; update(); });
  document.getElementById("show-lab").addEventListener("change", (e) => { state.showLab = e.target.checked; update(); });

  document.getElementById("about").replaceChildren(...ABOUT.map((t) => el("p", { text: t })));
  document.getElementById("limits").replaceChildren(...LIMITS.map((t) => el("li", { text: t })));
  const dl = document.getElementById("glossary");
  for (const [k, def] of Object.entries(GLOSSARY)) {
    el("dt", { text: TERM_NAMES[k] }, dl);
    el("dd", { text: def }, dl);
  }
  document.getElementById("source").textContent = `Source study: ${SOURCE}`;
}

function applyPreset(id) {
  const p = PRESETS.find((x) => x.id === id);
  Object.assign(state, { factor: p.factor, level: p.level, route: p.route, switchNote: null });
  update();
}

function activePreset() {
  return PRESETS.find((p) => p.factor === state.factor && p.level === state.level && p.route === state.route) ?? null;
}

function syncControls() {
  const factors = manifest.factors[state.route];
  const sel = document.getElementById("factor");
  sel.replaceChildren(...factors.map((f) => {
    const checked = labInfo(state.route, f);
    return el("option", { value: f, text: `${fname(f)}${checked ? "" : " (not checked against lab data)"}` });
  }));
  sel.value = state.factor;
  const fkey = { XI: "fxi", XII: "fxii", VIII: "fviii" }[state.factor];
  const fhint = document.getElementById("factor-hint");
  fhint.replaceChildren(
    ...(fkey ? [termButton(fkey, `What is ${shortName(state.factor)}?`), " "] : []),
    labInfo(state.route, state.factor)
      ? "Checked against lab measurements in the 2023 study."
      : "No lab data for this factor. The result comes from the same equations as the checked factors.");

  const idx = manifest.levels_pct.indexOf(state.level);
  const slider = document.getElementById("level");
  slider.max = manifest.levels_pct.length - 1;
  slider.value = idx;
  slider.setAttribute("aria-valuetext", `${state.level} percent of normal`);
  document.getElementById("level-value").textContent = state.level;
  document.getElementById("level-factor-name").textContent = shortName(state.factor);

  for (const input of document.querySelectorAll('input[name="route"]')) {
    input.checked = input.value === state.route;
  }
  const other = state.route === "contact" ? "injury" : "contact";
  document.getElementById("route-hint").replaceChildren(
    termButton(state.route, `${ROUTES[state.route].label}:`), " ",
    richText(ROUTES[state.route].help +
      (manifest.factors[other].includes(state.factor) ? "" : ` ${shortName(state.factor)} is only in the ${ROUTES[state.route].short} route model.`)));
  const note = document.getElementById("route-switch-note");
  note.hidden = !state.switchNote;
  note.replaceChildren(state.switchNote ? richText(state.switchNote) : "");

  document.getElementById("show-original").checked = state.showOriginal;
  document.getElementById("show-lab").checked = state.showLab;

  const p = activePreset();
  for (const b of document.querySelectorAll(".preset")) b.setAttribute("aria-pressed", String(b.dataset.preset === p?.id));
  document.getElementById("preset-blurb").replaceChildren(p ? richText(p.blurb) : "");

  const params = new URLSearchParams({ factor: state.factor, level: state.level, route: state.route });
  if (state.showOriginal) params.set("original", "1");
  history.replaceState(null, "", `#${params}`);
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const route = p.get("route");
  const factor = p.get("factor");
  const level = Number(p.get("level"));
  if (route in ROUTES && manifest.factors[route].includes(factor) && manifest.levels_pct.includes(level)) {
    Object.assign(state, { route, factor, level, showOriginal: p.get("original") === "1" });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- caveats

function caveats(view) {
  const out = [];
  const { route, factor, level } = state;
  for (const g of manifest.known_gaps) {
    if (g.route === route && g.factor === factor && (g.levels_pct.includes(level) || (g.below_pct != null && level < g.below_pct))) {
      out.push(`${g.text}. This is a known gap, reported in the 2023 study. ${manifest.zero_percent_note}`);
    }
  }
  if (!labInfo(route, factor)) {
    out.push(`${shortName(factor)} has not been checked against lab data. The result comes from the same equations as FXI, FXII and FVIII, which were checked.`);
  }
  const p = activePreset();
  if (p?.simplification) out.push("This preset is a simplification. A real anti-XI drug blocks FXI instead of removing it.");
  if (state.showLab && view.labByLevel?.has(level)) {
    out.push("Lab curves are shown as measured. They stay above zero after the peak, so compare shape and timing more than height.");
  }
  return out;
}

// ---------------------------------------------------------------- charts

function chartSize(container, mobileH, desktopH) {
  const w = Math.max(280, container.clientWidth || 600);
  return { w, h: w < 560 ? mobileH : desktopH };
}

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function ticks(max, n = 5) {
  const step = niceMax(max / n);
  const out = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

function legend(container, items) {
  container.replaceChildren();
  for (const it of items) {
    const k = el("span", { class: "key" }, container);
    const s = el("svg", { width: 26, height: 12, viewBox: "0 0 26 12" }, k);
    if (it.kind === "dots") {
      el("circle", { cx: 7, cy: 6, r: 3.5, fill: it.color, stroke: "var(--card)", "stroke-width": 1.5 }, s);
      el("circle", { cx: 19, cy: 6, r: 3.5, fill: it.color, stroke: "var(--card)", "stroke-width": 1.5 }, s);
    } else {
      el("line", { x1: 1, y1: 6, x2: 25, y2: 6, stroke: it.color, "stroke-width": it.width ?? 2.5, "stroke-dasharray": it.dash ?? null, "stroke-linecap": "round" }, s);
    }
    k.appendChild(document.createTextNode(it.label));
  }
}

function axes(svg, { w, h, m, xMax, yMax, xTicks, yTicks, xFmt, yFmt, xTitle, yTitle }) {
  const x = (v) => m.l + (v / xMax) * (w - m.l - m.r);
  const y = (v) => h - m.b - (v / yMax) * (h - m.t - m.b);
  const grid = el("g", { class: "grid" }, svg);
  const ax = el("g", { class: "axis" }, svg);
  for (const t of yTicks) {
    if (t > 0) el("line", { x1: m.l, x2: w - m.r, y1: y(t), y2: y(t) }, grid);
    el("text", { x: m.l - 8, y: y(t) + 4, "text-anchor": "end", text: yFmt(t) }, ax);
  }
  for (const t of xTicks) el("text", { x: x(t), y: h - m.b + 18, "text-anchor": "middle", text: xFmt(t) }, ax);
  el("line", { class: "baseline", x1: m.l, x2: w - m.r, y1: y(0), y2: y(0) }, svg);
  el("text", { class: "axis-title", x: m.l + (w - m.l - m.r) / 2, y: h - 4, "text-anchor": "middle", text: xTitle }, svg);
  el("text", { class: "axis-title", x: m.l, y: m.t - 12, "text-anchor": "start", text: yTitle }, svg);
  return { x, y };
}

function pathFrom(points, x, y) {
  let d = "";
  for (const [px, py] of points) d += `${d ? "L" : "M"}${x(px).toFixed(1)},${y(py).toFixed(1)}`;
  return d;
}

function attachCrosshair({ svg, tip, container, w, h, m, x, samples, render }) {
  const hair = el("line", { class: "crosshair", y1: m.t, y2: h - m.b, visibility: "hidden" }, svg);
  const hit = el("rect", { x: m.l, y: m.t, width: w - m.l - m.r, height: h - m.t - m.b, fill: "transparent" }, svg);
  let idx = -1;

  function showAt(i) {
    idx = Math.max(0, Math.min(samples.length - 1, i));
    const sx = x(samples[idx]);
    hair.setAttribute("x1", sx); hair.setAttribute("x2", sx); hair.setAttribute("visibility", "visible");
    render(tip, idx);
    tip.hidden = false;
    const scale = container.clientWidth / w;
    const left = sx * scale;
    const tw = tip.offsetWidth;
    tip.style.left = `${left + tw + 16 > container.clientWidth ? left - tw - 12 : left + 12}px`;
    tip.style.top = `${m.t * scale}px`;
  }
  function hide() { hair.setAttribute("visibility", "hidden"); tip.hidden = true; }
  function nearest(clientX) {
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * w;
    let best = 0;
    for (let i = 0; i < samples.length; i++) if (Math.abs(x(samples[i]) - vx) < Math.abs(x(samples[best]) - vx)) best = i;
    return best;
  }
  hit.addEventListener("pointermove", (e) => showAt(nearest(e.clientX)));
  hit.addEventListener("pointerleave", hide);
  container.onkeydown = (e) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowRight") { showAt((idx < 0 ? 0 : idx) + step); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { showAt((idx < 0 ? 0 : idx) - step); e.preventDefault(); }
    else if (e.key === "Escape") hide();
  };
  container.onblur = hide;
}

function tipRows(tip, head, rows) {
  tip.replaceChildren(el("div", { class: "t-head", text: head }));
  for (const r of rows) {
    const row = el("div", { class: "t-row" }, tip);
    const s = el("svg", { width: 16, height: 10, viewBox: "0 0 16 10" }, row);
    if (r.dots) el("circle", { cx: 8, cy: 5, r: 3.5, fill: r.color }, s);
    else el("line", { x1: 1, y1: 5, x2: 15, y2: 5, stroke: r.color, "stroke-width": 2.5, "stroke-dasharray": r.dash ?? null }, s);
    el("span", { class: "t-val", text: r.value }, row);
    el("span", { class: "t-name", text: r.name }, row);
  }
}

const COLORS = {
  corrected: "var(--series-corrected)",
  original: "var(--series-original)",
  lab: "var(--series-lab)",
  ref: "var(--series-ref)",
};

// ---- Chart 1: thrombin over time

function drawCurve(view) {
  const { route, factor, level } = state;
  const step = manifest.curve.step_s;
  const now = view.corr.get(level);
  const healthy = view.corr.get(100);
  const orig = view.orig.get(level);
  const labLevel = state.showLab ? view.labByLevel?.get(level) : null;
  const xMaxMin = X_RANGE_MIN[route];
  const n = Math.floor((xMaxMin * 60) / step) + 1;
  const toPts = (arr) => arr.slice(0, n).map((v, i) => [(i * step) / 60, v]);

  const series = [];
  if (level !== 100) series.push({ name: "Healthy plasma (model)", color: COLORS.ref, dash: "5 4", width: 2, pts: toPts(healthy.thrombin_nM) });
  if (state.showOriginal) series.push({ name: `Original model, ${shortName(factor)} ${level}%`, color: COLORS.original, dash: "7 4", width: 2.5, pts: toPts(orig.thrombin_nM) });
  series.push({ name: `Corrected model, ${shortName(factor)} ${level}%`, color: COLORS.corrected, width: 2.75, pts: toPts(now.thrombin_nM), main: true });
  const labPts = labLevel
    ? view.lab.time_s.map((t, i) => [t / 60, labLevel.thrombin_nM[i]]).filter(([t]) => t <= xMaxMin)
    : null;

  const all = series.flatMap((s) => s.pts.map((p) => p[1])).concat(labPts ? labPts.map((p) => p[1]) : []);
  const container = document.getElementById("curve-svg");
  const { w, h } = chartSize(container, 270, 360);
  const m = { l: 52, r: 20, t: 34, b: 44 };
  const yMax = niceMax(Math.max(10, ...all) * 1.05);
  const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true" });
  const xTickStep = route === "contact" ? 2 : 10;
  const { x, y } = axes(svg, {
    w, h, m, xMax: xMaxMin, yMax,
    xTicks: Array.from({ length: xMaxMin / xTickStep + 1 }, (_, i) => i * xTickStep),
    yTicks: ticks(yMax), xFmt: (t) => `${t}`, yFmt: (t) => `${t}`,
    xTitle: "Minutes after clotting starts", yTitle: "Thrombin (nM)",
  });

  for (const s of series) {
    el("path", { d: pathFrom(s.pts, x, y), fill: "none", stroke: "var(--card)", "stroke-width": s.width + 3, "stroke-linejoin": "round" }, svg);
    el("path", { d: pathFrom(s.pts, x, y), fill: "none", stroke: s.color, "stroke-width": s.width, "stroke-dasharray": s.dash ?? null, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  }
  if (labPts) {
    for (const [t, v] of labPts) el("circle", { cx: x(t), cy: y(Math.max(0, v)), r: 4, fill: COLORS.lab, stroke: "var(--card)", "stroke-width": 1.5 }, svg);
  }
  // Direct label at the main curve's peak.
  const main = series.find((s) => s.main);
  const peakPt = main.pts.reduce((a, b) => (b[1] > a[1] ? b : a));
  if (peakPt[1] > yMax * 0.05) {
    el("text", { class: "direct", x: Math.min(x(peakPt[0]) + 8, w - m.r - 90), y: y(peakPt[1]) - 8, text: `${shortName(factor)} ${level}%` }, svg);
  }

  container.replaceChildren(svg);
  container.tabIndex = 0;
  container.setAttribute("role", "group");
  container.setAttribute("aria-label", "Thrombin over time chart. Use the left and right arrow keys to read values. The same numbers are in the table below.");

  legend(document.getElementById("curve-legend"), [
    ...series.slice().reverse().map((s) => ({ label: s.name, color: s.color, dash: s.dash, width: s.width })),
    ...(labPts ? [{ label: `Lab measurement, ${shortName(factor)} ${level}%`, color: COLORS.lab, kind: "dots" }] : []),
  ]);

  const samples = main.pts.map((p) => p[0]);
  attachCrosshair({
    svg, tip: document.getElementById("curve-tip"), container, w, h, m, x, samples,
    render: (tip, i) => {
      const rows = series.slice().reverse().map((s) => ({ value: `${nM(s.pts[i][1])} nM`, name: s.name.split(",")[0], color: s.color, dash: s.dash }));
      if (labPts) {
        const t = samples[i];
        const near = labPts.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a));
        if (Math.abs(near[0] - t) < 0.25) rows.push({ value: `${nM(near[1])} nM`, name: "Lab", color: COLORS.lab, dots: true });
      }
      tipRows(tip, `${duration(samples[i] * 60)} after start`, rows);
    },
  });

  // Table view: one row per minute.
  const head = ["Minute", ...series.slice().reverse().map((s) => `${s.name} (nM)`)];
  if (labPts) head.push("Lab (nM)");
  const body = [];
  const perMin = 60 / step;
  for (let i = 0; i < n; i += perMin) {
    const t = samples[i];
    const row = [String(Math.round(t)), ...series.slice().reverse().map((s) => nM(s.pts[i][1]))];
    if (labPts) {
      const near = labPts.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a));
      row.push(Math.abs(near[0] - t) < 0.25 ? nM(near[1]) : "");
    }
    body.push(row);
  }
  renderTable(document.getElementById("curve-table"), head, body, "Thrombin over time, sampled each minute");
}

// ---- Chart 2: peak thrombin across all levels of the factor

function drawDose(view) {
  const { factor, level } = state;
  const levels = manifest.levels_pct;
  const series = [];
  if (state.showOriginal) series.push({ name: "Original model", color: COLORS.original, dash: "7 4", width: 2.5, pts: levels.map((l) => [l, view.orig.get(l).relative_pct.peak]) });
  series.push({ name: "Corrected model", color: COLORS.corrected, width: 2.75, pts: levels.map((l) => [l, view.corr.get(l).relative_pct.peak]), main: true });
  const labPts = state.showLab && view.lab
    ? view.lab.levels.map((e) => [e.level_pct, e.relative_pct.peak])
    : null;

  const container = document.getElementById("dose-svg");
  const { w, h } = chartSize(container, 250, 320);
  const m = { l: 52, r: 20, t: 34, b: 44 };
  const all = series.flatMap((s) => s.pts.map((p) => p[1] ?? 0)).concat(labPts ? labPts.map((p) => p[1]) : []);
  const yMax = niceMax(Math.max(100, ...all) * 1.05);
  const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true" });
  const { x, y } = axes(svg, {
    w, h, m, xMax: 100, yMax,
    xTicks: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], yTicks: ticks(yMax, 4),
    xFmt: (t) => `${t}%`, yFmt: (t) => `${t}%`,
    xTitle: `Amount of ${shortName(factor)} (percent of normal)`, yTitle: "Peak thrombin (percent of healthy)",
  });
  el("line", { class: "marker", x1: x(level), x2: x(level), y1: m.t, y2: h - m.b }, svg);
  el("text", { class: "marker-label", x: Math.min(x(level) + 6, w - m.r - 60), y: m.t + 12, text: `you: ${level}%` }, svg);

  for (const s of series) {
    const pts = s.pts.filter((p) => p[1] != null);
    el("path", { d: pathFrom(pts, x, y), fill: "none", stroke: "var(--card)", "stroke-width": s.width + 3 }, svg);
    el("path", { d: pathFrom(pts, x, y), fill: "none", stroke: s.color, "stroke-width": s.width, "stroke-dasharray": s.dash ?? null, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  }
  const cur = view.corr.get(level).relative_pct.peak ?? 0;
  el("circle", { cx: x(level), cy: y(cur), r: 6, fill: COLORS.corrected, stroke: "var(--card)", "stroke-width": 2 }, svg);
  if (labPts) for (const [l, v] of labPts) el("circle", { cx: x(l), cy: y(v), r: 5, fill: COLORS.lab, stroke: "var(--card)", "stroke-width": 2 }, svg);

  container.replaceChildren(svg);
  container.tabIndex = 0;
  container.setAttribute("role", "group");
  container.setAttribute("aria-label", "Peak thrombin across all levels chart. Use the left and right arrow keys to read values. The same numbers are in the table below.");

  legend(document.getElementById("dose-legend"), [
    ...series.slice().reverse().map((s) => ({ label: s.name, color: s.color, dash: s.dash, width: s.width })),
    ...(labPts ? [{ label: "Lab measurement", color: COLORS.lab, kind: "dots" }] : []),
  ]);

  const labMap = new Map(labPts ?? []);
  attachCrosshair({
    svg, tip: document.getElementById("dose-tip"), container, w, h, m, x, samples: levels,
    render: (tip, i) => {
      const l = levels[i];
      const rows = series.slice().reverse().map((s) => ({ value: pct(s.pts[i][1], 1), name: s.name, color: s.color, dash: s.dash }));
      if (labMap.has(l)) rows.push({ value: pct(labMap.get(l), 1), name: "Lab", color: COLORS.lab, dots: true });
      tipRows(tip, `${shortName(factor)} at ${l}% of normal`, rows);
    },
  });

  const head = [`${shortName(factor)} level`, ...series.slice().reverse().map((s) => `${s.name}, peak (% of healthy)`)];
  if (labPts) head.push("Lab, peak (% of healthy)");
  const body = levels.map((l, i) => {
    const row = [`${l}%`, ...series.slice().reverse().map((s) => pct(s.pts[i][1], 1))];
    if (labPts) row.push(labMap.has(l) ? pct(labMap.get(l), 1) : "");
    return row;
  });
  renderTable(document.getElementById("dose-table"), head, body, "Peak thrombin at every level");
  return { series, labPts };
}

function renderTable(container, head, body, caption) {
  const wrap = el("div", { class: "table-wrap" });
  const t = el("table", {}, wrap);
  el("caption", { class: "sr-only", text: caption }, t);
  const tr = el("tr", {}, el("thead", {}, t));
  for (const hd of head) el("th", { scope: "col", text: hd }, tr);
  const tb = el("tbody", {}, t);
  for (const r of body) {
    const row = el("tr", {}, tb);
    r.forEach((c, i) => el(i === 0 ? "th" : "td", { text: c, scope: i === 0 ? "row" : null }, row));
  }
  container.replaceChildren(wrap);
}

// ---------------------------------------------------------------- verdicts and measures

function curveVerdict(view) {
  const { factor, level } = state;
  const now = view.corr.get(level);
  const F = shortName(factor);
  const parts = [];
  if (level === 100) {
    parts.push(`This is healthy plasma. In this test-tube experiment, the model's thrombin peaks at ${nM(now.measures.peak)} nM about ${duration(now.measures.time_to_peak)} after clotting starts.`);
  } else if ((now.relative_pct.peak ?? 0) < 1) {
    parts.push(`In this test-tube experiment, plasma with ${level}% of the normal ${F} makes almost no thrombin within the hour, according to the model.`);
  } else {
    const relPeak = now.relative_pct.peak;
    parts.push(`In this test-tube experiment, plasma with ${level}% of the normal ${F} makes ${amountPhrase(relPeak)} (${pct(relPeak)} of the healthy peak)${timePhrase(now.later_than_normal_s.time_to_peak, relPeak)}, according to the model.`);
  }
  const labE = view.labByLevel?.get(level);
  if (labE && level !== 100) {
    const w = when(labE.later_than_normal_s.time_to_peak);
    parts.push(`In the lab, plasma with ${level}% ${F} reached ${pct(labE.relative_pct.peak)} of the healthy peak${w ? ` and peaked ${w}` : ""}.`);
  }
  if (state.showOriginal && level !== 100) {
    parts.push(`The original model gives ${pct(view.orig.get(level).relative_pct.peak)}.`);
  }
  return parts.join(" ");
}

function lowestAbove(pairs, threshold) {
  // Lowest level whose value is at or above the threshold, with every higher level also above it.
  const sorted = pairs.slice().sort((a, b) => b[0] - a[0]);
  let last = null;
  for (const [l, v] of sorted) {
    if (v == null || v < threshold) break;
    last = l;
  }
  return last;
}

function doseVerdict(view, { series, labPts }) {
  const F = shortName(state.factor);
  const corr = series.find((s) => s.main).pts;
  const c = lowestAbove(corr, FAST_ENOUGH);
  const parts = [];
  if (c == null) parts.push(`In the corrected model, any drop in ${F} lowers peak thrombin below ${FAST_ENOUGH}% of healthy.`);
  else if (c === 0) parts.push(`In the corrected model, peak thrombin stays above ${FAST_ENOUGH}% of healthy at every level of ${F}.`);
  else parts.push(`In the corrected model, ${F} can fall to ${c}% before peak thrombin drops below ${FAST_ENOUGH}% of healthy.`);
  const o = series.find((s) => !s.main);
  if (o) {
    const ol = lowestAbove(o.pts, FAST_ENOUGH);
    parts.push(ol == null ? "In the original model, any drop does." : `In the original model, it can only fall to ${ol}%.`);
  }
  if (labPts) {
    const ll = lowestAbove(labPts, FAST_ENOUGH);
    if (ll === 100) parts.push(`In the lab, every plasma with less ${F} fell below ${FAST_ENOUGH}% of the healthy peak.`);
    else if (ll === 0) parts.push(`In the lab, even the plasma labeled 0% stayed above ${FAST_ENOUGH}%.`);
    else if (ll != null) parts.push(`The lab plasmas stayed above ${FAST_ENOUGH}% down to ${ll}%.`);
  }
  return parts.join(" ");
}

function renderMeasures(view) {
  const { level, factor } = state;
  const now = view.corr.get(level);
  const labE = view.labByLevel?.get(level);
  const F = shortName(factor);
  const cards = [
    { key: "peak", value: nM(now.measures.peak), unit: "nM", rel: now.relative_pct.peak, labRel: labE?.relative_pct.peak },
    { key: "ttp", value: duration(now.measures.time_to_peak), unit: "", later: now.later_than_normal_s.time_to_peak, labLater: labE?.later_than_normal_s.time_to_peak },
    { key: "etp", value: `${Math.round(now.measures.etp / 60).toLocaleString("en-US")}`, unit: "nM × min", rel: now.relative_pct.etp, labRel: labE?.relative_pct.etp },
    { key: "lag", value: duration(now.measures.lag_time), unit: "", later: now.later_than_normal_s.lag_time, labLater: labE?.later_than_normal_s.lag_time },
  ];
  const wrap = document.getElementById("measures");
  wrap.replaceChildren();
  for (const c of cards) {
    const d = el("div", { class: "measure" }, wrap);
    const name = el("span", { class: "m-name" }, d);
    name.appendChild(termButton(c.key));
    const v = el("div", { class: "m-value", text: c.value }, d);
    if (c.unit === "nM") el("span", { class: "m-unit" }, v).appendChild(termButton("nM", "nM"));
    else if (c.unit) el("span", { class: "m-unit", text: c.unit }, v);
    // Times read as seconds later than healthy; amounts as percent of healthy.
    const vsHealthy = (rel, later) => ("later" in c ? laterThanHealthy(later) : `${pct(rel)} of healthy`);
    el("div", { class: "m-rel", text: level === 100 ? "Healthy baseline" : vsHealthy(c.rel, c.later) }, d);
    if (labE && level !== 100) el("div", { class: "m-lab", text: `Lab, ${F} ${level}%: ${vsHealthy(c.labRel, c.labLater)}` }, d);
  }
}

// ---------------------------------------------------------------- update loop

let pending = 0;
async function update() {
  syncControls();
  const ticket = ++pending;
  const view = await loadView();
  if (ticket !== pending) return;

  const curveV = curveVerdict(view);
  document.getElementById("curve-verdict").replaceChildren(richText(curveV));
  document.getElementById("caveats").replaceChildren(...caveats(view).map((t) => {
    const li = el("li");
    li.append(richText(t));
    return li;
  }));
  drawCurve(view);
  renderMeasures(view);
  const dose = drawDose(view);
  const doseV = doseVerdict(view, dose);
  document.getElementById("dose-verdict").replaceChildren(richText(doseV));
  document.getElementById("curve-caption").textContent = curveV;
  document.getElementById("dose-caption").textContent = doseV;
}

async function main() {
  buildStatic();
  setupGlossary();
  try {
    manifest = await getJSON("manifest.json");
  } catch (err) {
    document.getElementById("curve-verdict").textContent =
      "The precomputed results could not be loaded. Serve the repository root over HTTP and open /web/.";
    throw err;
  }
  if (!readHash()) applyPreset(DEFAULT_PRESET);
  else update();
  window.addEventListener("hashchange", () => { if (readHash()) update(); });
  let raf = 0;
  let lastWidth = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (width === lastWidth) return;
    lastWidth = width;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => update());
  }).observe(document.querySelector("main"));
}

main();
