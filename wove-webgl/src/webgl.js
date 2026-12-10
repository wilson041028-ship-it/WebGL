import { multiply4, perspective, translation, rotationX, rotationY, scaleMatrix } from "./math.js";
import { BACKGROUNDS, COLOR_MODES, breathingGain } from "./appearance.js";

// The shader mixes the editable primary/accent colors in object space. In
// Gradient mode x is normalized across the actual word bounds, so the gradient
// runs across WOVE and rotates with it instead of merely changing over time.
const VERTEX_SHADER = [
  "attribute vec3 aPosition;",
  "attribute vec3 aNormal;",
  "attribute float aAccent;",
  "uniform mat4 uMvp;",
  "uniform mat4 uRotation;",
  "uniform vec3 uPrimary;",
  "uniform vec3 uAccent;",
  "uniform bool uWireframe;",
  "uniform vec3 uWireColor;",
  "uniform vec2 uWordRange;",
  "uniform int uColorMode;",
  "uniform float uColorGain;",
  "varying vec3 vColor;",
  "void main() {",
  "  vec3 normal = normalize(mat3(uRotation) * aNormal);",
  "  vec3 lightDirection = normalize(vec3(-0.35, 0.55, 0.9));",
  "  float light = 0.42 + 0.58 * max(dot(normal, lightDirection), 0.0);",
  "  vec3 baseColor = mix(uPrimary, uAccent, aAccent);",
  "  if (uColorMode == 1) {",
  "    float blend = clamp((aPosition.x - uWordRange.x) / max(uWordRange.y - uWordRange.x, 0.0001), 0.0, 1.0);",
  "    baseColor = mix(uPrimary, uAccent, blend);",
  "  }",
  "  if (uColorMode == 2) { baseColor *= uColorGain; }",
  "  vColor = uWireframe ? uWireColor : baseColor * light;",
  "  gl_Position = uMvp * vec4(aPosition, 1.0);",
  "}"
].join("\n");

const FRAGMENT_SHADER = [
  "precision mediump float;",
  "varying vec3 vColor;",
  "void main() { gl_FragColor = vec4(vColor, 1.0); }"
].join("\n");

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error("Shader compilation failed: " + message);
  }
  return shader;
}

function createProgram(gl) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error("Shader link failed: " + message);
  }
  return program;
}

function colorVector(hex) {
  return new Float32Array([1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255));
}

