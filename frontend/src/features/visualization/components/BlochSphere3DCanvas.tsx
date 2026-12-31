import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface BlochPoint3D {
  x: number;
  y: number;
  z: number;
}

interface BlochSphere3DCanvasProps {
  vector: BlochPoint3D;
  beforeVector?: BlochPoint3D | null;
  showGuides?: boolean;
  resetTrigger: number;
  zoomStepTrigger?: { delta: number; seq: number } | null;
  keyboardRotateTrigger?: { dAzimuth: number; dPolar: number; seq: number } | null;
  onWebGLUnavailable: () => void;
}

interface ProjectedLabel {
  id: string;
  text: string;
  leftPct: number;
  topPct: number;
  visible: boolean;
  accent?: string;
}

function toSceneVec(v: BlochPoint3D): THREE.Vector3 {
  // Right-handed mapping: +Z_bloch |0> -> +Y_three (up), +Y_bloch |+i> -> +X_three, +X_bloch |+> -> +Z_three
  return new THREE.Vector3(v.y, v.z, v.x);
}

const REFERENCE_ANCHORS: ReadonlyArray<{
  id: string;
  text: string;
  bloch: BlochPoint3D;
  accent?: string;
}> = [
  { id: 'ket0', text: '|0⟩', bloch: { x: 0, y: 0, z: 1.18 }, accent: 'text-[var(--q-sea-green)]' },
  { id: 'ket1', text: '|1⟩', bloch: { x: 0, y: 0, z: -1.18 }, accent: 'text-[var(--q-sea-green)]' },
  { id: 'plus', text: '|+⟩', bloch: { x: 1.18, y: 0, z: 0 }, accent: 'text-[var(--q-coral)]' },
  { id: 'minus', text: '|−⟩', bloch: { x: -1.18, y: 0, z: 0 } },
  { id: 'plusi', text: '|+i⟩', bloch: { x: 0, y: 1.18, z: 0 }, accent: 'text-[var(--q-amber)]' },
  { id: 'minusi', text: '|−i⟩', bloch: { x: 0, y: -1.18, z: 0 } },
];

