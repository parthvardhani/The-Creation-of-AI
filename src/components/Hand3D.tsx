import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

export type HandVariant = "human" | "robotic";

interface Hand3DProps {
  variant: HandVariant;
  reduced?: boolean;
}

// Shared singleton Draco loader so both hands reuse one WASM decoder instance
let sharedDracoLoader: DRACOLoader | null = null;
function getSharedDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(`${import.meta.env.BASE_URL}draco/`);
    sharedDracoLoader.preload();
  }
  return sharedDracoLoader;
}

const VARIANT_CONFIG: Record<
  HandVariant,
  {
    glbPath: string;
    ambientColor: number;
    hemiSky: number;
    hemiGround: number;
    fillColor: number;
    rimColor: number;
    phaseOffset: number;
    scrollSign: number;
    fitWidth: number;
    tipX: number;
    bottomY: number;
  }
> = {
  human: {
    glbPath: `${import.meta.env.BASE_URL}home-3/human-hand.glb`,
    ambientColor: 0xfff4f0,
    hemiSky: 0xffe9e2,
    hemiGround: 0xc8a4d8,
    fillColor: 0xf6d8ea,
    rimColor: 0xe5c4f5,
    phaseOffset: 0,
    scrollSign: -1,
    fitWidth: 7.95,
    tipX: -1.38 * 3 * 0.955,
    bottomY: -1.16,
  },
  robotic: {
    glbPath: `${import.meta.env.BASE_URL}home-3/robotic-hand.glb`,
    ambientColor: 0xf4f8ff,
    hemiSky: 0xe6f4ff,
    hemiGround: 0xc3a8e8,
    fillColor: 0xe0eaff,
    rimColor: 0xd6b8ff,
    phaseOffset: Math.PI * 0.85,
    scrollSign: 1,
    fitWidth: 6.75,
    tipX: -1.38 * 3 * 0.935,
    bottomY: -1.08,
  },
};

interface CachedHandRuntime {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  pivot: THREE.Group;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  loaded: boolean;
  loading: boolean;
  onReadyCallbacks: Set<() => void>;
}

const cachedRuntimes = new Map<HandVariant, CachedHandRuntime>();

function getOrCreateRuntime(variant: HandVariant): CachedHandRuntime | null {
  const existing = cachedRuntimes.get(variant);
  if (existing) return existing;

  const cfg = VARIANT_CONFIG[variant];
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";

  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(cfg.ambientColor, 1.35));
  scene.add(new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, 0.9));

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
  keyLight.position.set(-3, 5, 4);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(cfg.fillColor, 0.65);
  fillLight.position.set(3, 1, 4);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(cfg.rimColor, 0.75);
  rimLight.position.set(0, -3, -4);
  scene.add(rimLight);

  const camera = new THREE.OrthographicCamera(-4.14, 4.14, 1.38, -1.38, 0.1, 50);
  camera.position.set(0, 0, 12);
  camera.lookAt(0, 0, 0);

  const pivot = new THREE.Group();
  scene.add(pivot);

  const runtime: CachedHandRuntime = {
    renderer,
    scene,
    camera,
    pivot,
    keyLight,
    rimLight,
    loaded: false,
    loading: true,
    onReadyCallbacks: new Set(),
  };
  cachedRuntimes.set(variant, runtime);

  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(getSharedDracoLoader());

  gltfLoader.load(
    cfg.glbPath,
    (gltf) => {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());

      model.position.sub(center);

      const fitScale = cfg.fitWidth / Math.max(size.x, 0.001);
      model.scale.setScalar(fitScale);
      model.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(model);
      model.position.x += cfg.tipX - scaledBox.min.x;
      model.position.y += cfg.bottomY - scaledBox.min.y;

      if (variant === "robotic") {
        model.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            const oldMat = mesh.material as THREE.MeshStandardMaterial;
            if (oldMat && oldMat.map) {
              oldMat.map.colorSpace = THREE.SRGBColorSpace;
              oldMat.map.needsUpdate = true;
              mesh.material = new THREE.MeshBasicMaterial({
                map: oldMat.map,
                toneMapped: false,
                side: THREE.DoubleSide,
              });
            }
          }
        });
      }

      pivot.add(model);
      renderer.compile(scene, camera);
      runtime.loaded = true;
      runtime.loading = false;
      runtime.onReadyCallbacks.forEach((cb) => cb());
      runtime.onReadyCallbacks.clear();
    },
    undefined,
    () => {
      runtime.loading = false;
    }
  );

  return runtime;
}

/**
 * Interactive Three.js 3D hand renderer for the homepage hero.
 * Persists the WebGL runtime and parsed GLB in memory across route changes for instant remounts.
 */
