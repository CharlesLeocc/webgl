import * as THREE from "three";

const byId = (id) => document.getElementById(id);
const status = byId("status");
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

function summarize(values) {
  if (!values.length) return { samples: 0, avgMs: null, p95Ms: null };
  values.sort((a, b) => a - b);
  return {
    samples: values.length,
    avgMs: +(values.reduce((sum, ms) => sum + ms, 0) / values.length).toFixed(4),
    p95Ms: +values[Math.ceil(values.length * 0.95) - 1].toFixed(4),
  };
}

function start() {
  const canvas = byId("scene");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setSize(640, 400, false);
  const gl = renderer.getContext();
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x202a32);
  const camera = new THREE.PerspectiveCamera(50, 640 / 400, 0.1, 60);
  const high = new THREE.IcosahedronGeometry(1, 3);
  const low = new THREE.IcosahedronGeometry(1, 1);
  const material = new THREE.MeshLambertMaterial({ color: 0x96dbc0, flatShading: false });
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(-3, 5, 3);
  scene.add(light, new THREE.AmbientLight(0xffffff, 0.75));

  const nearCount = 100;
  const farCount = 900;
  const allHigh = new THREE.InstancedMesh(high, material, nearCount + farCount);
  const nearHigh = new THREE.InstancedMesh(high, material, nearCount);
  const farLow = new THREE.InstancedMesh(low, material, farCount);
  const radius = 0.22;
  const matrix = new THREE.Matrix4().makeScale(radius, radius, radius);
  const focalPixels = 200 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

  // Convert fixed screen-grid centers to world-space points at each depth.
  for (let i = 0; i < nearCount + farCount; i++) {
    const near = i < nearCount;
    const j = near ? i : i - nearCount;
    const columns = near ? 20 : 45;
    const x = (near ? 54 : 34) + (j % columns) * (near ? 28 : 13);
    const y = (near ? 280 : 24) + Math.floor(j / columns) * (near ? 23 : 12);
    const depth = near ? 12 : 24;
    matrix.setPosition((x - 320) * depth / focalPixels, (200 - y) * depth / focalPixels, -depth);
    allHigh.setMatrixAt(i, matrix);
    (near ? nearHigh : farLow).setMatrixAt(j, matrix);
  }
  for (const mesh of [allHigh, nearHigh, farLow]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
  scene.add(allHigh, nearHigh, farLow);

  const movingHigh = new THREE.InstancedMesh(high, material, nearCount + farCount);
  const movingLow = new THREE.InstancedMesh(low, material, nearCount + farCount);
  const positions = [];
  const highLevel = new Uint8Array(nearCount + farCount);
  for (let i = 0; i < nearCount + farCount; i++) {
    const test = i < nearCount;
    const j = test ? i : i - nearCount;
    const columns = test ? 10 : 45;
    const spacingX = test ? 0.54 : 0.85;
    const spacingY = test ? 0.49 : 0.66;
    const depth = test ? 14 : 38;
    const x = (j % columns - (columns - 1) / 2) * spacingX;
    const y = ((test ? 4.5 : 9.5) - Math.floor(j / columns)) * spacingY;
    positions.push(new THREE.Vector3(x, y, -depth));
  }
  for (const mesh of [movingHigh, movingLow]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 两条相机路径上的全部球都在视锥内，批次数只随选级变化。
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  const track = byId("track");
  const mode = byId("mode");
  const seek = byId("seek");
  const controls = byId("controls");
  const duration = 6;
  const idle = timer ? "可开始测量，请保持页面可见。" : "当前设备不支持 GPU 计时。";
  const choices = {
    fixed: [["all-high", "A · 1000 个高模"], ["split", "B · 100 高模 + 900 低模"]],
    cross: [["all-high", "全高模"], ["hysteresis", "动态 LOD · 20/24 px 滞回"]],
    hover: [["single", "22 px 单阈值"], ["hysteresis", "20/24 px 滞回"]],
  };

  function moveCamera(seconds) {
    // 以投影直径定义往返轨迹，再反算相机轴向位置。
    const wave = (1 - Math.cos(2 * Math.PI * seconds / (track.value === "hover" ? 1.5 : duration))) / 2;
    const diameter = track.value === "hover" ? 21 + 2 * wave : 13.5 + 13.5 * wave;
    camera.position.z = 2 * radius * focalPixels / diameter - 14;
    return diameter;
  }

  function selectLevels() {
    let switches = 0;
    for (let i = 0; i < positions.length; i++) {
      const diameter = 2 * radius * focalPixels / (camera.position.z - positions[i].z);
      const highNow = mode.value === "single" ? diameter >= 22 :
        highLevel[i] ? diameter >= 20 : diameter > 24;
      if (highNow !== Boolean(highLevel[i])) {
        highLevel[i] = Number(highNow);
        switches++;
      }
    }
    return switches;
  }

  function updateBatches() {
    movingHigh.count = movingLow.count = 0;
    for (let i = 0; i < positions.length; i++) {
      const batch = highLevel[i] ? movingHigh : movingLow;
      matrix.setPosition(positions[i]);
      batch.setMatrixAt(batch.count++, matrix);
    }
    for (const mesh of [movingHigh, movingLow]) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      if (mesh.count > 0) {
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  function resetTrack() {
    camera.position.z = 0;
    const fixed = track.value === "fixed";
    allHigh.visible = fixed && mode.value === "all-high";
    nearHigh.visible = farLow.visible = fixed && mode.value === "split";
    movingHigh.visible = movingLow.visible = !fixed;
    if (!fixed) {
      highLevel.fill(mode.value === "all-high" ? 1 : 0);
      updateBatches();
      moveCamera(0);
    }
  }

  function showPose() {
    resetTrack();
    const seconds = Number(seek.value);
    if (track.value !== "fixed") {
      if (mode.value !== "all-high") {
        // 拖动预览从同一初始级别推进，保留滞回的历史。
        let switches = 0;
        for (let tick = 0; tick < seconds * 120; tick++) {
          moveCamera(tick / 120);
          switches += selectLevels();
        }
        moveCamera(seconds);
        switches += selectLevels();
        if (switches > 0) updateBatches();
      } else moveCamera(seconds);
    }
    renderer.render(scene, camera);
    const { calls, triangles } = renderer.info.render;
    byId("counts").textContent = calls + " 次绘制 / " + triangles.toLocaleString("zh-CN") + " 个三角形";
  }

  function applyTrack() {
    mode.replaceChildren(...choices[track.value].map(([value, label]) => new Option(label, value)));
    byId("seek-label").hidden = track.value === "fixed";
    seek.value = 0;
    showPose();
  }

  byId("measure").addEventListener("click", async () => {
    controls.disabled = true;
    const record = byId("record");
    const pending = [];
    const gpu = [];
    const raf = [];
    const cpu = [];
    const callback = [], selection = [], batchUpdate = [], switchUpdate = [], lowCounts = [];
    const events = [];
    const moving = track.value !== "fixed";
    const adaptive = moving && mode.value !== "all-high";
    const sampleEnd = 1000 + (moving ? duration * 1000 : 3000);
    seek.value = 0;
    resetTrack();
    renderer.render(scene, camera);
    let issued = 0;
    let skipped = 0;
    let disjoint = false;
    let lastSample;
    let counts;
    let cancelled = false;
    const onVisibility = () => { if (document.hidden) cancelled = true; };
    document.addEventListener("visibilitychange", onVisibility);
    status.textContent = "Warming up...";
    record.textContent = "Measurement in progress.";
    try {
      const startTime = await nextFrame();
      for (let now = startTime; !cancelled && !gl.isContextLost(); now = await nextFrame()) {
        const callbackStart = performance.now();
        const elapsed = now - startTime;
        if (timer && !disjoint) {
          // 只读已经就绪的结果；若计时器失效，本次 GPU 样本全部作废。
          disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT);
          if (disjoint) {
            gpu.length = 0;
            for (const query of pending.splice(0)) gl.deleteQuery(query);
          }
          while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
            const query = pending.shift();
            gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
            gl.deleteQuery(query);
          }
        }
        if (elapsed >= sampleEnd) {
          if (!pending.length || elapsed >= sampleEnd + 1000) break;
          continue;
        }
        const sampling = elapsed >= 1000;
        if (moving) {
          const seconds = Math.max(0, (elapsed - 1000) / 1000);
          const diameter = moveCamera(seconds);
          if (adaptive && sampling) {
            const selectionStart = performance.now();
            const switches = selectLevels();
            const updateStart = performance.now();
            selection.push(updateStart - selectionStart);
            if (switches) {
              updateBatches();
              const cost = performance.now() - updateStart;
              switchUpdate.push(cost);
              batchUpdate.push(cost);
              events.push({ seconds, diameter, switches, high: movingHigh.count, low: movingLow.count });
            } else batchUpdate.push(0);
          }
        }
        let query = null;
        if (sampling) {
          if (lastSample === undefined) status.textContent = "Sampling...";
          else raf.push(now - lastSample);
          lastSample = now;
          if (timer && !disjoint) {
            query = pending.length < 32 ? gl.createQuery() : null;
            if (query) {
              gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
              issued++;
            } else skipped++;
          }
        }
        const cpuStart = performance.now();
        renderer.render(scene, camera);
        const cpuMs = performance.now() - cpuStart;
        if (query) {
          gl.endQuery(timer.TIME_ELAPSED_EXT);
          pending.push(query);
        }
        if (sampling) {
          cpu.push(cpuMs);
          const { calls, triangles } = renderer.info.render;
          counts = { calls, triangles };
          if (moving) lowCounts.push(movingLow.count);
          callback.push(performance.now() - callbackStart);
        }
      }
      if (cancelled || gl.isContextLost() || !raf.length) {
        record.textContent = "Measurement cancelled or incomplete. Keep this tab visible and retry.";
        return;
      }
      record.textContent = JSON.stringify({
        timestamp: new Date().toISOString(),
        threeVersion: THREE.REVISION,
        browser: navigator.userAgent,
        viewportCss: `${window.innerWidth}x${window.innerHeight}`,
        canvasCss: `${canvas.clientWidth}x${canvas.clientHeight}`,
        drawingBuffer: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`,
        devicePixelRatio: window.devicePixelRatio,
        mode: mode.value,
        track: track.value,
        trajectory: moving ? {
          seconds: duration,
          testSpheres: nearCount,
          backgroundSpheres: farCount,
          diameterRangePx: track.value === "hover" ? [21, 23] : [13.5, 27],
          thresholdsPx: mode.value === "single" ? [22] : adaptive ? [20, 24] : [],
          initialLevel: adaptive ? "low" : "high",
        } : null,
        scene: { nearCount, farCount, nearDepth: 12, farDepth: 24, radius: 0.22, fov: camera.fov, antialias: false },
        renderCpu: summarize(cpu),
        callbackCpu: summarize(callback),
        selectionCpu: summarize(selection),
        batchUpdateCpu: summarize(batchUpdate),
        switchingFrameUpdateCpu: summarize(switchUpdate),
        totalSwitches: events.reduce((total, event) => total + event.switches, 0),
        peakSwitchesPerFrame: events.reduce((peak, event) => Math.max(peak, event.switches), 0),
        switchEvents: events,
        lowCountRange: moving ? [Math.min(...lowCounts), Math.max(...lowCounts)] : null,
        countsLastSampledFrame: counts,
        protocol: moving ? "1s warmup, 6s trajectory; GPU query brackets renderer.render(), including instance uploads" : "1s warmup, 3s sample; GPU query brackets the complete renderer.render()",
        raf: summarize(raf),
        gpu: { timer: timer ? "EXT_disjoint_timer_query_webgl2" : null, issued, skipped, pendingAtEnd: pending.length, disjoint, ...summarize(gpu) },
      }, null, 2);
    } catch (error) {
      record.textContent = "Measurement failed. See the browser console.";
      console.error(error);
    } finally {
      for (const query of pending) gl.deleteQuery(query);
      document.removeEventListener("visibilitychange", onVisibility);
      controls.disabled = gl.isContextLost();
      status.textContent = controls.disabled ? "WebGL context lost. Reload the page." : idle;
    }
  });

  track.addEventListener("change", applyTrack);
  mode.addEventListener("change", showPose);
  seek.addEventListener("input", showPose);
  applyTrack();
  controls.disabled = false;
  status.textContent = idle;
}

try {
  start();
} catch (error) {
  status.textContent = "无法启动几何 LOD 实验，请查看浏览器控制台。";
  console.error(error);
}
