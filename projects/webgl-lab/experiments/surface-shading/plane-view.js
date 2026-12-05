import { createProgram, createBufferWithData } from "../../../../shared/gl-utils.js";

const vertexSource = `
attribute vec3 a_position;
uniform mat3 u_view;
uniform vec2 u_zoom;
void main() {
  vec3 p = u_view * a_position;
  gl_Position = vec4(p.xy * u_zoom, -p.z * 0.2, 1.0);
}
`;

const fragmentSource = `
precision mediump float;
uniform vec3 u_color;
void main() {
  gl_FragColor = vec4(u_color, 1.0);
}
`;

const byId = (id) => document.getElementById(id);
const canvas = byId("plane-canvas");
const status = byId("plane-status");
const orbit = byId("plane-orbit");
const section = byId("plane-yz");
const origin = [0, 0, 0];
const tangent = [0, 1, 1];
const normal = [0, -1, 1];
const xEnd = [1.55, 0, 0];
const yEnd = [0, 1.55, 0];
const zEnd = [0, 0, 1.55];
const xColor = [0.95, 0.51, 0.46];
const yColor = [0.56, 0.86, 0.62];
const zColor = [0.52, 0.74, 1];
const tColor = [1, 0.88, 0.59];
const nColor = [1, 0.62, 0.54];
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x];
const unit = (v) => v.map((value) => value / Math.hypot(...v));

function start(gl) {
  const program = createProgram(gl, vertexSource, fragmentSource);
  const vertices = [];
  const batches = [];
  function batch(mode, color, points) {
    batches.push({ mode, color, first: vertices.length / 3, count: points.length });
    for (const point of points) vertices.push(...point);
  }
  const point = (x, y) => [x, y, y];
  const rectangle = (x, y) => [point(-x, -y), point(x, -y), point(x, y), point(-x, y)];
  const [a, b, c, d] = rectangle(1.25, 1.15);
  batch(gl.TRIANGLES, [0.16, 0.27, 0.26], [a, b, c, a, c, d]);
  const grid = [];
  for (let i = -4; i <= 4; i++) {
    const v = i * 0.25;
    grid.push(point(v, -1.15), point(v, 1.15), point(-1.25, v), point(1.25, v));
  }
  batch(gl.LINES, [0.32, 0.52, 0.48], grid);
  batch(gl.LINE_LOOP, [0.4, 0.65, 0.59], [a, b, c, d]);
  batch(gl.LINE_LOOP, [0.66, 0.92, 0.81], rectangle(0.82, 0.32));
  batch(gl.LINES, xColor, [[-1.45, 0, 0], xEnd]);
  batch(gl.LINES, yColor, [[0, -1.45, 0], yEnd]);
  batch(gl.LINES, zColor, [[0, 0, -1.45], zEnd]);

  function arrow(end, color) {
    const start = end.map((v) => 0.88 * v);
    const wing = unit(cross(end, [1, 0, 0])).map((v) => 0.07 * v);
    batch(gl.LINES, color, [origin, end,
      end, start.map((v, i) => v + wing[i]),
      end, start.map((v, i) => v - wing[i])]);
  }
  arrow(tangent, tColor);
  arrow(normal, nColor);
  batch(gl.LINE_STRIP, [0.91, 0.90, 0.77], [point(0, 0.16), [0, 0, 0.32], [0, -0.16, 0.16]]);

  createBufferWithData(gl, new Float32Array(vertices));
  gl.useProgram(program);
  const position = gl.getAttribLocation(program, "a_position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
  const view = gl.getUniformLocation(program, "u_view");
  const zoom = gl.getUniformLocation(program, "u_zoom");
  const color = gl.getUniformLocation(program, "u_color");
  gl.clearColor(0.07, 0.09, 0.08, 1);
  // Draw the guides over the plane so the normal and axes remain readable from either side.

  const labels = [
    ["x", xEnd, xColor, 0, 11], ["y", yEnd, yColor, 0, -11], ["z", zEnd, zColor, 0, -11],
    ["origin", origin, [1, 1, 1], -12, 9], ["t", tangent, tColor, 0, -11],
    ["n", normal, nColor, 0, -11]
  ];
  for (const [id, , rgb] of labels) {
    byId(`plane-${id}`).style.color = `rgb(${rgb.map((v) => Math.round(v * 255)).join(",")})`;
  }

  let yaw = 0.60;
  let pitch = 0.32;
  let rolled = false;
  let yz = false;
  let drag;

  function render() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const sp = Math.sin(pitch), cp = Math.cos(pitch);
    const baseRight = [c, 0, -s];
    const baseUp = [-s * sp, cp, -c * sp];
    const right = yz ? [0, 1, 0] : rolled ? baseUp : baseRight;
    const up = yz ? [0, 0, 1] : rolled ? baseRight.map((v) => -v) : baseUp;
    const toward = cross(right, up);
    const aspect = width / height;
    const zx = 0.49 / Math.max(1, aspect);
    const zy = 0.49 * Math.min(1, aspect);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix3fv(view, false, right.flatMap((v, i) => [v, up[i], toward[i]]));
    gl.uniform2f(zoom, zx, zy);
    for (const { mode, color: rgb, first, count } of batches) {
      gl.uniform3fv(color, rgb);
      gl.drawArrays(mode, first, count);
    }

    for (const [id, p, , dx, dy] of labels) {
      const label = byId(`plane-${id}`);
      const x = dot(p, right) * zx;
      const y = dot(p, up) * zy;
      label.hidden = id !== "origin" && Math.hypot(x, y) < 0.07;
      label.style.left = `calc(${(1 + x) * 50}% + ${dx}px)`;
      label.style.top = `calc(${(1 - y) * 50}% + ${dy}px)`;
    }
  }

  function setView(crossSection) {
    yz = crossSection;
    orbit.setAttribute("aria-pressed", String(!yz));
    section.setAttribute("aria-pressed", String(yz));
    status.textContent = yz
      ? "Looking from +X: +Y is right, +Z is up. The plane appears as the line z = y."
      : "Oblique view: the grid extends along X and the diagonal where Z equals Y.";
    render();
  }
  orbit.addEventListener("click", () => {
    yaw = 0.60;
    pitch = 0.32;
    rolled = false;
    setView(false);
  });
  section.addEventListener("click", () => setView(true));
  canvas.addEventListener("pointerdown", (event) => {
    if (drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    if (yz) {
      yaw = Math.PI / 2;
      pitch = 0;
      rolled = true;
    }
    yaw -= (event.clientX - drag.x) * 0.01;
    pitch = Math.max(-1.45, Math.min(1.45, pitch + (event.clientY - drag.y) * 0.01));
    drag.x = event.clientX;
    drag.y = event.clientY;
    setView(false);
  });
  canvas.addEventListener("lostpointercapture", () => { drag = undefined; });
  new ResizeObserver(render).observe(canvas);
  byId("plane-buttons").disabled = false;
  setView(false);
}

try {
  const gl = canvas.getContext("webgl");
  if (!gl) throw new Error("Could not create a WebGL context for the plane.");
  start(gl);
} catch (error) {
  status.textContent = error.message;
  console.error(error);
}
