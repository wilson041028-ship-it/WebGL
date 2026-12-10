import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildWoveGeometry } from "../src/geometry.js";
import { createAnimationController, sampleSequence } from "../src/animation.js";
import { createRenderer } from "../src/webgl.js";
import { createUI } from "../src/ui.js";
import { multiply4, translation, rotationY, scaleMatrix } from "../src/math.js";
import { BACKGROUNDS, breathingGain } from "../src/appearance.js";

let passed = 0;
function check(name, body) {
  body();
  passed += 1;
  console.log("PASS " + name);
}
function near(a, b, tolerance = 0.00001) { assert.ok(Math.abs(a - b) < tolerance, a + " != " + b); }

function meshVolume(mesh) {
  let volume = 0;
  const edges = new Map();
  const p = mesh.positions;
  for (let i = 0; i < p.length; i += 9) {
    const a = [...p.slice(i, i + 3)];
    const b = [...p.slice(i + 3, i + 6)];
    const c = [...p.slice(i + 6, i + 9)];
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    const triangle = [a, b, c];
    for (let edge = 0; edge < 3; edge += 1) {
      const key = [triangle[edge].join(","), triangle[(edge + 1) % 3].join(",")].sort().join("|");
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  }
  for (const count of edges.values()) assert.equal(count, 2, "The mesh must be closed.");
  assert.equal(mesh.lineVertexCount, edges.size * 2);
  return volume;
}

check("Closed geometry, outward volume and proportional extrusion at all depth limits", () => {
  let referenceArea;
  for (const depth of [0.1, 0.35, 0.8]) {
    const mesh = buildWoveGeometry(depth);
    assert.equal(mesh.positions.length, mesh.vertexCount * 3);
    assert.equal(mesh.normals.length, mesh.positions.length);
    assert.equal(mesh.accents.length, mesh.vertexCount);
    assert.equal(mesh.linePositions.length, mesh.lineVertexCount * 3);
    assert.ok([...mesh.positions].every(Number.isFinite));
    near(mesh.bounds.maximum[2] - mesh.bounds.minimum[2], depth);
    for (let i = 0; i < mesh.normals.length; i += 3) near(Math.hypot(...mesh.normals.slice(i, i + 3)), 1);
    const area = meshVolume(mesh) / depth;
    assert.ok(area > 0);
    if (referenceArea) near(area, referenceArea);
    referenceArea = area;
  }
});

check("O keeps a genuine open center in its front and back faces", () => {
  const mesh = buildWoveGeometry(0.35);
  const point = [-0.52, 0];
  const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  for (let i = 0; i < mesh.positions.length; i += 9) {
    const a = [...mesh.positions.slice(i, i + 3)];
    const b = [...mesh.positions.slice(i + 3, i + 6)];
    const c = [...mesh.positions.slice(i + 6, i + 9)];
    if (Math.abs(a[2] - b[2]) > 0.00001 || Math.abs(a[2] - c[2]) > 0.00001) continue;
    const signs = [cross(a, b, point), cross(b, c, point), cross(c, a, point)];
    assert.ok(!(signs.every(value => value >= -1e-7) || signs.every(value => value <= 1e-7)), "No face may cover O's center.");
  }
});

check("Required sequence hits both 180-degree turns and returns before enlarging", () => {
  near(sampleSequence(0).rotationY, 0);
  near(sampleSequence(0.9).rotationY, Math.PI);
  near(sampleSequence(1.8).rotationY, 0);
  near(sampleSequence(2.7).rotationY, -Math.PI);
  near(sampleSequence(3.6).rotationY, 0);
  near(sampleSequence(3.6).scale, 0.72);
  near(sampleSequence(4.5).scale, 1.18);
  for (const time of [0.9, 1.8, 2.7, 3.6, 4.5]) {
    const before = sampleSequence(time - 0.000001);
    const after = sampleSequence(time + 0.000001);
    near(before.rotationY, after.rotationY);
    near(before.scale, after.scale);
  }
  for (const motion of ["orbit", "hover", "spin"]) {
    const state = sampleSequence(10, motion);
    assert.ok(Object.values(state).every(Number.isFinite));
    assert.notEqual(state.rotationY, 0);
  }
});

function harness() {
  let timestamp = 0;
  let nextId = 0;
  const pending = new Map();
  const renderer = {
    lastPose: null, meshCount: 0, lastAppearance: null,
    render(pose) { this.lastPose = { ...pose }; },
    setMesh() { this.meshCount += 1; }, setColors() {}, setViewMode() {},
    setAppearance(value) { this.lastAppearance = { ...value }; }
  };
  const animation = createAnimationController(renderer, {
    now: () => timestamp,
    request(callback) { const id = ++nextId; pending.set(id, callback); return id; },
    cancel(id) { pending.delete(id); }
  });
  return {
    animation, renderer,
    now(value) { timestamp = value; },
    frame(value) {
      timestamp = value;
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach(callback => callback(timestamp));
    },
    get pendingCount() { return pending.size; }
  };
}

check("Pause freezes time and resume continues without counting the pause", () => {
  const h = harness();
  h.animation.start();
  h.frame(450);
  near(h.animation.snapshot().elapsed, 0.45);
  h.animation.pause();
  assert.equal(h.pendingCount, 0);
  const pose = { ...h.renderer.lastPose };
  h.now(10000);
  assert.deepEqual(h.renderer.lastPose, pose);
  h.animation.start();
  h.frame(10450);
  near(h.animation.snapshot().elapsed, 0.9);
  near(h.renderer.lastPose.rotationY, Math.PI);
});

check("Changing speed affects future time only, with no progress jump", () => {
  const h = harness();
  h.animation.start();
  h.frame(400);
  h.now(500);
  h.animation.update({ speed: 2 });
  near(h.animation.snapshot().elapsed, 0.5);
  h.frame(600);
  near(h.animation.snapshot().elapsed, 0.7);
  near(h.renderer.lastPose.rotationY, sampleSequence(0.7).rotationY);
});

check("Appearance and surface changes preserve a paused pose", () => {
  const h = harness();
  h.animation.start();
  h.frame(420);
  h.animation.pause();
  const pose = { ...h.renderer.lastPose };
  h.animation.update({ depth: 0.8, primary: "#ff0000", viewMode: "wireframe" });
  assert.deepEqual(h.renderer.lastPose, pose);
  assert.equal(h.renderer.meshCount, 2);
  near(h.animation.snapshot().elapsed, 0.42);
});

check("Inspect pauses playback, clamps zoom and returns safely to sequence view", () => {
  const h = harness();
  h.animation.start();
  h.frame(400);
  h.animation.setInspection(true);
  assert.equal(h.animation.snapshot().playback, "paused");
  assert.equal(h.pendingCount, 0);
  h.animation.rotateView(0.6, 0.3);
  near(h.renderer.lastPose.rotationY, sampleSequence(0.4).rotationY + 0.6);
  h.animation.zoomView(100);
  near(h.animation.snapshot().zoom, 2.4);
  h.animation.zoomView(0.0001);
  near(h.animation.snapshot().zoom, 0.6);
  h.now(10000);
  h.animation.start();
  assert.equal(h.animation.snapshot().inspecting, false);
  near(h.renderer.lastPose.zoom, 1);
  near(h.renderer.lastPose.rotationY, sampleSequence(0.4).rotationY);
  h.frame(10100);
  near(h.animation.snapshot().elapsed, 0.5);
});

check("Reset restores sequence and view while retaining parameter settings", () => {
  const h = harness();
  h.animation.update({ depth: 0.6, speed: 1.5, accent: "#abcdef", viewMode: "wireframe" });
  h.animation.start();
  h.frame(5000);
  h.animation.setInspection(true);
  h.animation.rotateView(2, 1);
  h.animation.reset();
  const state = h.animation.snapshot();
  assert.equal(state.playback, "ready");
  assert.equal(state.elapsed, 0);
  assert.equal(state.inspecting, false);
  assert.equal(state.settings.depth, 0.6);
  assert.equal(state.settings.viewMode, "wireframe");
  assert.deepEqual(h.renderer.lastPose, { ...sampleSequence(0), zoom: 1, colorTime: 0 });
  assert.equal(h.pendingCount, 0);
});

check("Column-major transformations preserve the expected order", () => {
  const matrix = multiply4(translation(1, 2, 3), multiply4(rotationY(Math.PI / 2), scaleMatrix(2)));
  // Transform (1, 0, 0, 1): scale -> rotate -> translate = (1, 2, 1, 1).
  near(matrix[0] + matrix[12], 1);
  near(matrix[1] + matrix[13], 2);
  near(matrix[2] + matrix[14], 1);
});

check("Breathing is subtle, periodic and synchronized with pause, resume and reset", () => {
  near(breathingGain(0), 1);
  near(breathingGain(1.5), 0.76);
  near(breathingGain(3), 1);
  for (let time = 0; time < 10; time += 0.1) {
    assert.ok(breathingGain(time) >= 0.76 && breathingGain(time) <= 1);
    near(breathingGain(time), breathingGain(time + 3));
  }
  const h = harness();
  h.animation.update({ colorMode: "breathe", background: "dark" });
  assert.deepEqual(h.renderer.lastAppearance, { colorMode: "breathe", background: "dark" });
  h.animation.start();
  h.frame(1500);
  h.animation.pause();
  near(h.renderer.lastPose.colorTime, 1.5);
  const pausedPose = { ...h.renderer.lastPose };
  h.now(10000);
  h.animation.update({ background: "paper", depth: 0.7 });
  assert.deepEqual(h.renderer.lastPose, pausedPose);
  h.animation.start();
  h.frame(10750);
  near(h.renderer.lastPose.colorTime, 2.25);
  h.animation.reset();
  near(h.renderer.lastPose.colorTime, 0);
  assert.equal(h.animation.snapshot().settings.colorMode, "breathe");
  assert.equal(h.animation.snapshot().settings.background, "paper");
});

check("Background and treatment validation retain supported choices without resetting time", () => {
  const h = harness();
  h.animation.update({ colorMode: "gradient", background: "dark" });
  h.animation.start();
  h.frame(350);
  h.animation.pause();
  const pose = { ...h.renderer.lastPose };
  h.animation.update({ colorMode: "unknown", background: "unknown" });
  assert.equal(h.animation.snapshot().settings.colorMode, "gradient");
  assert.equal(h.animation.snapshot().settings.background, "dark");
  assert.deepEqual(h.renderer.lastPose, pose);
});

function fakeGL() {
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4,
    DEPTH_TEST: 5, LEQUAL: 6, ARRAY_BUFFER: 7, STATIC_DRAW: 8,
    FLOAT: 9, TRIANGLES: 10, LINES: 11, COLOR_BUFFER_BIT: 1, DEPTH_BUFFER_BIT: 2,
    values: {}, calls: [],
    createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}),
    getShaderParameter: () => true, getProgramParameter: () => true,
    getAttribLocation: (_, name) => ({ aPosition: 0, aNormal: 1, aAccent: 2 })[name],
    getUniformLocation: (_, name) => name,
    uniformMatrix4fv(name, _, value) { this.values[name] = [...value]; },
    uniform3fv(name, value) { this.values[name] = [...value]; },
    uniform2fv(name, value) { this.values[name] = [...value]; },
    uniform1f(name, value) { this.values[name] = value; },
    uniform1i(name, value) { this.values[name] = value; },
    drawArrays(mode, _, count) { this.calls.push({ mode, count }); }
  };
  for (const name of ["shaderSource", "compileShader", "deleteShader", "attachShader", "linkProgram", "deleteProgram", "enable", "depthFunc", "clearColor", "bindBuffer", "bufferData", "clear", "useProgram", "enableVertexAttribArray", "vertexAttribPointer", "disableVertexAttribArray", "vertexAttrib3f", "vertexAttrib1f", "viewport"]) gl[name] = () => {};
  return gl;
}

