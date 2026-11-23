// Cascade web app. Reads the precomputed cache in data/results/ and draws it.
// The page does no modeling: every number shown comes from the cache.
// Only presentation happens here (units, rounding, axis scaling, animation).

import {
  ABOUT, CASCADE_FALLBACK, CASCADE_HELP, CAVEAT_LABELS, DEFAULT_PRESET, FACTOR_NAMES, FACTOR_NODE,
  GLOSSARY, LIMITS, NODE_NAMES, NOTICE, PRESETS, ROUTES, ROUTE_SWITCH_NOTE, SOURCE, TERM_NAMES,
} from "./copy.js";

const DATA = new URL("../data/results/", import.meta.url);
const SVG_NS = "http://www.w3.org/2000/svg";
const X_RANGE_MIN = { contact: 20, injury: 60 };
const FAST_ENOUGH = 90; // dose verdict: "peak stays above 90% of healthy"
const SAME_TIME_S = 5;  // timing differences below this read as "about the same time"
const TABS = ["experiment", "cascade", "dose", "learn"];
const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  factor: "XI", level: 5, route: "contact", showOriginal: false, showLab: true,
  tab: "experiment", cascadeModel: "corrected", switchNote: null,
};
let manifest = null;
const cache = new Map();

// ================================================================ data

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
const labInfo = (route, factor) => manifest.lab_validated?.[route]?.[factor] ?? null;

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

async function loadActivity(corrected) {
  const file = await getJSON(`${modelKey(state.route, corrected)}/${state.factor}.activity.json`);
  return { file, byLevel: byLevel(file) };
}

