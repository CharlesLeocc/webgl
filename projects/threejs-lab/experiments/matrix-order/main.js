import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const byId = (id) => document.getElementById(id);
const orders = ["SRT", "STR", "RST", "RTS", "TSR", "TRS"];
const names = { T: "平移", R: "旋转", S: "缩放" };
const defaultOrder = "SRT";
const select = byId("order");
const cameraStart = new THREE.Vector3(5, 2.5, 5);
const defaults = [
  { id: "translate", values: [0, 0, 0], min: -2, max: 2, step: 0.05 },
  { id: "rotate", values: [0, 0, 0], min: -180, max: 180, step: 1 },
  { id: "scale", values: [1, 1, 1], min: 0.25, max: 1.75, step: 0.05 }
];
const params = byId("params");
const brightness = byId("brightness");
const animateTexture = byId("animate-texture");
const lightMode = byId("light-mode");
const beamAngle = byId("beam-angle");
const showBeam = byId("show-beam");
const shaderUniforms = {
  u_brightness: { value: 1 },
  u_textureTime: { value: 0 },
  u_animateTexture: { value: false }
};
const stepButtons = [...params.querySelectorAll("[data-step]")];
let step = 3;

const controls = defaults.map(({ id, values, min, max, step }) =>
  values.map((initial, i) => {
    const axis = "XYZ"[i];
    const row = document.createElement("div");
    row.className = "axis";
    const label = document.createElement("label");
    label.textContent = axis;
    label.htmlFor = `${id}-${axis.toLowerCase()}`;
    const range = document.createElement("input");
    const number = document.createElement("input");
    range.type = "range";
    number.type = "number";
    number.id = label.htmlFor;
    range.setAttribute("aria-label", `${byId(id).querySelector("legend").textContent} ${axis} 滑块`);
    number.setAttribute("aria-label", `${byId(id).querySelector("legend").textContent} ${axis} 数值`);
    for (const input of [range, number]) {
      Object.assign(input, { min, max, step, value: initial, defaultValue: initial });
    }
    range.addEventListener("input", () => { number.value = range.value; update(); });
    number.addEventListener("input", () => {
      if (Number.isFinite(number.valueAsNumber)) {
        range.value = number.value;
        update();
      }
    });
    number.addEventListener("change", () => {
      number.value = range.value;
      update();
    });
    row.append(label, range, number);
    byId(id).append(row);
    return { range, number, initial };
  })
);

const geometry = new THREE.BoxGeometry();
const referenceGeometry = new THREE.EdgesGeometry(geometry);
const markerGeometry = new THREE.SphereGeometry(0.055, 12, 8);