check("Renderer redraws retain pose and both draw modes use their own mesh buffers", () => {
  const previousWindow = globalThis.window;
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  try {
    const gl = fakeGL();
    const canvas = { clientWidth: 800, clientHeight: 600, width: 0, height: 0, getContext: () => gl };
    const renderer = createRenderer(canvas);
    const mesh = buildWoveGeometry(0.35);
    renderer.setMesh(mesh);
    renderer.render({ rotationX: -0.2, rotationY: 1.2, scale: 1.1, zoom: 1.2 });
    const mvp = [...gl.values.uMvp];
    const rotation = [...gl.values.uRotation];
    renderer.setColors("#123456", "#abcdef");
    assert.deepEqual(gl.values.uMvp, mvp);
    renderer.resize();
    assert.deepEqual(gl.values.uMvp, mvp);
    renderer.setViewMode("wireframe");
    assert.deepEqual(gl.values.uMvp, mvp);
    assert.deepEqual(gl.calls.at(-1), { mode: gl.LINES, count: mesh.lineVertexCount });
    renderer.setViewMode("solid");
    assert.deepEqual(gl.calls.at(-1), { mode: gl.TRIANGLES, count: mesh.vertexCount });
    renderer.setAppearance({ colorMode: "gradient", background: "dark" });
    assert.equal(gl.values.uColorMode, 1);
    near(gl.values.uWordRange[0], mesh.bounds.minimum[0]);
    near(gl.values.uWordRange[1], mesh.bounds.maximum[0]);
    assert.deepEqual(gl.values.uMvp, mvp);
    const darkWire = [...gl.values.uWireColor];
    renderer.setAppearance({ colorMode: "breathe", background: "paper" });
    renderer.render({ colorTime: 1.5 });
    assert.equal(gl.values.uColorMode, 2);
    near(gl.values.uColorGain, 0.76);
    assert.deepEqual(gl.values.uMvp, mvp);
    assert.notDeepEqual(gl.values.uWireColor, darkWire);
    renderer.resize();
    near(gl.values.uColorGain, 0.76);
    canvas.clientWidth = 1100;
    renderer.resize();
    assert.deepEqual(gl.values.uRotation, rotation);
    assert.ok(gl.values.uMvp.every(Number.isFinite));
  } finally { globalThis.window = previousWindow; }
});

