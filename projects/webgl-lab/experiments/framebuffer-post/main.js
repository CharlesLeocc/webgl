import { createProgram } from "../../../../shared/gl-utils.js";

// ---- Pass 1: procedurally animated shape, rendered into a texture ----
const sceneVertexSource = `
attribute vec2 a_dir;
uniform mediump float u_time;
varying mediump vec2 v_local;
void main() {
  float angle = atan(a_dir.y, a_dir.x);
  float radius = length(a_dir);
  // The wobble is scaled by radius so the fan's center vertex stays put.
  float wobble = 1.0 + 0.18 * sin(u_time * 2.0 + angle * 3.0);
  float c = cos(u_time * 0.5);
  float s = sin(u_time * 0.5);
  vec2 rotated = mat2(c, s, -s, c) * a_dir;
  gl_Position = vec4(rotated * mix(1.0, wobble, radius) * 0.72, 0.0, 1.0);
  v_local = a_dir;
}
`;

const sceneFragmentSource = `
precision mediump float;
uniform float u_time;
varying mediump vec2 v_local;
void main() {
  float angle = atan(v_local.y, v_local.x);
  float radius = length(v_local);
  vec3 color = 0.55 + 0.45 * cos(u_time + vec3(0.0, 2.1, 4.2) + angle * 2.0 + radius * 6.0);
  gl_FragColor = vec4(color, 1.0);
}
`;

// ---- Pass 2: fullscreen quad reading the texture back ----
const postVertexSource = `
attribute vec2 a_position;
varying mediump vec2 v_uv;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_uv = a_position * 0.5 + 0.5;
}
`;

const postFragmentSource = `
precision mediump float;
uniform sampler2D u_scene;
uniform float u_strength;
uniform bool u_split;
varying mediump vec2 v_uv;
void main() {
  vec3 raw = texture2D(u_scene, v_uv).rgb;
  vec2 d = v_uv - 0.5;
  float vignette = 1.0 - 0.9 * dot(d, d);
  vec3 processed = (vec3(1.0) - raw) * vignette;
  vec3 color = mix(raw, processed, u_strength);
  if (u_split && v_uv.x < 0.5) color = raw;
  gl_FragColor = vec4(color, 1.0);
}
`;

const TEX_W = 320;
const TEX_H = 200;
const byId = (id) => document.getElementById(id);
const canvas = byId("scene");
const split = byId("split");
const strength = byId("strength");

function fanVertices(count) {
  const vertices = [0, 0]; // center vertex first
  for (let i = 0; i <= count; i++) {
    const angle = (i / count) * Math.PI * 2;
    vertices.push(Math.cos(angle), Math.sin(angle));
  }
  return new Float32Array(vertices);
}

function makeSceneTarget(gl) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TEX_W, TEX_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error("Framebuffer is incomplete: " + gl.checkFramebufferStatus(gl.FRAMEBUFFER));
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { texture, framebuffer };
}

function start(gl) {
  // Pass 1 program and geometry: a fan of 64 segments.
  const sceneProgram = createProgram(gl, sceneVertexSource, sceneFragmentSource);
  const fan = fanVertices(64);
  const fanBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fanBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, fan, gl.STATIC_DRAW);

  // Pass 2 program and geometry: a fullscreen quad (two triangles).
  const postProgram = createProgram(gl, postVertexSource, postFragmentSource);
  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1,  1, -1, -1,  1,
    -1,  1,  1, -1,  1,  1
  ]), gl.STATIC_DRAW);

  const target = makeSceneTarget(gl);

  const fanFanDraw = fan.length / 2;
  const sceneTime = gl.getUniformLocation(sceneProgram, "u_time");
  const sceneDir = gl.getAttribLocation(sceneProgram, "a_dir");
  const postStrength = gl.getUniformLocation(postProgram, "u_strength");
  const postSplit = gl.getUniformLocation(postProgram, "u_split");
  const postSampler = gl.getUniformLocation(postProgram, "u_scene");
  const postPos = gl.getAttribLocation(postProgram, "a_position");

  function render(timeMs) {
    const time = timeMs * 0.001;

    // ---- Pass 1: draw the animated scene into the offscreen texture ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, TEX_W, TEX_H);
    gl.clearColor(0.05, 0.07, 0.14, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(sceneProgram);
    gl.uniform1f(sceneTime, time);
    gl.bindBuffer(gl.ARRAY_BUFFER, fanBuffer);
    gl.enableVertexAttribArray(sceneDir);
    gl.vertexAttribPointer(sceneDir, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, fanFanDraw);

    // ---- Pass 2: read the texture and post-process it onto the canvas ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(postProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.uniform1i(postSampler, 0);
    gl.uniform1f(postStrength, strength.valueAsNumber);
    gl.uniform1i(postSplit, split.checked ? 1 : 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.enableVertexAttribArray(postPos);
    gl.vertexAttribPointer(postPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
  byId("controls").disabled = false;
  byId("status").textContent = "Two passes per frame: geometry and time go in, a texture comes out, then one quad processes it.";
  strength.addEventListener("input", () => {
    byId("strength-value").value = strength.valueAsNumber.toFixed(1);
  });
}

try {
  // preserveDrawingBuffer lets you inspect the result; without it the browser
  // may clear the canvas buffer right after compositing each frame.
  const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true });
  if (!gl) throw new Error("Could not create a WebGL context.");
  start(gl);
} catch (error) {
  byId("status").textContent = error.message;
  console.error(error);
}
