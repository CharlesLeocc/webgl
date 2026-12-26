const byId = (id) => document.getElementById(id);
const status = byId("status");
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const textureSize = 1024;
const baseBytes = textureSize ** 2 * 4;
let mipBytes = 0;
for (let size = textureSize; size >= 1; size /= 2) mipBytes += size ** 2 * 4;

const vertexSource = `#version 300 es
layout(location = 0) in vec2 a_ground;
uniform float u_time;
out vec2 v_uv;

void main() {
  // 相机以固定速度沿 X、Z 平移，高度和朝向固定。
  vec3 relative = vec3(a_ground.x - u_time * 0.12, -2.1, a_ground.y - u_time * 0.26);
  float c = cos(0.23);
  float s = sin(0.23);
  float viewY = c * relative.y - s * relative.z;
  float viewZ = s * relative.y + c * relative.z;
  float focal = 1.0 / tan(radians(50.0) * 0.5);
  float near = 0.1;
  float far = 160.0;
  gl_Position = vec4(focal * relative.x / 1.6, focal * viewY,
    -(far + near) / (far - near) * viewZ - 2.0 * far * near / (far - near), -viewZ);
  v_uv = a_ground * 0.18;
}
`;

const fragmentSource = `#version 300 es
precision highp float;
uniform sampler2D u_checker;
in vec2 v_uv;
out vec4 color;
void main() { color = texture(u_checker, v_uv); }
`;

function summarize(values) {
  if (!values.length) return { samples: 0, avgMs: null, p95Ms: null };
  values.sort((a, b) => a - b);
  return {
    samples: values.length,
    avgMs: +(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(4),
    p95Ms: +values[Math.ceil(values.length * 0.95) - 1].toFixed(4),
  };
}

function start() {
  const canvas = byId("scene");
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
  if (!gl) throw new Error("此环境无法创建 WebGL 2 上下文。");
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const controls = byId("controls");
  const filter = byId("filter");
  const time = byId("time");
  const record = byId("record");

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program = gl.createProgram();
  for (const shader of [compile(gl.VERTEX_SHADER, vertexSource), compile(gl.FRAGMENT_SHADER, fragmentSource)]) {
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const cameraTime = gl.getUniformLocation(program, "u_time");
  gl.uniform1i(gl.getUniformLocation(program, "u_checker"), 0);

  const ground = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ground);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -70, 4, 70, 4, -70, -120,
    -70, -120, 70, 4, 70, -120,
  ]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const pixels = new Uint8Array(baseBytes);
  for (let y = 0; y < textureSize; y++) {
    for (let x = 0; x < textureSize; x++) {
      const offset = (y * textureSize + x) * 4;
      const value = ((x >> 3) ^ (y >> 3)) & 1 ? 238 : 24;
      pixels.set([value, value, value, 255], offset);
    }
  }
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 11, gl.RGBA8, textureSize, textureSize);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, textureSize, textureSize, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.clearColor(0.69, 0.77, 0.81, 1);

  function draw() {
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function showPose(seconds) {
    time.value = seconds;
    byId("seconds").value = Number(time.value).toFixed(3) + " s";
    gl.uniform1f(cameraTime, Number(time.value));
    gl.clear(gl.COLOR_BUFFER_BIT);
    draw();
  }

  function applyFilter() {
    const minFilter = filter.value === "mip" ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    showPose(Number(time.value));
  }

  filter.addEventListener("change", applyFilter);
  time.addEventListener("input", () => showPose(Number(time.value)));
  let replayFrame = 0;
  byId("replay").addEventListener("click", () => {
    cancelAnimationFrame(replayFrame);
    let startTime;
    const replay = (now) => {
      startTime ??= now;
      const seconds = Math.min(6, (now - startTime) / 1000);
      showPose(seconds);
      if (seconds < 6) replayFrame = requestAnimationFrame(replay);
    };
    replayFrame = requestAnimationFrame(replay);
  });

  byId("measure").addEventListener("click", async () => {
    cancelAnimationFrame(replayFrame);
    controls.disabled = true;
    status.textContent = "预热 1 秒，采样 3 秒…";
    record.textContent = "";
    showPose(0);
    const pending = [], gpu = [], raf = [];
    let issued = 0, skipped = 0, disjoint = false, previous;
    let hidden = false;
    const checkVisibility = () => { if (document.hidden) hidden = true; };
    document.addEventListener("visibilitychange", checkVisibility);
    try {
      const startTime = await nextFrame();
      for (let now = startTime; !hidden && !gl.isContextLost(); now = await nextFrame()) {
        const elapsed = now - startTime;
        if (timer && !disjoint) {
          disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT);
          if (disjoint) gpu.length = 0;
          while (!disjoint && pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
            const query = pending.shift();
            gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
            gl.deleteQuery(query);
          }
        }
        if (elapsed >= 4000) {
          if (disjoint || !pending.length || elapsed >= 5000) break;
          continue;
        }
        let query = null;
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (elapsed >= 1000) {
          if (previous !== undefined) raf.push(now - previous);
          previous = now;
          if (timer && !disjoint) {
            query = pending.length < 32 ? gl.createQuery() : null;
            if (query) {
              gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
              issued++;
            } else skipped++;
          }
        }
        draw();
        if (query) {
          gl.endQuery(timer.TIME_ELAPSED_EXT);
          pending.push(query);
        }
      }
      if (!raf.length || hidden || gl.isContextLost()) throw new Error("测量中断，请保持页面可见并重试。");
      record.textContent = JSON.stringify({
        timestamp: new Date().toISOString(),
        browser: navigator.userAgent,
        viewportCss: `${innerWidth}x${innerHeight}`,
        canvasCss: `${canvas.clientWidth}x${canvas.clientHeight}`,
        drawingBuffer: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`,
        devicePixelRatio: window.devicePixelRatio,
        filter: filter.value === "mip" ? "LINEAR_MIPMAP_NEAREST" : "LINEAR",
        texture: { format: "RGBA8", size: textureSize, levels: 11, baseBytes, mipBytes },
        cameraTimeSeconds: 0,
        drawCallsPerFrame: 1,
        trianglesPerFrame: 2,
        protocol: "1s warmup, 3s sample; GPU query brackets drawArrays",
        raf: summarize(raf),
        gpu: { disjoint, issued, skipped, pendingAtEnd: pending.length, ...summarize(gpu) },
      }, null, 2);
      status.textContent = timer ? "测量完成。" : "当前环境不支持 GPU 计时。";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      for (const query of pending) gl.deleteQuery(query);
      document.removeEventListener("visibilitychange", checkVisibility);
      controls.disabled = gl.isContextLost();
    }
  });

  applyFilter();
  controls.disabled = false;
  status.textContent = timer ? "可开始测量或重放轨迹。" : "当前环境不支持 GPU 计时。";
}

try {
  start();
} catch (error) {
  status.textContent = error.message;
  console.error(error);
}