function createFaceMaterials(image, anisotropy) {
  // BoxGeometry 的材质顺序为 +X、−X、+Y、−Y、+Z、−Z。
  return geometry.groups.map(({ materialIndex }) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    context.font = "bold 184px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.strokeStyle = "#21170f";
    context.lineWidth = 14;
    context.lineJoin = "round";
    context.fillStyle = "#fff6df";
    const label = String(materialIndex + 1);
    context.strokeText(label, 256, 266);
    context.fillText(label, 256, 266);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = anisotropy;
    const material = new THREE.MeshLambertMaterial({ map });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shaderUniforms);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
        #include <common>
        uniform float u_brightness;
        uniform float u_textureTime;
        uniform bool u_animateTexture;
      `).replace("#include <map_fragment>", `
        #include <map_fragment>
        if (u_animateTexture) {
          // 用面上的 UV 和时间计算条纹，木纹和编号仍取自原贴图。
          float wave = sin(6.283185 * (vMapUv.x * 2.0 + vMapUv.y * 0.75 - u_textureTime * 0.65));
          float stripe = smoothstep(0.25, 0.9, wave);
          diffuseColor.rgb *= mix(vec3(0.58), vec3(0.65, 1.25, 1.45), stripe);
        }
        diffuseColor.rgb *= u_brightness;
      `);
    };
    return material;
  });
}

function createWorldAxes() {
  const length = 2.25;
  const axes = new THREE.AxesHelper(length);
  for (const [i, label] of [..."XYZ"].entries()) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d");
    context.font = "bold 44px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = ["#ff7878", "#8de95b", "#79adff"][i];
    context.fillText(label, 32, 32);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map }));
    sprite.position.setComponent(i, length + 0.16);
    sprite.scale.setScalar(0.32);
    axes.add(sprite);
  }
  return axes;
}

function createSearchlightBeam(light) {
  const geometry = new THREE.ConeGeometry(1, 1, 64, 1, true);
  // 局部原点位于灯头，光束沿局部 -Y 延伸。
  geometry.translate(0, -0.5, 0);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uWorldToBox: { value: new THREE.Matrix4() },
      uLightPosition: { value: light.position }
    },
    vertexShader: `
      varying vec3 vViewPosition;
      varying vec3 vViewNormal;
      varying vec3 vWorldPosition;
      varying float vDistance;
      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPosition = viewPosition.xyz;
        vViewNormal = normalMatrix * normal;
        vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
        vDistance = -position.y;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform mat4 uWorldToBox;
      uniform vec3 uLightPosition;
      varying vec3 vViewPosition;
      varying vec3 vViewNormal;
      varying vec3 vWorldPosition;
      varying float vDistance;
      bool intersectsBox(vec3 origin, vec3 ray, float limit) {
        // 使用逆模型矩阵，在木箱局部空间与单位盒求交。
        vec3 start = (uWorldToBox * vec4(origin, 1.0)).xyz;
        vec3 direction = (uWorldToBox * vec4(ray, 0.0)).xyz;
        float enter = 0.0;
        float exit = limit;
        for (int axis = 0; axis < 3; ++axis) {
          if (abs(direction[axis]) < 0.00001) {
            if (abs(start[axis]) > 0.5) return false;
          } else {
            float a = (-0.5 - start[axis]) / direction[axis];
            float b = (0.5 - start[axis]) / direction[axis];
            enter = max(enter, min(a, b));
            exit = min(exit, max(a, b));
            if (enter >= exit) return false;
          }
        }
        return enter < limit;
      }
      void main() {
        // 裁掉木箱挡住的光束，并让示意光束避开木箱屏幕轮廓，
        // 使编号面上的亮度只反映实际表面光照。
        if (intersectsBox(uLightPosition, vWorldPosition - uLightPosition, 0.9999)) discard;
        vec3 viewRay = normalize(vWorldPosition - cameraPosition);
        if (intersectsBox(cameraPosition, viewRay, 100.0)) discard;
        float facing = abs(dot(normalize(vViewNormal), normalize(-vViewPosition)));
        float edge = smoothstep(0.0, 0.65, facing);
        float fade = smoothstep(0.0, 0.10, vDistance) * (1.0 - smoothstep(0.60, 1.0, vDistance));
        gl_FragColor = vec4(1.0, 0.78, 0.43, 0.24 * edge * fade);
        #include <colorspace_fragment>
      }
    `
  });
  const beam = new THREE.Mesh(geometry, material);
  const direction = light.target.position.clone().sub(light.position).normalize();
  beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), direction);
  return beam;
}

function createView(crateImage) {
  const host = byId("view");
  for (const order of orders) {
    select.add(new Option([...order].map((op) => names[op]).join(" → "), order));
  }
  select.value = defaultOrder;
  select.addEventListener("change", update);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.domElement.setAttribute("aria-label", "木箱三维场景");
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const grid = new THREE.GridHelper(5, 10, 0x888888, 0x444444);
  grid.position.y = -0.015;
  scene.add(grid, createWorldAxes());
  const ambientLight = new THREE.AmbientLight(0xffffff);
  scene.add(ambientLight);
  const directionalLight = new THREE.DirectionalLight(0xffffff, 4);
  directionalLight.position.set(1, 1, 1);
  const bulb = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({ color: 0xffd170 }));

  const spotLight = new THREE.SpotLight(0xffe2ad, 125, 5.5, THREE.MathUtils.degToRad(beamAngle.valueAsNumber), 0.38);
  spotLight.position.set(-0.9, 2.35, 2.35);
  spotLight.castShadow = true;
  spotLight.shadow.mapSize.set(1024, 1024);
  spotLight.shadow.bias = -0.0002;
  spotLight.visible = false;
  const beam = createSearchlightBeam(spotLight);
  spotLight.add(bulb, beam);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshLambertMaterial({ color: 0x20232a }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.58;
  floor.receiveShadow = true;
  floor.visible = false;
  scene.add(directionalLight, spotLight, spotLight.target, floor);

  const reference = new THREE.LineSegments(referenceGeometry, new THREE.LineDashedMaterial({
    color: 0xaab7c2, dashSize: 0.07, gapSize: 0.05, transparent: true, opacity: 0.7
  }));
  reference.computeLineDistances();
  scene.add(reference);
  const box = new THREE.Mesh(geometry, createFaceMaterials(crateImage, renderer.capabilities.getMaxAnisotropy()));
  box.matrixAutoUpdate = false;
  box.castShadow = true;
  const marker = new THREE.Mesh(markerGeometry, new THREE.MeshBasicMaterial({ color: 0xffd18a, depthTest: false }));
  const trace = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffd18a, depthTest: false }));
  trace.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  marker.renderOrder = 2;
  trace.renderOrder = 1;
  trace.frustumCulled = false;
  scene.add(box, marker, trace);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.copy(cameraStart);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enablePan = false;
  orbit.minDistance = 3;
  orbit.maxDistance = 28;
  return { host, renderer, scene, camera, orbit, box, reference, marker, trace, directionalLight, spotLight, ambientLight, beam, floor };
}

const matrices = Object.fromEntries(["T", "R", "S"].map((key) => [key, new THREE.Matrix4()]));
const euler = new THREE.Euler(0, 0, 0, "ZYX");
const point = new THREE.Vector3();
const format = (value) => (Math.abs(value) < 0.005 ? 0 : value).toFixed(2);
let view;

function draw(view) {
  const { host, camera, renderer, scene } = view;
  const { width, height } = host.getBoundingClientRect();
  if (!width || !height) return;
  const aspect = width / height;
  if (camera.aspect !== aspect) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  const ratio = renderer.getPixelRatio();
  if (renderer.domElement.width !== Math.floor(width * ratio) || renderer.domElement.height !== Math.floor(height * ratio)) {
    renderer.setSize(width, height, false);
  }
  renderer.render(scene, camera);
}

function update() {
  const [translation, angles, scaling] = controls.map((group) => group.map(({ range }) => range.valueAsNumber));
  matrices.T.makeTranslation(...translation);
  euler.set(...angles.map(THREE.MathUtils.degToRad), "ZYX");
  matrices.R.makeRotationFromEuler(euler);
  matrices.S.makeScale(...scaling);

  const order = [...select.value];
  const active = order.slice(0, step);
  const { box, marker, reference, trace } = view;
  const positions = trace.geometry.attributes.position;
  positions.setXYZ(0, 0, 0, 0);
  box.matrix.identity();
  for (const [i, operation] of active.entries()) {
    // 列向量约定。下一步的矩阵乘在左侧，直接作用于上一步的结果。
    box.matrix.premultiply(matrices[operation]);
    point.setFromMatrixPosition(box.matrix);
    positions.setXYZ(i + 1, point.x, point.y, point.z);
  }
  box.matrixWorldNeedsUpdate = true;
  // 更新光束遮挡所用的同一个模型变换，包含当前步骤和非均匀缩放。
  view.beam.material.uniforms.uWorldToBox.value.copy(box.matrix).invert();
  marker.position.setFromMatrixPosition(box.matrix);
  positions.needsUpdate = true;
  trace.geometry.setDrawRange(0, active.length + 1);
  byId("order-matrix").textContent = `M = ${order.reverse().join(" × ")}`;
  byId("matrix").textContent = `M = ${active.reverse().join(" × ") || "I"}`;
  byId("center").textContent = `(${marker.position.toArray().map(format).join(", ")})`;
  const showGuides = byId("guides").checked && step > 0;
  reference.visible = marker.visible = trace.visible = showGuides;
  draw(view);
  for (const button of stepButtons) button.setAttribute("aria-pressed", Number(button.dataset.step) === step);
}

function updateLight() {
  const mode = lightMode.value;
  const useSpotlight = mode === "spot";
  view.directionalLight.visible = mode === "directional";
  view.spotLight.visible = useSpotlight;
  view.ambientLight.intensity = useSpotlight ? 0.09 : 1;
  view.floor.visible = useSpotlight;
  byId("spot-controls").hidden = !useSpotlight;
  view.spotLight.angle = THREE.MathUtils.degToRad(beamAngle.valueAsNumber);
  const length = view.spotLight.distance;
  const radius = Math.tan(view.spotLight.angle) * length;
  view.beam.scale.set(radius, length, radius);
  view.beam.visible = showBeam.checked;
  byId("beam-angle-value").textContent = `${beamAngle.valueAsNumber}°`;
  draw(view);
}

function updateBrightness() {
  shaderUniforms.u_brightness.value = brightness.valueAsNumber;
  byId("brightness-value").textContent = `${brightness.valueAsNumber.toFixed(2)}×`;
  draw(view);
}

function updateTextureAnimation() {
  shaderUniforms.u_animateTexture.value = animateTexture.checked;
  if (animateTexture.checked) {
    const start = performance.now();
    view.renderer.setAnimationLoop((now) => {
      shaderUniforms.u_textureTime.value = (now - start) / 1000;
      draw(view);
    });
  } else {
    view.renderer.setAnimationLoop(null);
    shaderUniforms.u_textureTime.value = 0;
  }
  draw(view);
}

try {
  const crateImage = await new THREE.ImageLoader().loadAsync("./crate.gif");
  view = createView(crateImage);
  brightness.addEventListener("input", updateBrightness);
  animateTexture.addEventListener("change", updateTextureAnimation);
  lightMode.addEventListener("change", updateLight);
  beamAngle.addEventListener("input", updateLight);
  showBeam.addEventListener("change", updateLight);
  byId("guides").addEventListener("change", update);
  const resize = new ResizeObserver(() => draw(view));
  resize.observe(view.host);
  view.orbit.addEventListener("change", () => draw(view));
  params.addEventListener("submit", (event) => event.preventDefault());
  for (const button of stepButtons) {
    button.addEventListener("click", () => { step = Number(button.dataset.step); update(); });
  }
  byId("reset").addEventListener("click", () => {
    for (const { range, number, initial } of controls.flat()) {
      range.value = initial;
      number.value = initial;
    }
    step = 3;
    byId("guides").checked = false;
    brightness.value = brightness.defaultValue;
    animateTexture.checked = animateTexture.defaultChecked;
    lightMode.value = "directional";
    beamAngle.value = beamAngle.defaultValue;
    showBeam.checked = showBeam.defaultChecked;
    select.value = defaultOrder;
    view.camera.position.copy(cameraStart);
    view.orbit.update();
    update();
    updateBrightness();
    updateTextureAnimation();
    updateLight();
  });
  update();
} catch (error) {
  byId("status").textContent = "三维场景启动失败，请确认浏览器支持 WebGL 2。";
  console.error(error);
}
