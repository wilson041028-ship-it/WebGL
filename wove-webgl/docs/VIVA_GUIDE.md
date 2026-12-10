# WOVE - Algorithm and Viva Guide

Use this guide to understand the implementation and prepare explanations. Each member should describe their actual work, modifications and verification, and disclose AI assistance accurately.

## 1. Letter geometry: src/geometry.js

Start with buildWoveGeometry(), then follow triangulate(), addPolygon(), addRing() and addWalls().

- W, V and E are manually defined 2D outlines. O uses outer and inner polygonal ellipses sampled at corresponding angles.
- The shoelace formula finds signed area. A negative area means clockwise ordering, which is reversed for consistent counterclockwise winding.
- Ear clipping handles concave outlines. A valid ear is convex and contains no other remaining vertex. Removing one ear leaves a smaller polygon; n vertices yield n-2 triangles.
- O uses paired contour strips instead of sending a hole to the simple-polygon ear clipper. Both contours must have matching point counts and angular order.
- Extrusion places fronts at z=depth/2 and backs at z=-depth/2. Every outline edge produces a side quad, drawn as two triangles.
- Back faces reverse the front triangle order. Hole walls reverse the outer-wall order so their normals point into the opening.

Questions to practice: Why can a triangle fan fail for a concave E? Why does O require a different method? How would a self-intersecting outline affect triangulation?

## 2. Normals and lighting: geometry.js and webgl.js

For triangle vertices a, b, c:

    n = normalize((b-a) x (c-a))
    light = 0.42 + 0.58 * max(dot(n_rotated, light_direction), 0)

The cross product gives a perpendicular direction. Swapping b and c reverses it. Duplicating vertices per face keeps the intended sharp edges instead of averaging adjacent face normals.

The renderer rotates normals into the same space as the fixed light. Translation affects positions, not directions. Rotation alone suffices because scaling is uniform and positive. With nonuniform scaling, use an inverse-transpose normal matrix.

Questions to practice: What does the dot product measure? Why include ambient brightness? Why does inward-facing wall winding produce misleading shading?

## 3. Matrices and camera: src/math.js and src/webgl.js

Matrices are stored in column-major arrays and act on column vectors. All angles are in radians. The transformation chain is:

    clip_position = Projection * View * Translation * Rotation * Scale * local_position

Operations apply right to left. Scale changes size around the origin; rotation changes orientation; translation adds the idle offset. View moves the scene relative to the camera. Perspective projection produces clip coordinates; the GPU divides by W to create perspective.

The camera fits the word's bounding dimensions to the current canvas aspect ratio. Resizing redraws the saved pose rather than rebuilding an initial animation pose.

Questions to practice: Why does swapping translation and rotation change motion? What happens to aspect ratio on resize? Why is the transpose argument false?

## 4. Time and animation: src/animation.js

The required sequence uses five 0.9-second stages: right 180 degrees, return, left 180 degrees, return, enlarge. After that, an idle motion continues. Cubic easing slows movement at each endpoint.

    elapsed += max(0, now - previous_time) / 1000 * speed

Only new frame intervals are accumulated. Before a speed change, the controller accounts for the previous interval at the old speed. Pausing includes the last partial interval and then stops scheduling frames. Resuming starts a new timestamp interval without counting paused time.

sampleSequence() maps elapsed sequence time to a pose. That separation makes exact phase boundaries testable. Reset clears sequence time and inspection offsets but keeps user-selected appearance parameters.

Questions to practice: Why does multiplying total wall-clock time by the current speed cause jumps? Why should a requestAnimationFrame callback use elapsed time rather than a fixed angle increment?

## 5. Appearance and interaction: appearance.js, webgl.js, ui.js

- Solid uses the primary color on most fronts and the accent on V and the side walls.
- Across-word gradient computes t=clamp((x-minX)/(maxX-minX),0,1), then mixes primary and accent colors. It is a spatial gradient attached to the object.
- Soft breathe multiplies color by 0.88+0.12*cos(2*pi*time/3), producing a restrained 76%-100% brightness cycle. Time is the same elapsed sequence time used for motion, so pause freezes both and reset restores both phases.
- Paper and Dark change the preview background and foreground contrast. The controller stores the preset, the UI applies scoped CSS variables, and the renderer selects contrasting wireframe lines. The same stage stays themed in fullscreen.
- Inspect pauses animation before drag/zoom. Returning to playback restores the sampled sequence pose. Wireframe reveals triangle edges, including back edges and diagonals.

Questions to practice: Why is a single time-varying uniform color not a spatial gradient? What should reset preserve? Why must keyboard shortcuts ignore focused form fields?

## Validation and limits

Run npm test for dependency-free geometry, timing, appearance and UI-state checks. The simulated WebGL and DOM checks do not prove actual shader compilation, font layout, pointer capture or native fullscreen behavior in a real browser. Use Live Server to visually verify those before recording the final videos.

These five topics are study areas, not a record of who authored the code. Maintain a separate factual contribution record for the report and individual videos.