export default function BlochSphere3DCanvas({
  vector,
  beforeVector = null,
  showGuides = true,
  resetTrigger,
  zoomStepTrigger = null,
  keyboardRotateTrigger = null,
  onWebGLUnavailable,
}: BlochSphere3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [labels, setLabels] = useState<ProjectedLabel[]>([]);

  const stateRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    mainArrow: THREE.ArrowHelper;
    tipMesh: THREE.Mesh;
    beforeArrow: THREE.ArrowHelper;
    guideLine: THREE.Line;
    renderNow: () => void;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      onWebGLUnavailable();
      return;
    }

    const gl = renderer.getContext();
    if (!gl) {
      renderer.dispose();
      onWebGLUnavailable();
      return;
    }

    const width = Math.max(240, container.clientWidth || 360);
    const height = Math.max(240, container.clientHeight || 340);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.maxWidth = '100%';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D Bloch sphere WebGL canvas');
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      onWebGLUnavailable();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 30);
    camera.position.set(2.25, 1.45, 2.35);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableDamping = false;
    controls.minDistance = 2.0;
    controls.maxDistance = 6.2;
    controls.target.set(0, 0, 0);
    controls.update();

    // Wireframe sphere & translucent surface
    const sphereGeo = new THREE.SphereGeometry(1, 32, 20);
    const sphereMat = new THREE.MeshBasicMaterial({
      color: 0x103642,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    scene.add(new THREE.Mesh(sphereGeo, sphereMat));

    const wireMat = new THREE.LineBasicMaterial({
      color: 0x1c4b59,
      transparent: true,
      opacity: 0.45,
    });
    const makeRing = (axis: 'xy' | 'xz' | 'yz') => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i += 1) {
        const a = (i / 72) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        if (axis === 'xy') pts.push(new THREE.Vector3(c, 0, s));
        else if (axis === 'xz') pts.push(new THREE.Vector3(0, c, s));
        else pts.push(new THREE.Vector3(c, s, 0));
      }
      return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
    };
    scene.add(makeRing('xy')); // Equator
    scene.add(makeRing('xz')); // Prime meridian (|+>, |0>, |->, |1>)
    scene.add(makeRing('yz')); // Y-Z meridian

    // Orthogonal X, Y, Z Bloch axes
    const makeAxis = (dir: BlochPoint3D, hex: number) => {
      const a = toSceneVec({ x: -dir.x * 1.05, y: -dir.y * 1.05, z: -dir.z * 1.05 });
      const b = toSceneVec({ x: dir.x * 1.05, y: dir.y * 1.05, z: dir.z * 1.05 });
      const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
      const mat = new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.72 });
      return new THREE.Line(geo, mat);
    };
    scene.add(makeAxis({ x: 1, y: 0, z: 0 }, 0xe56b4e)); // X (|+> / |->)
    scene.add(makeAxis({ x: 0, y: 1, z: 0 }, 0xe8b654)); // Y (|+i> / |-i>)
    scene.add(makeAxis({ x: 0, y: 0, z: 1 }, 0x4cb2a0)); // Z (|0> / |1>)

    // Before-state comparison ghost vector
    const beforeArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 0),
      0.94,
      0xe8b654,
      0.13,
      0.075,
    );
    beforeArrow.visible = false;
    scene.add(beforeArrow);

    // Active state vector arrow + endpoint sphere
    const mainArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, 0),
      0.98,
      0xff8f6b,
      0.16,
      0.09,
    );
    scene.add(mainArrow);

    const tipMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xf5f0e1 }),
    );
    scene.add(tipMesh);

    // Projection guide polyline from state tip down to equator and origin
    const guideGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 0),
    ]);
    const guideMat = new THREE.LineDashedMaterial({
      color: 0x7ab8c9,
      dashSize: 0.06,
      gapSize: 0.05,
      transparent: true,
      opacity: 0.65,
    });
    const guideLine = new THREE.Line(guideGeo, guideMat);
    scene.add(guideLine);

    const updateProjectedLabels = () => {
      const next: ProjectedLabel[] = REFERENCE_ANCHORS.map((item) => {
        const v = toSceneVec(item.bloch).project(camera);
        return {
          id: item.id,
          text: item.text,
          leftPct: (v.x * 0.5 + 0.5) * 100,
          topPct: (-v.y * 0.5 + 0.5) * 100,
          visible: v.z > -1 && v.z < 1,
          accent: item.accent,
        };
      });
      setLabels(next);
    };

    const renderNow = () => {
      renderer.render(scene, camera);
      updateProjectedLabels();
    };

    controls.addEventListener('change', renderNow);

    const resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height, false);
      renderNow();
    });
    resizeObserver.observe(container);

    stateRef.current = {
      renderer,
      scene,
      camera,
      controls,
      mainArrow,
      tipMesh,
      beforeArrow,
      guideLine,
      renderNow,
    };

    renderNow();

    return () => {
      stateRef.current = null;
      resizeObserver.disconnect();
      controls.removeEventListener('change', renderNow);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      scene.traverse((obj) => {
        if ('geometry' in obj && obj.geometry instanceof THREE.BufferGeometry) {
          obj.geometry.dispose();
        }
        if ('material' in obj && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m && typeof m.dispose === 'function') m.dispose();
          }
        }
      });
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [onWebGLUnavailable]);

  // Update vector, before-comparison ghost, and projection guides without recreating WebGL context
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;

    const dir = toSceneVec(vector);
    const len = dir.length();
    if (len > 1e-6) {
      const unit = dir.clone().normalize();
      st.mainArrow.setDirection(unit);
      st.mainArrow.setLength(Math.min(1, len), 0.16, 0.09);
      st.mainArrow.visible = true;
      st.tipMesh.position.copy(dir);
      st.tipMesh.visible = true;
    } else {
      st.mainArrow.visible = false;
      st.tipMesh.position.set(0, 0, 0);
      st.tipMesh.visible = true;
    }

    if (beforeVector) {
      const bVec = toSceneVec(beforeVector);
      const bLen = bVec.length();
      if (bLen > 1e-6) {
        st.beforeArrow.setDirection(bVec.clone().normalize());
        st.beforeArrow.setLength(Math.min(0.95, bLen), 0.13, 0.07);
        st.beforeArrow.visible = true;
      } else {
        st.beforeArrow.visible = false;
      }
    } else {
      st.beforeArrow.visible = false;
    }

    const eqProj = new THREE.Vector3(dir.x, 0, dir.z);
    st.guideLine.geometry.setFromPoints([dir, eqProj, new THREE.Vector3(0, 0, 0)]);
    st.guideLine.computeLineDistances();
    st.guideLine.visible = showGuides && len > 1e-6;

    st.renderNow();
  }, [vector, beforeVector, showGuides]);

  // Camera reset
  useEffect(() => {
    if (resetTrigger === 0) return;
    const st = stateRef.current;
    if (!st) return;
    st.camera.position.set(2.25, 1.45, 2.35);
    st.controls.target.set(0, 0, 0);
    st.controls.update();
    st.renderNow();
  }, [resetTrigger]);

  // Zoom button & keyboard zoom
  useEffect(() => {
    if (!zoomStepTrigger) return;
    const st = stateRef.current;
    if (!st) return;
    const offset = st.camera.position.clone().sub(st.controls.target);
    const nextLen = Math.max(2.0, Math.min(6.2, offset.length() + zoomStepTrigger.delta));
    offset.setLength(nextLen);
    st.camera.position.copy(st.controls.target).add(offset);
    st.controls.update();
    st.renderNow();
  }, [zoomStepTrigger]);

  // Keyboard spherical rotation
  useEffect(() => {
    if (!keyboardRotateTrigger) return;
    const st = stateRef.current;
    if (!st) return;
    const offset = st.camera.position.clone().sub(st.controls.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta += keyboardRotateTrigger.dAzimuth;
    spherical.phi = Math.max(
      0.15,
      Math.min(Math.PI - 0.15, spherical.phi + keyboardRotateTrigger.dPolar),
    );
    offset.setFromSpherical(spherical);
    st.camera.position.copy(st.controls.target).add(offset);
    st.controls.update();
    st.renderNow();
  }, [keyboardRotateTrigger]);

  return (
    <div className="relative h-80 w-full overflow-hidden rounded-[var(--q-radius-small)] border border-[var(--q-border-subtle)] bg-[#030D11]">
      <div ref={containerRef} className="h-full w-full" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {labels.map(
          (lbl) =>
            lbl.visible && (
              <span
                key={lbl.id}
                style={{ left: `${lbl.leftPct}%`, top: `${lbl.topPct}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded bg-[#030D11]/80 px-1 py-0.5 font-mono text-[11px] font-medium ${lbl.accent ?? 'text-[var(--q-text-secondary)]'}`}
              >
                {lbl.text}
              </span>
            ),
        )}
      </div>
    </div>
  );
}
