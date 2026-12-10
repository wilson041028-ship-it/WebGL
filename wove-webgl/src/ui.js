export function createUI(animation) {
  const byId = id => document.getElementById(id);
  const stage = byId("preview-stage");
  const canvas = byId("gl-canvas");
  const depth = byId("depth");
  const speed = byId("speed");
  const primary = byId("color-primary");
  const accent = byId("color-accent");
  const motion = byId("motion");
  const colorMode = byId("color-mode");
  const inspectButton = byId("inspect-button");
  const fullscreenButton = byId("fullscreen-button");
  const status = byId("status");
  const phaseSteps = [...document.querySelectorAll("[data-phase]")];
  const surfaceButtons = [...document.querySelectorAll("[data-view-mode]")];
  const backgroundButtons = [...document.querySelectorAll("button[data-background]")];
  const playButtons = [byId("play-button"), byId("stage-play-button")];
  let pointer = null;
  let lastStatus = "";

  function syncSettings() {
    animation.update({
      depth: Number(depth.value), speed: Number(speed.value),
      primary: primary.value, accent: accent.value, motion: motion.value,
      colorMode: colorMode.value
    });
  }

  function togglePlayback() {
    if (animation.snapshot().playback === "playing") animation.pause();
    else animation.start();
  }

  function toggleInspect() {
    animation.setInspection(!animation.snapshot().inspecting);
  }

  function updateFullscreenUI() {
    const presenting = document.fullscreenElement === stage || stage.classList.contains("is-presenting");
    fullscreenButton.textContent = presenting ? "Exit fullscreen" : "Fullscreen";
    fullscreenButton.setAttribute("aria-pressed", String(presenting));
  }

  function exitPresentationFallback() {
    stage.classList.remove("is-presenting");
    document.body.classList.remove("is-presenting");
    updateFullscreenUI();
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement === stage) {
      try { await document.exitFullscreen(); }
      catch { status.textContent = "Use Escape to exit fullscreen."; }
    } else if (stage.classList.contains("is-presenting")) {
      exitPresentationFallback();
    } else {
      try {
        if (!stage.requestFullscreen) throw new Error("Fullscreen API unavailable.");
        await stage.requestFullscreen();
      } catch {
        // Embedded browsers may disallow fullscreen; a viewport presentation is still usable.
        stage.classList.add("is-presenting");
        document.body.classList.add("is-presenting");
      }
      updateFullscreenUI();
    }
  }

  [depth, speed, primary, accent].forEach(input => input.addEventListener("input", syncSettings));
  motion.addEventListener("change", syncSettings);
  colorMode.addEventListener("change", syncSettings);
  playButtons.forEach(button => button.addEventListener("click", togglePlayback));
  [byId("reset-button"), byId("stage-reset-button")].forEach(button => button.addEventListener("click", () => animation.reset()));
  inspectButton.addEventListener("click", toggleInspect);
  fullscreenButton.addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", updateFullscreenUI);
  surfaceButtons.forEach(button => button.addEventListener("click", () => animation.update({ viewMode: button.dataset.viewMode })));
  backgroundButtons.forEach(button => button.addEventListener("click", () => animation.update({ background: button.dataset.background })));

  canvas.addEventListener("pointerdown", event => {
    if (!animation.snapshot().inspecting || event.button !== 0 || pointer) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(event.pointerId);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    stage.classList.add("is-dragging");
  });
  canvas.addEventListener("pointermove", event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    animation.rotateView((event.clientX - pointer.x) * 0.008, (event.clientY - pointer.y) * 0.008);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  function releasePointer(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    pointer = null;
    stage.classList.remove("is-dragging");
  }
  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);
  canvas.addEventListener("lostpointercapture", () => { pointer = null; stage.classList.remove("is-dragging"); });
  canvas.addEventListener("wheel", event => {
    if (!animation.snapshot().inspecting) return;
    event.preventDefault();
    animation.zoomView(Math.exp(-Math.max(-150, Math.min(150, event.deltaY)) * 0.0015));
  }, { passive: false });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") { exitPresentationFallback(); return; }
    if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.matches("input, select, textarea, button, a") || target.isContentEditable)) return;
    const key = event.key.toLowerCase();
    if (event.code === "Space") { event.preventDefault(); togglePlayback(); }
    else if (key === "r") animation.reset();
    else if (key === "i") toggleInspect();
    else if (key === "f") toggleFullscreen();
    else if (target === canvas && animation.snapshot().inspecting) {
      const directions = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
      if (directions[event.key]) {
        event.preventDefault();
        animation.rotateView(...directions[event.key]);
      } else if (key === "+" || key === "=") { event.preventDefault(); animation.zoomView(1.1); }
      else if (key === "-") { event.preventDefault(); animation.zoomView(1 / 1.1); }
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) animation.pause();
  });

  animation.subscribe(state => {
    const playLabel = state.playback === "playing" ? "Pause" : state.playback === "paused" ? "Resume" : "Play sequence";
    playButtons.forEach(button => { button.textContent = playLabel; });
    stage.dataset.playback = state.playback;
    // Scoped CSS variables recolor labels and tools as well as the stage. This
    // also works when the same stage is displayed through native fullscreen.
    stage.dataset.background = state.settings.background;
    stage.classList.toggle("is-inspecting", state.inspecting);
    inspectButton.setAttribute("aria-pressed", String(state.inspecting));
    byId("inspection-hint").textContent = state.inspecting
      ? "Drag to rotate. Scroll to zoom. Play returns to the sequence view."
      : "Enable Inspect to rotate and zoom.";
    byId("zoom-value").hidden = !state.inspecting;
    byId("zoom-value").value = Math.round(state.zoom * 100) + "%";
    byId("depth-value").value = state.settings.depth.toFixed(2);
    byId("speed-value").value = state.settings.speed.toFixed(2) + "x";
    byId("primary-value").value = state.settings.primary.toUpperCase();
    byId("accent-value").value = state.settings.accent.toUpperCase();
    byId("surface-description").textContent = (state.settings.viewMode === "wireframe" ? "Wireframe" : "Solid") + " / Perspective";
    surfaceButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.viewMode === state.settings.viewMode)));
    backgroundButtons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.background === state.settings.background)));
    colorMode.value = state.settings.colorMode;
    const colorHint = state.settings.colorMode === "gradient"
      ? "Primary on the left, accent on the right."
      : state.settings.colorMode === "breathe"
        ? "Gentle brightness changes follow playback. Pause freezes the color."
        : "Primary faces with accent details.";
    byId("color-mode-hint").textContent = state.settings.viewMode === "wireframe"
      ? "Color treatment applies to Solid view."
      : colorHint;
    byId("sequence-progress").value = state.progress;
    byId("phase-time").value = state.phaseIndex === 5
      ? (state.playback === "playing" ? "Looping" : "Sequence complete")
      : Math.min(state.elapsed, state.duration).toFixed(1) + " / " + state.duration.toFixed(1) + " s";
    byId("phase-name").textContent = state.inspecting ? "Inspecting" : state.playback === "ready" ? "Ready" : state.phaseName;
    phaseSteps.forEach((step, index) => {
      const current = state.playback !== "ready" && index === state.phaseIndex;
      step.classList.toggle("is-current", current);
      step.classList.toggle("is-complete", index < state.phaseIndex);
      if (current) step.setAttribute("aria-current", "step");
      else step.removeAttribute("aria-current");
    });
    const message = state.inspecting ? "Inspecting - playback is paused."
      : state.playback === "ready" ? "Ready. Appearance settings are kept on reset."
      : (state.playback === "paused" ? "Paused - " : "Playing - ") + state.phaseName.toLowerCase() + ".";
    // Keep the live region quiet between phase/state changes.
    if (message !== lastStatus) { status.textContent = message; lastStatus = message; }
  });

  syncSettings();
}
