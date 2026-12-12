import * as THREE from "three";

// 与第 5 周手写着色器相同的漫反射 + 高光模型：
// 颜色 = 基础色 × (补光 + 漫反射) + 高光
const vertexShader = `
varying vec3 vNormalView;
varying vec3 vViewPosition;
void main() {
  // normalMatrix / modelViewMatrix / projectionMatrix 由 Three.js 每帧自动写入，
  // 对应手写时代的法线矩阵与 V、M、P
  vNormalView = normalMatrix * normal;
  vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
  vViewPosition = viewPos.xyz;
  gl_Position = projectionMatrix * viewPos;
}
`;

const fragmentShader = `
uniform vec3 uColor;
uniform vec3 uLightDirView;
varying vec3 vNormalView;
varying vec3 vViewPosition;
void main() {
  vec3 n = normalize(vNormalView);
  vec3 l = normalize(uLightDirView);
  float diffuse = max(dot(n, l), 0.0);
  vec3 v = normalize(-vViewPosition);
  vec3 h = normalize(l + v);
  float specular = pow(max(dot(n, h), 0.0), 48.0);
  vec3 color = uColor * (0.20 + diffuse) + vec3(0.9) * specular;
  gl_FragColor = vec4(color, 1.0);
}
`;

const byId = (id) => document.getElementById(id);

function start() {
  const canvas = byId("scene");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(640, 400, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14110d);

  // 与第 4 周一致：相机在 +Z 朝 -Z 看，无旋转
  const camera = new THREE.PerspectiveCamera(50, 640 / 400, 0.1, 50);
  camera.position.set(0, 0, 4);

  // 几何与第 4 周相当：近处橙色、远处青色两个立方体
  const geometry = new THREE.BoxGeometry(1, 1, 1);

  const lambertOrange = new THREE.MeshLambertMaterial({ color: 0xff9d45 });
  const lambertCyan = new THREE.MeshLambertMaterial({ color: 0x45d6ff });

  function makeShaderMaterial(hex) {
    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uColor: { value: new THREE.Color(hex) },
        uLightDirView: { value: new THREE.Vector3(0, 0, 1) },
      },
    });
  }
  const shaderOrange = makeShaderMaterial(0xff9d45);
  const shaderCyan = makeShaderMaterial(0x45d6ff);

  const orange = new THREE.Mesh(geometry, lambertOrange);
  orange.position.set(-0.9, 0, 0);
  const cyan = new THREE.Mesh(geometry, lambertCyan);
  cyan.position.set(0.9, 0, -3);
  scene.add(orange, cyan);

  // Lambert 材质需要光源对象；方向光的方向由滑块控制
  const keyLight = new THREE.DirectionalLight(0xffffff, 3);
  scene.add(keyLight, keyLight.target, new THREE.AmbientLight(0xffffff, 0.6));

  const cameraZ = byId("camera-z");
  const lightAngle = byId("light-angle");
  const viewZ = byId("view-z");

  function lightDirectionFromAngle(degrees) {
    const rad = THREE.MathUtils.degToRad(degrees);
    // 世界系中绕竖直方向旋转的光；本实验相机无旋转，方向向量在世界系与视系数值相同
    return new THREE.Vector3(Math.sin(rad), 0.4, Math.cos(rad)).normalize();
  }

  function updateLight() {
    const degrees = lightAngle.valueAsNumber;
    byId("light-angle-value").textContent = degrees.toFixed(0) + "°";
    const dir = lightDirectionFromAngle(degrees);
    // 内置材质：方向光沿 dir 照射，Three.js 用 position->target 定义方向
    keyLight.position.copy(dir.clone().multiplyScalar(5));
    keyLight.target.position.set(0, 0, 0);
    // 手写材质：同一个方向向量写进 uniform，因为相机无旋转，无需再做空间变换
    shaderOrange.uniforms.uLightDirView.value.copy(dir);
    shaderCyan.uniforms.uLightDirView.value.copy(dir);
  }

  function updateCamera() {
    const z = cameraZ.valueAsNumber;
    byId("camera-z-value").textContent = z.toFixed(1);
    camera.position.set(0, 0, z);
  }

  document.querySelectorAll('input[name="material"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      const custom = document.querySelector('input[name="material"]:checked').value === "custom";
      orange.material = custom ? shaderOrange : lambertOrange;
      cyan.material = custom ? shaderCyan : lambertCyan;
    });
  });
  cameraZ.addEventListener("input", updateCamera);
  lightAngle.addEventListener("input", updateLight);
  updateCamera();
  updateLight();

  // 渲染循环仍然由自己编写；Three.js 不替我们决定何时渲染
  function animate(timeMs) {
    const time = timeMs * 0.001;
    // 程序化动画：旋转角度是时间的纯函数
    orange.rotation.y = time * 0.5;
    cyan.rotation.y = -time * 0.4;
    renderer.render(scene, camera);

    // 读数：青色立方体中心的视空间 Z，与第 4 周的推导对照
    const center = new THREE.Vector3();
    cyan.getWorldPosition(center);
    center.applyMatrix4(camera.matrixWorldInverse);
    viewZ.textContent = center.z.toFixed(2);

    requestAnimationFrame(animate);
  }

  byId("controls").disabled = false;
  byId("status").textContent =
    "Same geometry, same camera math as week 4 — now the matrices are composed inside render().";
  requestAnimationFrame(animate);
}

try {
  start();
} catch (error) {
  byId("status").textContent = error.message;
  console.error(error);
}
