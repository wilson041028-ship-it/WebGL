# WOVE - Motion Identity

A native WebGL TV ident with custom polygon letterforms, cyan and yellow coloring, and an interactive preview. All interface text is English.

## Run

1. Open this folder in VS Code.
2. Install Live Server by Ritwick Dey.
3. Right-click index.html and select Open with Live Server.
4. Use the localhost HTTP page. Opening the HTML directly as a file can block JavaScript modules.

## Controls

- Appearance: extrusion depth, primary and accent colors, solid or wireframe rendering.
- Preview background: Paper or Dark, selected above the canvas. Labels, progress and wireframe contrast follow the preset, including in fullscreen.
- Color treatment: Solid, Across-word gradient, or Soft breathe. Gradient blends the editable primary/accent colors across the word; breathing runs a three-second brightness cycle on the same sequence clock as motion. Pause freezes it and Reset returns it to its starting phase.
- Motion: speed and the idle motion used after the required sequence.
- Play sequence / Pause / Resume: start the ident or continue from a paused pose.
- Reset: restore the starting pose, sequence time and inspection view. Appearance and motion settings are kept.
- Inspect: pause playback; drag the canvas to rotate and scroll to zoom. Disable Inspect to return to the sequence pose, then Resume to continue. Play also returns to the sequence view.
- Fullscreen: show the preview alone. If native fullscreen is unavailable, the preview fills the browser viewport. Escape exits. Playback and reset controls remain available.

Keyboard shortcuts work when a form control or button is not focused: Space plays or pauses, R resets, I toggles Inspect, F toggles fullscreen. With the canvas focused in Inspect, arrow keys rotate and + / - zoom.

## Required animation

Center and original orientation -> rotate right 180 degrees -> return -> rotate left 180 degrees -> return -> enlarge -> continuous idle motion.

The first five stages each last 0.9 sequence seconds. Speed changes affect subsequent time increments without changing the current progress. Playback pauses when the document becomes hidden.

## Files

- index.html: accessible controls, preview and sequence timeline.
- src/style.css: paper, cyan and yellow visual system; responsive and presentation layouts.
- src/main.js: initialization and startup error handling.
- src/geometry.js: manually defined W/V/E outlines, polygonal O ring, ear clipping, extrusion, normals and unique wireframe edges.
- src/math.js: column-major transformations and perspective projection.
- src/appearance.js: supported background/color presets and breathing brightness calculation.
- src/webgl.js: shaders, buffers, rotated lighting normals, camera fitting and pose-preserving redraws.
- src/animation.js: elapsed-time integration, animation phases, pause/resume and inspection state.
- src/ui.js: control binding, phase feedback, keyboard, pointer and fullscreen interactions.
- docs/VIVA_GUIDE.md: algorithm explanations, equations, assumptions and questions for the five study areas.

Wireframe includes triangle diagonals and rear edges to reveal how the geometry is constructed. Lighting uses a fixed directional light; normals rotate with the letters. The normal transform assumes the model uses only rotation and a positive uniform scale.

Color treatments affect Solid view. Wireframe always uses a contrast color chosen for the background. Appearance changes preserve the current animation pose and time.

## Developer checks

With Node.js installed, run npm test. The dependency-free checks cover closed geometry, extrusion, the O opening, animation boundaries, pause/resume, speed changes, inspection, resets, transforms, renderer state and HTML bindings. They do not replace visual browser checks of the shaders, pointer behavior or native fullscreen.

## Report and disclosure

Record actual work completed by each member. Explain the contours, triangulation, extrusion, transforms, time integration and UI behavior using diagrams and examples. Keep an accurate record of AI assistance and external code for the required disclosure; do not describe generated code as independently authored.
