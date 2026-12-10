// Matrices are column-major arrays and multiply column vectors: p' = M * p.
// Array index column*4+row locates one matrix entry. WebGL therefore receives
// these arrays with transpose=false. Angles in this module are always radians.

/** Return a*b. Transform order is read right to left: T*R*S*p applies scale,
 * then rotation, then translation. Swapping the factors changes the result.
 */
export function multiply4(a, b) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      for (let k = 0; k < 4; k += 1) {
        out[column * 4 + row] += a[k * 4 + row] * b[column * 4 + k];
      }
    }
  }
  return out;
}

export function perspective(fov, aspect, near, far) {
  // fov is the vertical field of view in radians; aspect is width/height.
  // This right-handed projection looks along -Z. The GPU later divides clip
  // XYZ by W, making distant objects smaller. near/far define the depth range.
  const f = 1 / Math.tan(fov / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = 2 * far * near / (near - far);
  return out;
}

export function translation(x, y, z) {
  // Translation occupies the last column and changes positions with W=1.
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
}

export function rotationX(angle) {
  // Positive rotation follows the right-hand rule around the X axis.
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

export function rotationY(angle) {
  // Rotate left/right around the word's vertical axis without moving its center.
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

export function scaleMatrix(value) {
  // A positive uniform scale keeps the shape and normal directions consistent.
  return new Float32Array([value, 0, 0, 0, 0, value, 0, 0, 0, 0, value, 0, 0, 0, 0, 1]);
}
