import { createProgram, createBufferWithData } from "../../../../shared/gl-utils.js";

const vertexSource = `
attribute vec3 a_position;
attribute vec2 a_uv;
uniform mat4 u_model;
uniform mat3 u_normalMatrix;
uniform vec2 u_zoom;
varying mediump vec2 v_uv;
varying mediump vec3 v_normal;
varying mediump vec3 v_worldPosition;
void main() {
  vec4 world = u_model * vec4(a_position, 1.0);
  float z = world.z - 2.4;
  // Perspective projection for a camera at (0, 0, 2.4), near 0.1 and far 10.
  gl_Position = vec4(world.xy * u_zoom, (-10.1 * z - 2.0) / 9.9, -z);
  v_uv = a_uv;
  v_normal = u_normalMatrix * vec3(0.0, -1.0, 1.0);
  v_worldPosition = world.xyz;
}
`;

const fragmentSource = `
precision mediump float;
uniform sampler2D u_texture;
uniform bool u_useTexture;
uniform bool u_useDiffuse;
uniform bool u_useSpecular;
uniform vec3 u_light;
varying mediump vec2 v_uv;
varying mediump vec3 v_normal;
varying mediump vec3 v_worldPosition;
void main() {
  vec3 base = u_useTexture ? texture2D(u_texture, v_uv).rgb : vec3(0.45, 0.56, 0.55);
  vec3 N = normalize(v_normal);
  vec3 V = normalize(vec3(0.0, 0.0, 2.4) - v_worldPosition);
  vec3 H = normalize(u_light + V);
  float diffuse = max(dot(N, u_light), 0.0);
  float specular = diffuse > 0.0 ? pow(max(dot(N, H), 0.0), 48.0) : 0.0;
  vec3 lit = base * (0.20 + (u_useDiffuse ? 0.72 * diffuse : 0.0));
  lit += vec3(u_useSpecular ? 0.55 * specular : 0.0);
  gl_FragColor = vec4(lit, 1.0);
}
`;

const byId = (id) => document.getElementById(id);
const canvas = byId("scene");
const stretch = byId("stretch");
const angle = byId("angle");
const layers = ["texture", "diffuse", "specular"].map(byId);

function makeTexture(gl) {
  const texture = gl.createTexture();
  if (!texture) throw new Error("Could not create the checker texture.");
  const size = 8;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      pixels.set((x + y) % 2 ? [42, 112, 105, 255] : [194, 154, 84, 255], (y * size + x) * 4);
    }
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
}

function start(gl) {
  const program = createProgram(gl, vertexSource, fragmentSource);
  // The surface lies on z = y, so its local normal is proportional to (0, -1, 1).
  createBufferWithData(gl, new Float32Array([
    -0.82, -0.32, -0.32, 0, 0,
     0.82, -0.32, -0.32, 1, 0,
    -0.82,  0.32,  0.32, 0, 1,
     0.82,  0.32,  0.32, 1, 1
  ]));
  makeTexture(gl);
  gl.useProgram(program);
  for (const [name, size, offset] of [["position", 3, 0], ["uv", 2, 12]]) {
    const location = gl.getAttribLocation(program, `a_${name}`);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 20, offset);
  }
  const uniforms = Object.fromEntries([
    "model", "normalMatrix", "zoom", "texture", "useTexture", "useDiffuse", "useSpecular", "light"
  ].map((name) => [name, gl.getUniformLocation(program, `u_${name}`)]));
  gl.uniform1i(uniforms.texture, 0);

  function render() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const half = Math.max(1, Math.floor(canvas.clientWidth * dpr / 2));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== 2 * half || canvas.height !== height) {
      canvas.width = 2 * half;
      canvas.height = height;
    }
    gl.clearColor(0.09, 0.102, 0.081, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const sy = stretch.valueAsNumber;
    const radians = angle.valueAsNumber * Math.PI / 180;
    const L = [0, Math.sin(radians), Math.cos(radians)];
    gl.uniform3fv(uniforms.light, L);
    gl.uniformMatrix4fv(uniforms.model, false, [1,0,0,0, 0,sy,0,0, 0,0,1,0, 0,0,0,1]);
    gl.uniform1i(uniforms.useTexture, layers[0].checked ? 1 : 0);
    gl.uniform1i(uniforms.useDiffuse, layers[1].checked ? 1 : 0);
    gl.uniform1i(uniforms.useSpecular, layers[2].checked ? 1 : 0);
    const aspect = half / height;
    gl.uniform2f(uniforms.zoom, 2 / Math.max(1, aspect), 2 * Math.min(1, aspect));

    // For the diagonal model scale diag(1, sy, 1), inverse transpose is diag(1, 1/sy, 1).
    for (const [i, factor] of [sy, 1 / sy].entries()) {
      gl.viewport(i * half, 0, half, height);
      gl.uniformMatrix3fv(uniforms.normalMatrix, false, [1,0,0, 0,factor,0, 0,0,1]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      const length = Math.hypot(factor, 1);
      const [ny, nz] = [-factor / length, 1 / length];
      const diffuse = Math.max(ny * L[1] + nz * L[2], 0);
      byId(i === 0 ? "direct" : "correct").value =
        `N (0, ${ny.toFixed(2)}, ${nz.toFixed(2)}) | diffuse ${diffuse.toFixed(2)}`;
    }
    byId("stretch-value").value = sy.toFixed(1);
    byId("angle-value").value = `${angle.value}${String.fromCharCode(176)}`;
  }

  for (const control of [...layers, angle, stretch]) control.addEventListener("input", render);
  new ResizeObserver(render).observe(canvas);
  render();
  byId("layers").disabled = false;
  byId("geometry").disabled = false;
  byId("status").textContent = "Start at Scale Y = 1. Then try Scale Y = 2 and Light angle = 30 degrees.";
}

try {
  const gl = canvas.getContext("webgl");
  if (!gl) throw new Error("Could not create a WebGL context.");
  start(gl);
} catch (error) {
  byId("status").textContent = error.message;
  console.error(error);
}