// ================================================================ formatting and text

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
const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}`;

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
  const isSvg = ["svg", "g", "path", "line", "circle", "rect", "text", "defs", "linearGradient", "stop"].includes(tag);
  const node = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "text") node.textContent = v;
    else node.setAttribute(k, v === true ? "" : v);
  }
  if (parent) parent.appendChild(node);
  return node;
}
const $ = (id) => document.getElementById(id);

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

// ================================================================ glossary popover

function setupGlossary() {
  const pop = $("term-pop");
  let current = null;
  function show(btn) {
    const key = btn.dataset.term;
    if (!GLOSSARY[key]) return;
    pop.replaceChildren(el("strong", { text: TERM_NAMES[key] }), document.createTextNode(GLOSSARY[key]));
    pop.hidden = false;
    btn.setAttribute("aria-describedby", "term-pop");
    const r = btn.getBoundingClientRect();
    const w = Math.min(320, innerWidth - 24);
    pop.style.maxWidth = `${w}px`;
    pop.style.left = `${scrollX + Math.max(12, Math.min(r.left, innerWidth - w - 12))}px`;
    const below = r.bottom + 8;
    const h = pop.offsetHeight;
    pop.style.top = `${scrollY + (below + h > innerHeight - 8 ? r.top - h - 8 : below)}px`;
    current = btn;
  }
  function hide() {
    if (current) current.removeAttribute("aria-describedby");
    pop.hidden = true;
    current = null;
  }
  document.addEventListener("mouseover", (e) => { const b = e.target.closest?.(".term"); if (b) show(b); });
  document.addEventListener("mouseout", (e) => {
    if (e.target.closest?.(".term") && !e.relatedTarget?.closest?.(".term")) hide();
  });
  document.addEventListener("focusin", (e) => { const b = e.target.closest?.(".term"); if (b) show(b); else hide(); });
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".term");
    if (b) { e.preventDefault(); current === b && !pop.hidden ? hide() : show(b); } else hide();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); });
}

// ================================================================ static content, tabs and theme

function buildStatic() {
  $("notice-text").textContent = NOTICE;
  const row = $("preset-row");
  for (const p of PRESETS) {
    const b = el("button", { type: "button", class: "preset", "data-preset": p.id, "aria-pressed": "false", title: p.blurb }, row);
    el("span", { class: "p-label", text: p.label }, b);
    el("span", { class: "p-level", text: `${shortName(p.factor)} ${p.level}%` }, b);
    b.addEventListener("click", () => applyPreset(p.id));
  }
  for (const [id, r] of Object.entries(ROUTES)) {
    const lab = el("label", {}, $("route-group"));
    const input = el("input", { type: "radio", name: "route", value: id }, lab);
    el("span", { text: r.label }, lab);
    input.addEventListener("change", () => {
      state.route = id;
      state.switchNote = null;
      if (!manifest.factors[id].includes(state.factor)) {
        const from = state.factor;
        state.factor = manifest.factors[id][0];
        state.switchNote = ROUTE_SWITCH_NOTE(shortName(from), r.label, shortName(state.factor));
      }
      update();
    });
  }
  for (const [id, label] of [["corrected", "Corrected"], ["original", "Original"]]) {
    const lab = el("label", {}, $("cascade-model"));
    const input = el("input", { type: "radio", name: "cascade-model", value: id }, lab);
    el("span", { text: label }, lab);
    input.addEventListener("change", () => { state.cascadeModel = id; renderCascade(true); });
  }
  $("factor").addEventListener("change", (e) => { state.factor = e.target.value; state.switchNote = null; update(); });
  $("show-original").addEventListener("change", (e) => { state.showOriginal = e.target.checked; update(); });
  $("show-lab").addEventListener("change", (e) => { state.showLab = e.target.checked; update(); });

  $("about").replaceChildren(...ABOUT.map((t) => el("p", { text: t })));
  $("limits").replaceChildren(...LIMITS.map((t) => el("li", { text: t })));
  for (const [k, def] of Object.entries(GLOSSARY)) {
    el("dt", { text: TERM_NAMES[k] }, $("glossary"));
    el("dd", { text: def }, $("glossary"));
  }
  $("source").textContent = `Source study: ${SOURCE}`;
  $("cascade-help").textContent = CASCADE_HELP;

  for (const btn of document.querySelectorAll(".view-toggle")) {
    btn.addEventListener("click", () => {
      const on = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = on ? "Chart" : "Table";
      const which = btn.dataset.tableFor;
      $(`${which}-table`).hidden = !on;
      $(`${which}-chart`).hidden = on;
      if (!on) renderActive();
    });
  }
}

function setupTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  for (const t of tabs) {
    t.addEventListener("click", () => selectTab(t.dataset.tab, true));
    t.addEventListener("keydown", (e) => {
      const i = TABS.indexOf(t.dataset.tab);
      let j = null;
      if (e.key === "ArrowRight") j = (i + 1) % TABS.length;
      if (e.key === "ArrowLeft") j = (i - 1 + TABS.length) % TABS.length;
      if (e.key === "Home") j = 0;
      if (e.key === "End") j = TABS.length - 1;
      if (j != null) { e.preventDefault(); selectTab(TABS[j]); $(`tab-${TABS[j]}`).focus(); }
    });
  }
}

const MOBILE = matchMedia("(max-width: 820px)");
function selectTab(tab, fromUser = false) {
  state.tab = tab;
  if (fromUser && MOBILE.matches) requestAnimationFrame(() => $("stage").scrollIntoView({ behavior: REDUCED_MOTION ? "auto" : "smooth" }));
  for (const t of TABS) {
    const on = t === tab;
    $(`tab-${t}`).setAttribute("aria-selected", String(on));
    $(`tab-${t}`).tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
  writeHash();
  renderActive();
}

function setupTheme() {
  const btn = $("theme-toggle");
  let saved = null;
  try { saved = localStorage.getItem("cascade-theme"); } catch { /* storage blocked */ }
  if (saved) document.documentElement.dataset.theme = saved;
  btn.addEventListener("click", () => {
    const dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("cascade-theme", next); } catch { /* storage blocked */ }
    renderActive();
  });
}

// ================================================================ presets, controls, the test tube

function applyPreset(id) {
  const p = PRESETS.find((x) => x.id === id);
  Object.assign(state, { factor: p.factor, level: p.level, route: p.route, switchNote: null });
  update();
}
const activePreset = () =>
  PRESETS.find((p) => p.factor === state.factor && p.level === state.level && p.route === state.route) ?? null;

function setLevelIndex(i) {
  const levels = manifest.levels_pct;
  const next = levels[Math.max(0, Math.min(levels.length - 1, i))];
  if (next !== state.level) { state.level = next; update(); }
}

const TUBE = { top: 26, bottom: 214 }; // liquid range in tube SVG units
function setupTube() {
  const tube = $("tube");
  const ticks = $("tube-ticks");
  for (const v of [0, 20, 50, 100]) {
    const y = TUBE.bottom - (v / 100) * (TUBE.bottom - TUBE.top);
    el("line", { x1: 62, x2: 68, y1: y, y2: y }, ticks);
    el("text", { x: 71, y: y + 3, text: `${v}` }, ticks);
  }
  if (!REDUCED_MOTION) {
    for (let i = 0; i < 6; i++) {
      el("circle", { cx: 26 + ((i * 7) % 28), cy: 205, r: 1.2 + (i % 3) * 0.6, style: `animation-delay:${(i * 0.53).toFixed(2)}s` }, $("tube-bubbles"));
    }
  }
  const idx = () => manifest.levels_pct.indexOf(state.level);
  function fromPointer(e) {
    const r = tube.querySelector("svg").getBoundingClientRect();
    const y = ((e.clientY - r.top) / r.height) * 240;
    const pctv = Math.max(0, Math.min(100, ((TUBE.bottom - y) / (TUBE.bottom - TUBE.top)) * 100));
    // nearest grid level to the dragged amount
    const levels = manifest.levels_pct;
    let best = 0;
    for (let i = 0; i < levels.length; i++) if (Math.abs(levels[i] - pctv) < Math.abs(levels[best] - pctv)) best = i;
    setLevelIndex(best);
  }
  tube.addEventListener("pointerdown", (e) => { tube.setPointerCapture(e.pointerId); fromPointer(e); });
  tube.addEventListener("pointermove", (e) => { if (tube.hasPointerCapture(e.pointerId)) fromPointer(e); });
  tube.addEventListener("keydown", (e) => {
    const map = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 };
    if (e.key in map) { e.preventDefault(); setLevelIndex(idx() + map[e.key]); }
    if (e.key === "Home") { e.preventDefault(); setLevelIndex(0); }
    if (e.key === "End") { e.preventDefault(); setLevelIndex(manifest.levels_pct.length - 1); }
  });
  $("level-down").addEventListener("click", () => setLevelIndex(idx() - 1));
  $("level-up").addEventListener("click", () => setLevelIndex(idx() + 1));
}

function renderTube() {
  const y = TUBE.bottom - (state.level / 100) * (TUBE.bottom - TUBE.top);
  $("tube-liquid").setAttribute("y", y);
  $("tube-liquid").setAttribute("height", 240 - y);
  $("tube-meniscus").setAttribute("cy", y);
  $("tube-bubbles").style.display = state.level > 3 ? "" : "none";
  const tube = $("tube");
  tube.setAttribute("aria-valuenow", state.level);
  tube.setAttribute("aria-valuetext", `${shortName(state.factor)} at ${state.level} percent of normal`);
  $("level-value").textContent = state.level;
  $("level-factor-name").textContent = shortName(state.factor);
}

function syncControls() {
  const sel = $("factor");
  sel.replaceChildren(...manifest.factors[state.route].map((f) =>
    el("option", { value: f, text: `${fname(f)}${labInfo(state.route, f) ? "" : " (unchecked)"}` })));
  sel.value = state.factor;

  const fkey = { XI: "fxi", XII: "fxii", VIII: "fviii" }[state.factor];
  $("factor-hint").replaceChildren(
    ...(fkey ? [termButton(fkey, `What is ${shortName(state.factor)}?`), " "] : []),
    labInfo(state.route, state.factor)
      ? "Checked against lab measurements in the 2023 study."
      : "Not checked against lab data. The result comes from the same equations as the checked factors.");

  renderTube();
  for (const input of document.querySelectorAll('input[name="route"]')) input.checked = input.value === state.route;
  const other = state.route === "contact" ? "injury" : "contact";
  $("route-hint").replaceChildren(richText(ROUTES[state.route].help +
    (manifest.factors[other].includes(state.factor) ? "" : ` ${shortName(state.factor)} is only in the ${ROUTES[state.route].short} route model.`)));
  $("route-switch-note").hidden = !state.switchNote;
  $("route-switch-note").replaceChildren(state.switchNote ? richText(state.switchNote) : "");

  $("show-original").checked = state.showOriginal;
  $("show-lab").checked = state.showLab;
  for (const input of document.querySelectorAll('input[name="cascade-model"]')) input.checked = input.value === state.cascadeModel;

  const p = activePreset();
  for (const b of document.querySelectorAll(".preset")) b.setAttribute("aria-pressed", String(b.dataset.preset === p?.id));
  writeHash();
}

function writeHash() {
  if (!manifest) return;
  const params = new URLSearchParams({ factor: state.factor, level: state.level, route: state.route, tab: state.tab });
  if (state.showOriginal) params.set("original", "1");
  history.replaceState(null, "", `#${params}`);
}

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const route = p.get("route");
  const factor = p.get("factor");
  const level = Number(p.get("level"));
  if (TABS.includes(p.get("tab"))) state.tab = p.get("tab");
  if (route in ROUTES && manifest.factors[route].includes(factor) && manifest.levels_pct.includes(level)) {
    Object.assign(state, { route, factor, level, showOriginal: p.get("original") === "1" });
    return true;
  }
  return false;
}