check("Both wireframe presets contrast against their stage background", () => {
  const toRgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255);
  const luminance = hex => toRgb(hex).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  for (const [preset, background] of [["paper", "#e8e6d9"], ["dark", "#112e33"]]) {
    const levels = [luminance(background), luminance(BACKGROUNDS[preset].wireColor)].sort((a, b) => b - a);
    assert.ok((levels[0] + 0.05) / (levels[1] + 0.05) > 4.5);
  }
});

check("English HTML has unique IDs, associated labels and all JavaScript control targets", () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const ui = fs.readFileSync(path.join(root, "src/ui.js"), "utf8");
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const match of ui.matchAll(/byId\("([^"]+)"\)/g)) assert.ok(ids.includes(match[1]), "Missing element: " + match[1]);
  for (const match of html.matchAll(/<label[^>]+for="([^"]+)"/g)) assert.ok(ids.includes(match[1]));
  assert.match(html, /<html lang="en">/);
  assert.doesNotMatch(html, /[\u4e00-\u9fff]|logo-sketch|3D geometry in progress/);
  for (const file of fs.readdirSync(path.join(root, "src"))) {
    const source = fs.readFileSync(path.join(root, "src", file), "utf8");
    assert.doesNotMatch(source, /[\u4e00-\u9fff]/);
  }
});