export default function Hand3D({ variant, reduced = false }: Hand3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(() => cachedRuntimes.get(variant)?.loaded ?? false);
  const cfg = VARIANT_CONFIG[variant];

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const runtime = getOrCreateRuntime(variant);
    if (!runtime) return;

    const { renderer, scene, camera, pivot, keyLight, rimLight } = runtime;
    const wasAlreadyLoaded = runtime.loaded;
    let disposed = false;
    let rafId = 0;

    if (runtime.loaded) {
      setReady(true);
    } else {
      const onReady = () => {
        if (!disposed) setReady(true);
      };
      runtime.onReadyCallbacks.add(onReady);
    }

    host.appendChild(renderer.domElement);

    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0, hovered: false, hoverMix: 0, localX: 0, localY: 0 };
    const scrollState = { lastY: window.scrollY, rotTarget: 0, rot: 0 };

    const onScroll = () => {
      if (reduced) return;
      const y = window.scrollY;
      const delta = y - scrollState.lastY;
      scrollState.lastY = y;
      if (delta > 0) {
        scrollState.rotTarget = Math.min(0.312, scrollState.rotTarget + delta * 0.00325);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });

    const onPointerMove = (e: PointerEvent) => {
      if (reduced) return;
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
      pointer.targetX = nx;
      pointer.targetY = ny;

      const rect = host.getBoundingClientRect();
      const inside =
        rect.width > 0 &&
        rect.height > 0 &&
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      pointer.hovered = inside;
      if (inside) {
        pointer.localX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.localY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      }
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const resize = () => {
      if (!host) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h, false);
      const aspect = w / h;
      const halfH = 1.38 * 1.28;
      const halfW = halfH * aspect;
      camera.left = -halfW;
      camera.right = halfW;
      camera.top = halfH;
      camera.bottom = -halfH;
      camera.updateProjectionMatrix();
    };

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    // Render one immediate frame when returning to Home so there is zero blank flash
    if (wasAlreadyLoaded) {
      renderer.render(scene, camera);
    }

    const clock = new THREE.Clock();
    let introStart: number | null = wasAlreadyLoaded ? -10 : null;
    let isVisible = true;

    const renderLoop = () => {
      if (disposed || !isVisible || document.hidden) {
        rafId = 0;
        return;
      }
      const t = clock.getElapsedTime() + cfg.phaseOffset;

      pointer.x += (pointer.targetX - pointer.x) * 0.06;
      pointer.y += (pointer.targetY - pointer.y) * 0.06;
      pointer.hoverMix += ((pointer.hovered ? 1 : 0) - pointer.hoverMix) * 0.08;
      scrollState.rotTarget *= 0.9;
      scrollState.rot += (scrollState.rotTarget - scrollState.rot) * 0.1;

      if (!reduced) {
        if (runtime.loaded && introStart === null) {
          introStart = t;
        }
        const introT = introStart === null ? 1 : Math.min(1, (t - introStart) / 0.9);
        const introEase = 1 - Math.pow(1 - introT, 3);
        const h = pointer.hoverMix;

        const reachX = Math.sin(t * 0.75) * 0.09 + Math.sin(t * 1.45) * 0.03;
        const floatY = Math.sin(t * 1.05 + 0.6) * 0.055;
        const idleYaw = Math.sin(t * 0.7) * 0.07 + Math.cos(t * 1.25) * 0.025;
        const idlePitch = Math.cos(t * 0.6) * 0.045;
        const idleRoll = Math.sin(t * 0.52 + 1.1) * 0.028;

        const pointerReach = (1 - Math.min(1, Math.hypot(pointer.x, pointer.y))) * 0.06;
        const hoverYaw = h * (0.16 - pointer.localX * 0.14);
        const hoverPitch = h * (0.08 + pointer.localY * 0.12);
        const hoverReach = h * 0.12;

        const rawReachX = reachX - pointerReach - hoverReach + (1 - introEase) * 0.25;
        pivot.position.x = variant === "robotic" ? Math.max(-0.24, rawReachX) : rawReachX;
        pivot.position.y = floatY + h * 0.03;
        pivot.rotation.y = idleYaw - pointer.x * 0.22 + hoverYaw;
        pivot.rotation.x =
          idlePitch + pointer.y * 0.16 + hoverPitch + (1 - introEase) * 0.12 + cfg.scrollSign * scrollState.rot;
        pivot.rotation.z = idleRoll + h * 0.025;
        pivot.scale.setScalar((0.95 + 0.05 * introEase) * (1 + h * 0.055));

        keyLight.position.x = -3 + Math.sin(t * 0.65) * 1.2 + pointer.x * 1.5;
        keyLight.position.y = 5 + Math.cos(t * 0.55) * 0.8 - pointer.y * 1.2;
        keyLight.intensity = 1.45 + h * 0.45;
        rimLight.intensity = 0.75 + h * 0.5;
      }

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(renderLoop);
    };

    const startLoop = () => {
      if (!disposed && isVisible && !document.hidden && rafId === 0) {
        clock.getDelta();
        rafId = requestAnimationFrame(renderLoop);
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry?.isIntersecting ?? true;
        if (isVisible) startLoop();
      },
      { rootMargin: "120px" }
    );
    io.observe(host);

    const onVisibilityChange = () => {
      if (!document.hidden) startLoop();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    startLoop();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [cfg, reduced, variant]);

  return (
    <div className="home3-hand-3d">
      <div
        ref={hostRef}
        style={{
          position: "absolute",
          inset: "-14% -6%",
          opacity: ready ? 1 : 0,
          transition: "opacity 280ms ease",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}