// ================================================================ caveat chips

function caveats(view) {
  const out = [];
  const { route, factor, level } = state;
  for (const g of manifest.known_gaps) {
    if (g.route === route && g.factor === factor && (g.levels_pct.includes(level) || (g.below_pct != null && level < g.below_pct))) {
      out.push({ label: CAVEAT_LABELS.gap, text: `${g.text}. This is a known gap, reported in the 2023 study. ${manifest.zero_percent_note}` });
    }
  }
  if (!labInfo(route, factor)) {
    out.push({ label: CAVEAT_LABELS.unchecked, text: `${shortName(factor)} has not been checked against lab data. The result comes from the same equations as FXI, FXII and FVIII, which were checked.` });
  }
  const p = activePreset();
  if (p?.simplification) out.push({ label: CAVEAT_LABELS.simplified, text: p.blurb });
  if (state.showLab && view.labByLevel?.has(level)) {
    out.push({ label: CAVEAT_LABELS.labcurves, text: "Lab curves are shown as measured. They stay above zero after the peak, so compare shape and timing more than height." });
  }
  return out;
}

function renderChips(list) {
  const box = $("caveats");
  box.replaceChildren();
  let open = null;
  list.forEach((c, i) => {
    const id = `chip-text-${i}`;
    const b = el("button", { type: "button", class: "chip", "aria-expanded": "false", "aria-controls": id, text: c.label }, box);
    const p = el("p", { class: "chip-text", id, hidden: true });
    p.append(richText(c.text));
    b.addEventListener("click", () => {
      const was = b.getAttribute("aria-expanded") === "true";
      if (open) { open.b.setAttribute("aria-expanded", "false"); open.p.hidden = true; open = null; }
      if (!was) { b.setAttribute("aria-expanded", "true"); p.hidden = false; open = { b, p }; }
      requestAnimationFrame(renderActive);
    });
    box.append(p);
  });
}

