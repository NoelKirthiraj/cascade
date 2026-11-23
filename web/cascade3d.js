// The 3D cascade view. Each node is the active form of one clotting factor;
// its glow follows the precomputed amount of that active factor over time
// (fraction of the same node's peak in healthy plasma). Particles flow along
// the activation links at a rate set by the upstream node's activity.
// The layout and links are a display diagram of the cascade, not chemistry.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const LAYOUT = {
  contact: {
    nodes: {
      XIIa: [0, 5.1, 0], XIa: [2.0, 2.9, 0.9], IXa: [-0.5, 0.8, -0.7], VIIIa: [-2.9, 1.7, 1.0],
      Xa: [1.3, -1.4, 0.6], Va: [3.4, -0.5, -0.9], IIa: [0, -3.9, 0],
    },
    links: [
      ["XIIa", "XIa", "main"], ["XIa", "IXa", "main"], ["IXa", "Xa", "main"], ["Xa", "IIa", "main"],
      ["VIIIa", "IXa", "helper"], ["Va", "Xa", "helper"],
      ["IIa", "VIIIa", "feedback"], ["IIa", "Va", "feedback"],
    ],
    // Thrombin activation of FXI exists only in the original contact model (removed by correction 3).
    originalOnly: [["IIa", "XIa", "feedback"]],
  },
  injury: {
    nodes: {
      "TF=VIIa": [0, 5.1, 0], IXa: [-1.9, 2.3, -0.5], VIIIa: [-3.8, 3.0, 0.9],
      Xa: [1.1, 0.1, 0.6], Va: [3.3, 0.9, -0.9], IIa: [0, -3.9, 0],
    },
    links: [
      ["TF=VIIa", "IXa", "main"], ["TF=VIIa", "Xa", "main"], ["IXa", "Xa", "main"], ["Xa", "IIa", "main"],
      ["VIIIa", "IXa", "helper"], ["Va", "Xa", "helper"],
      ["IIa", "VIIIa", "feedback"], ["IIa", "Va", "feedback"],
    ],
    originalOnly: [],
  },
};
const PLAY_SECONDS = { contact: 9, injury: 12 };
const PARTICLES = { main: 42, helper: 16, feedback: 18 };
const BASE = new THREE.Color("#1d1a16");

function dotTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createCascade(container, ui) {
  const probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) throw new Error("WebGL unavailable");

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.prepend(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.style.position = "absolute";
  labels.domElement.style.inset = "0";
  labels.domElement.style.pointerEvents = "none";
  container.append(labels.domElement);
  const hint = document.createElement("div");
  hint.className = "cascade-hint";
  hint.textContent = "Drag to turn";
  container.append(hint);
  const key3d = document.createElement("div");
  key3d.className = "cascade-key";
  key3d.innerHTML = '<span><i class="k-solid"></i>switches on</span><span><i class="k-dash"></i>thrombin feeds back</span><span><i class="k-ghost"></i>missing amount</span>';
  container.append(key3d);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0b0a08");
  scene.fog = new THREE.FogExp2("#0b0a08", 0.035);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0.4, 17);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.5, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 8;
  controls.maxDistance = 24;
  controls.autoRotate = !ui.reducedMotion;
  controls.autoRotateSpeed = 0.45;
  controls.addEventListener("start", () => { controls.autoRotate = false; hint.remove(); });

  scene.add(new THREE.AmbientLight("#fff4e6", 0.35));
  const key = new THREE.PointLight("#ffe2b8", 60, 40);
  key.position.set(4, 9, 8);
  scene.add(key);
  const rim = new THREE.DirectionalLight("#d8cbb5", 0.35);
  rim.position.set(-6, -2, -6);
  scene.add(rim);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.85, 0.45, 0.22);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const sprite = dotTexture();

  // Drifting plasma motes for depth.
  const motes = (() => {
    const n = 420;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = 6 + Math.random() * 10;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph) * 0.7, r * Math.sin(ph) * Math.sin(th)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ size: 0.07, map: sprite, color: "#d9b46a", transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    const p = new THREE.Points(g, m);
    scene.add(p);
    return p;
  })();

  let graph = null;     // built per route and model
  let data = null;      // current payload
  let p = 0;            // playhead, in samples
  let playing = false;
  let lastT = performance.now();
  let clockT = 0;

  function clearGraph() {
    if (!graph) return;
    scene.remove(graph.group);
    graph.group.traverse((o) => {
      o.geometry?.dispose?.();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      if (o.isCSS2DObject) o.element.remove();
    });
    graph = null;
  }

  function buildGraph(route, model, color) {
    clearGraph();
    const layout = LAYOUT[route];
    const group = new THREE.Group();
    const nodes = {};
    const modelColor = new THREE.Color(color);

    for (const [name, xyz] of Object.entries(layout.nodes)) {
      const r = name === "IIa" ? 0.78 : 0.42;
      const mat = new THREE.MeshStandardMaterial({ color: BASE, emissive: modelColor, emissiveIntensity: 0, roughness: 0.32, metalness: 0.15 });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), mat);
      mesh.position.set(...xyz);
      group.add(mesh);
      // halo shell catches bloom softly
      const halo = new THREE.Mesh(new THREE.SphereGeometry(r * 1.55, 32, 16),
        new THREE.MeshBasicMaterial({ color: modelColor, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      mesh.add(halo);
      // ghost shows the full-size factor when it is deficient
      // Faint outline of the full-size node, dim enough to stay out of the bloom.
      const ghost = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12),
        new THREE.MeshBasicMaterial({ color: "#6e5f3e", wireframe: true, transparent: true, opacity: 0, depthWrite: false }));
      ghost.position.copy(mesh.position);
      group.add(ghost);
      const div = document.createElement("div");
      div.className = "label3d";
      const nm = document.createElement("span"); nm.className = "l-name";
      const val = document.createElement("span"); val.className = "l-val";
      div.append(nm, val);
      const label = new CSS2DObject(div);
      label.position.set(0, r + 0.55, 0);
      mesh.add(label);
      nodes[name] = { mesh, halo, ghost, r, nm, val, div, rings: [] };
    }

    // Thrombin gets two orbit rings that spin up with activity.
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25 + i * 0.32, 0.018, 8, 120),
        new THREE.MeshBasicMaterial({ color: modelColor, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      ring.rotation.x = Math.PI / 2 + (i ? 0.5 : -0.35);
      nodes.IIa.mesh.add(ring);
      nodes.IIa.rings.push(ring);
    }

    const links = [...layout.links, ...(model === "original" ? layout.originalOnly : [])];
    const flows = [];
    for (const [a, b, kind] of links) {
      const A = nodes[a].mesh.position, B = nodes[b].mesh.position;
      const mid = A.clone().add(B).multiplyScalar(0.5);
      const bend = kind === "feedback" ? 2.4 : 0.6;
      mid.add(new THREE.Vector3(mid.x >= 0 ? bend : -bend, 0, kind === "feedback" ? 1.6 : 0.4));
      const curve = new THREE.CatmullRomCurve3([A.clone(), mid, B.clone()]);
      if (kind === "feedback") {
        const g = new THREE.BufferGeometry().setFromPoints(curve.getPoints(80));
        const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: "#6b6152", dashSize: 0.18, gapSize: 0.14, transparent: true, opacity: 0.7 }));
        line.computeLineDistances();
        group.add(line);
      } else {
        group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 64, kind === "main" ? 0.03 : 0.016, 8),
          new THREE.MeshBasicMaterial({ color: kind === "main" ? "#4d443a" : "#3a332b", transparent: true, opacity: 0.85 })));
      }
      const n = PARTICLES[kind];
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({
        size: kind === "main" ? 0.2 : 0.14, map: sprite, vertexColors: true, transparent: true,
        depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      group.add(pts);
      flows.push({ src: a, curve, n, pos, col, geo: g, seeds: Float32Array.from({ length: n }, (_, i) => i / n + Math.random() * 0.02), kind });
    }

    scene.add(group);
    graph = { group, nodes, flows, route, model, color: modelColor };
  }

  function activityAt(name) {
    const arr = data.activity[name];
    if (!arr) return 0;
    const i = Math.floor(p);
    const f = p - i;
    const a = arr[Math.min(i, arr.length - 1)];
    const b = arr[Math.min(i + 1, arr.length - 1)];
    return a + (b - a) * f;
  }
  const glowOf = (a) => Math.sqrt(Math.max(0, Math.min(1.4, a)));

  function drawSpark() {
    const arr = data.activity.IIa;
    const n = arr.length;
    const max = Math.max(1, ...arr);
    const pts = arr.map((v, i) => `${((i / (n - 1)) * 600).toFixed(1)},${(38 - (v / max) * 34).toFixed(1)}`);
    ui.spark.innerHTML = "";
    const ns = "http://www.w3.org/2000/svg";
    const fill = document.createElementNS(ns, "path");
    fill.setAttribute("class", "fill");
    fill.setAttribute("d", `M0,38L${pts.join("L")}L600,38Z`);
    const line = document.createElementNS(ns, "path");
    line.setAttribute("class", "line");
    line.setAttribute("d", `M${pts.join("L")}`);
    const head = document.createElementNS(ns, "line");
    head.setAttribute("class", "head");
    head.setAttribute("y1", "0"); head.setAttribute("y2", "40");
    ui.spark.append(fill, line, head);
    ui.spark.style.setProperty("--spark", data.color);
    fill.style.fill = `color-mix(in oklab, ${data.color} 24%, transparent)`;
    line.style.stroke = data.color;
  }

  function setPlaying(on) {
    playing = on;
    ui.playIcon.setAttribute("d", on ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M7 5v14l12-7z");
    ui.play.setAttribute("aria-label", on ? "Pause the experiment" : "Play the experiment");
  }
  ui.play.addEventListener("click", () => {
    const n = data.activity.IIa.length;
    if (!playing && p >= n - 1.01) p = 0;
    setPlaying(!playing);
  });
  ui.scrub.addEventListener("input", () => { setPlaying(false); p = Number(ui.scrub.value); });

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.05, (now - lastT) / 1000));
    lastT = now;
    if (!container.offsetParent || !graph || !data) return; // hidden tab: skip work
    clockT += dt;
    const n = data.activity.IIa.length;
    if (playing) {
      p += dt * (n - 1) / PLAY_SECONDS[graph.route];
      if (p >= n - 1) { p = n - 1; setPlaying(false); }
    }
    ui.scrub.max = n - 1;
    ui.scrub.value = Math.round(p);
    ui.scrub.setAttribute("aria-valuetext", `${ui.clockFmt(p * data.stepS)} after clotting starts`);
    ui.clock.textContent = ui.clockFmt(p * data.stepS);
    const head = ui.spark.querySelector("line.head");
    if (head) { const x = (p / (n - 1)) * 600; head.setAttribute("x1", x); head.setAttribute("x2", x); }

    for (const [name, node] of Object.entries(graph.nodes)) {
      const a = activityAt(name);
      const g = glowOf(a);
      node.mesh.material.emissiveIntensity = 0.06 + g * 2.4;
      node.halo.material.opacity = g * 0.1;
      const pulse = 1 + (ui.reducedMotion ? 0 : Math.sin(clockT * 3 + node.r * 9) * 0.025 * g);
      const s = name === data.deficientNode ? 0.35 + 0.65 * (data.level / 100) : 1;
      node.mesh.scale.setScalar(s * pulse);
      node.ghost.material.opacity = name === data.deficientNode && data.level < 100 ? 0.28 : 0;
      node.nm.textContent = data.labels[name] ?? name;
      node.val.textContent = `${Math.round(a * 100)}%`;
      node.div.classList.toggle("deficient", name === data.deficientNode && data.level < 100);
      for (const [k, ring] of node.rings.entries()) {
        ring.material.opacity = g * 0.75;
        if (!ui.reducedMotion) ring.rotation.z += dt * (0.4 + g * 2.2) * (k ? -1 : 1);
      }
    }

    for (const f of graph.flows) {
      const a = activityAt(f.src);
      const g = glowOf(a);
      const speed = 0.08 + g * 0.55;
      const c = graph.color;
      for (let i = 0; i < f.n; i++) {
        const raw = ui.reducedMotion ? f.seeds[i] : f.seeds[i] + clockT * speed;
        const u = ((raw % 1) + 1) % 1; // always within [0, 1)
        const v = f.curve.getPoint(u);
        f.pos[i * 3] = v.x; f.pos[i * 3 + 1] = v.y; f.pos[i * 3 + 2] = v.z;
        const fade = Math.sin(u * Math.PI) * g * (f.kind === "feedback" ? 0.7 : 1);
        f.col[i * 3] = c.r * fade; f.col[i * 3 + 1] = c.g * fade; f.col[i * 3 + 2] = c.b * fade;
      }
      f.geo.attributes.position.needsUpdate = true;
      f.geo.attributes.color.needsUpdate = true;
    }

    if (!ui.reducedMotion) motes.rotation.y += dt * 0.02;
    controls.update();
    composer.render();
    labels.render(scene, camera);
  }

  function resize() {
    const r = container.getBoundingClientRect();
    if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    composer.setSize(r.width, r.height);
    bloom.setSize(r.width, r.height);
    labels.setSize(r.width, r.height);
    camera.aspect = r.width / r.height;
    camera.position.setLength(r.width / r.height < 1.1 ? 22 : 17);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();
  requestAnimationFrame(frame);

  return {
    update(payload, { restart }) {
      const rebuild = !graph || graph.route !== payload.route || graph.model !== payload.model || !graph.color.equals(new THREE.Color(payload.color));
      data = payload;
      if (rebuild) buildGraph(payload.route, payload.model, payload.color);
      drawSpark();
      const n = payload.activity.IIa.length;
      if (restart || rebuild) {
        if (ui.reducedMotion) {
          // still frame at the thrombin peak
          const arr = payload.activity.IIa;
          p = arr.indexOf(Math.max(...arr));
          setPlaying(false);
        } else { p = 0; setPlaying(true); }
      }
      p = Math.min(p, n - 1);
      resize();
    },
    pause() { setPlaying(false); },
  };
}
