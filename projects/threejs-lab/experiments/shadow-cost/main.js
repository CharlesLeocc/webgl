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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setSize(640, 400, false);
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const gl = renderer.getContext();
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdce5d5);
  const camera = new THREE.OrthographicCamera(-9.6, 9.6, 6, -6, 0.1, 60);
  camera.position.set(13, 15, 16);
  camera.lookAt(0, 0, 0);

  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(-7, 10, 3);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 0.5, far: 35 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.02;
  scene.add(sun, new THREE.AmbientLight(0xffffff, 0.65));

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(19, 14), new THREE.MeshLambertMaterial({ color: 0xe5d7ae }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let shadowCalls = 0;
  const geometry = new THREE.BoxGeometry();
  const material = new THREE.MeshLambertMaterial({ color: 0x52685a });
  const casterTriangles = geometry.index.count / 3;
  for (let i = 0; i < 24; i++) {
    const block = new THREE.Mesh(geometry, material);
    const height = 0.75 + (i % 5) * 0.35;
    block.scale.set(0.85, height, 0.85);
    block.position.set((i % 8 - 3.5) * 1.5, height / 2, (Math.floor(i / 8) - 1) * 2.3);
    block.rotation.y = i * 0.21;
    block.castShadow = true;
    block.onAfterShadow = () => shadowCalls++;
    scene.add(block);
  }

  const mode = byId("mode");
  const controls = byId("controls");
  const idle = timer ? "Ready. Keep this tab visible while measuring." : "GPU timer unavailable on this device.";

  function renderFrame() {
    shadowCalls = 0;
    renderer.render(scene, camera);
  }

  function drawCounts() {
    const { calls, triangles } = renderer.info.render;
    return { calls, triangles, shadowCalls, shadowTriangles: shadowCalls * casterTriangles };
  }

  function applyMode() {
    const enabled = mode.value !== "off";
    const size = mode.value === "half" ? 512 : 1024;
    const shadow = sun.shadow;
    // r187 不会仅因 mapSize 变化而重建已有的阴影目标。
    if (shadow.map && (!enabled || shadow.map.width !== size)) {
      shadow.map.dispose();
      shadow.map = null;
    }
    renderer.shadowMap.enabled = enabled;
    sun.castShadow = enabled;
    shadow.mapSize.set(size, size);
    shadow.autoUpdate = mode.value !== "reuse";
    shadow.needsUpdate = enabled;
    renderFrame();
    if (mode.value === "reuse") renderFrame();
    const { calls } = drawCounts();
    byId("counts").textContent = `${calls} total draws / ${shadowCalls} shadow draws in steady state`;
  }

  byId("measure").addEventListener("click", async () => {
    controls.disabled = true;
    const record = byId("record");
    const pending = [];
    const gpu = [];
    const raf = [];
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
        if (elapsed >= 4000) {
          if (!pending.length || elapsed >= 5000) break;
          continue;
        }
        const sampling = elapsed >= 1000;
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
        renderFrame();
        if (query) {
          gl.endQuery(timer.TIME_ELAPSED_EXT);
          pending.push(query);
        }
        if (sampling) counts = drawCounts();
      }
      if (cancelled || gl.isContextLost() || !raf.length) {
        record.textContent = "Measurement cancelled or incomplete. Keep this tab visible and retry.";
        return;
      }
      const map = sun.shadow.map;
      record.textContent = JSON.stringify({
        timestamp: new Date().toISOString(),
        threeVersion: THREE.REVISION,
        browser: navigator.userAgent,
        viewportCss: `${window.innerWidth}x${window.innerHeight}`,
        canvasCss: `${canvas.clientWidth}x${canvas.clientHeight}`,
        drawingBuffer: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`,
        devicePixelRatio: window.devicePixelRatio,
        mode: mode.value,
        shadowMap: map ? `${map.width}x${map.height}` : null,
        shadowFilter: "PCF",
        countsLastSampledFrame: counts,
        protocol: "1s warmup, 3s sample; GPU query brackets the complete renderer.render()",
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

  mode.addEventListener("change", applyMode);
  applyMode();
  controls.disabled = false;
  status.textContent = idle;
}

try {
  start();
} catch (error) {
  status.textContent = "Could not start the shadow experiment. See the browser console.";
  console.error(error);
}