// ================================================================ chart helpers

function chartBox(container, m) {
  const r = container.getBoundingClientRect();
  return { w: Math.max(280, Math.round(r.width)), h: Math.max(200, Math.round(r.height)), m };
}
function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const k of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (k * p >= v) return k * p;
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
      el("circle", { cx: 7, cy: 6, r: 3.5, fill: it.color }, s);
      el("circle", { cx: 19, cy: 6, r: 3.5, fill: it.color }, s);
    } else {
      el("line", { x1: 1, y1: 6, x2: 25, y2: 6, stroke: it.color, "stroke-width": it.width ?? 2.5, "stroke-dasharray": it.dash ?? null, "stroke-linecap": "round" }, s);
    }
    k.append(it.label);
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
  for (const t of xTicks) el("text", { x: x(t), y: h - m.b + 17, "text-anchor": "middle", text: xFmt(t) }, ax);
  el("line", { class: "baseline", x1: m.l, x2: w - m.r, y1: y(0), y2: y(0) }, svg);
  el("text", { class: "axis-title", x: m.l + (w - m.l - m.r) / 2, y: h - 3, "text-anchor": "middle", text: xTitle }, svg);
  el("text", { class: "axis-title", x: m.l, y: m.t - 10, "text-anchor": "start", text: yTitle }, svg);
  return { x, y };
}

