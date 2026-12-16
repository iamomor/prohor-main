import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { MarchingCubes } from "three/addons/objects/MarchingCubes.js";

/** Procedural artwork from the supplied v4 prototype. Scene coordinates are artistic, never measurements. */
export function createBabyScene(host: HTMLElement, onLost: () => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
  camera.position.set(0.4, 0.25, 4.4);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 2.3;
  controls.maxDistance = 6.5;
  scene.add(new THREE.HemisphereLight(0xfff1ea, 0x5a1f26, 1.1));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2.5, 3, 3.5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffa58f, 2.0);
  rim.position.set(-3, 1.5, -2.5);
  scene.add(rim);
  const glow = new THREE.PointLight(0xffc9b5, 6, 6);
  glow.position.set(0, 0.2, 1.2);
  scene.add(glow);

  const wombBack = new THREE.Mesh(
    new THREE.SphereGeometry(1.55, 64, 48),
    new THREE.MeshStandardMaterial({
      color: 0xc8665e,
      roughness: 0.85,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.55,
    }),
  );
  const wombFront = new THREE.Mesh(
    new THREE.SphereGeometry(1.56, 64, 48),
    new THREE.MeshPhysicalMaterial({
      color: 0xffd3c7,
      roughness: 0.15,
      transparent: true,
      opacity: 0.07,
      clearcoat: 1,
      depthWrite: false,
    }),
  );
  scene.add(wombBack, wombFront);
  const placenta = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 40, 24),
    new THREE.MeshStandardMaterial({ color: 0x9c3a44, roughness: 0.65 }),
  );
  placenta.scale.set(1, 0.22, 0.85);
  placenta.position.set(0.72, 1.18, -0.35);
  placenta.rotation.set(0.25, 0, -0.62);
  scene.add(placenta);

  const pg = new THREE.BufferGeometry(),
    pts = [];
  for (let i = 0; i < 160; i++) {
    const r = 1.4 * Math.cbrt(Math.random()),
      a = Math.random() * 6.28,
      b = Math.acos(2 * Math.random() - 1);
    pts.push(
      r * Math.sin(b) * Math.cos(a),
      r * Math.cos(b),
      r * Math.sin(b) * Math.sin(a),
    );
  }
  pg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const particles = new THREE.Points(
    pg,
    new THREE.PointsMaterial({
      color: 0xfff0ea,
      size: 0.018,
      transparent: true,
      opacity: 0.6,
    }),
  );
  scene.add(particles);

  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xf2b49e,
    roughness: 0.48,
    sheen: 1,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(0xffd8c8),
    clearcoat: 0.25,
    clearcoatRoughness: 0.55,
    emissive: 0x5a1a14,
    emissiveIntensity: 0.12,
  });
  const body = new MarchingCubes(64, skin, false, false, 120000);
  body.isolation = 80;
  const baby = new THREE.Group();
  baby.add(body);
  scene.add(baby);
  const cordMat = new THREE.MeshStandardMaterial({
    color: 0xe7a3a0,
    roughness: 0.4,
    emissive: 0x40100f,
    emissiveIntensity: 0.15,
  });
  let cord: THREE.Mesh<THREE.TubeGeometry, THREE.MeshStandardMaterial> | null =
    null;
  const yolk = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 32, 20),
    new THREE.MeshPhysicalMaterial({
      color: 0xffe6a8,
      roughness: 0.3,
      transparent: true,
      opacity: 0.75,
    }),
  );
  scene.add(yolk);

  const SUB = 220,
    ball = (x: number, y: number, z: number, r: number) =>
      body.addBall(x, y, z, r * r * (80 + SUB), SUB);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  function limb(
    a: [number, number, number],
    b: [number, number, number],
    ra: number,
    rb: number,
    n = 7,
  ) {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      ball(
        lerp(a[0], b[0], t),
        lerp(a[1], b[1], t),
        lerp(a[2], b[2], t),
        lerp(ra, rb, t),
      );
    }
  }
  const toLocal = (x: number, y: number, z: number) =>
    new THREE.Vector3(x * 2 - 1, y * 2 - 1, z * 2 - 1);
  let built = -1;
  function build(w: number) {
    if (w === built) return;
    built = w;
    body.reset();
    if (cord) {
      scene.remove(cord);
      cord.geometry.dispose();
      cord = null;
    }
    yolk.visible = false;
    let belly: THREE.Vector3 | null = null,
      scale = 1;
    if (w < 5) {
      const n = [2, 4, 8, 16][w - 1] || 16;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4,
          r = n < 3 ? 0.03 : 0.055;
        ball(
          0.5 + Math.cos(a) * r * (i % 3 ? 1 : 0.6),
          0.5 + Math.sin(a * 1.3) * r,
          0.5 + Math.sin(a) * r * 0.8,
          0.045,
        );
      }
      scale = 0.6;
    } else if (w < 10) {
      const s = 0.75 + (w - 5) * 0.07;
      for (let i = 0; i <= 18; i++) {
        const t = i / 18,
          ang = 3.6 - t * 4.2,
          R = 0.15 * s;
        ball(
          0.5 + Math.cos(ang) * R,
          0.5 + Math.sin(ang) * R,
          0.5,
          lerp(0.1 * s, 0.022, t),
        );
      }
      ball(
        0.5 + Math.cos(3.4) * 0.17 * s,
        0.5 + Math.sin(3.4) * 0.17 * s + 0.03,
        0.5,
        0.075 * s,
      );
      if (w >= 7) {
        ball(0.47, 0.45, 0.56, 0.03);
        ball(0.47, 0.45, 0.44, 0.03);
        ball(0.56, 0.4, 0.56, 0.028);
        ball(0.56, 0.4, 0.44, 0.028);
      }
      yolk.visible = true;
      yolk.position.set(0.55, -0.45, 0.25);
      belly = toLocal(0.56, 0.47, 0.5);
      scale = 0.8;
    } else {
      const p = Math.min(1, (w - 10) / 28),
        f = 1 + 0.35 * p,
        hr = 0.15 - 0.025 * p;
      ball(0.36, 0.64, 0.5, hr);
      ball(0.285, 0.585, 0.5, 0.06 * f);
      ball(0.245, 0.63, 0.5, 0.025);
      ball(0.39, 0.62, 0.62, 0.028);
      limb([0.45, 0.55, 0.5], [0.54, 0.46, 0.5], 0.1 * f, 0.115 * f, 5);
      limb([0.54, 0.46, 0.5], [0.6, 0.35, 0.5], 0.115 * f, 0.12 * f, 5);
      ball(0.61, 0.28, 0.5, 0.1 * f);
      for (const z of [0.43, 0.57]) {
        limb([0.6, 0.32, z], [0.43, 0.4, z], 0.06 * f, 0.048 * f, 7);
        limb([0.43, 0.4, z], [0.49, 0.24, z], 0.045 * f, 0.036 * f, 7);
        limb([0.49, 0.24, z], [0.43, 0.205, z], 0.034 * f, 0.03, 4);
      }
      for (const z of [0.41, 0.59]) {
        limb([0.45, 0.56, z], [0.43, 0.45, z], 0.04 * f, 0.034 * f, 6);
        limb([0.43, 0.45, z], [0.33, 0.52, z], 0.032 * f, 0.028 * f, 6);
        ball(0.315, 0.53, z, 0.03);
      }
      belly = toLocal(0.52, 0.42, 0.5);
      scale = 0.62 + 0.5 * p;
    }
    body.update();
    scale *= 0.82;
    baby.scale.setScalar(scale);
    if (belly) {
      const b = belly.multiplyScalar(scale),
        pl = placenta.position.clone().add(new THREE.Vector3(-0.05, -0.12, 0));
      const curve = new THREE.CatmullRomCurve3([
        b,
        new THREE.Vector3(b.x + 0.35, b.y - 0.25, b.z + 0.35),
        new THREE.Vector3(0.95, 0.2, 0.45),
        new THREE.Vector3(1.05, 0.75, -0.1),
        pl,
      ]);
      cord = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 90, 0.034, 12, false),
        cordMat,
      );
      scene.add(cord);
    }
    placenta.visible = w >= 10;
  }

  const draw = () => renderer.render(scene, camera);
  const drawOnChange = () => { if (!controls.autoRotate) draw(); };
  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    draw();
  }

  const observer = new ResizeObserver(resize);
  let animate = false;
  let frame = 0;
  let visible = false;
  function tick(time: number) {
    if (!animate || !visible) return;
    const seconds = time / 1000;
    baby.position.y = Math.sin(seconds * 0.9) * 0.03;
    baby.rotation.z = Math.sin(seconds * 0.5) * 0.03;
    particles.rotation.y = seconds * 0.02;
    controls.update();
    draw();
    frame = requestAnimationFrame(tick);
  }
  function updateMotion() {
    cancelAnimationFrame(frame);
    controls.autoRotate = animate && visible;
    if (controls.autoRotate) frame = requestAnimationFrame(tick);
  }
  controls.autoRotateSpeed = 0.9;
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateMotion();
  });
  canvas.addEventListener("webglcontextlost", onLost);
  controls.addEventListener("change", drawOnChange);
  host.append(canvas);
  observer.observe(host);
  intersection.observe(host);

  return {
    setWeek(week: number) {
      build(week);
      resize();
    },
    setMotion(enabled: boolean) {
      animate = enabled;
      updateMotion();
    },
    adjust(direction: "left" | "right" | "in" | "out") {
      const offset = camera.position.clone().sub(controls.target);
      if (direction === "left" || direction === "right") {
        offset.applyAxisAngle(
          new THREE.Vector3(0, 1, 0),
          direction === "left" ? -0.5 : 0.5,
        );
      } else {
        offset.setLength(
          THREE.MathUtils.clamp(
            offset.length() * (direction === "in" ? 0.82 : 1.2),
            controls.minDistance,
            controls.maxDistance,
          ),
        );
      }
      camera.position.copy(controls.target).add(offset);
      controls.update();
      draw();
    },
    reset() {
      camera.position.set(0.4, 0.25, 4.4);
      controls.update();
      draw();
    },
    dispose() {
      animate = false;
      observer.disconnect();
      intersection.disconnect();
      cancelAnimationFrame(frame);
      canvas.removeEventListener("webglcontextlost", onLost);
      controls.removeEventListener("change", drawOnChange);
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