// A small DOM substitute exercises event/state wiring without launching a browser.
class TestElement {
  constructor(tagName = "div") {
    this.tagName = tagName;
    this.value = "";
    this.textContent = "";
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.captures = new Set();
    this.classes = new Set();
    this.classList = {
      add: name => this.classes.add(name),
      remove: name => this.classes.delete(name),
      contains: name => this.classes.has(name),
      toggle: (name, force) => {
        const add = force ?? !this.classes.has(name);
        if (add) this.classes.add(name); else this.classes.delete(name);
      }
    };
  }
  addEventListener(name, listener) { (this.listeners[name] ||= []).push(listener); }
  async fire(name, values = {}) {
    const event = { target: this, preventDefault() {}, ...values };
    await Promise.all((this.listeners[name] || []).map(listener => listener(event)));
  }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  matches(selectors) { return selectors.split(",").some(selector => selector.trim() === this.tagName); }
  focus() {}
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { this.captures.delete(id); }
}

async function checkUI() {
  const previousDocument = globalThis.document;
  const previousHTMLElement = globalThis.HTMLElement;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const elements = new Map();
  const phases = [];
  const surfaces = [];
  const backgrounds = [];
  for (const match of html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/g)) {
    const [, tag, attrs] = match;
    const element = new TestElement(tag);
    const id = attrs.match(/\bid="([^"]+)"/)?.[1];
    if (id) elements.set(id, element);
    element.value = attrs.match(/\bvalue="([^"]+)"/)?.[1] || "";
    if (attrs.includes("data-phase=")) { element.dataset.phase = attrs.match(/data-phase="([^"]+)"/)[1]; phases.push(element); }
    if (attrs.includes("data-view-mode=")) { element.dataset.viewMode = attrs.match(/data-view-mode="([^"]+)"/)[1]; surfaces.push(element); }
    if (tag === "button" && attrs.includes("data-background=")) {
      element.dataset.background = attrs.match(/data-background="([^"]+)"/)[1];
      backgrounds.push(element);
    }
  }
  elements.get("motion").value = "orbit";
  elements.get("color-mode").value = "solid";
  const doc = new TestElement("document");
  doc.body = new TestElement("body");
  doc.getElementById = id => elements.get(id);
  doc.querySelectorAll = selector => ({
    "[data-phase]": phases, "[data-view-mode]": surfaces, "button[data-background]": backgrounds
  })[selector] || [];
  doc.fullscreenElement = null;
  globalThis.document = doc;
  globalThis.HTMLElement = TestElement;
  try {
    const h = harness();
    createUI(h.animation);
    const get = id => elements.get(id);
    assert.equal(get("play-button").textContent, "Play sequence");
    assert.equal(get("preview-stage").dataset.background, "paper");
    await get("play-button").fire("click");
    h.frame(500);
    assert.equal(get("play-button").textContent, "Pause");
    assert.equal(get("phase-name").textContent, "Rotate right");
    assert.ok(get("sequence-progress").value > 0);
    await get("inspect-button").fire("click");
    assert.equal(h.animation.snapshot().playback, "paused");
    assert.equal(get("play-button").textContent, "Resume");
    assert.equal(get("inspect-button").attributes["aria-pressed"], "true");
    const yaw = h.renderer.lastPose.rotationY;
    await get("gl-canvas").fire("pointerdown", { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    await get("gl-canvas").fire("pointermove", { pointerId: 1, clientX: 150, clientY: 120 });
    assert.ok(h.renderer.lastPose.rotationY > yaw);
    await get("gl-canvas").fire("wheel", { deltaY: -100 });
    assert.ok(h.animation.snapshot().zoom > 1);
    await get("gl-canvas").fire("pointerup", { pointerId: 1 });
    await surfaces[1].fire("click");
    assert.equal(surfaces[1].attributes["aria-pressed"], "true");
    assert.equal(get("surface-description").textContent, "Wireframe / Perspective");
    assert.equal(get("color-mode-hint").textContent, "Color treatment applies to Solid view.");
    const pausedColorTime = h.renderer.lastPose.colorTime;
    await backgrounds[1].fire("click");
    assert.equal(get("preview-stage").dataset.background, "dark");
    assert.equal(backgrounds[1].attributes["aria-pressed"], "true");
    get("color-mode").value = "gradient";
    await get("color-mode").fire("change");
    assert.equal(h.animation.snapshot().settings.colorMode, "gradient");
    near(h.renderer.lastPose.colorTime, pausedColorTime);
    await surfaces[0].fire("click");
    assert.equal(get("color-mode-hint").textContent, "Primary on the left, accent on the right.");
    get("color-mode").value = "breathe";
    await get("color-mode").fire("change");
    assert.match(get("color-mode-hint").textContent, /Pause freezes the color/);
    get("depth").value = "0.8";
    await get("depth").fire("input");
    assert.equal(get("depth-value").value, "0.80");
    assert.equal(get("preview-stage").dataset.background, "dark");
    await get("reset-button").fire("click");
    assert.equal(h.animation.snapshot().playback, "ready");
    assert.equal(get("inspect-button").attributes["aria-pressed"], "false");
    assert.equal(get("depth-value").value, "0.80");

    // Unsupported native fullscreen gets an escapable viewport presentation.
    await get("fullscreen-button").fire("click");
    assert.ok(get("preview-stage").classList.contains("is-presenting"));
    assert.equal(get("fullscreen-button").textContent, "Exit fullscreen");
    assert.equal(get("preview-stage").dataset.background, "dark");
    await doc.fire("keydown", { key: "Escape" });
    assert.ok(!get("preview-stage").classList.contains("is-presenting"));

    // Native fullscreen change events keep the exit button synchronized.
    get("preview-stage").requestFullscreen = async () => {
      doc.fullscreenElement = get("preview-stage");
      await doc.fire("fullscreenchange");
    };
    doc.exitFullscreen = async () => { doc.fullscreenElement = null; await doc.fire("fullscreenchange"); };
    await get("fullscreen-button").fire("click");
    assert.equal(get("fullscreen-button").attributes["aria-pressed"], "true");
    await get("fullscreen-button").fire("click");
    assert.equal(get("fullscreen-button").textContent, "Fullscreen");

    await doc.fire("keydown", { key: " ", code: "Space", target: get("depth") });
    assert.equal(h.animation.snapshot().playback, "ready", "Typing in controls must not trigger playback.");
    await doc.fire("keydown", { key: " ", code: "Space", target: get("gl-canvas") });
    assert.equal(h.animation.snapshot().playback, "playing");
    doc.hidden = true;
    await doc.fire("visibilitychange");
    assert.equal(h.animation.snapshot().playback, "paused");
  } finally {
    globalThis.document = previousDocument;
    globalThis.HTMLElement = previousHTMLElement;
  }
}

await checkUI();
passed += 1;
console.log("PASS UI controls, inspection events, keyboard exclusions and fullscreen state wiring");
console.log("\n" + passed + " checks passed. Browser rendering and native fullscreen require manual visual verification.");
