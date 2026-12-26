const vertexSource = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 corners[3] = vec2[3](vec2(-1, -1), vec2(3, -1), vec2(-1, 3));
  vec2 position = corners[gl_VertexID];
  v_uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0, 1);
}`;

const patternSource = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 color;
void main() {
  vec2 cell = floor(v_uv * vec2(12.0, 8.0));
  float checker = mod(cell.x + cell.y, 2.0);
  color = vec4(0.70 * v_uv.x, 0.65 * v_uv.y, 0.10 + checker * 0.55, 1.0);
}`;

const postSource = `#version 300 es
precision highp float;
uniform sampler2D u_image;
in vec2 v_uv;
out vec4 color;
void main() {
  color = vec4(1.0 - texture(u_image, v_uv).rgb, 1.0);
}`;

const byId = (id) => document.getElementById(id);
const status = byId("status");

function start() {
  const canvas = byId("scene");
  const gl = canvas.getContext("webgl2", { antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error("WebGL 2 is unavailable.");

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  function link(source) {
    const fragment = compile(gl.FRAGMENT_SHADER, source);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.deleteShader(fragment);
    return program;
  }

  const pattern = link(patternSource);
  const post = link(postSource);
  gl.deleteShader(vertex);
  const image = gl.createTexture();
  const target = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.useProgram(post);
  gl.uniform1i(gl.getUniformLocation(post, "u_image"), 0);
  gl.clearColor(0.04, 0.06, 0.05, 1);

  const scale = byId("scale");
  function render() {
    const width = gl.drawingBufferWidth * Number(scale.value);
    const height = gl.drawingBufferHeight * Number(scale.value);
    // 第一遍把原始图案写入离屏纹理。
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error("Offscreen framebuffer is incomplete.");
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(pattern);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 第二遍读取离屏纹理，反色后输出到画布。
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.useProgram(post);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    status.textContent = `Offscreen ${width} x ${height} / canvas ${gl.drawingBufferWidth} x ${gl.drawingBufferHeight}`;
  }

  scale.addEventListener("change", render);
  render();
  byId("controls").disabled = false;
}

try {
  start();
} catch (error) {
  status.textContent = "Could not start the experiment. See the browser console.";
  console.error(error);
}
