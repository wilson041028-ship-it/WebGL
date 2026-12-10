import { buildWoveGeometry } from "./geometry.js";
import { BACKGROUNDS, COLOR_MODES } from "./appearance.js";

export const SEGMENT_SECONDS = 0.9;
export const SEQUENCE_DURATION = SEGMENT_SECONDS * 5;
export const PHASES = ["Rotate right", "Return", "Rotate left", "Return", "Enlarge", "Idle motion"];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function easeInOut(value) {
  // Cubic easing reaches each end with zero slope, avoiding abrupt reversals.
  return value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
}

export function sampleSequence(elapsed, motion = "orbit") {
  // Five fixed-length intervals implement the required ident. Interval 5 is
  // the unbounded idle phase. This pure function can sample any point in time.
  const segment = Math.min(5, Math.floor(Math.max(0, elapsed) / SEGMENT_SECONDS));
  const progress = easeInOut((Math.max(0, elapsed) % SEGMENT_SECONDS) / SEGMENT_SECONDS);
  const state = { scale: 0.72, rotationY: 0, rotationX: 0, offsetY: 0 };
  if (segment === 0) state.rotationY = Math.PI * progress;
  if (segment === 1) state.rotationY = Math.PI * (1 - progress);
  if (segment === 2) state.rotationY = -Math.PI * progress;
  if (segment === 3) state.rotationY = -Math.PI * (1 - progress);
  if (segment === 4) state.scale += 0.46 * progress;
  if (segment === 5) {
    const t = elapsed - SEQUENCE_DURATION;
    state.scale = 1.18;
    state.rotationX = 0.025 * Math.sin(t * 0.9);
    state.rotationY = 0.11 * Math.sin(t * 0.8);
    state.offsetY = 0.045 * Math.sin(t * 1.6);
    if (motion === "hover") {
      state.rotationY = 0.035 * Math.sin(t * 0.7);
      state.offsetY = 0.09 * Math.sin(t * 1.5);
    } else if (motion === "spin") {
      state.rotationY = t * 0.32;
      state.offsetY = 0.025 * Math.sin(t);
    }
  }
  return state;
}

export function createAnimationController(renderer, clock = {}) {
  const now = clock.now || (() => performance.now());
  const request = clock.request || (callback => window.requestAnimationFrame(callback));
  const cancel = clock.cancel || (id => window.cancelAnimationFrame(id));
  let frameId = 0;
  let playback = "ready";
  let elapsed = 0;
  let lastTime = null;
  let inspecting = false;
  let inspection = { rotationX: 0, rotationY: 0, zoom: 1 };
  let settings = {
    speed: 1, motion: "orbit", depth: 0.35,
    primary: "#08bca9", accent: "#f1cf3b", viewMode: "solid",
    colorMode: "solid", background: "paper"
  };
  const listeners = new Set();

  // elapsed is sequence time, not wall-clock time:
  // elapsed += (currentTimestamp - previousTimestamp) / 1000 * speed.
  // Integrating only new intervals makes the animation frame-rate independent
  // and prevents speed changes from multiplying the entire elapsed history.
  function advance(timestamp) {
    if (playback === "playing" && lastTime !== null) {
      elapsed += Math.max(0, timestamp - lastTime) / 1000 * settings.speed;
    }
    lastTime = timestamp;
  }

  function snapshot() {
    const phaseIndex = Math.min(5, Math.floor(elapsed / SEGMENT_SECONDS));
    return {
      playback, inspecting, phaseIndex, phaseName: PHASES[phaseIndex],
      elapsed, duration: SEQUENCE_DURATION,
      progress: clamp(elapsed / SEQUENCE_DURATION, 0, 1),
      zoom: inspection.zoom, settings: { ...settings }
    };
  }

  function draw() {
    const state = sampleSequence(elapsed, settings.motion);
    renderer.render({
      ...state,
      rotationX: state.rotationX + inspection.rotationX,
      rotationY: state.rotationY + inspection.rotationY,
      zoom: inspection.zoom,
      colorTime: elapsed
    });
    const stateInfo = snapshot();
    listeners.forEach(listener => listener(stateInfo));
  }

  function tick(timestamp) {
    if (playback !== "playing") return;
    advance(timestamp);
    draw();
    frameId = request(tick);
  }

  function start() {
    if (playback === "playing") return;
    inspecting = false;
    inspection = { rotationX: 0, rotationY: 0, zoom: 1 };
    playback = "playing";
    // Start a new real-time interval: paused wall-clock time must not count.
    lastTime = now();
    draw();
    frameId = request(tick);
  }

  function pause() {
    if (playback !== "playing") return;
    // Include the small interval since the last rendered frame before freezing
    // elapsed. Geometry motion and breathing color then share this exact time.
    advance(now());
    playback = "paused";
    lastTime = null;
    cancel(frameId);
    draw();
  }

  function reset() {
    cancel(frameId);
    playback = "ready";
    elapsed = 0;
    lastTime = null;
    inspecting = false;
    inspection = { rotationX: 0, rotationY: 0, zoom: 1 };
    // Appearance settings are intentionally preserved, but color phase is 0.
    draw();
  }

  function update(next) {
    // First account for time at the OLD speed, then apply the new parameters.
    if (playback === "playing") advance(now());
    const previous = settings;
    settings = { ...settings, ...next };
    settings.depth = clamp(Number(settings.depth) || 0.35, 0.1, 0.8);
    settings.speed = clamp(Number(settings.speed) || 1, 0.25, 2);
    if (!["orbit", "hover", "spin"].includes(settings.motion)) settings.motion = "orbit";
    if (!["solid", "wireframe"].includes(settings.viewMode)) settings.viewMode = "solid";
    if (!Object.hasOwn(COLOR_MODES, settings.colorMode)) settings.colorMode = previous.colorMode;
    if (!Object.hasOwn(BACKGROUNDS, settings.background)) settings.background = previous.background;
    for (const color of ["primary", "accent"]) {
      if (!/^#[0-9a-f]{6}$/i.test(settings[color])) settings[color] = previous[color];
    }
    if (settings.depth !== previous.depth) renderer.setMesh(buildWoveGeometry(settings.depth));
    if (settings.primary !== previous.primary || settings.accent !== previous.accent) {
      renderer.setColors(settings.primary, settings.accent);
    }
    if (settings.viewMode !== previous.viewMode) renderer.setViewMode(settings.viewMode);
    if (settings.colorMode !== previous.colorMode || settings.background !== previous.background) {
      renderer.setAppearance({ colorMode: settings.colorMode, background: settings.background });
    }
    draw();
  }

  function setInspection(enabled) {
    if (enabled && playback === "playing") pause();
    inspecting = enabled;
    if (!enabled) inspection = { rotationX: 0, rotationY: 0, zoom: 1 };
    draw();
  }

  function rotateView(deltaX, deltaY) {
    if (!inspecting) return;
    inspection.rotationY += deltaX;
    inspection.rotationX = clamp(inspection.rotationX + deltaY, -Math.PI / 2, Math.PI / 2);
    draw();
  }

  function zoomView(factor) {
    if (!inspecting) return;
    inspection.zoom = clamp(inspection.zoom * factor, 0.6, 2.4);
    draw();
  }

  renderer.setMesh(buildWoveGeometry(settings.depth));
  renderer.setColors(settings.primary, settings.accent);
  renderer.setViewMode(settings.viewMode);
  renderer.setAppearance({ colorMode: settings.colorMode, background: settings.background });
  draw();

  return {
    start, pause, reset, update, setInspection, rotateView, zoomView,
    snapshot,
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot());
      return () => listeners.delete(listener);
    }
  };
}
