const vertexSource = `#version 300 es
uniform float u_depth;
void main() {
  vec2 corners[3] = vec2[3](vec2(-1, -1), vec2(3, -1), vec2(-1, 3));
  gl_Position = vec4(corners[gl_VertexID], u_depth, 1);
}`;

const fragmentSources = {
  light: `#version 300 es
precision highp float;
uniform float u_alpha;
out vec4 color;
void main() {
  color = vec4(0.20, 0.36, 0.26, u_alpha);
}`,
  heavy: `#version 300 es
precision highp float;
uniform vec2 u_size;
uniform float u_alpha;
out vec4 color;
void main() {
  vec2 p = gl_FragCoord.xy / u_size;
  for (int i = 0; i < 32; i++) {
    p = sin(p.yx * vec2(2.7, 3.1) + float(i) * 0.13);
  }
  color = vec4(0.20 + 0.19 * p.x, 0.36 + 0.22 * p.y, 0.26, u_alpha);
}`,
};

const coverageModes = {
  single: { layers: 1, depthTest: false, depthWrite: false, blend: false, alpha: 1 },
  depth: { layers: 8, depthTest: true, depthWrite: true, blend: false, alpha: 0.5 },
  overwrite: { layers: 8, depthTest: true, depthWrite: false, blend: false, alpha: 0.5 },
  blend: { layers: 8, depthTest: true, depthWrite: false, blend: true, alpha: 0.5 },
};

const byId = (id) => document.getElementById(id);
const status = byId("status");

