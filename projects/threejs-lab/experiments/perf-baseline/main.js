import * as THREE from "three";

const byId = (id) => document.getElementById(id);
// 间距 0.65：最坏深度 z=+0.6 处视锥半宽约 18.95、半高约 11.84，
// 57×36 网格半宽 18.2、半高 11.4，全部立方体中心始终在视锥内，draw calls 随档位严格增长
const WALL_SPACING = 0.65;

function start() {
  const canvas = byId("scene");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  const aspect = 640 / 400;
  const resolutionInput = byId("resolution");
  function updateResolution() {
    const width = Number(resolutionInput.value);
    renderer.setSize(width, width / aspect, false);
  }
  resolutionInput.addEventListener("change", updateResolution);
  updateResolution();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14110d);

  const camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 200);
  camera.position.set(0, 0, 26);

  scene.add(new THREE.DirectionalLight(0xffffff, 3));
  scene.children[0].position.set(3, 4, 5);
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));

  // 两种绘制方式共享同一份几何体和材质。
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshLambertMaterial({ color: 0xff9d45 });
  const wall = new THREE.Group();
  scene.add(wall);

  const cubeCountInput = byId("cube-count");
  const drawModeInput = byId("draw-mode");
  const animateInput = byId("animate");

  // 固定的位置池：57×36 网格复制成三层，向 -Z 分别偏移 0、2、4。
  // 越远离相机视锥截面越宽，原 XY 范围在后两层也全部落入视锥。
  // 滑块只控制启用前 N 个，任意档位下每个立方体的位置都不变，跨档位可比
  const POOL_COLS = 57;
  const POOL_ROWS = 36;
  const LAYER_SIZE = POOL_COLS * POOL_ROWS; // 2052
  const LAYER_Z_OFFSETS = [0, -2, -4];
  const POSITION_COUNT = LAYER_SIZE * LAYER_Z_OFFSETS.length; // 6156，覆盖滑块上限 6000

  function layoutPositions() {
    const positions = [];
    for (let layer = 0; layer < LAYER_Z_OFFSETS.length; layer++) {
      for (let i = 0; i < LAYER_SIZE; i++) {
        const col = i % POOL_COLS;
        const row = Math.floor(i / POOL_COLS);
        positions.push([
          (col - (POOL_COLS - 1) / 2) * WALL_SPACING,
          (row - (POOL_ROWS - 1) / 2) * WALL_SPACING,
          LAYER_Z_OFFSETS[layer] + ((i * 7) % 5) * 0.3 - 0.6, // 固定的伪随机 Z 抖动，可复现
        ]);
      }
    }
    return positions;
  }

  // 用确定性 Fisher-Yates 打乱各层内部的启用顺序，让任意前 N 个位置均匀分布，
  // 避免行优先填充导致小档位挤在顶部几行、各档位遮挡特性不可比。
  // 逐层打乱再拼接：前 2052 个启用顺序与单层布局完全一致，旧测量仍可比
  function shuffledOrder(start, length) {
    const order = Array.from({ length }, (_, i) => start + i);
    let seed = 1234567;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    return order;
  }

  const POSITIONS = layoutPositions();
  const ENABLE_ORDER = LAYER_Z_OFFSETS.flatMap((_, layer) =>
    shuffledOrder(layer * LAYER_SIZE, LAYER_SIZE)
  );
  const SPINS = ENABLE_ORDER.map((_, i) => 0.4 + ((i * 13) % 10) / 10);
  const PHASES = ENABLE_ORDER.map((_, i) => (i * 7) % (Math.PI * 2));

  const instanceTransform = new THREE.Matrix4();
  let batch = null;
  let mergedGeometry = null;
  let buildCpuMs = 0;
  let cubeCount = 0;
  let poseTime = null;

  function rotationAt(i) {
    return poseTime === null ? 0 : poseTime * SPINS[i] + PHASES[i];
  }

  function updateInstances() {
    for (let i = 0; i < cubeCount; i++) {
      const [x, y, z] = POSITIONS[ENABLE_ORDER[i]];
      instanceTransform.makeRotationY(rotationAt(i)).setPosition(x, y, z);
      batch.setMatrixAt(i, instanceTransform);
    }
    // 写完所有实例再统一标记上传；不重传立方体的顶点、法线和索引。
    batch.instanceMatrix.needsUpdate = true;
  }

  function mergeCubes() {
    const sourcePosition = geometry.getAttribute("position");
    const sourceNormal = geometry.getAttribute("normal");
    const sourceUv = geometry.getAttribute("uv");
    const sourceIndex = geometry.index;
    const vertexCount = cubeCount * sourcePosition.count;
    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const IndexArray = vertexCount > 65535 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(cubeCount * sourceIndex.count);
    const vector = new THREE.Vector3();

    for (let i = 0; i < cubeCount; i++) {
      const [x, y, z] = POSITIONS[ENABLE_ORDER[i]];
      instanceTransform.makeRotationY(rotationAt(i));
      const baseVertex = i * sourcePosition.count;
      for (let j = 0; j < sourcePosition.count; j++) {
        const offset = (baseVertex + j) * 3;
        vector.fromBufferAttribute(sourcePosition, j).applyMatrix4(instanceTransform);
        positions[offset] = vector.x + x;
        positions[offset + 1] = vector.y + y;
        positions[offset + 2] = vector.z + z;
        vector.fromBufferAttribute(sourceNormal, j).applyMatrix4(instanceTransform);
        vector.toArray(normals, offset);
      }
      uvs.set(sourceUv.array, baseVertex * 2);
      for (let j = 0; j < sourceIndex.count; j++) {
        indices[i * sourceIndex.count + j] = baseVertex + sourceIndex.getX(j);
      }
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    merged.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
    merged.computeBoundingSphere();
    return merged;
  }

  function rebuild() {
    const isMerged = drawModeInput.value === "merged";
    animateInput.disabled = isMerged;
    if (isMerged) animateInput.checked = false;
    wall.clear();
    if (batch) batch.dispose();
    if (mergedGeometry) mergedGeometry.dispose();
    batch = null;
    mergedGeometry = null;
    cubeCount = cubeCountInput.valueAsNumber;
    const buildStart = performance.now();
    if (isMerged) {
      mergedGeometry = mergeCubes();
      wall.add(new THREE.Mesh(mergedGeometry, material));
    } else if (drawModeInput.value === "instanced") {
      batch = new THREE.InstancedMesh(geometry, material, cubeCount);
      batch.instanceMatrix.setUsage(animateInput.checked ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage);
      updateInstances();
      // 立方体绕自身中心转动，包围球不变；只在重建批次时重新计算。
      batch.computeBoundingSphere();
      wall.add(batch);
    } else {
      for (let i = 0; i < cubeCount; i++) {
        const [x, y, z] = POSITIONS[ENABLE_ORDER[i]];
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.rotation.y = rotationAt(i);
        wall.add(mesh);
      }
    }
    buildCpuMs = performance.now() - buildStart;
    byId("cube-count-value").textContent = String(cubeCount);
  }

  cubeCountInput.addEventListener("input", rebuild);
  drawModeInput.addEventListener("change", rebuild);
  rebuild();

  // ---- GPU 计时：EXT_disjoint_timer_query_webgl2 异步查询 ----
  // 查询结果只能轮询等待、无法同步读取：CPU 提交命令时 GPU 尚未执行完，
  // 结果就绪通常滞后数帧——这个 API 形态本身就是 CPU/GPU 流水重叠的证据
  const gl = renderer.getContext();
  const timerExt = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const gpuPending = []; // 已提交未收割的查询，按提交顺序排列
  const gpuSamples = []; // { t, gpuMs }，t 为收割时刻；稳态窗口下与帧时刻仅差数帧
  let gpuDisjointCount = 0;

  function harvestGpuQueries() {
    if (!timerExt || gpuPending.length === 0) return;
    const disjoint = gl.getParameter(timerExt.GPU_DISJOINT_EXT);
    while (gpuPending.length > 0) {
      const query = gpuPending[0];
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      const nanoseconds = gl.getQueryParameter(query, gl.QUERY_RESULT);
      gl.deleteQuery(query);
      gpuPending.shift();
      if (disjoint) {
        gpuDisjointCount++; // disjoint 期间的结果不可靠，整段丢弃
      } else {
        gpuSamples.push({ t: performance.now(), gpuMs: nanoseconds / 1e6 });
      }
    }
    if (gpuSamples.length > 1200) gpuSamples.splice(0, gpuSamples.length - 1200);
  }

  // ---- 测量：rAF 帧间隔、render() 的 CPU 耗时、renderer.info 计数 ----
  const fpsEl = byId("ro-fps");
  const cpuEl = byId("ro-cpu");
  const frameEl = byId("ro-frame");
  const callsEl = byId("ro-calls");
  const trisEl = byId("ro-tris");
  const programsEl = byId("ro-programs");

  let frameCount = 0;
  let fpsWindowStart = performance.now();
  let lastFrameTime = performance.now();
  let frameMsEMA = 0;
  let cpuMsEMA = 0;

  // 采样状态：null 表示不在测量
  let sampling = null;
  const controls = byId("controls");

  function measureFrame(frameMs, cpuMs, callbackMs) {
    if (!sampling) return;
    sampling.frames.push({ frameMs, cpuMs, callbackMs, t: performance.now() });
  }

  byId("measure").addEventListener("click", () => {
    if (sampling) return;
    controls.disabled = true;
    byId("record").textContent = "Warming up for 1s, then sampling for 3s...";
    sampling = { frames: [], warmupEnd: performance.now() + 1000, sampleEnd: performance.now() + 4000 };
  });

  function finishMeasurement() {
    const { warmupEnd, sampleEnd } = sampling;
    const sampled = sampling.frames.filter((f) => f.t >= warmupEnd && f.t <= sampleEnd);
    sampling = null;
    controls.disabled = false;
    if (sampled.length < 10) {
      byId("record").textContent = "Not enough frames sampled — is the tab visible?";
      return;
    }
    const frameTimes = sampled.map((f) => f.frameMs).sort((a, b) => a - b);
    const cpuTimes = sampled.map((f) => f.cpuMs).sort((a, b) => a - b);
    const callbackTimes = sampled.map((f) => f.callbackMs).sort((a, b) => a - b);
    const gpuTimes = gpuSamples
      .filter((s) => s.t >= warmupEnd && s.t <= sampleEnd)
      .map((s) => s.gpuMs)
      .sort((a, b) => a - b);
    const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const pct = (xs, p) => xs[Math.min(xs.length - 1, Math.floor(xs.length * p))];
    // 8.33 ms 是以 180 Hz 为参考的长间隔阈值。
    const missedRefreshPct = (sampled.filter((f) => f.frameMs >= 8.33).length / sampled.length) * 100;
    const info = renderer.info;
    const record = {
      timestamp: new Date().toISOString(),
      threeVersion: THREE.REVISION,
      browser: navigator.userAgent,
      viewportCss: `${canvas.clientWidth}x${canvas.clientHeight}`,
      drawingBuffer: `${renderer.domElement.width}x${renderer.domElement.height}`,
      devicePixelRatio: window.devicePixelRatio,
      scene: {
        cubes: cubeCount,
        drawMode: drawModeInput.value,
        animateRotations: animateInput.checked,
        frozenPoseSeconds: animateInput.checked ? null : poseTime,
        sharedGeometryAndMaterial: true,
        lights: "1 directional + 1 ambient, no shadows",
      },
      buffers: (() => {
        const drawnGeometry = mergedGeometry ?? geometry;
        const index = drawnGeometry.index;
        return {
          vertices: drawnGeometry.getAttribute("position").count,
          indices: index.count,
          indexType: index.array.constructor.name,
          geometryBytes: Object.values(drawnGeometry.attributes)
            .reduce((bytes, attribute) => bytes + attribute.array.byteLength, index.array.byteLength),
          instanceMatrixBytes: batch?.instanceMatrix.array.byteLength ?? 0,
        };
      })(),
      protocol: "1s warmup, 3s sampling, rAF timestamps; GPU time via async timer query, disjoint frames dropped",
      result: {
        framesSampled: sampled.length,
        buildCpuMs: +buildCpuMs.toFixed(2),
        avgFps: +(1000 / avg(frameTimes)).toFixed(1),
        avgFrameMs: +avg(frameTimes).toFixed(2),
        p95FrameMs: +pct(frameTimes, 0.95).toFixed(2),
        maxFrameMs: +frameTimes[frameTimes.length - 1].toFixed(2),
        missedRefreshPct: +missedRefreshPct.toFixed(1),
        avgRenderCpuMs: +avg(cpuTimes).toFixed(2),
        p95RenderCpuMs: +pct(cpuTimes, 0.95).toFixed(2),
        avgCallbackCpuMs: +avg(callbackTimes).toFixed(2),
        p95CallbackCpuMs: +pct(callbackTimes, 0.95).toFixed(2),
        gpuTimer: timerExt ? "EXT_disjoint_timer_query_webgl2" : "unavailable",
        gpuSamplesValid: gpuTimes.length,
        avgGpuMs: gpuTimes.length ? +avg(gpuTimes).toFixed(2) : null,
        p95GpuMs: gpuTimes.length ? +pct(gpuTimes, 0.95).toFixed(2) : null,
        drawCallsPerFrame: info.render.calls,
        trianglesPerFrame: info.render.triangles,
        shaderPrograms: info.programs.length,
      },
    };
    byId("record").textContent = JSON.stringify(record, null, 2);
  }

  function animate(timeMs) {
    const callbackStart = performance.now();
    const frameMs = callbackStart - lastFrameTime;
    lastFrameTime = callbackStart;

    if (animateInput.checked) {
      poseTime = timeMs * 0.001;
      if (batch) {
        updateInstances();
      } else {
        for (let i = 0; i < cubeCount; i++) {
          wall.children[i].rotation.y = rotationAt(i);
        }
      }
    }

    // GPU 查询区间包住 render() 提交的全部 GL 命令；cpuMs 仍只测 render() 本身
    let gpuQuery = null;
    if (timerExt) {
      gpuQuery = gl.createQuery();
      gl.beginQuery(timerExt.TIME_ELAPSED_EXT, gpuQuery);
    }
    const cpuStart = performance.now();
    renderer.render(scene, camera);
    const cpuMs = performance.now() - cpuStart;
    if (gpuQuery) {
      gl.endQuery(timerExt.TIME_ELAPSED_EXT);
      gpuPending.push(gpuQuery);
    }
    harvestGpuQueries();

    frameMsEMA = frameMsEMA === 0 ? frameMs : frameMsEMA * 0.9 + frameMs * 0.1;
    cpuMsEMA = cpuMsEMA === 0 ? cpuMs : cpuMsEMA * 0.9 + cpuMs * 0.1;
    const now = performance.now();
    measureFrame(frameMs, cpuMs, now - callbackStart);

    frameCount++;
    if (now - fpsWindowStart >= 500) {
      fpsEl.textContent = ((frameCount * 1000) / (now - fpsWindowStart)).toFixed(1);
      frameCount = 0;
      fpsWindowStart = now;
      cpuEl.textContent = cpuMsEMA.toFixed(2);
      frameEl.textContent = frameMsEMA.toFixed(2);
      callsEl.textContent = String(renderer.info.render.calls);
      trisEl.textContent = String(renderer.info.render.triangles);
      programsEl.textContent = String(renderer.info.programs.length);
    }

    if (sampling && now > sampling.sampleEnd) finishMeasurement();
    requestAnimationFrame(animate);
  }

  controls.disabled = false;
  byId("status").textContent = "Ready. Change one setting per run and keep this tab visible while measuring.";
  requestAnimationFrame(animate);
}

try {
  start();
} catch (error) {
  byId("status").textContent = error.message;
  console.error(error);
}
