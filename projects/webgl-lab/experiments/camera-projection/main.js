import { createProgram, createBufferWithData } from "../../../../shared/gl-utils.js";

const vertexSource = `
attribute vec3 a_position;
attribute float a_shade;
uniform mat4 u_model;
uniform mat4 u_view;
uniform mat4 u_projection;
varying mediump float v_shade;
void main() {
  gl_Position = u_projection * u_view * u_model * vec4(a_position, 1.0);
  v_shade = a_shade;
}
`;

const fragmentSource = `
precision mediump float;
uniform vec3 u_color;
varying mediump float v_shade;
void main() {
  gl_FragColor = vec4(u_color * v_shade, 1.0);
}
`;

const near = 0.5;
const fovY = Math.PI / 4;
const orthoHalfHeight = 4 * Math.tan(fovY / 2);
const byId = (id) => document.getElementById(id);
const canvas = byId("scene");
const projection = byId("projection");
const camera = byId("camera");
const farPlane = byId("far");

// These arrays store the matrix columns in the order WebGL expects.
function translation(x, y, z) {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1
  ]);
}

function perspective(aspect, far) {
  const f = 1 / Math.tan(fovY / 2);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) / (near - far), -1,
    0, 0, 2 * far * near / (near - far), 0
  ]);
}

function orthographic(aspect, far) {
  return new Float32Array([
    1 / (orthoHalfHeight * aspect), 0, 0, 0,
    0, 1 / orthoHalfHeight, 0, 0,
    0, 0, -2 / (far - near), 0,
    0, 0, -(far + near) / (far - near), 1
  ]);
}

function transform(m, v) {
  return Array.from({ length: 4 }, (_, row) =>
    v.reduce((sum, component, col) => sum + m[4 * col + row] * component, 0)
  );
}

function cubeVertices() {
  const h = 0.425;
  const corners = [[-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h],
    [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]];
  const faces = [
    [4, 5, 6, 7, 1], [1, 0, 3, 2, 0.52],
    [5, 1, 2, 6, 0.76], [0, 4, 7, 3, 0.65],
    [7, 6, 2, 3, 0.90], [0, 1, 5, 4, 0.58]
  ];
  return faces.flatMap(([a, b, c, d, shade]) =>
    [a, b, c, a, c, d].flatMap((i) => [...corners[i], shade])
  );
}

function format(vector) {
  return `(${vector.map((v) => (Math.abs(v) < 0.0005 ? 0 : v).toFixed(3)).join(", ")})`;
}

function start(gl) {
  const program = createProgram(gl, vertexSource, fragmentSource);
  const vertices = cubeVertices();
  createBufferWithData(gl, new Float32Array(vertices));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(0.09, 0.115, 0.16, 1);
  for (const [name, size, offset] of [["position", 3, 0], ["shade", 1, 12]]) {
    const location = gl.getAttribLocation(program, `a_${name}`);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 16, offset);
  }
  const uniforms = Object.fromEntries(["model", "view", "projection", "color"].map((name) =>
    [name, gl.getUniformLocation(program, `u_${name}`)]
  ));
  const models = [translation(-0.68, 0, 0), translation(0.68, 0, -3)];
  const colors = [[1, 0.61, 0.32], [0.35, 0.81, 0.91]];

  function render() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const cameraZ = camera.valueAsNumber;
    const far = farPlane.valueAsNumber;
    // The camera has no rotation, so its inverse transform is a translation by -cameraZ.
    const V = translation(0, 0, -cameraZ);
    const P = projection.value === "perspective" ? perspective(width / height, far) : orthographic(width / height, far);
    gl.uniformMatrix4fv(uniforms.view, false, V);
    gl.uniformMatrix4fv(uniforms.projection, false, P);
    models.forEach((M, i) => {
      gl.uniformMatrix4fv(uniforms.model, false, M);
      gl.uniform3fv(uniforms.color, colors[i]);
      gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    });

    const world = transform(models[1], [0, 0, 0, 1]);
    const view = transform(V, world);
    const clip = transform(P, view);
    const ndc = clip.slice(0, 3).map((v) => v / clip[3]);
    byId("world").value = format(world);
    byId("view").value = format(view);
    byId("clip").value = format(clip);
    byId("ndc").value = format(ndc);
    byId("camera-value").value = cameraZ.toFixed(1);
    byId("far-value").value = far.toFixed(1);
    byId("status").textContent = -view[2] > far
      ? "The cyan center is beyond the far plane; parts of the cube can still be visible."
      : "The cyan center is within the near/far depth range.";
  }

  projection.addEventListener("change", render);
  camera.addEventListener("input", render);
  farPlane.addEventListener("input", render);
  new ResizeObserver(render).observe(canvas);
  render();
  byId("controls").disabled = false;
}

try {
  const gl = canvas.getContext("webgl");
  if (!gl) throw new Error("Could not create a WebGL context.");
  start(gl);
} catch (error) {
  byId("status").textContent = error.message;
  console.error(error);
}