function start() {
  const canvas = byId("scene");
  const gl = canvas.getContext("webgl2", { antialias: false, depth: true, alpha: false });
  if (!gl) throw new Error("WebGL 2 is unavailable.");

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  const vertex = compile(gl.VERTEX_SHADER, vertexSource);
  const programs = {};
  for (const [name, source] of Object.entries(fragmentSources)) {
    const fragment = compile(gl.FRAGMENT_SHADER, source);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.deleteShader(fragment);
    programs[name] = {
      program,
      size: gl.getUniformLocation(program, "u_size"),
      depth: gl.getUniformLocation(program, "u_depth"),
      alpha: gl.getUniformLocation(program, "u_alpha"),
    };
  }
  gl.deleteShader(vertex);

  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const coverageInput = byId("coverage");
  const shader = byId("shader");
  const resolution = byId("resolution");
  const controls = byId("controls");
  const record = byId("record");
  const idleMessage = timer ? "Ready. Keep the tab visible while measuring." :
    "GPU timer unavailable. Frame intervals can still be recorded.";
  let run = null;
  let coverage;
  let depthLocation;

  function prepareFrame() {
    if (!coverage.depthTest) return;
    // 深度清除也受写入掩码控制，所有档位都要从相同的深度值开始。
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthMask(coverage.depthWrite);
  }

  function draw() {
    if (!coverage.depthTest) {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    // 在裁剪空间里按近到远提交；三组使用相同的深度和绘制次序。
    for (let i = 0; i < coverage.layers; i++) {
      gl.uniform1f(depthLocation, -0.75 + i * 0.2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  function applySettings() {
    const bufferWidth = Number(resolution.value);
    if (canvas.width !== bufferWidth) {
      canvas.width = bufferWidth;
      canvas.height = bufferWidth * 5 / 8;
    }
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const { program, size, depth, alpha } = programs[shader.value];
    coverage = coverageModes[coverageInput.value];
    depthLocation = depth;
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);
    if (size !== null) gl.uniform2f(size, width, height);
    gl.uniform1f(alpha, coverage.alpha);
    gl.uniform1f(depth, 0);
    if (coverage.depthTest) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
    if (coverage.blend) gl.enable(gl.BLEND);
    else gl.disable(gl.BLEND);
    gl.depthFunc(gl.LESS);
    gl.clearDepth(1);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    byId("scene-info").textContent = coverage.depthTest
      ? "8 draws / 8 triangles / near to far / alpha 0.5"
      : "1 draw / 1 triangle / no multisampling";
    prepareFrame();
    draw();
  }

  function summarize(samples) {
    if (!samples.length) return { avgMs: null, p95Ms: null };
    samples.sort((a, b) => a - b);
    return {
      avgMs: +(samples.reduce((sum, ms) => sum + ms, 0) / samples.length).toFixed(4),
      p95Ms: +samples[Math.ceil(samples.length * 0.95) - 1].toFixed(4),
    };
  }

  function finish(message) {
    cancelAnimationFrame(run.nextFrame);
    for (const query of run.pending) gl.deleteQuery(query);
    if (message) {
      record.textContent = message;
    } else {
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      record.textContent = JSON.stringify({
        timestamp: new Date().toISOString(),
        browser: navigator.userAgent,
        devicePixelRatio: window.devicePixelRatio,
        viewportCss: `${window.innerWidth}x${window.innerHeight}`,
        canvasCss: `${canvas.clientWidth}x${canvas.clientHeight}`,
        drawingBuffer: `${width}x${height}`,
        coveredPixels: width * height,
        shader: shader.value,
        coverage: { mode: coverageInput.value, ...coverage },
        drawCallsPerFrame: coverage.layers,
        trianglesPerFrame: coverage.layers,
        protocol: coverage.depthTest
          ? "1s warmup, 3s sample; GPU query brackets all eight draws after the clear"
          : "1s warmup, 3s sample; GPU queries bracket drawArrays only",
        raf: { samples: run.intervals.length, ...summarize(run.intervals) },
        gpu: {
          timer: timer ? "EXT_disjoint_timer_query_webgl2" : null,
          disjoint: run.disjoint,
          issued: run.issued,
          skipped: run.skipped,
          pendingAtEnd: run.pending.length,
          samples: run.gpu.length,
          ...summarize(run.gpu),
        },
      }, null, 2);
    }
    run = null;
    controls.disabled = gl.isContextLost();
    status.textContent = controls.disabled ? "WebGL context lost. Reload the page." : idleMessage;
  }

  function frame(now) {
    if (!run) return;
    if (run.start === null) run.start = now;
    const elapsed = now - run.start;

    if (timer && !run.disjoint) {
      // 发生 disjoint 后，此次采样的 GPU 结果全部作废，rAF 计时仍可保留。
      if (gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        run.disjoint = true;
        run.gpu.length = 0;
        for (const query of run.pending) gl.deleteQuery(query);
        run.pending.length = 0;
      }
      while (run.pending.length && gl.getQueryParameter(run.pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const query = run.pending.shift();
        run.gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(query);
      }
    }

    if (elapsed >= 4000) {
      if (!run.pending.length || elapsed >= 5000) finish();
      else run.nextFrame = requestAnimationFrame(frame);
      return;
    }

    prepareFrame();
    let query = null;
    if (elapsed >= 1000) {
      if (run.previousSample !== null) run.intervals.push(now - run.previousSample);
      else status.textContent = "Sampling...";
      run.previousSample = now;
      // 只为采样窗口内提交的绘制发查询，限制排队数量，绝不等待 GPU。
      if (timer && !run.disjoint) {
        query = run.pending.length < 32 ? gl.createQuery() : null;
        if (query) {
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
          run.issued++;
        } else {
          run.skipped++;
        }
      }
    }
    draw();
    if (query) {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      run.pending.push(query);
    }
    run.nextFrame = requestAnimationFrame(frame);
  }

  byId("measure").addEventListener("click", () => {
    controls.disabled = true;
    record.textContent = "Measurement in progress.";
    status.textContent = "Warming up...";
    run = { start: null, previousSample: null, intervals: [], pending: [], gpu: [], issued: 0, skipped: 0, disjoint: false };
    run.nextFrame = requestAnimationFrame(frame);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && run) finish("Measurement cancelled: the tab was hidden.");
  });
  canvas.addEventListener("webglcontextlost", () => {
    if (run) finish("Measurement cancelled: the WebGL context was lost.");
    controls.disabled = true;
    status.textContent = "WebGL context lost. Reload the page.";
  });
  shader.addEventListener("change", applySettings);
  resolution.addEventListener("change", applySettings);
  coverageInput.addEventListener("change", applySettings);
  applySettings();
  controls.disabled = false;
  status.textContent = idleMessage;
}

try {
  start();
} catch (error) {
  status.textContent = "Could not start the WebGL 2 experiment. See the browser console.";
  console.error(error);
}