const pathD = (pts, x, y) => pts.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)},${y(b).toFixed(1)}`).join("");

// Smoothly morph each series from its previous values to its new ones.
const lastDrawn = new Map();
function animateSeries(chartId, series, x, y, onFrame) {
  const prev = lastDrawn.get(chartId) ?? new Map();
  const next = new Map(series.map((s) => [s.key, s.pts]));
  lastDrawn.set(chartId, next);
  const t0 = performance.now();
  const dur = REDUCED_MOTION ? 0 : 520;
  function frame(now) {
    const k = dur ? Math.max(0, Math.min(1, (now - t0) / dur)) : 1;
    const e = 1 - (1 - k) ** 3;
    for (const s of series) {
      const from = prev.get(s.key);
      const pts = from && from.length === s.pts.length
        ? s.pts.map(([a, b], i) => [a, from[i][1] + (b - from[i][1]) * e])
        : s.pts;
      onFrame(s, pts);
    }
    if (k < 1) requestAnimationFrame(frame);
  }
  frame(t0); // draw the first frame now, so the chart never waits on the animation clock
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
    const tw = tip.offsetWidth;
    tip.style.left = `${sx + tw + 16 > w ? sx - tw - 12 : sx + 12}px`;
    tip.style.top = `${m.t}px`;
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

function renderTable(container, head, body, caption) {
  const t = el("table");
  el("caption", { class: "sr-only", text: caption }, t);
  const tr = el("tr", {}, el("thead", {}, t));
  for (const hd of head) el("th", { scope: "col", text: hd }, tr);
  const tb = el("tbody", {}, t);
  for (const r of body) {
    const row = el("tr", {}, tb);
    r.forEach((c, i) => el(i === 0 ? "th" : "td", { text: c, scope: i === 0 ? "row" : null }, row));
  }
  container.replaceChildren(t);
}

const COLORS = {
  corrected: "var(--series-corrected)", original: "var(--series-original)",
  lab: "var(--series-lab)", ref: "var(--series-ref)",
};
const nearestLab = (labPts, t) => labPts.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a));

// ================================================================ Experiment: thrombin over time

function drawCurve(view) {
  const { route, factor, level } = state;
  const step = manifest.curve.step_s;
  const now = view.corr.get(level);
  const xMaxMin = X_RANGE_MIN[route];
  const n = Math.floor((xMaxMin * 60) / step) + 1;
  const toPts = (arr) => arr.slice(0, n).map((v, i) => [(i * step) / 60, v]);
  const F = shortName(factor);

  const series = [];
  if (level !== 100) series.push({ key: "ref", name: "Healthy plasma (model)", color: COLORS.ref, dash: "5 4", width: 2, pts: toPts(view.corr.get(100).thrombin_nM) });
  if (state.showOriginal) series.push({ key: "orig", name: `Original model, ${F} ${level}%`, color: COLORS.original, dash: "7 4", width: 2.5, pts: toPts(view.orig.get(level).thrombin_nM) });
  series.push({ key: "main", name: `Corrected model, ${F} ${level}%`, color: COLORS.corrected, width: 3, pts: toPts(now.thrombin_nM), main: true });
  const labE = state.showLab ? view.labByLevel?.get(level) : null;
  const labPts = labE ? view.lab.time_s.map((t, i) => [t / 60, labE.thrombin_nM[i]]).filter(([t]) => t <= xMaxMin) : null;

  // Fixed y scale per factor and route, so curves move instead of axes.
  const peakAll = Math.max(...[...view.corr.values()].map((e) => e.measures.peak),
    ...(state.showOriginal ? [...view.orig.values()].map((e) => e.measures.peak) : [0]),
    ...(labPts ? labPts.map((p) => p[1]) : [0]));
  const container = $("curve-svg");
  const { w, h, m } = chartBox(container, { l: 50, r: 16, t: 28, b: 40 });
  const yMax = niceMax(Math.max(10, peakAll) * 1.06);
  const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true" });
  const defs = el("defs", {}, svg);
  const grad = el("linearGradient", { id: "area-main", x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
  el("stop", { offset: "0", "stop-color": "var(--series-corrected)", "stop-opacity": "0.38" }, grad);
  el("stop", { offset: "1", "stop-color": "var(--series-corrected)", "stop-opacity": "0" }, grad);
  const xStep = route === "contact" ? 2 : 10;
  const { x, y } = axes(svg, {
    w, h, m, xMax: xMaxMin, yMax,
    xTicks: Array.from({ length: xMaxMin / xStep + 1 }, (_, i) => i * xStep),
    yTicks: ticks(yMax), xFmt: (t) => `${t}`, yFmt: (t) => `${t}`,
    xTitle: "minutes after clotting starts", yTitle: "Thrombin (nM)",
  });

  const area = el("path", { fill: "url(#area-main)" }, svg);
  const paths = new Map();
  for (const s of series) {
    const halo = el("path", { fill: "none", stroke: "var(--bg-2)", "stroke-width": s.width + 3, "stroke-linejoin": "round" }, svg);
    const line = el("path", { fill: "none", stroke: s.color, "stroke-width": s.width, "stroke-dasharray": s.dash ?? null, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    paths.set(s.key, [halo, line]);
  }
  const dotR = xMaxMin > 30 ? 2.4 : 3.6; // 20 s lab spacing gets dense on the 60 minute axis
  if (labPts) for (const [t, v] of labPts) el("circle", { cx: x(t), cy: y(Math.max(0, v)), r: dotR, fill: COLORS.lab, stroke: "var(--bg-2)", "stroke-width": 1 }, svg);
  const label = el("text", { class: "direct", text: `${F} ${level}%` }, svg);

  animateSeries("curve", series, x, y, (s, pts) => {
    const d = pathD(pts, x, y);
    for (const p of paths.get(s.key)) p.setAttribute("d", d);
    if (s.main) {
      area.setAttribute("d", `${d}L${x(pts[pts.length - 1][0])},${y(0)}L${x(0)},${y(0)}Z`);
      const pk = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
      label.setAttribute("x", Math.min(x(pk[0]) + 10, w - m.r - 70));
      label.setAttribute("y", Math.max(m.t + 12, y(pk[1]) - 8));
      label.setAttribute("visibility", pk[1] > yMax * 0.04 ? "visible" : "hidden");
    }
  });

  container.replaceChildren(svg);
  container.tabIndex = 0;
  container.setAttribute("role", "group");
  container.setAttribute("aria-label", "Thrombin over time. Use the left and right arrow keys to read values, or switch to the table.");

  legend($("curve-legend"), [
    ...series.slice().reverse().map((s) => ({ label: s.name, color: s.color, dash: s.dash, width: s.width })),
    ...(labPts ? [{ label: `Lab, ${F} ${level}%`, color: COLORS.lab, kind: "dots" }] : []),
  ]);

  const main = series.find((s) => s.main);
  const samples = main.pts.map((p) => p[0]);
  attachCrosshair({
    svg, tip: $("curve-tip"), container, w, h, m, x, samples,
    render: (tip, i) => {
      const rows = series.slice().reverse().map((s) => ({ value: `${nM(s.pts[i][1])} nM`, name: s.name.split(",")[0], color: s.color, dash: s.dash }));
      if (labPts) {
        const near = nearestLab(labPts, samples[i]);
        if (Math.abs(near[0] - samples[i]) < 0.25) rows.push({ value: `${nM(near[1])} nM`, name: "Lab", color: COLORS.lab, dots: true });
      }
      tipRows(tip, `${duration(samples[i] * 60)} after start`, rows);
    },
  });

  const head = ["Minute", ...series.slice().reverse().map((s) => `${s.name} (nM)`), ...(labPts ? ["Lab (nM)"] : [])];
  const body = [];
  for (let i = 0; i < n; i += 60 / step) {
    const row = [String(Math.round(samples[i])), ...series.slice().reverse().map((s) => nM(s.pts[i][1]))];
    if (labPts) { const nr = nearestLab(labPts, samples[i]); row.push(Math.abs(nr[0] - samples[i]) < 0.25 ? nM(nr[1]) : ""); }
    body.push(row);
  }
  renderTable($("curve-table"), head, body, "Thrombin over time, each minute");
}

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
    const rp = now.relative_pct.peak;
    parts.push(`In this test-tube experiment, plasma with ${level}% of the normal ${F} makes ${amountPhrase(rp)} (${pct(rp)} of the healthy peak)${timePhrase(now.later_than_normal_s.time_to_peak, rp)}, according to the model.`);
  }
  const labE = view.labByLevel?.get(level);
  if (labE && level !== 100) {
    const w = when(labE.later_than_normal_s.time_to_peak);
    parts.push(`In the lab, plasma with ${level}% ${F} reached ${pct(labE.relative_pct.peak)} of the healthy peak${w ? ` and peaked ${w}` : ""}.`);
  }
  if (state.showOriginal && level !== 100) parts.push(`The original model gives ${pct(view.orig.get(level).relative_pct.peak)}.`);
  return parts.join(" ");
}

// Numbers count to their new values.
const lastValues = new Map();
function countTo(node, key, value, fmt) {
  const from = lastValues.get(key);
  lastValues.set(key, value);
  if (from == null || value == null || REDUCED_MOTION) { node.textContent = fmt(value); return; }
  const t0 = performance.now();
  (function frame(now) {
    const k = Math.max(0, Math.min(1, (now - t0) / 500));
    const e = 1 - (1 - k) ** 3;
    node.textContent = fmt(from + (value - from) * e);
    if (k < 1) requestAnimationFrame(frame);
  })(t0);
}

function renderMeasures(view) {
  const { level, factor } = state;
  const now = view.corr.get(level);
  const labE = view.labByLevel?.get(level);
  const F = shortName(factor);
  const cards = [
    { key: "peak", value: now.measures.peak, fmt: nM, unit: "nM", rel: now.relative_pct.peak, labRel: labE?.relative_pct.peak },
    { key: "ttp", value: now.measures.time_to_peak, fmt: duration, later: now.later_than_normal_s.time_to_peak, labLater: labE?.later_than_normal_s.time_to_peak, rel: now.relative_pct.time_to_peak },
    { key: "etp", value: now.measures.etp / 60, fmt: (v) => Math.round(v).toLocaleString("en-US"), unit: "nM × min", rel: now.relative_pct.etp, labRel: labE?.relative_pct.etp },
    { key: "lag", value: now.measures.lag_time, fmt: duration, later: now.later_than_normal_s.lag_time, labLater: labE?.later_than_normal_s.lag_time, rel: now.relative_pct.lag_time },
  ];
  const wrap = $("measures");
  wrap.replaceChildren();
  for (const c of cards) {
    const d = el("div", { class: "measure" }, wrap);
    // bottom bar: share of healthy (amounts) or healthy share of time (timings)
    const fill = "later" in c ? (c.rel ? Math.min(1, 100 / c.rel) : 0) : Math.min(1, (c.rel ?? 0) / 100);
    requestAnimationFrame(() => d.style.setProperty("--fill", fill.toFixed(3)));
    el("span", { class: "m-name" }, d).appendChild(termButton(c.key));
    const v = el("div", { class: "m-value" }, d);
    const num = el("span", {}, v);
    countTo(num, c.key, c.value, c.fmt);
    if (c.unit === "nM") el("span", { class: "m-unit" }, v).appendChild(termButton("nM", "nM"));
    else if (c.unit) el("span", { class: "m-unit", text: c.unit }, v);
    const vs = (rel, later) => ("later" in c ? laterThanHealthy(later) : `${pct(rel)} of healthy`);
    el("div", { class: "m-rel", text: level === 100 ? "Healthy baseline" : vs(c.rel, c.later) }, d);
    if (labE && level !== 100) el("div", { class: "m-lab", text: `Lab ${F} ${level}%: ${vs(c.labRel, c.labLater)}` }, d);
  }
}

// ================================================================ Dose response

function lowestAbove(pairs, threshold) {
  const sorted = pairs.slice().sort((a, b) => b[0] - a[0]);
  let last = null;
  for (const [l, v] of sorted) { if (v == null || v < threshold) break; last = l; }
  return last;
}

function drawDose(view) {
  const { factor, level } = state;
  const levels = manifest.levels_pct;
  const F = shortName(factor);
  const series = [];
  if (state.showOriginal) series.push({ key: "orig", name: "Original model", color: COLORS.original, dash: "7 4", width: 2.5, pts: levels.map((l) => [l, view.orig.get(l).relative_pct.peak ?? 0]) });
  series.push({ key: "main", name: "Corrected model", color: COLORS.corrected, width: 3, pts: levels.map((l) => [l, view.corr.get(l).relative_pct.peak ?? 0]), main: true });
  const labPts = state.showLab && view.lab ? view.lab.levels.map((e) => [e.level_pct, e.relative_pct.peak]) : null;

  const container = $("dose-svg");
  const { w, h, m } = chartBox(container, { l: 50, r: 16, t: 28, b: 40 });
  const all = series.flatMap((s) => s.pts.map((p) => p[1])).concat(labPts ? labPts.map((p) => p[1]) : []);
  const yMax = niceMax(Math.max(100, ...all) * 1.05);
  const svg = el("svg", { viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true" });
  const { x, y } = axes(svg, {
    w, h, m, xMax: 100, yMax,
    xTicks: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], yTicks: ticks(yMax, 4),
    xFmt: (t) => `${t}%`, yFmt: (t) => `${t}%`,
    xTitle: `amount of ${F} (percent of normal)`, yTitle: "Peak thrombin (percent of healthy)",
  });
  el("line", { class: "marker", x1: x(level), x2: x(level), y1: m.t, y2: h - m.b }, svg);
  el("text", { class: "marker-label", x: Math.min(x(level) + 6, w - m.r - 60), y: m.t + 12, text: `you: ${level}%` }, svg);
  for (const s of series) {
    const d = pathD(s.pts, x, y);
    el("path", { d, fill: "none", stroke: "var(--bg-2)", "stroke-width": s.width + 3 }, svg);
    el("path", { d, fill: "none", stroke: s.color, "stroke-width": s.width, "stroke-dasharray": s.dash ?? null, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
  }
  const cur = view.corr.get(level).relative_pct.peak ?? 0;
  el("circle", { cx: x(level), cy: y(cur), r: 7, fill: COLORS.corrected, stroke: "var(--bg-2)", "stroke-width": 2.5 }, svg);
  if (labPts) for (const [l, v] of labPts) el("circle", { cx: x(l), cy: y(v), r: 5, fill: COLORS.lab, stroke: "var(--bg-2)", "stroke-width": 2 }, svg);

  container.replaceChildren(svg);
  container.tabIndex = 0;
  container.setAttribute("role", "group");
  container.setAttribute("aria-label", "Peak thrombin at every level. Use the left and right arrow keys to read values, or switch to the table.");
  legend($("dose-legend"), [
    ...series.slice().reverse().map((s) => ({ label: s.name, color: s.color, dash: s.dash, width: s.width })),
    ...(labPts ? [{ label: "Lab measurement", color: COLORS.lab, kind: "dots" }] : []),
  ]);
  const labMap = new Map(labPts ?? []);
  attachCrosshair({
    svg, tip: $("dose-tip"), container, w, h, m, x, samples: levels,
    render: (tip, i) => {
      const rows = series.slice().reverse().map((s) => ({ value: pct(s.pts[i][1], 1), name: s.name, color: s.color, dash: s.dash }));
      if (labMap.has(levels[i])) rows.push({ value: pct(labMap.get(levels[i]), 1), name: "Lab", color: COLORS.lab, dots: true });
      tipRows(tip, `${F} at ${levels[i]}% of normal`, rows);
    },
  });
  const head = [`${F} level`, ...series.slice().reverse().map((s) => `${s.name}, peak (% of healthy)`), ...(labPts ? ["Lab, peak (% of healthy)"] : [])];
  renderTable($("dose-table"), head, levels.map((l, i) => [
    `${l}%`, ...series.slice().reverse().map((s) => pct(s.pts[i][1], 1)), ...(labPts ? [labMap.has(l) ? pct(labMap.get(l), 1) : ""] : []),
  ]), "Peak thrombin at every level");
  return { series, labPts };
}

function doseVerdict({ series, labPts }) {
  const F = shortName(state.factor);
  const c = lowestAbove(series.find((s) => s.main).pts, FAST_ENOUGH);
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

// ================================================================ The 3D cascade

let cascade3d = null;      // module instance once loaded
let cascadeLoading = null;

function cascadeVerdict(entry) {
  const { factor, level } = state;
  const F = shortName(factor);
  const node = FACTOR_NODE[factor];
  const share = (v) => (v * 100 < 1 && v > 0 ? "under 1%" : `${Math.round(v * 100)}%`);
  const q = Math.round((entry.peak.IIa ?? 0) * 100);
  const modelName = state.cascadeModel === "original" ? "the original model" : "the model";
  if (level === 100) return `In healthy plasma each active factor switches on the next, and the signal grows at every step until thrombin peaks. Press play to watch it run in ${modelName}.`;
  if (node === "IIa") return `With ${level}% prothrombin there is less raw material for thrombin itself. In ${modelName}, thrombin reaches ${q}% of its healthy peak.`;
  if (!(node in entry.peak)) return `With ${level}% ${F}, thrombin reaches ${q}% of its healthy peak in ${modelName}.`;
  const p = Math.round(entry.peak[node] * 100);
  const head = p >= 95 ? `With ${level}% ${F}, active ${F} still peaks at ${p}% of its healthy level in ${modelName}.`
    : `With ${level}% ${F}, active ${F} peaks at only ${share(entry.peak[node])} of its healthy level in ${modelName}.`;
  let tail;
  if (q >= p + 20) tail = `Each step below multiplies the signal, so thrombin still reaches ${q}%.`;
  else if (q < p - 5) tail = `The shortfall grows further down the chain: thrombin reaches only ${q}%.`;
  else tail = `Thrombin follows closely, at ${q}%.`;
  return `${head} ${tail}`;
}

function renderNodeList(file, entry) {
  const list = $("node-list");
  list.replaceChildren();
  const def = FACTOR_NODE[state.factor];
  const color = state.cascadeModel === "original" ? COLORS.original : COLORS.corrected;
  for (const node of file.nodes) {
    const v = entry.peak[node] ?? 0;
    const li = el("li", { class: node === def ? "deficient" : null }, list);
    el("span", { class: "n-name", text: `${NODE_NAMES[node] ?? node}${node === def ? ` (${state.level}%)` : ""}` }, li);
    el("span", { class: "n-val", text: pct(v * 100) }, li);
    const bar = el("span", { class: "n-bar", "aria-hidden": "true" }, li);
    const i = el("i", { style: `--n-color:${color}` }, bar);
    requestAnimationFrame(() => i.style.setProperty("--v", Math.min(1, v).toFixed(3)));
  }
}

async function renderCascade(restart = false) {
  const corrected = state.cascadeModel !== "original";
  const { file, byLevel: bl } = await loadActivity(corrected);
  const entry = bl.get(state.level);
  $("cascade-verdict").replaceChildren(richText(cascadeVerdict(entry)));
  renderNodeList(file, entry);
  const payload = {
    route: state.route, nodes: file.nodes, stepS: file.step_s, activity: entry.activity, peak: entry.peak,
    deficientNode: FACTOR_NODE[state.factor], level: state.level, model: state.cascadeModel,
    color: getComputedStyle(document.documentElement).getPropertyValue(corrected ? "--series-corrected" : "--series-original").trim(),
    labels: NODE_NAMES,
  };
  if (!cascade3d && !cascadeLoading) {
    cascadeLoading = import("./cascade3d.js")
      .then((mod) => mod.createCascade($("cascade-canvas"), {
        play: $("play"), playIcon: $("play-icon"), scrub: $("scrub"), clock: $("clock"), spark: $("spark"),
        reducedMotion: REDUCED_MOTION, clockFmt: clock,
      }))
      .then((inst) => { cascade3d = inst; })
      .catch((err) => {
        console.warn("3D view unavailable:", err);
        const fb = $("cascade-fallback");
        fb.textContent = CASCADE_FALLBACK;
        fb.hidden = false;
      });
  }
  await cascadeLoading;
  if (cascade3d) cascade3d.update(payload, { restart });
}

// ================================================================ update loop

let pending = 0;
let currentView = null;
async function update() {
  syncControls();
  const ticket = ++pending;
  const view = await loadView();
  if (ticket !== pending) return;
  currentView = view;
  renderChips(caveats(view));
  renderActive(true);
}

function renderActive(dataChanged = false) {
  const view = currentView;
  if (!view) return;
  const curveV = curveVerdict(view);
  $("curve-verdict").replaceChildren(richText(curveV));
  $("curve-caption").textContent = curveV;
  if (state.tab === "experiment") {
    renderMeasures(view); // first, so the chart measures its final space
    drawCurve(view);      // also refreshes the table view
  } else if (state.tab === "dose") {
    const d = drawDose(view);
    const v = doseVerdict(d);
    $("dose-verdict").replaceChildren(richText(v));
    $("dose-caption").textContent = v;
  } else if (state.tab === "cascade") {
    renderCascade(dataChanged);
  }
  if (state.tab !== "cascade" && cascade3d) cascade3d.pause();
}

async function main() {
  buildStatic();
  setupGlossary();
  setupTabs();
  setupTheme();
  try {
    manifest = await getJSON("manifest.json");
  } catch (err) {
    $("curve-verdict").textContent = "The precomputed results could not be loaded. Serve the repository root over HTTP and open /web/.";
    throw err;
  }
  setupTube();
  const fromLink = readHash();
  selectTab(state.tab);
  if (!fromLink) applyPreset(DEFAULT_PRESET); else update();
  addEventListener("hashchange", () => { if (readHash()) { selectTab(state.tab); update(); } });

  let raf = 0;
  const sizes = new Map();
  const ro = new ResizeObserver((entries) => {
    let changed = false;
    for (const e of entries) {
      const key = `${Math.round(e.contentRect.width)}x${Math.round(e.contentRect.height)}`;
      if (sizes.get(e.target) !== key) { sizes.set(e.target, key); changed = true; }
    }
    if (!changed) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { lastDrawn.clear(); renderActive(); });
  });
  ro.observe($("curve-chart"));
  ro.observe($("dose-chart"));
}

main();
