import * as THREE from "three";

const byId = (id) => document.getElementById(id);

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas: byId("scene"), antialias: true });
  renderer.setSize(640, 400, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe3e8d9);
  const camera = new THREE.OrthographicCamera(-6.4, 6.4, 4, -4, 0.1, 40);
  camera.position.z = 12;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x455446, 2));
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(3, 5, 8);
  scene.add(sun);

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshLambertMaterial({ color: 0x37806f });
  const offsets = [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]];
  const individual = new THREE.Group();
  for (const [x, y] of offsets) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, 0);
    individual.add(mesh);
  }
  const batch = new THREE.InstancedMesh(geometry, material, offsets.length);
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(individual, batch);

  const mode = byId("mode");
  const readout = byId("readout");
  const transform = new THREE.Matrix4();
  let pose;

  function render() {
    batch.visible = mode.value === "instanced";
    individual.visible = !batch.visible;
    renderer.render(scene, camera);
    const { calls, triangles } = renderer.info.render;
    readout.textContent = `${pose} / ${calls} draw calls / ${triangles} triangles`;
  }

  function place(label, centerX, batchOriginX) {
    pose = label;
    individual.position.x = centerX;
    batch.position.x = batchOriginX;
    // 两种模式保持相同的目标世界坐标。
    for (let i = 0; i < offsets.length; i++) {
      const [x, y] = offsets[i];
      transform.makeTranslation(centerX - batchOriginX + x, y, 0);
      batch.setMatrixAt(i, transform);
    }
    batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingSphere();
    render();
  }

  const reset = () => place("Start", -2.5, 0);
  byId("move").addEventListener("click", () => place("Destination", 2.5, 16));
  byId("outside").addEventListener("click", () => place("Offscreen", 20, 20));
  byId("reset").addEventListener("click", reset);
  mode.addEventListener("change", render);
  reset();
  byId("controls").disabled = false;
}

try {
  start();
} catch (error) {
  byId("readout").textContent = "Could not start the experiment. See the browser console.";
  console.error(error);
}