export function createRenderer(canvas) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  if (!gl) throw new Error("WebGL is unavailable in this browser.");
  const program = createProgram(gl);
  const attributes = {
    position: gl.getAttribLocation(program, "aPosition"),
    normal: gl.getAttribLocation(program, "aNormal"),
    accent: gl.getAttribLocation(program, "aAccent")
  };
  const uniforms = Object.fromEntries(
    ["Mvp", "Rotation", "Primary", "Accent", "Wireframe", "WireColor", "WordRange", "ColorMode", "ColorGain"]
      .map(name => [name, gl.getUniformLocation(program, "u" + name)])
  );
  const buffers = Object.fromEntries(["position", "normal", "accent", "lines"].map(name => [name, gl.createBuffer()]));
  let vertexCount = 0;
  let lineVertexCount = 0;
  let halfWidth = 2.26;
  let halfHeight = 0.62;
  let halfDepth = 0.175;
  let primaryColor = colorVector("#08bca9");
  let accentColor = colorVector("#f1cf3b");
  let viewMode = "solid";
  let appearance = { colorMode: "solid", background: "paper" };
  let wordRange = new Float32Array([-2.26, 2.26]);
  // Every redraw uses the last pose, including resize and appearance changes.
  let pose = { rotationX: 0, rotationY: 0, scale: 0.72, offsetY: 0, zoom: 1, colorTime: 0 };

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clearColor(0, 0, 0, 0);

  function bindAttribute(buffer, location, size) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  }

  function render(nextPose) {
    if (nextPose) pose = { ...pose, ...nextPose };
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!vertexCount) return;

    const aspect = Math.max(canvas.width / Math.max(canvas.height, 1), 0.1);
    const fov = Math.PI / 6;
    const distance = Math.max(
      halfHeight / (Math.tan(fov / 2) * 0.52),
      halfWidth / (Math.tan(fov / 2) * aspect * 0.76)
    ) + halfDepth;
    const projection = perspective(fov, aspect, 0.05, Math.max(100, distance + 20));
    // Local vertex -> model -> camera/view -> clip coordinates:
    // p_clip = Projection * View * Translation * Rotation * Scale * p_local.
    // Rotation is shared with the normal transform; translation never applies
    // to a direction. The camera looks toward the origin from positive Z.
    const rotation = multiply4(rotationY(pose.rotationY), rotationX(pose.rotationX));
    const model = multiply4(translation(0, pose.offsetY, 0), multiply4(rotation, scaleMatrix(pose.scale * pose.zoom)));
    const mvp = multiply4(projection, multiply4(translation(0, 0, -distance), model));

    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.Mvp, false, mvp);
    // Normals generally require inverse-transpose(model). Here the model uses
    // only rotation and a positive uniform scale; normalization removes that
    // scale, so rotation alone is equivalent. Nonuniform scale would require
    // an actual inverse-transpose normal matrix to keep lighting correct.
    gl.uniformMatrix4fv(uniforms.Rotation, false, rotation);
    gl.uniform3fv(uniforms.Primary, primaryColor);
    gl.uniform3fv(uniforms.Accent, accentColor);
    gl.uniform1i(uniforms.Wireframe, viewMode === "wireframe" ? 1 : 0);
    gl.uniform1i(uniforms.ColorMode, COLOR_MODES[appearance.colorMode]);
    gl.uniform1f(uniforms.ColorGain, breathingGain(pose.colorTime));
    gl.uniform2fv(uniforms.WordRange, wordRange);
    // Technical lines keep a high-contrast color, including on a dark stage.
    gl.uniform3fv(uniforms.WireColor, colorVector(BACKGROUNDS[appearance.background].wireColor));

    if (viewMode === "wireframe") {
      bindAttribute(buffers.lines, attributes.position, 3);
      gl.disableVertexAttribArray(attributes.normal);
      gl.vertexAttrib3f(attributes.normal, 0, 0, 1);
      gl.disableVertexAttribArray(attributes.accent);
      gl.vertexAttrib1f(attributes.accent, 0);
      gl.drawArrays(gl.LINES, 0, lineVertexCount);
    } else {
      bindAttribute(buffers.position, attributes.position, 3);
      bindAttribute(buffers.normal, attributes.normal, 3);
      bindAttribute(buffers.accent, attributes.accent, 1);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
    }
  }

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    gl.viewport(0, 0, canvas.width, canvas.height);
    render();
  }

  function setMesh(mesh) {
    vertexCount = mesh.vertexCount;
    lineVertexCount = mesh.lineVertexCount;
    [halfWidth, halfHeight, halfDepth] = mesh.bounds.maximum.map((value, axis) => (value - mesh.bounds.minimum[axis]) / 2);
    wordRange = new Float32Array([mesh.bounds.minimum[0], mesh.bounds.maximum[0]]);
    for (const [key, values] of [
      ["position", mesh.positions], ["normal", mesh.normals],
      ["accent", mesh.accents], ["lines", mesh.linePositions]
    ]) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[key]);
      gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    }
    render();
  }

  function setColors(primary, accent) {
    primaryColor = colorVector(primary);
    accentColor = colorVector(accent);
    render();
  }

  function setViewMode(value) {
    viewMode = value === "wireframe" ? "wireframe" : "solid";
    render();
  }

  function setAppearance(next) {
    appearance = {
      colorMode: Object.hasOwn(COLOR_MODES, next.colorMode) ? next.colorMode : appearance.colorMode,
      background: Object.hasOwn(BACKGROUNDS, next.background) ? next.background : appearance.background
    };
    render();
  }

  window.addEventListener("resize", resize);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(canvas);
  resize();
  return { render, resize, setMesh, setColors, setViewMode, setAppearance };
}
