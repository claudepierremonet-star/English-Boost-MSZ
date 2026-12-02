import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useReducedMotion } from 'framer-motion';
import type { Game3DArchetype } from '../utils/games20SkillsEngine';

export interface GameTrophyScene3DProps {
  archetype: Game3DArchetype;
  accentHex: string;
  secondaryHex?: string;
  intensity?: 'compact' | 'stage';
  interactive?: boolean;
  isLocked?: boolean;
  isCompleted?: boolean;
  streakCount?: number;
  className?: string;
  label?: string;
}

function detectSoftwareWebGL(): { supported: boolean; isSoftwareGl: boolean } {
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      (probeCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { supported: false, isSoftwareGl: true };
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|Microsoft Basic Render Driver/i.test(
      rendererStr
    );
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

export const GameTrophyScene3D: React.FC<GameTrophyScene3DProps> = ({
  archetype,
  accentHex,
  secondaryHex = '#38bdf8',
  intensity = 'compact',
  interactive = true,
  isLocked = false,
  isCompleted = false,
  streakCount = 0,
  className = '',
  label = 'Sculpture 3D du jeu'
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const shouldReduceMotion = useReducedMotion();
  const [webglFailed, setWebglFailed] = useState(false);

  const effectivePrimaryHex = isLocked ? '#64748b' : isCompleted ? '#34d399' : accentHex;
  const effectiveSecondaryHex = isLocked ? '#334155' : secondaryHex;

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const { supported, isSoftwareGl } = detectSoftwareWebGL();
    if (!supported) {
      setWebglFailed(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    let scene: THREE.Scene;
    let camera: THREE.PerspectiveCamera;
    let pmremGenerator: THREE.PMREMGenerator | null = null;
    let envRenderTarget: THREE.WebGLRenderTarget | null = null;
    let roomEnv: RoomEnvironment | null = null;
    let rafId: number | null = null;
    let swTimerId: ReturnType<typeof setTimeout> | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let disposed = false;

    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposableGeos.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposableMats.push(m);
      return m;
    };

    try {
      const width = Math.max(48, host.clientWidth || (intensity === 'stage' ? 140 : 64));
      const height = Math.max(48, host.clientHeight || (intensity === 'stage' ? 140 : 64));

      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: isSoftwareGl ? 'default' : 'high-performance'
      });
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = intensity === 'stage' ? 1.18 : 1.12;
      renderer.shadowMap.enabled = false;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      renderer.domElement.setAttribute('aria-hidden', 'true');

      host.innerHTML = '';
      host.appendChild(renderer.domElement);

      scene = new THREE.Scene();

      pmremGenerator = new THREE.PMREMGenerator(renderer);
      roomEnv = new RoomEnvironment();
      envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRenderTarget.texture;

      camera = new THREE.PerspectiveCamera(
        intensity === 'stage' ? 38 : 40,
        width / height,
        0.1,
        50
      );
      camera.position.set(0, 0.45, intensity === 'stage' ? 4.3 : 4.1);
      camera.lookAt(0, 0.05, 0);

      // Studio Three-Point Lighting
      const keyLight = new THREE.DirectionalLight('#fff4d6', 2.4);
      keyLight.position.set(3.2, 4.5, 4.0);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(effectiveSecondaryHex, 1.9);
      rimLight.position.set(-3.5, 1.8, -2.5);
      scene.add(rimLight);

      const fillLight = new THREE.PointLight(effectivePrimaryHex, 1.4, 12);
      fillLight.position.set(0, -1.8, 2.6);
      scene.add(fillLight);

      // Materials
      const primaryColor = new THREE.Color(effectivePrimaryHex);
      const secondaryColor = new THREE.Color(effectiveSecondaryHex);

      const obsidianMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color('#0f172a'),
          metalness: 0.72,
          roughness: 0.28
        })
      );

      const goldBrassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: primaryColor,
          metalness: isLocked ? 0.45 : 0.88,
          roughness: isLocked ? 0.55 : 0.16,
          emissive: primaryColor,
          emissiveIntensity: isLocked ? 0.04 : 0.14
        })
      );

      const crystalMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: primaryColor,
          metalness: 0.15,
          roughness: 0.08,
          transmission: 0.42,
          ior: 1.55,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          emissive: primaryColor,
          emissiveIntensity: isLocked ? 0.05 : 0.22 + Math.min(0.28, streakCount * 0.04)
        })
      );

      const secondaryMetalMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: secondaryColor,
          metalness: 0.82,
          roughness: 0.22,
          emissive: secondaryColor,
          emissiveIntensity: isLocked ? 0.03 : 0.16
        })
      );

      // Root Trophy Group + Composite 5–9 Part Architecture
      const rootGroup = new THREE.Group();
      scene.add(rootGroup);

      // 1. Common Stepped Architectural Plinth (2 parts)
      const baseCylinder = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.95, 1.12, 0.24, 24)),
        obsidianMat
      );
      baseCylinder.position.y = -1.16;
      rootGroup.add(baseCylinder);

      const collarRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.96, 0.042, 12, 36)),
        goldBrassMat
      );
      collarRing.rotation.x = Math.PI / 2;
      collarRing.position.y = -1.03;
      rootGroup.add(collarRing);

      // Dynamic animated sub-groups
      const coreSpinner = new THREE.Group();
      coreSpinner.position.y = 0.08;
      rootGroup.add(coreSpinner);

      const ringOuter = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(1.18, 0.036, 12, 48)),
        goldBrassMat
      );
      ringOuter.rotation.x = Math.PI / 3;
      coreSpinner.add(ringOuter);

      const ringInner = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.92, 0.028, 12, 40)),
        secondaryMetalMat
      );
      ringInner.rotation.y = Math.PI / 4;
      coreSpinner.add(ringInner);

      // Orbiting Jewel Nodes (3 parts)
      const orbGeo = trackGeo(new THREE.SphereGeometry(0.085, 14, 14));
      for (let i = 0; i < 3; i++) {
        const angle = (i * Math.PI * 2) / 3;
        const orb = new THREE.Mesh(orbGeo, i === 0 ? goldBrassMat : secondaryMetalMat);
        orb.position.set(Math.cos(angle) * 1.18, Math.sin(angle) * 0.28, Math.sin(angle) * 1.18);
        coreSpinner.add(orb);
      }

      // Archetype-Specific Sculptural Core (2–4 parts)
      if (archetype === 'astrolabe_gyro') {
        const coreSphere = new THREE.Mesh(
          trackGeo(new THREE.IcosahedronGeometry(0.48, 1)),
          crystalMat
        );
        coreSpinner.add(coreSphere);

        const meridianRing = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.68, 0.032, 12, 40)),
          goldBrassMat
        );
        meridianRing.rotation.z = Math.PI / 3;
        coreSpinner.add(meridianRing);

        const needleTop = new THREE.Mesh(
          trackGeo(new THREE.ConeGeometry(0.09, 0.42, 8)),
          goldBrassMat
        );
        needleTop.position.y = 0.72;
        coreSpinner.add(needleTop);
      } else if (archetype === 'helical_knot') {
        const knot = new THREE.Mesh(
          trackGeo(new THREE.TorusKnotGeometry(0.45, 0.14, 64, 12, 2, 3)),
          goldBrassMat
        );
        coreSpinner.add(knot);

        const innerHeart = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.28, 0)),
          crystalMat
        );
        coreSpinner.add(innerHeart);
      } else if (archetype === 'crown_citadel') {
        const monolith = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.56, 0)),
          crystalMat
        );
        monolith.scale.set(0.86, 1.28, 0.86);
        coreSpinner.add(monolith);

        const crownBand = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.62, 0.56, 0.16, 8, 1, true)),
          goldBrassMat
        );
        crownBand.position.y = -0.32;
        coreSpinner.add(crownBand);

        const spireGeo = trackGeo(new THREE.ConeGeometry(0.08, 0.34, 6));
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          const spire = new THREE.Mesh(spireGeo, goldBrassMat);
          spire.position.set(Math.cos(a) * 0.56, -0.05, Math.sin(a) * 0.56);
          coreSpinner.add(spire);
        }
      } else if (archetype === 'harmonic_crystal') {
        const mainCrystal = new THREE.Mesh(
          trackGeo(new THREE.DodecahedronGeometry(0.54, 0)),
          crystalMat
        );
        coreSpinner.add(mainCrystal);

        const sideShardA = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.24, 0)),
          secondaryMetalMat
        );
        sideShardA.position.set(0.52, 0.25, 0.12);
        sideShardA.scale.set(0.7, 1.4, 0.7);
        coreSpinner.add(sideShardA);

        const sideShardB = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.22, 0)),
          goldBrassMat
        );
        sideShardB.position.set(-0.5, -0.18, -0.15);
        sideShardB.scale.set(0.7, 1.35, 0.7);
        coreSpinner.add(sideShardB);
      } else {
        // 'polyhedron_prism'
        const outerCage = new THREE.Mesh(
          trackGeo(new THREE.OctahedronGeometry(0.66, 0)),
          new THREE.MeshStandardMaterial({
            color: primaryColor,
            wireframe: true,
            transparent: true,
            opacity: 0.55
          })
        );
        trackMat(outerCage.material);
        coreSpinner.add(outerCage);

        const innerPrism = new THREE.Mesh(
          trackGeo(new THREE.IcosahedronGeometry(0.42, 0)),
          crystalMat
        );
        coreSpinner.add(innerPrism);
      }

      // Completion Halo Crown when Game is Mastered
      if (isCompleted) {
        const haloCrown = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(0.52, 0.032, 10, 32)),
          trackMat(
            new THREE.MeshStandardMaterial({
              color: '#34d399',
              metalness: 0.85,
              roughness: 0.15,
              emissive: '#10b981',
              emissiveIntensity: 0.35
            })
          )
        );
        haloCrown.rotation.x = Math.PI / 2;
        haloCrown.position.y = 0.98;
        coreSpinner.add(haloCrown);
      }

      // Handle Container Resizing
      resizeObserver = new ResizeObserver((entries) => {
        if (disposed) return;
        for (const entry of entries) {
          const w = Math.max(48, Math.round(entry.contentRect.width));
          const h = Math.max(48, Math.round(entry.contentRect.height));
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
          if (shouldReduceMotion) {
            renderer.render(scene, camera);
          }
        }
      });
      resizeObserver.observe(host);

      // Render & Animation Loop
      let lastTime = performance.now();
      let elapsed = 0;

      const stepScene = (now: number) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        if (!shouldReduceMotion) {
          elapsed += dt * (isLocked ? 0.35 : 0.95);
          coreSpinner.rotation.y = elapsed * 0.72 + pointerTargetRef.current.x * 0.55;
          coreSpinner.rotation.x =
            Math.sin(elapsed * 0.55) * 0.12 - pointerTargetRef.current.y * 0.42;
          coreSpinner.position.y = 0.08 + Math.sin(elapsed * 1.4) * 0.06;
          ringOuter.rotation.z = elapsed * 0.48;
          ringInner.rotation.x = elapsed * -0.62;
        } else {
          coreSpinner.rotation.y = 0.45 + pointerTargetRef.current.x * 0.4;
          coreSpinner.rotation.x = -0.1 - pointerTargetRef.current.y * 0.3;
        }

        renderer.render(scene, camera);
      };

      // Initial synchronous render
      stepScene(performance.now());

      if (!shouldReduceMotion) {
        if (isSoftwareGl) {
          const scheduleSoftwareTick = () => {
            if (disposed) return;
            swTimerId = setTimeout(() => {
              if (disposed) return;
              stepScene(performance.now());
              scheduleSoftwareTick();
            }, 90);
          };
          scheduleSoftwareTick();
        } else {
          const animate = (now: number) => {
            if (disposed) return;
            stepScene(now);
            rafId = requestAnimationFrame(animate);
          };
          rafId = requestAnimationFrame(animate);
        }
      }

      return () => {
        disposed = true;
        if (rafId !== null) cancelAnimationFrame(rafId);
        if (swTimerId !== null) clearTimeout(swTimerId);
        resizeObserver?.disconnect();

        disposableGeos.forEach((g) => g.dispose());
        disposableMats.forEach((m) => m.dispose());
        envRenderTarget?.dispose();
        pmremGenerator?.dispose();
        roomEnv?.dispose?.();
        renderer.dispose();
        if (renderer.domElement.parentNode === host) {
          host.removeChild(renderer.domElement);
        }
      };
    } catch {
      setWebglFailed(true);
      return;
    }
  }, [
    archetype,
    effectivePrimaryHex,
    effectiveSecondaryHex,
    intensity,
    isLocked,
    isCompleted,
    streakCount,
    shouldReduceMotion
  ]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    pointerTargetRef.current = { x: nx * 2, y: ny * 2 };
  };

  const handlePointerLeave = () => {
    pointerTargetRef.current = { x: 0, y: 0 };
  };

  if (webglFailed) {
    // Clean CSS 3D fallback emblem if WebGL context is unavailable
    return (
      <div
        role="img"
        aria-label={label}
        className={`relative flex items-center justify-center rounded-2xl border border-[#f2ca50]/35 bg-gradient-to-br from-[#17213a] to-[#080d1a] shadow-inner ${className}`}
      >
        <svg viewBox="0 0 64 64" className="w-4/5 h-4/5" aria-hidden="true">
          <circle
            cx="32"
            cy="32"
            r="24"
            fill="none"
            stroke={effectivePrimaryHex}
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
          <polygon
            points="32,10 50,28 32,54 14,28"
            fill={effectivePrimaryHex}
            fillOpacity="0.22"
            stroke={effectivePrimaryHex}
            strokeWidth="1.6"
          />
          <circle
            cx="32"
            cy="30"
            r="6"
            fill={effectiveSecondaryHex}
            fillOpacity="0.7"
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={label}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative overflow-hidden select-none ${className}`}
    />
  );
};
