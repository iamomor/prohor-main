import {
  ACESFilmicToneMapping, Box3, Color, DirectionalLight, Group, HemisphereLight, MathUtils,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Spherical, SRGBColorSpace,
  Texture, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export type Organ = "heart" | "lungs";
export type AnatomyAction = "left" | "right" | "in" | "out" | "reset";

const materials = {
  heart: ["#ab4d46", "#913d3c", "#bd6256", "#925a53"],
  lungs: ["#b37572", "#ac6665", "#c88b82", "#ba8077"],
};

function releaseModel(model: Group) {
  model.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.geometry.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
      material.dispose();
    }
  });
}

export async function mountAnatomyScene(
  host: HTMLElement, hotspot: HTMLElement, organ: Organ, signal: AbortSignal, onLoss: () => void,
) {
  const response = await fetch(`/maternal-anatomy/${organ}.glb`, { signal });
  if (!response.ok) throw new Error("Model unavailable");
  const { scene: model } = await new GLTFLoader().parseAsync(await response.arrayBuffer(), "");
  let renderer: WebGLRenderer;
  try {
    signal.throwIfAborted();
    renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  } catch (error) {
    releaseModel(model);
    throw error;
  }

  const scene = new Scene();
  const bounds = new Box3().setFromObject(model);
  const center = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const scale = 2.8 / Math.max(size.x, size.y, size.z);
  const framing = new Group();
  framing.scale.setScalar(scale);
  model.position.sub(center);
  framing.add(model);
  scene.add(framing);

  let meshIndex = 0;
  model.traverse(object => {
    if (!(object instanceof Mesh)) return;
    // Use a matte, educational palette that keeps separate meshes legible.
    const previous = Array.isArray(object.material) ? object.material : [object.material];
    object.material = new MeshStandardMaterial({
      color: new Color(materials[organ][meshIndex++ % materials[organ].length]),
      roughness: .64,
    });
    for (const material of previous) material.dispose();
  });

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  canvas.addEventListener("webglcontextlost", onLoss);
  host.appendChild(canvas);

  const camera = new PerspectiveCamera(33, 1, .1, 30);
  camera.position.set(.45, .18, 6.5);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 4.2;
  controls.maxDistance = 9;
  controls.rotateSpeed = .75;
  controls.zoomSpeed = .6;
  controls.saveState();

  scene.add(new HemisphereLight(0xfff4e6, 0x67535a, 1.8));
  const key = new DirectionalLight(0xfff0e1, 2.8);
  key.position.set(-3, 4, 5);
  const fill = new DirectionalLight(0xf0fff5, 1.5);
  fill.position.set(4, 1, -3);
  scene.add(key, fill);
  const anchor = new Vector3(organ === "heart" ? .42 : .64, .3, size.z * scale * .45);
  const projection = new Vector3();
  const orbit = new Spherical();

  function draw() {
    camera.updateMatrixWorld();
    projection.copy(anchor).project(camera);
    hotspot.style.left = `${MathUtils.clamp((projection.x + 1) * 50, 12, 88)}%`;
    hotspot.style.top = `${MathUtils.clamp((1 - projection.y) * 50, 12, 88)}%`;
    renderer.render(scene, camera);
  }

  const resize = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = host;
    if (!clientWidth || !clientHeight) return;
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(clientWidth, clientHeight, false);
    draw();
  });
  controls.addEventListener("change", draw);
  resize.observe(host);

  return {
    adjust(action: AnatomyAction) {
      if (action === "reset") { controls.reset(); return; }
      orbit.setFromVector3(camera.position);
      if (action === "left" || action === "right") orbit.theta += action === "left" ? -.32 : .32;
      else orbit.radius = MathUtils.clamp(orbit.radius + (action === "in" ? -.65 : .65), controls.minDistance, controls.maxDistance);
      camera.position.setFromSpherical(orbit);
      controls.update();
      draw();
    },
    dispose() {
      resize.disconnect();
      controls.dispose();
      canvas.removeEventListener("webglcontextlost", onLoss);
      canvas.remove();
      releaseModel(model);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
