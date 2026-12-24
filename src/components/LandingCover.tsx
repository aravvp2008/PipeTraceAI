import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowRight, Moon, Sun } from 'lucide-react';

interface LandingCoverProps {
  onGetStarted: () => void;
  theme: 'light' | 'dark';
  onChangeTheme: (theme: 'light' | 'dark') => void;
}

/**
 * Generates a smooth radial optical glow texture for additive volumetric corona & core bloom.
 */
function createSoftGlowTexture(innerHex: string, midHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.28, midHex);
    grad.addColorStop(0.65, 'rgba(37, 99, 235, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an analytical smooth capsule cross-section LatheGeometry (semicircular
 * rounded front and back lips with seamless walls and 220 radial segments for zero faceting).
 */
function createSculptedRingGeometry(
  innerR: number,
  outerR: number,
  depth: number,
): THREE.LatheGeometry {
  const halfWall = (outerR - innerR) * 0.5;
  const midR = (innerR + outerR) * 0.5;
  const straightHalf = Math.max(0.02, depth * 0.5 - halfWall);
  const arcSteps = 20;
  const pts: THREE.Vector2[] = [];

  // Front rounded semicircular lip (+Z face, swept cleanly from inner wall to outer wall)
  for (let i = 0; i <= arcSteps; i++) {
    const a = Math.PI - (i / arcSteps) * Math.PI; // PI -> 0
    pts.push(
      new THREE.Vector2(
        midR + Math.cos(a) * halfWall,
        straightHalf + Math.sin(a) * halfWall,
      ),
    );
  }

  // Back rounded semicircular lip (-Z face, swept cleanly from outer wall back to inner wall)
  for (let i = 0; i <= arcSteps; i++) {
    const a = -(i / arcSteps) * Math.PI; // 0 -> -PI
    pts.push(
      new THREE.Vector2(
        midR + Math.cos(a) * halfWall,
        -straightHalf + Math.sin(a) * halfWall,
      ),
    );
  }

  // Close the profile loop along the inner cylindrical wall
  pts.push(pts[0].clone());

  const geo = new THREE.LatheGeometry(pts, 220);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export const LandingCover: React.FC<LandingCoverProps> = ({
  onGetStarted,
  theme,
  onChangeTheme,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const themeRef = useRef<'light' | 'dark'>(theme);
  themeRef.current = theme;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.035).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // True 3/4 side POV perspective looking diagonally into the nested spiral tunnel
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 60);
    const baseCamPos = new THREE.Vector3(-4.25, -0.88, 6.15);
    const lookTarget = new THREE.Vector3(0.32, 0.02, -0.58);
    camera.position.copy(baseCamPos);
    camera.lookAt(lookTarget);

    // Multi-point studio + interior volumetric lighting
    const hemiLight = new THREE.HemisphereLight('#E0F2FE', '#090D16', 0.8);
    scene.add(hemiLight);

    // Revolving studio softbox key light so glossy highlights sweep realistically
    const orbitKeyLight = new THREE.DirectionalLight('#FFFFFF', 2.8);
    orbitKeyLight.position.set(-5.0, 5.4, 6.2);
    scene.add(orbitKeyLight);

    const cobaltRimLight = new THREE.DirectionalLight('#60A5FA', 2.4);
    cobaltRimLight.position.set(5.8, -3.4, 3.2);
    scene.add(cobaltRimLight);

    const violetBackRim = new THREE.DirectionalLight('#A5B4FC', 1.6);
    violetBackRim.position.set(-2.5, -4.5, -3.5);
    scene.add(violetBackRim);

    // Deep luminous cyan/blue core light illuminating inside the curved cylinder walls
    const coreLight = new THREE.PointLight('#38BDF8', 24, 14, 1.35);
    coreLight.position.set(0.2, 0.04, -0.75);
    scene.add(coreLight);

    const throatLight = new THREE.PointLight('#6366F1', 14, 11, 1.5);
    throatLight.position.set(-0.9, 1.1, 1.35);
    scene.add(throatLight);

    const coreGlowTex = createSoftGlowTexture(
      'rgba(240, 249, 255, 0.95)',
      'rgba(96, 165, 250, 0.55)',
    );
    const ambientHaloTex = createSoftGlowTexture(
      'rgba(99, 102, 241, 0.34)',
      'rgba(37, 99, 235, 0.24)',
    );

    // Main angled spiral assembly tilted toward a side/3-quarter POV
    const spiralRoot = new THREE.Group();
    spiralRoot.position.set(0.18, 0.04, 0);
    spiralRoot.rotation.set(0.12, 0.44, -0.16);
    scene.add(spiralRoot);

    // Velvety-smooth satin alloy materials (zero grainy bump/noise maps)
    const outerAlloyMat = new THREE.MeshStandardMaterial({
      color: '#CBD5E1',
      emissive: '#1D4ED8',
      emissiveIntensity: 0.16,
      metalness: 0.7,
      roughness: 0.26,
      side: THREE.DoubleSide,
    });

    const deepCobaltMat = new THREE.MeshStandardMaterial({
      color: '#1E3A8A',
      emissive: '#0B1D5E',
      emissiveIntensity: 0.24,
      metalness: 0.64,
      roughness: 0.32,
      side: THREE.DoubleSide,
    });

    const satinAzureMat = new THREE.MeshStandardMaterial({
      color: '#0284C7',
      emissive: '#1E40AF',
      emissiveIntensity: 0.32,
      metalness: 0.62,
      roughness: 0.28,
      side: THREE.DoubleSide,
    });

    const coreOrbMat = new THREE.MeshStandardMaterial({
      color: '#E0F2FE',
      emissive: '#3B82F6',
      emissiveIntensity: 1.05,
      metalness: 0.2,
      roughness: 0.32,
    });

    const coreGlowSpriteMat = new THREE.SpriteMaterial({
      map: coreGlowTex,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const outerHaloSpriteMat = new THREE.SpriteMaterial({
      map: ambientHaloTex,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const applyThemePalette = (mode: 'light' | 'dark') => {
      if (mode === 'dark') {
        outerAlloyMat.color.set('#CBD5E1');
        outerAlloyMat.emissive.set('#1D4ED8');
        outerAlloyMat.emissiveIntensity = 0.18;

        deepCobaltMat.color.set('#1E3A8A');
        deepCobaltMat.emissive.set('#0B1D5E');
        deepCobaltMat.emissiveIntensity = 0.26;

        satinAzureMat.color.set('#0284C7');
        satinAzureMat.emissive.set('#1E40AF');
        satinAzureMat.emissiveIntensity = 0.34;

        coreOrbMat.color.set('#E0F2FE');
        coreOrbMat.emissive.set('#60A5FA');
        coreOrbMat.emissiveIntensity = 1.1;

        coreGlowSpriteMat.opacity = 0.48;
        coreGlowSpriteMat.blending = THREE.AdditiveBlending;
        outerHaloSpriteMat.opacity = 0.36;
        outerHaloSpriteMat.blending = THREE.AdditiveBlending;

        coreLight.intensity = 16;
        hemiLight.intensity = 0.78;
      } else {
        outerAlloyMat.color.set('#E2E8F0');
        outerAlloyMat.emissive.set('#0369A1');
        outerAlloyMat.emissiveIntensity = 0.08;

        deepCobaltMat.color.set('#0369A1');
        deepCobaltMat.emissive.set('#075985');
        deepCobaltMat.emissiveIntensity = 0.1;

        satinAzureMat.color.set('#38BDF8');
        satinAzureMat.emissive.set('#0284C7');
        satinAzureMat.emissiveIntensity = 0.16;

        coreOrbMat.color.set('#F8FAFC');
        coreOrbMat.emissive.set('#0EA5E9');
        coreOrbMat.emissiveIntensity = 0.75;

        coreGlowSpriteMat.opacity = 0.22;
        coreGlowSpriteMat.blending = THREE.NormalBlending;
        outerHaloSpriteMat.opacity = 0.14;
        outerHaloSpriteMat.blending = THREE.NormalBlending;

        coreLight.intensity = 10;
        hemiLight.intensity = 1.25;
      }
    };

    applyThemePalette(themeRef.current);

    // Nested Sculpted Satin-Alloy Cylindrical Stages
    interface SpiralStage {
      group: THREE.Group;
      eccentricity: number;
      orbitSpeed: number;
      spinSpeed: number;
      phase: number;
    }

    const stages: SpiralStage[] = [];
    const ringSpecs = [
      {
        inner: 2.34,
        outer: 2.54,
        depth: 0.86,
        z: 0.76,
        ecc: 0.04,
        orbit: 0.48,
        spin: 0.42,
        mat: outerAlloyMat,
      },
      {
        inner: 1.88,
        outer: 2.16,
        depth: 1.04,
        z: 0.3,
        ecc: 0.16,
        orbit: 0.64,
        spin: -0.54,
        mat: deepCobaltMat,
      },
      {
        inner: 1.48,
        outer: 1.76,
        depth: 1.12,
        z: -0.16,
        ecc: 0.21,
        orbit: 0.8,
        spin: 0.68,
        mat: satinAzureMat,
      },
      {
        inner: 1.12,
        outer: 1.36,
        depth: 1.06,
        z: -0.62,
        ecc: 0.19,
        orbit: 0.96,
        spin: -0.82,
        mat: deepCobaltMat,
      },
      {
        inner: 0.8,
        outer: 1.0,
        depth: 0.94,
        z: -1.04,
        ecc: 0.13,
        orbit: 1.12,
        spin: 0.98,
        mat: satinAzureMat,
      },
      {
        inner: 0.52,
        outer: 0.67,
        depth: 0.78,
        z: -1.38,
        ecc: 0.07,
        orbit: 1.28,
        spin: -1.16,
        mat: outerAlloyMat,
      },
    ];

    ringSpecs.forEach((spec, idx) => {
      const grp = new THREE.Group();
      grp.position.z = spec.z;

      const geo = createSculptedRingGeometry(spec.inner, spec.outer, spec.depth);
      const mesh = new THREE.Mesh(geo, spec.mat);
      grp.add(mesh);

      // Smooth full 360-degree rounded lip accent
      const lipGeo = new THREE.TorusGeometry(
        (spec.inner + spec.outer) * 0.5,
        Math.max(0.02, (spec.outer - spec.inner) * 0.14),
        32,
        220,
      );
      const lipMesh = new THREE.Mesh(lipGeo, outerAlloyMat);
      lipMesh.position.z = spec.depth * 0.45;
      grp.add(lipMesh);

      grp.rotation.x = (idx % 2 === 0 ? 1 : -1) * 0.05;
      grp.rotation.y = (idx - 2.5) * 0.035;
      grp.rotation.z = idx * 0.92;

      spiralRoot.add(grp);
      stages.push({
        group: grp,
        eccentricity: spec.ecc,
        orbitSpeed: spec.orbit,
        spinSpeed: spec.spin,
        phase: idx * 1.05,
      });
    });

    // Seamless Tapered 3D Helical Ribbon threading inside the nested tunnel
    const helixPts: THREE.Vector3[] = [];
    const helixTurns = 2.5;
    const helixSteps = 220;
    for (let s = 0; s <= helixSteps; s++) {
      const t = s / helixSteps;
      const angle = t * Math.PI * 2 * helixTurns;
      const rad = THREE.MathUtils.lerp(2.24, 0.56, t);
      const zPos = THREE.MathUtils.lerp(0.86, -1.44, t);
      helixPts.push(new THREE.Vector3(Math.cos(angle) * rad, Math.sin(angle) * rad, zPos));
    }
    const helixCurve = new THREE.CatmullRomCurve3(helixPts);
    const helixGeo = new THREE.TubeGeometry(helixCurve, 280, 0.034, 28, false);
    const helixMesh = new THREE.Mesh(helixGeo, outerAlloyMat);
    spiralRoot.add(helixMesh);

    // Subtle Luminous Core Orb + Soft Volumetric Glow
    const coreOrb = new THREE.Mesh(new THREE.SphereGeometry(0.4, 48, 48), coreOrbMat);
    coreOrb.position.set(0, 0, -1.34);
    spiralRoot.add(coreOrb);

    const coreSprite = new THREE.Sprite(coreGlowSpriteMat);
    coreSprite.position.set(0, 0, -1.32);
    coreSprite.scale.set(2.05, 2.05, 1);
    spiralRoot.add(coreSprite);

    const outerCoronaSprite = new THREE.Sprite(outerHaloSpriteMat);
    outerCoronaSprite.position.set(0, 0, -0.35);
    outerCoronaSprite.scale.set(6.8, 6.8, 1);
    spiralRoot.add(outerCoronaSprite);

    // Subtle floating atmospheric motes swirling gently inside the tunnel
    const moteCount = 48;
    const motePositions = new Float32Array(moteCount * 3);
    const moteSeeds: { r: number; angle: number; z: number; speed: number }[] = [];
    for (let i = 0; i < moteCount; i++) {
      const r = 0.4 + Math.random() * 2.15;
      const angle = Math.random() * Math.PI * 2;
      const z = -1.3 + Math.random() * 2.4;
      moteSeeds.push({ r, angle, z, speed: 0.15 + Math.random() * 0.25 });
      motePositions[i * 3] = Math.cos(angle) * r;
      motePositions[i * 3 + 1] = Math.sin(angle) * r;
      motePositions[i * 3 + 2] = z;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      map: coreGlowTex,
      size: 0.075,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const motePoints = new THREE.Points(moteGeo, moteMat);
    spiralRoot.add(motePoints);

    // Interactive cursor parallax
    let targetMouseX = 0;
    let targetMouseY = 0;
    let smoothMouseX = 0;
    let smoothMouseY = 0;

    const onPointerMove = (e: PointerEvent) => {
      targetMouseX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      targetMouseY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastTheme = themeRef.current;
    const clock = new THREE.Clock();

    const tick = () => {
      if (disposed) return;

      if (themeRef.current !== lastTheme) {
        lastTheme = themeRef.current;
        applyThemePalette(lastTheme);
      }

      const delta = prefersReducedMotion ? 0 : Math.min(clock.getDelta(), 0.06);
      const elapsed = prefersReducedMotion ? 1.2 : clock.getElapsedTime();

      smoothMouseX += (targetMouseX - smoothMouseX) * 0.05;
      smoothMouseY += (targetMouseY - smoothMouseY) * 0.05;

      // Subtle camera float + interactive side-POV parallax
      camera.position.x = baseCamPos.x + smoothMouseX * 0.45 + Math.sin(elapsed * 0.32) * 0.14;
      camera.position.y = baseCamPos.y - smoothMouseY * 0.32 + Math.cos(elapsed * 0.25) * 0.1;
      camera.lookAt(lookTarget);

      // Gentle studio softbox sweep across the brushed alloy surfaces
      orbitKeyLight.position.x = -5.0 + Math.sin(elapsed * 0.45) * 1.4;
      orbitKeyLight.position.y = 5.4 + Math.cos(elapsed * 0.38) * 1.1;

      helixMesh.rotation.z += delta * 0.56;

      for (let i = 0; i < stages.length; i++) {
        const st = stages[i];
        const orbitTheta = elapsed * st.orbitSpeed + st.phase;
        st.group.position.x = Math.cos(orbitTheta) * st.eccentricity;
        st.group.position.y = Math.sin(orbitTheta) * st.eccentricity;
        st.group.rotation.z += delta * st.spinSpeed;
      }

      // Update floating dust motes
      const posAttr = moteGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const m = moteSeeds[i];
        const a = m.angle + elapsed * m.speed;
        posAttr.setXYZ(i, Math.cos(a) * m.r, Math.sin(a) * m.r, m.z);
      }
      posAttr.needsUpdate = true;

      const corePulse = 1 + Math.sin(elapsed * 2.0) * 0.045;
      coreOrb.scale.setScalar(corePulse);
      coreSprite.scale.set(2.05 * corePulse, 2.05 * corePulse, 1);

      renderer.render(scene, camera);

      if (!prefersReducedMotion) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      resizeObserver.disconnect();
      envTex.dispose();
      coreGlowTex.dispose();
      ambientHaloTex.dispose();
      moteGeo.dispose();
      moteMat.dispose();
      coreGlowSpriteMat.dispose();
      outerHaloSpriteMat.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
      renderer.dispose();
      container.innerHTML = '';
    };
  }, []);

  return (
    <div className="min-h-[100dvh] overflow-x-hidden overflow-y-auto flex flex-col items-center justify-center glass-backdrop text-[#0F172A] dark:text-[#F1F5F9] px-6 py-16 relative">
      {/* Subtle Architectural Grid & Ambient Optical Refraction Glows */}
      <div className="pointer-events-none absolute inset-0 glass-grid-overlay" aria-hidden="true" />
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[36rem] h-[36rem] rounded-full bg-sky-300/30 dark:bg-blue-700/25 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-28 right-1/4 w-[28rem] h-[28rem] rounded-full bg-cyan-200/35 dark:bg-indigo-600/20 blur-3xl"
        aria-hidden="true"
      />

      {/* Full-Viewport Photorealistic 3D Side-POV Rotating Spiral Mount */}
      <div
        ref={mountRef}
        className="pointer-events-none absolute inset-0 z-[1]"
        aria-hidden="true"
      />

      {/* Top-Right Theme Switcher */}
      <div className="absolute top-5 right-5 z-20 flex items-center gap-1 p-1 glass-panel rounded-xl">
        <button
          type="button"
          onClick={() => onChangeTheme('light')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            theme === 'light'
              ? 'bg-[#0F172A]/90 text-white shadow-xs'
              : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-white/60 dark:hover:bg-white/10'
          }`}
        >
          <Sun className="w-3.5 h-3.5" aria-hidden="true" />
          Light
        </button>
        <button
          type="button"
          onClick={() => onChangeTheme('dark')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            theme === 'dark'
              ? 'bg-sky-500/25 text-white border border-sky-400/40 shadow-xs'
              : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-white/60 dark:hover:bg-white/10'
          }`}
        >
          <Moon className="w-3.5 h-3.5" aria-hidden="true" />
          Dark
        </button>
      </div>

      {/* Centered Brand Typography Over the Side-POV 3D Rotating Spiral */}
      <div className="relative z-10 w-full max-w-2xl px-6 py-10 text-center flex flex-col items-center">
        <h1 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-[#0F172A] dark:text-white leading-none drop-shadow-[0_2px_18px_rgba(255,255,255,0.75)] dark:drop-shadow-[0_4px_28px_rgba(37,99,235,0.55)]">
          PipeTraceAI
        </h1>

        <p className="text-sm sm:text-base lg:text-lg font-medium text-[#1E293B] dark:text-[#E2E8F0] mt-4 max-w-lg leading-relaxed drop-shadow-[0_1px_12px_rgba(255,255,255,0.9)] dark:drop-shadow-[0_2px_14px_rgba(0,0,0,0.95)]">
          Smart Water Leak Localization &amp; Blockage Monitoring System
        </p>

        <div className="mt-9">
          <button
            type="button"
            onClick={onGetStarted}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 text-sm font-semibold text-white glass-btn-primary rounded-xl transition-all cursor-pointer whitespace-nowrap"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
};
