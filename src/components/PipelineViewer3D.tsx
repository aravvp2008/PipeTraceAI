import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Droplets,
  Eye,
  RotateCcw,
  Siren,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_PIPE_CONFIG,
  PipeConfig,
  PipelineClassification,
  flowToPct,
  SensorReadings,
  getEffectiveThresholds,
} from '../lib/pipelineClassifier';

interface PipelineViewer3DProps {
  readings: SensorReadings;
  classification: PipelineClassification;
  selectedNode: string | null;
  onInterfereSection?: (presetId: 'leak1' | 'leak2' | 'blockage' | 'fault' | 'normal') => void;
  sirenAudioEnabled: boolean;
  onToggleSirenAudio: () => void;
  sirenTestActive: boolean;
  onToggleSirenTest: () => void;
  audioBlocked?: boolean;
  onUnlockSirenAudio?: () => void;
  theme?: 'light' | 'dark';
  pipeConfig?: PipeConfig;
}

type PipeWallMode = 'cutaway' | 'solid' | 'wireframe';
type CameraPreset = 'iso' | 'front' | 'back' | 'top' | 'bottom' | 'left' | 'right';
type SimPresetId = 'normal' | 'leak1' | 'leak2' | 'blockage' | 'fault';

interface InteractivePartInfo {
  id: string;
  name: string;
  subtitle: string;
  actionLabel?: string;
  focusPos: [number, number, number];
  focusTarget: [number, number, number];
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  iso: { pos: [7.2, 4.1, 8.1], target: [0, 1.38, 0] },
  front: { pos: [0, 1.85, 10.2], target: [0, 1.38, 0] },
  back: { pos: [0, 1.85, -10.2], target: [0, 1.38, 0] },
  top: { pos: [0, 10.6, 0.01], target: [0, 1.38, 0] },
  bottom: { pos: [0, -4.2, 5.6], target: [0, 1.38, 0] },
  left: { pos: [-10.8, 2.2, 0.3], target: [0, 1.38, 0] },
  right: { pos: [10.8, 2.2, 0.3], target: [0, 1.38, 0] },
};

const INTERACTIVE_PARTS: Record<string, InteractivePartInfo> = {
  pump: {
    id: 'pump',
    name: 'Centrifugal Inlet Pump',
    subtitle: 'Pressurized supply pump driving inlet header',
    focusPos: [-4.4, 2.7, 3.8],
    focusTarget: [-5.85, 1.48, 0],
  },
  fin: {
    id: 'fin',
    name: 'Inlet Turbine Flowmeter (F_in)',
    subtitle: 'GPIO 33 · Inline optical-turbine flow transducer',
    focusPos: [-3.1, 2.8, 3.4],
    focusTarget: [-4.25, 1.75, 0],
  },
  p1: {
    id: 'p1',
    name: 'Upstream Pressure Gauge (P1)',
    subtitle: 'GPIO 34 · Bourdon & transducer tap (0–5 bar)',
    focusPos: [-2.4, 3.0, 3.2],
    focusTarget: [-3.4, 2.65, 0],
  },
  valve1: {
    id: 'valve1',
    name: 'Upstream Gate Valve (V1)',
    subtitle: 'Manual isolation wheel · Click to toggle partial blockage test',
    actionLabel: 'Toggle Blockage Test',
    focusPos: [-2.1, 3.1, 3.3],
    focusTarget: [-2.65, 2.1, 0],
  },
  sec1: {
    id: 'sec1',
    name: 'Pipe Span — Section 1 (P1 → P2)',
    subtitle: '3.4 m stainless steel spool with inspection window',
    actionLabel: 'Toggle Section 1 Leak',
    focusPos: [-1.7, 2.3, 4.3],
    focusTarget: [-1.7, 1.48, 0],
  },
  p2: {
    id: 'p2',
    name: 'Mid-Span Pressure Gauge (P2)',
    subtitle: 'GPIO 35 · Central gradient reference tap (0–5 bar)',
    focusPos: [0.6, 3.0, 3.2],
    focusTarget: [0.0, 2.65, 0],
  },
  sec2: {
    id: 'sec2',
    name: 'Pipe Span — Section 2 (P2 → P3)',
    subtitle: '3.4 m downstream spool with inspection window',
    actionLabel: 'Toggle Section 2 Leak',
    focusPos: [1.7, 2.3, 4.3],
    focusTarget: [1.7, 1.48, 0],
  },
  valve2: {
    id: 'valve2',
    name: 'Downstream Gate Valve (V2)',
    subtitle: 'Manual isolation wheel · Click to toggle partial blockage test',
    actionLabel: 'Toggle Blockage Test',
    focusPos: [2.1, 3.1, 3.3],
    focusTarget: [2.65, 2.1, 0],
  },
  p3: {
    id: 'p3',
    name: 'Downstream Pressure Gauge (P3)',
    subtitle: 'GPIO 32 · Terminal pressure tap (0–5 bar)',
    focusPos: [2.4, 3.0, 3.2],
    focusTarget: [3.4, 2.65, 0],
  },
  fout: {
    id: 'fout',
    name: 'Outlet Turbine Flowmeter (F_out)',
    subtitle: 'GPIO 26 · Click to toggle Sensor/Flow Fault test',
    actionLabel: 'Toggle Sensor Fault',
    focusPos: [3.1, 2.8, 3.4],
    focusTarget: [4.25, 1.75, 0],
  },
  cabinet: {
    id: 'cabinet',
    name: 'ESP32 Telemetry Enclosure',
    subtitle: '16×2 I2C LCD readout & acoustic piezo buzzer (GPIO 25)',
    focusPos: [0.3, 1.5, 4.1],
    focusTarget: [0, 0.72, 1.15],
  },
  siren: {
    id: 'siren',
    name: 'Emergency Leak Siren & Strobe Beacon',
    subtitle: 'Dual-horn acoustic alarm + 360° ruby/amber strobe · Click to test or toggle',
    actionLabel: 'Test / Toggle Siren',
    focusPos: [1.55, 2.45, 3.45],
    focusTarget: [0.62, 1.78, 1.22],
  },
  blockage: {
    id: 'blockage',
    name: 'Sediment & Scale Blockage Zone',
    subtitle: 'Internal mineral constriction throttling flow (< 7 L/m) & raising ΔP (> 1.0 bar)',
    actionLabel: 'Toggle Blockage',
    focusPos: [1.35, 2.25, 3.55],
    focusTarget: [0.95, 1.48, 0],
  },
};

// Reusable math objects outside render loop (zero GC)
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

function createBrushedMetalTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    for (let y = 0; y < size; y += 2) {
      const shade = ((y * 17) % 23) - 11;
      ctx.fillStyle =
        shade > 0
          ? `rgba(255, 255, 255, ${(shade * 0.0085).toFixed(3)})`
          : `rgba(15, 23, 42, ${(-shade * 0.0095).toFixed(3)})`;
      ctx.fillRect(0, y, size, 1);
    }

    ctx.strokeStyle = 'rgba(30, 41, 59, 0.25)';
    ctx.lineWidth = 3;
    [128, 384].forEach((x) => {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBrushedBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const v = 116 + ((y * 19) % 25);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createConcreteBayTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#C7CFD9';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 3600; i++) {
      const x = (i * 73) % size;
      const y = (i * 139) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(51,65,85,0.09)';
      ctx.fillRect(x, y, 2, 2);
    }

    ctx.strokeStyle = '#97A1B0';
    ctx.lineWidth = 2;
    for (let i = 0; i <= size; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Seamless tileable water flow texture for CylinderGeometry rotated around Z by +PI/2.
 * Streaks run vertically along V so incrementing texture.offset.y animates flow continuously from -X to +X.
 */
function createWaterStreamTexture(
  variant: 'outer' | 'inner',
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = variant === 'outer' ? '#0284C7' : '#38BDF8';
    ctx.fillRect(0, 0, size, size);

    // Periodic longitudinal wave bands (tile cleanly top-to-bottom and left-to-right)
    const bandCount = variant === 'outer' ? 14 : 20;
    for (let i = 0; i < bandCount; i++) {
      const xBase = ((i + 0.5) / bandCount) * size;
      const width = variant === 'outer' ? 12 + (i % 3) * 5 : 6 + (i % 4) * 3;
      const alpha = variant === 'outer' ? 0.18 + (i % 4) * 0.05 : 0.28 + (i % 3) * 0.1;

      const grad = ctx.createLinearGradient(xBase - width, 0, xBase + width, 0);
      grad.addColorStop(0, 'rgba(224, 242, 254, 0)');
      grad.addColorStop(0.5, `rgba(224, 242, 254, ${alpha.toFixed(2)})`);
      grad.addColorStop(1, 'rgba(224, 242, 254, 0)');

      ctx.fillStyle = grad;
      ctx.fillRect(xBase - width, 0, width * 2, size);
    }

    // Periodic longitudinal caustic pulses along V (y=0 matches y=size exactly)
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      const vy = (y / size) * Math.PI * 2;
      for (let x = 0; x < size; x++) {
        const ux = (x / size) * Math.PI * 2;
        const ripple =
          Math.sin(vy * 3 + Math.sin(ux * 2)) * 0.5 +
          Math.sin(vy * 6 - ux * 3) * 0.35 +
          Math.cos(vy * 9 + ux * 5) * 0.15;
        const boost = ripple > 0.2 ? (ripple - 0.2) * (variant === 'inner' ? 88 : 54) : ripple * 14;
        const idx = (y * size + x) * 4;
        d[idx] = Math.min(255, Math.max(0, d[idx] + boost * 0.75));
        d[idx + 1] = Math.min(255, Math.max(0, d[idx + 1] + boost * 0.95));
        d[idx + 2] = Math.min(255, Math.max(0, d[idx + 2] + boost));
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(variant === 'outer' ? 2 : 3, variant === 'outer' ? 2.4 : 3.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Seamless horizontal foam streaks for TubeGeometry leak jet (U runs along curve length).
 */
function createLeakJetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0EA5E9';
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 24; i++) {
      const y = (i / 24) * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(224,242,254,0.68)' : 'rgba(56,189,248,0.45)';
      ctx.fillRect(0, y, w, 2 + (i % 3));
    }

    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0.45)');
    grad.addColorStop(0.5, 'rgba(224,242,254,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0.45)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Crisp concrete floor stencil marking stations from Inlet Pump -> Section 1 -> Section 2 -> Outlet.
 */
function createFloorLegendTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1536;
  const h = 140;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Map world x in [-6.3, +6.3] -> canvas x in [0, w]
    const mapX = (wx: number) => ((wx + 6.3) / 12.6) * w;

    // Continuous flow axis line
    ctx.strokeStyle = '#0369A1';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(mapX(-5.9), 42);
    ctx.lineTo(mapX(5.7), 42);
    ctx.stroke();

    // Flow arrows
    [-5.1, -2.55, -0.85, 0.85, 2.55, 5.1].forEach((ax) => {
      const cx = mapX(ax);
      ctx.fillStyle = '#0369A1';
      ctx.beginPath();
      ctx.moveTo(cx + 12, 42);
      ctx.lineTo(cx - 8, 30);
      ctx.lineTo(cx - 8, 54);
      ctx.closePath();
      ctx.fill();
    });

    const stations: { x: number; title: string; accent?: string }[] = [
      { x: -5.85, title: 'PUMP IN', accent: '#0369A1' },
      { x: -4.25, title: 'F_in', accent: '#0369A1' },
      { x: -3.4, title: 'P1', accent: '#1A2230' },
      { x: -1.7, title: 'SECTION 1 (3.4m)', accent: '#1A2230' },
      { x: 0.0, title: 'P2', accent: '#1A2230' },
      { x: 1.7, title: 'SECTION 2 (3.4m)', accent: '#1A2230' },
      { x: 3.4, title: 'P3', accent: '#1A2230' },
      { x: 4.25, title: 'F_out', accent: '#0369A1' },
      { x: 5.55, title: 'OUTLET', accent: '#0369A1' },
    ];

    stations.forEach((st) => {
      const cx = mapX(st.x);
      ctx.fillStyle = st.accent || '#1A2230';
      ctx.beginPath();
      ctx.arc(cx, 42, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '700 22px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.title, cx, 98);
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 64, 16, 128, 64, 120);
    grad.addColorStop(0, 'rgba(26, 34, 48, 0.45)');
    grad.addColorStop(0.55, 'rgba(26, 34, 48, 0.18)');
    grad.addColorStop(1, 'rgba(26, 34, 48, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPuddleRippleTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
    grad.addColorStop(0, 'rgba(14, 165, 233, 0.85)');
    grad.addColorStop(0.55, 'rgba(2, 132, 199, 0.62)');
    grad.addColorStop(0.85, 'rgba(2, 132, 199, 0.25)');
    grad.addColorStop(1, 'rgba(2, 132, 199, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.lineWidth = 2;
    [34, 62, 92].forEach((r) => {
      ctx.beginPath();
      ctx.arc(128, 128, r, 0, Math.PI * 2);
      ctx.stroke();
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGaugeDialTexture(label: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.arc(128, 128, 124, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#1A2230';
    ctx.lineWidth = 5;
    ctx.stroke();

    for (let i = 0; i <= 25; i++) {
      const frac = i / 25;
      const angle = (-130 + frac * 260 - 90) * (Math.PI / 180);
      const isMajor = i % 5 === 0;
      const rOuter = 104;
      const rInner = isMajor ? 80 : 94;
      ctx.strokeStyle = i >= 20 ? '#B91C1C' : '#1A2230';
      ctx.lineWidth = isMajor ? 3.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(128 + Math.cos(angle) * rInner, 128 + Math.sin(angle) * rInner);
      ctx.lineTo(128 + Math.cos(angle) * rOuter, 128 + Math.sin(angle) * rOuter);
      ctx.stroke();

      if (isMajor) {
        const val = i / 5;
        ctx.fillStyle = i >= 20 ? '#B91C1C' : '#334155';
        ctx.font = '700 18px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          String(val),
          128 + Math.cos(angle) * 63,
          128 + Math.sin(angle) * 63,
        );
      }
    }

    ctx.fillStyle = '#1A2230';
    ctx.font = '700 28px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label, 128, 180);

    ctx.fillStyle = '#525D6E';
    ctx.font = '600 17px "IBM Plex Mono", monospace';
    ctx.fillText('BAR', 128, 206);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCabinetDisplayTexture(
  title: string,
  subtitle: string,
  state: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = state === 0 ? '#0A2E20' : state <= 2 ? '#450A0A' : '#451A03';
    ctx.fillRect(0, 0, 512, 192);

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let c = 1; c < 16; c++) {
      const x = (c / 16) * 512;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 192);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, 96);
    ctx.lineTo(512, 96);
    ctx.stroke();

    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 504, 184);

    ctx.fillStyle = state === 0 ? '#6EE7B7' : state <= 2 ? '#FCA5A5' : '#FCD34D';
    ctx.font = '700 32px "IBM Plex Mono", monospace';
    ctx.fillText(title.slice(0, 22), 24, 72);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '500 24px "IBM Plex Mono", monospace';
    ctx.fillText(subtitle.slice(0, 26), 24, 146);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPumpNameplateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 176);

    ctx.fillStyle = '#38BDF8';
    ctx.font = '700 30px "IBM Plex Mono", monospace';
    ctx.fillText('PIPETRACE HYDRAULIC SKID', 26, 56);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 22px "IBM Plex Mono", monospace';
    ctx.fillText('1.5 kW · 2900 RPM · IP66', 26, 102);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 20px "IBM Plex Mono", monospace';
    ctx.fillText('MAX HEAD 5.0 BAR · S/N PT-04', 26, 146);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createFlowHeadOledTexture(
  tag: string,
  flowValue: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#06121E';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#0EA5E9';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 120);

    ctx.fillStyle = '#7DD3FC';
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.fillText(tag, 18, 42);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 38px "IBM Plex Mono", monospace';
    ctx.fillText(`${flowValue.toFixed(1)}`, 18, 96);

    ctx.fillStyle = '#38BDF8';
    ctx.font = '600 22px "IBM Plex Mono", monospace';
    ctx.fillText('L/m', 158, 96);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createEsp32BoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 184);

    // Copper PCB traces
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 2;
    for (let t = 0; t < 8; t++) {
      ctx.beginPath();
      ctx.moveTo(40 + t * 18, 28);
      ctx.lineTo(130 + t * 12, 72);
      ctx.lineTo(340, 72 + (t % 4) * 14);
      ctx.stroke();
    }

    // Gold header pins along top and bottom edge
    ctx.fillStyle = '#F59E0B';
    for (let p = 0; p < 15; p++) {
      ctx.fillRect(36 + p * 28, 12, 14, 14);
      ctx.fillRect(36 + p * 28, 166, 14, 14);
    }

    // ESP-WROOM-32 Brushed RF Shield Can
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(185, 42, 165, 108);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 3;
    ctx.strokeRect(185, 42, 165, 108);

    ctx.fillStyle = '#1E293B';
    ctx.font = '700 20px "IBM Plex Mono", monospace';
    ctx.fillText('ESP32-WROOM', 198, 92);
    ctx.font = '600 16px "IBM Plex Mono", monospace';
    ctx.fillText('ADC + I2C TELEM', 198, 120);

    // USB-C port & voltage regulator block
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(14, 70, 32, 52);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(388, 60, 74, 72);
    ctx.fillStyle = '#6EE7B7';
    ctx.font = '700 16px "IBM Plex Mono", monospace';
    ctx.fillText('GPIO', 404, 92);
    ctx.fillText('BUS', 408, 114);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function getPlainEnglishMonitorSummary(
  readings: SensorReadings,
  classification: PipelineClassification,
): string {
  if (classification.state === 1) {
    return `Water escaping Section 1 before P2 (${readings.fin.toFixed(1)} → ${readings.fout.toFixed(1)} L/min); downstream stream slows.`;
  }
  if (classification.state === 2) {
    return `Water escaping Section 2 after P2 (${readings.fin.toFixed(1)} → ${readings.fout.toFixed(1)} L/min); outlet flow drops.`;
  }
  if (classification.state === 3) {
    return `Mineral buildup narrowing Section 1 bore — flow drops to ${readings.fin.toFixed(1)} L/min with ${classification.totalDrop.toFixed(2)} bar head loss.`;
  }
  if (classification.state === 4) {
    return `Sensor physics mismatch detected — check F_out and pressure tap calibration.`;
  }
  return `Continuous balanced water flow from Pump to Outlet (${readings.fin.toFixed(1)} → ${readings.fout.toFixed(1)} L/min).`;
}

export const PipelineViewer3D: React.FC<PipelineViewer3DProps> = ({
  readings,
  classification,
  selectedNode,
  onInterfereSection,
  sirenAudioEnabled,
  onToggleSirenAudio,
  sirenTestActive,
  onToggleSirenTest,
  audioBlocked = false,
  onUnlockSirenAudio,
  theme = 'light',
  pipeConfig = DEFAULT_PIPE_CONFIG,
}) => {
  const thresholds = getEffectiveThresholds(pipeConfig);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [wallMode, setWallMode] = useState<PipeWallMode>('cutaway');
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [activePreset, setActivePreset] = useState<CameraPreset | null>('iso');
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [showLeakSpray, setShowLeakSpray] = useState<boolean>(true);

  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const cameraInstanceRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsInstanceRef = useRef<OrbitControls | null>(null);

  const telemetryRef = useRef({ readings, classification, selectedNode });
  telemetryRef.current = { readings, classification, selectedNode };

  const themeRef = useRef<'light' | 'dark'>(theme);
  themeRef.current = theme;

  const wallModeRef = useRef<PipeWallMode>(wallMode);
  wallModeRef.current = wallMode;

  const autoRotateRef = useRef<boolean>(autoRotate);
  autoRotateRef.current = autoRotate;

  const showLabelsRef = useRef<boolean>(showLabels);
  showLabelsRef.current = showLabels;

  const sirenTestActiveRef = useRef<boolean>(sirenTestActive);
  sirenTestActiveRef.current = sirenTestActive;

  const showLeakSprayRef = useRef<boolean>(showLeakSpray);
  showLeakSprayRef.current = showLeakSpray;

  const selectedPartIdRef = useRef<string | null>(selectedPartId);
  selectedPartIdRef.current = selectedPartId;

  const interfereCallbackRef = useRef(onInterfereSection);
  interfereCallbackRef.current = onInterfereSection;

  const toggleSirenTestRef = useRef(onToggleSirenTest);
  toggleSirenTestRef.current = onToggleSirenTest;

  const unlockAudioRef = useRef(onUnlockSirenAudio);
  unlockAudioRef.current = onUnlockSirenAudio;

  const valveSpinTargetRef = useRef<{ v1: number; v2: number }>({ v1: 0, v2: 0 });

  const unlockAudio = () => {
    unlockAudioRef.current?.();
  };

  const cameraTargetRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.iso.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.iso.target),
  });

  const handleCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const cfg = CAMERA_PRESETS[preset];
    cameraTargetRef.current.pos.set(...cfg.pos);
    cameraTargetRef.current.target.set(...cfg.target);
    cameraTargetRef.current.active = true;
  };

  const focusOnPart = (partId: string) => {
    const info = INTERACTIVE_PARTS[partId];
    if (!info) return;
    setActivePreset(null);
    cameraTargetRef.current.pos.set(...info.focusPos);
    cameraTargetRef.current.target.set(...info.focusTarget);
    cameraTargetRef.current.active = true;
  };

  const nudgeOrbit = (deltaAzimuth: number, deltaPolar: number) => {
    const cam = cameraInstanceRef.current;
    const ctrl = controlsInstanceRef.current;
    if (!cam || !ctrl) return;
    setActivePreset(null);
    const offset = cam.position.clone().sub(ctrl.target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta += deltaAzimuth;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi + deltaPolar, 0.08, Math.PI - 0.08);
    offset.setFromSpherical(spherical);
    cameraTargetRef.current.pos.copy(ctrl.target).add(offset);
    cameraTargetRef.current.target.copy(ctrl.target);
    cameraTargetRef.current.active = true;
  };

  const triggerPartAction = (partId: string) => {
    unlockAudio();
    const cb = interfereCallbackRef.current;
    const curState = telemetryRef.current.classification.state;
    if (partId === 'valve1') {
      valveSpinTargetRef.current.v1 += Math.PI * 2;
      cb?.(curState === 3 ? 'normal' : 'blockage');
    } else if (partId === 'valve2') {
      valveSpinTargetRef.current.v2 += Math.PI * 2;
      cb?.(curState === 3 ? 'normal' : 'blockage');
    } else if (partId === 'sec1') {
      cb?.(curState === 1 ? 'normal' : 'leak1');
    } else if (partId === 'sec2') {
      cb?.(curState === 2 ? 'normal' : 'leak2');
    } else if (partId === 'fout') {
      cb?.(curState === 4 ? 'normal' : 'fault');
    } else if (partId === 'blockage') {
      cb?.(curState === 3 ? 'normal' : 'blockage');
    } else if (partId === 'siren') {
      toggleSirenTestRef.current();
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL graphics context could not be initialized in this browser.');
      return;
    }

    const width = container.clientWidth || 1000;
    const height = container.clientHeight || 580;

    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D viewport context paused. Reset or reload to restore.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

    // Scene & Studio Environment
    const initialDark = themeRef.current === 'dark';
    const initialBgHex = initialDark ? '#090D16' : '#CEDAE8';
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialBgHex);
    scene.fog = new THREE.Fog(initialBgHex, 22, 46);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(39, width / height, 0.1, 80);
    camera.position.set(...CAMERA_PRESETS.iso.pos);
    cameraInstanceRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controlsInstanceRef.current = controls;
    controls.target.set(...CAMERA_PRESETS.iso.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enableRotate = true;
    controls.rotateSpeed = 0.9;
    controls.enableZoom = true;
    controls.zoomSpeed = 1.1;
    controls.enablePan = true;
    controls.panSpeed = 0.85;
    controls.minDistance = 2.6;
    controls.maxDistance = 21;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = Math.PI - 0.12;
    controls.autoRotateSpeed = 1.1;

    const onControlStart = () => {
      cameraTargetRef.current.active = false;
      setActivePreset(null);
    };
    controls.addEventListener('start', onControlStart);

    // 3-Point Studio Lighting + Area Softboxes on Hardware WebGL
    const hemiLight = new THREE.HemisphereLight('#F8FAFC', '#64748B', 0.88);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFF7ED', 1.85);
    keyLight.position.set(7.5, 12.0, 8.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 34;
    keyLight.shadow.camera.left = -9.5;
    keyLight.shadow.camera.right = 9.5;
    keyLight.shadow.camera.top = 7.5;
    keyLight.shadow.camera.bottom = -7.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#DBEAFE', 1.05);
    rimLight.position.set(-8.5, 5.5, -7.5);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softboxTop = new THREE.RectAreaLight('#FFFFFF', 2.4, 9, 2.2);
      softboxTop.position.set(0, 6.2, 3.2);
      softboxTop.lookAt(0, 1.48, 0);
      scene.add(softboxTop);
    }

    // Concrete Test-Bay Floor + Recessed Grated Drainage Channel + Station Legend Decal
    const floorTex = createConcreteBayTexture(maxAnisotropy);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.86,
        metalness: 0.04,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);

    const trenchSumpMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      metalness: 0.35,
      roughness: 0.84,
    });
    const trenchSump = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.015, 1.44), trenchSumpMat);
    trenchSump.position.set(0, 0.008, 0);
    trenchSump.receiveShadow = !isSoftwareGl;
    scene.add(trenchSump);

    // Brushed stainless steel perimeter trench curb rails
    const curbRailMat = new THREE.MeshStandardMaterial({
      color: '#94A3B8',
      metalness: 0.84,
      roughness: 0.24,
    });
    const curbLongGeo = new THREE.BoxGeometry(11.72, 0.036, 0.07);
    [-0.74, 0.74].forEach((cz) => {
      const curb = new THREE.Mesh(curbLongGeo, curbRailMat);
      curb.position.set(0, 0.019, cz);
      curb.receiveShadow = !isSoftwareGl;
      scene.add(curb);
    });
    const curbEndGeo = new THREE.BoxGeometry(0.07, 0.036, 1.55);
    [-5.82, 5.82].forEach((cx) => {
      const curbEnd = new THREE.Mesh(curbEndGeo, curbRailMat);
      curbEnd.position.set(cx, 0.019, 0);
      scene.add(curbEnd);
    });

    // Longitudinal Steel Hydraulic Test-Rig Skid Frame Rails
    const skidFrameMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.72,
      roughness: 0.34,
    });
    const skidRailGeo = new THREE.BoxGeometry(12.6, 0.055, 0.11);
    [-0.64, 0.64].forEach((rz) => {
      const rail = new THREE.Mesh(skidRailGeo, skidFrameMat);
      rail.position.set(-0.6, 0.032, rz);
      rail.castShadow = !isSoftwareGl;
      rail.receiveShadow = !isSoftwareGl;
      scene.add(rail);
    });

    const grateMat = new THREE.MeshStandardMaterial({
      color: '#64748B',
      metalness: 0.78,
      roughness: 0.34,
    });
    const grateBarGeo = new THREE.BoxGeometry(0.045, 0.022, 1.38);
    const grateCount = 48;
    const grateInstanced = new THREE.InstancedMesh(grateBarGeo, grateMat, grateCount);
    for (let g = 0; g < grateCount; g++) {
      _pos.set(-5.55 + (g / (grateCount - 1)) * 11.1, 0.021, 0);
      _quat.identity();
      _scale.set(1, 1, 1);
      _mat4.compose(_pos, _quat, _scale);
      grateInstanced.setMatrixAt(g, _mat4);
    }
    grateInstanced.instanceMatrix.needsUpdate = true;
    grateInstanced.computeBoundingSphere();
    scene.add(grateInstanced);

    const floorLegendTex = createFloorLegendTexture(maxAnisotropy);
    const floorLegendMat = new THREE.MeshBasicMaterial({
      map: floorLegendTex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const floorLegend = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 0.96), floorLegendMat);
    floorLegend.rotation.x = -Math.PI / 2;
    floorLegend.position.set(0, 0.029, 1.88);
    scene.add(floorLegend);

    const shadowTex = createContactShadowTexture();
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(14.2, 4.0),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.026;
    scene.add(contactShadow);

    // Animated Wet Spill Puddle with Ripple Texture
    const puddleTex = createPuddleRippleTexture();
    const spillMat = new THREE.MeshPhysicalMaterial({
      map: puddleTex,
      color: '#0EA5E9',
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const spillPuddle = new THREE.Mesh(new THREE.CircleGeometry(1.22, 36), spillMat);
    spillPuddle.rotation.x = -Math.PI / 2;
    spillPuddle.position.set(-1.7, 0.032, 0.72);
    spillPuddle.visible = false;
    scene.add(spillPuddle);

    // =========================================================================
    // COMPOSITE REALISTIC INDUSTRIAL PIPELINE ASSEMBLY + INTERACTIVE PICKING
    // =========================================================================
    const pipeAssembly = new THREE.Group();
    const pipeCenterY = 1.48;
    scene.add(pipeAssembly);

    const clickableProxies: THREE.Mesh[] = [];
    const registerClickablePart = (
      partId: string,
      size: [number, number, number],
      position: [number, number, number],
    ) => {
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(size[0], size[1], size[2]),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      proxy.position.set(position[0], position[1], position[2]);
      proxy.userData.partId = partId;
      pipeAssembly.add(proxy);
      clickableProxies.push(proxy);
    };

    const steelTex = createBrushedMetalTexture('#B0BDCD', maxAnisotropy);
    const steelBumpTex = createBrushedBumpTexture(maxAnisotropy);

    const brushedSteelMat = new THREE.MeshPhysicalMaterial({
      map: steelTex,
      bumpMap: steelBumpTex,
      bumpScale: 0.008,
      color: '#DCE4EE',
      metalness: 0.92,
      roughness: 0.19,
      anisotropy: 0.85,
      clearcoat: 0.2,
      clearcoatRoughness: 0.16,
    });
    const darkPipeCoatMat = new THREE.MeshPhysicalMaterial({
      map: steelTex,
      bumpMap: steelBumpTex,
      bumpScale: 0.01,
      color: '#3E4C5E',
      metalness: 0.76,
      roughness: 0.3,
      clearcoat: 0.25,
    });
    const cutawayGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#F0F9FF',
      metalness: 0.02,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sightGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#E2E8F0',
      metalness: 0.06,
      roughness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const wireframeMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.4,
      roughness: 0.5,
      wireframe: true,
    });
    const castIronMat = new THREE.MeshStandardMaterial({
      color: '#252F3D',
      metalness: 0.58,
      roughness: 0.54,
    });
    const flangeSteelMat = new THREE.MeshPhysicalMaterial({
      map: steelTex,
      color: '#64748B',
      metalness: 0.86,
      roughness: 0.24,
      clearcoat: 0.15,
    });
    const gasketRubberMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      metalness: 0.04,
      roughness: 0.92,
    });
    const brassMat = new THREE.MeshPhysicalMaterial({
      color: '#DDA644',
      metalness: 0.94,
      roughness: 0.16,
      anisotropy: 0.45,
    });
    const flowBodyMat = new THREE.MeshPhysicalMaterial({
      color: '#0369A1',
      metalness: 0.38,
      roughness: 0.26,
      clearcoat: 0.88,
      clearcoatRoughness: 0.14,
    });
    const valveWheelMat = new THREE.MeshPhysicalMaterial({
      color: '#B91C1C',
      metalness: 0.38,
      roughness: 0.3,
      clearcoat: 0.68,
      clearcoatRoughness: 0.16,
    });
    const impellerMat = new THREE.MeshStandardMaterial({
      color: '#E0F2FE',
      metalness: 0.55,
      roughness: 0.22,
    });

    // Selection highlight ring placed dynamically around selected interactive part
    const selectionHaloMat = new THREE.MeshBasicMaterial({
      color: '#0369A1',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const selectionHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.58, 0.65, 36),
      selectionHaloMat,
    );
    selectionHalo.visible = false;
    pipeAssembly.add(selectionHalo);

    const barrelOuterR = 0.43;
    const barrelInnerR = 0.36;

    // Machined Back Steel Shell + Front Acrylic Inspection Window Arc (Crisp Cutaway)
    const backHalfGeo = new THREE.CylinderGeometry(
      barrelOuterR,
      barrelOuterR,
      3.32,
      32,
      1,
      true,
      Math.PI * 0.52,
      Math.PI * 1.12,
    );
    backHalfGeo.rotateZ(Math.PI / 2);

    const backHalf1 = new THREE.Mesh(backHalfGeo, darkPipeCoatMat);
    backHalf1.position.set(-1.7, pipeCenterY, 0);
    backHalf1.castShadow = !isSoftwareGl;
    pipeAssembly.add(backHalf1);

    const backHalf2 = new THREE.Mesh(backHalfGeo, darkPipeCoatMat);
    backHalf2.position.set(1.7, pipeCenterY, 0);
    backHalf2.castShadow = !isSoftwareGl;
    pipeAssembly.add(backHalf2);

    const frontWindowGeo = new THREE.CylinderGeometry(
      barrelOuterR + 0.004,
      barrelOuterR + 0.004,
      3.32,
      28,
      1,
      true,
      -Math.PI * 0.36,
      Math.PI * 0.88,
    );
    frontWindowGeo.rotateZ(Math.PI / 2);

    const glassWindow1 = new THREE.Mesh(frontWindowGeo, cutawayGlassMat);
    glassWindow1.position.set(-1.7, pipeCenterY, 0);
    glassWindow1.renderOrder = 3;
    pipeAssembly.add(glassWindow1);

    const glassWindow2 = new THREE.Mesh(frontWindowGeo, cutawayGlassMat);
    glassWindow2.position.set(1.7, pipeCenterY, 0);
    glassWindow2.renderOrder = 3;
    pipeAssembly.add(glassWindow2);

    // Cutaway window machined steel frame rails
    const railGeo = new THREE.BoxGeometry(3.32, 0.045, 0.055);
    [-1.7, 1.7].forEach((sx) => {
      const topRail = new THREE.Mesh(railGeo, flangeSteelMat);
      topRail.position.set(sx, pipeCenterY + 0.39, 0.19);
      pipeAssembly.add(topRail);

      const botRail = new THREE.Mesh(railGeo, flangeSteelMat);
      botRail.position.set(sx, pipeCenterY - 0.38, 0.22);
      pipeAssembly.add(botRail);
    });

    // Full 360-degree switchable pipe walls for Solid Steel & CAD Wireframe modes
    const fullSectionGeo = new THREE.CylinderGeometry(
      barrelOuterR + 0.004,
      barrelOuterR + 0.004,
      3.34,
      36,
      1,
      true,
    );
    fullSectionGeo.rotateZ(Math.PI / 2);
    const section1Mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material> = new THREE.Mesh(
      fullSectionGeo,
      brushedSteelMat as THREE.Material,
    );
    section1Mesh.position.set(-1.7, pipeCenterY, 0);
    section1Mesh.castShadow = !isSoftwareGl;
    section1Mesh.visible = false;
    pipeAssembly.add(section1Mesh);

    const section2Mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material> = new THREE.Mesh(
      fullSectionGeo,
      brushedSteelMat as THREE.Material,
    );
    section2Mesh.position.set(1.7, pipeCenterY, 0);
    section2Mesh.castShadow = !isSoftwareGl;
    section2Mesh.visible = false;
    pipeAssembly.add(section2Mesh);

    // Section Status Indicator Bands (clear visual mapping for Section 1 vs Section 2)
    const sec1RingMat = new THREE.MeshStandardMaterial({
      color: '#0284C7',
      emissive: '#0284C7',
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    const sec2RingMat = new THREE.MeshStandardMaterial({
      color: '#0284C7',
      emissive: '#0284C7',
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    const statusBandGeo = new THREE.TorusGeometry(barrelOuterR + 0.02, 0.022, 10, 32);
    const sec1Band = new THREE.Mesh(statusBandGeo, sec1RingMat);
    sec1Band.rotation.y = Math.PI / 2;
    sec1Band.position.set(-1.7, pipeCenterY, 0);
    pipeAssembly.add(sec1Band);

    const sec2Band = new THREE.Mesh(statusBandGeo, sec2RingMat);
    sec2Band.rotation.y = Math.PI / 2;
    sec2Band.position.set(1.7, pipeCenterY, 0);
    pipeAssembly.add(sec2Band);

    registerClickablePart('sec1', [2.1, 0.95, 0.95], [-1.35, pipeCenterY, 0]);
    registerClickablePart('sec2', [2.1, 0.95, 0.95], [1.35, pipeCenterY, 0]);

    // Solid Inlet & Outlet Spools
    const stubGeo = new THREE.CylinderGeometry(barrelOuterR, barrelOuterR, 1.7, 32);
    stubGeo.rotateZ(Math.PI / 2);
    const inletStub = new THREE.Mesh(stubGeo, brushedSteelMat);
    inletStub.position.set(-4.25, pipeCenterY, 0);
    inletStub.castShadow = !isSoftwareGl;
    pipeAssembly.add(inletStub);

    const outletStub = new THREE.Mesh(stubGeo, brushedSteelMat);
    outletStub.position.set(4.25, pipeCenterY, 0);
    outletStub.castShadow = !isSoftwareGl;
    pipeAssembly.add(outletStub);

    // =========================================================================
    // CONTINUOUS DUAL-LAYER PRESSURIZED WATER FLOW (3 SEAMLESS SPANS)
    // Span A: -5.1 to -1.7 (Fin) | Span B: -1.7 to +1.7 | Span C: +1.7 to +5.1 (Fout)
    // =========================================================================
    const spanLen = 3.4;
    const outerWaterGeo = new THREE.CylinderGeometry(
      barrelInnerR - 0.015,
      barrelInnerR - 0.015,
      spanLen,
      28,
      1,
      true,
    );
    outerWaterGeo.rotateZ(Math.PI / 2);

    const innerWaterGeo = new THREE.CylinderGeometry(
      barrelInnerR * 0.56,
      barrelInnerR * 0.56,
      spanLen,
      22,
      1,
      true,
    );
    innerWaterGeo.rotateZ(Math.PI / 2);

    const waterTexA = createWaterStreamTexture('outer', maxAnisotropy);
    const waterTexB = createWaterStreamTexture('outer', maxAnisotropy);
    const waterTexC = createWaterStreamTexture('outer', maxAnisotropy);
    const waterInnerTexA = createWaterStreamTexture('inner', maxAnisotropy);
    const waterInnerTexB = createWaterStreamTexture('inner', maxAnisotropy);
    const waterInnerTexC = createWaterStreamTexture('inner', maxAnisotropy);

    const makeOuterWaterMat = (tex: THREE.CanvasTexture) =>
      new THREE.MeshPhysicalMaterial({
        map: tex,
        color: '#38BDF8',
        emissive: '#0369A1',
        emissiveIntensity: 0.16,
        roughness: 0.08,
        metalness: 0.04,
        clearcoat: 0.9,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      });

    const makeInnerWaterMat = (tex: THREE.CanvasTexture) =>
      new THREE.MeshBasicMaterial({
        map: tex,
        color: '#E0F2FE',
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });

    const waterOuterMatA = makeOuterWaterMat(waterTexA);
    const waterOuterMatB = makeOuterWaterMat(waterTexB);
    const waterOuterMatC = makeOuterWaterMat(waterTexC);
    const waterInnerMatA = makeInnerWaterMat(waterInnerTexA);
    const waterInnerMatB = makeInnerWaterMat(waterInnerTexB);
    const waterInnerMatC = makeInnerWaterMat(waterInnerTexC);

    const waterOuterA = new THREE.Mesh(outerWaterGeo, waterOuterMatA);
    waterOuterA.position.set(-3.4, pipeCenterY, 0);
    waterOuterA.renderOrder = 1;
    pipeAssembly.add(waterOuterA);

    const waterOuterB = new THREE.Mesh(outerWaterGeo, waterOuterMatB);
    waterOuterB.position.set(0.0, pipeCenterY, 0);
    waterOuterB.renderOrder = 1;
    pipeAssembly.add(waterOuterB);

    const waterOuterC = new THREE.Mesh(outerWaterGeo, waterOuterMatC);
    waterOuterC.position.set(3.4, pipeCenterY, 0);
    waterOuterC.renderOrder = 1;
    pipeAssembly.add(waterOuterC);

    const waterInnerA = new THREE.Mesh(innerWaterGeo, waterInnerMatA);
    waterInnerA.position.set(-3.4, pipeCenterY, 0);
    waterInnerA.renderOrder = 2;
    pipeAssembly.add(waterInnerA);

    const waterInnerB = new THREE.Mesh(innerWaterGeo, waterInnerMatB);
    waterInnerB.position.set(0.0, pipeCenterY, 0);
    waterInnerB.renderOrder = 2;
    pipeAssembly.add(waterInnerB);

    const waterInnerC = new THREE.Mesh(innerWaterGeo, waterInnerMatC);
    waterInnerC.position.set(3.4, pipeCenterY, 0);
    waterInnerC.renderOrder = 2;
    pipeAssembly.add(waterInnerC);

    // Directional Glowing Flow Chevrons mounted along front drainage rail
    const chevronGeo = new THREE.ConeGeometry(0.11, 0.24, 4);
    chevronGeo.rotateZ(-Math.PI / 2);
    const chevronMat = new THREE.MeshStandardMaterial({
      color: '#0EA5E9',
      emissive: '#0284C7',
      emissiveIntensity: 0.45,
      roughness: 0.3,
      transparent: true,
      opacity: 0.9,
    });
    const chevronXs = [-4.6, -2.55, -0.85, 0.85, 2.55, 4.6];
    const flowChevrons: THREE.Mesh[] = chevronXs.map((cx) => {
      const m = new THREE.Mesh(chevronGeo, chevronMat);
      m.position.set(cx, 0.09, 0.82);
      scene.add(m);
      return m;
    });

    // Outlet 90-degree Stainless Return Elbow & Sump Discharge Header (x = +5.1 .. +5.55)
    const outletElbowCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(5.1, pipeCenterY, 0),
      new THREE.Vector3(5.48, pipeCenterY, 0),
      new THREE.Vector3(5.68, pipeCenterY - 0.28, 0),
      new THREE.Vector3(5.68, 0.06, 0),
    ]);
    const outletElbowMesh = new THREE.Mesh(
      new THREE.TubeGeometry(outletElbowCurve, 24, barrelOuterR * 0.72, 24, false),
      brushedSteelMat,
    );
    outletElbowMesh.castShadow = !isSoftwareGl;
    pipeAssembly.add(outletElbowMesh);

    const sumpCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.46, 0.08, 24),
      flangeSteelMat,
    );
    sumpCollar.position.set(5.68, 0.04, 0);
    pipeAssembly.add(sumpCollar);

    // Bolted ANSI Flanges + Tapered Weld-Neck Collars + Gaskets + 50 Instanced Brass Hex Bolts
    const flangeXs = [-5.1, -3.4, 0.0, 3.4, 5.1];
    const flangeGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.13, 32);
    flangeGeo.rotateZ(Math.PI / 2);
    const weldNeckGeo = new THREE.CylinderGeometry(0.45, 0.54, 0.16, 28);
    weldNeckGeo.rotateZ(Math.PI / 2);
    const gasketGeo = new THREE.CylinderGeometry(0.58, 0.58, 0.04, 32);
    gasketGeo.rotateZ(Math.PI / 2);

    flangeXs.forEach((fx) => {
      const flange = new THREE.Mesh(flangeGeo, flangeSteelMat);
      flange.position.set(fx, pipeCenterY, 0);
      flange.castShadow = !isSoftwareGl;
      pipeAssembly.add(flange);

      const neckLeft = new THREE.Mesh(weldNeckGeo, brushedSteelMat);
      neckLeft.position.set(fx - 0.11, pipeCenterY, 0);
      pipeAssembly.add(neckLeft);

      const neckRight = new THREE.Mesh(weldNeckGeo, brushedSteelMat);
      neckRight.rotation.y = Math.PI;
      neckRight.position.set(fx + 0.11, pipeCenterY, 0);
      pipeAssembly.add(neckRight);

      const gasket = new THREE.Mesh(gasketGeo, gasketRubberMat);
      gasket.position.set(fx, pipeCenterY, 0);
      pipeAssembly.add(gasket);
    });

    const boltGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.22, 6);
    boltGeo.rotateZ(Math.PI / 2);
    const boltInstanced = new THREE.InstancedMesh(boltGeo, brassMat, flangeXs.length * 10);
    let boltIdx = 0;
    flangeXs.forEach((fx) => {
      for (let b = 0; b < 10; b++) {
        const ang = (b / 10) * Math.PI * 2;
        _pos.set(fx, pipeCenterY + Math.cos(ang) * 0.54, Math.sin(ang) * 0.54);
        _quat.identity();
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        boltInstanced.setMatrixAt(boltIdx++, _mat4);
      }
    });
    boltInstanced.instanceMatrix.needsUpdate = true;
    boltInstanced.computeBoundingSphere();
    pipeAssembly.add(boltInstanced);

    // Beveled A-Frame Structural Steel Stanchion Saddles + U-Clamps + Corner Anchor Bolts
    const saddleXs = [-4.25, -1.7, 1.7, 4.25];
    const stanchionShape = new THREE.Shape();
    stanchionShape.moveTo(-0.46, 0);
    stanchionShape.lineTo(0.46, 0);
    stanchionShape.lineTo(0.26, 0.94);
    stanchionShape.lineTo(-0.26, 0.94);
    stanchionShape.closePath();

    const stanchionHole = new THREE.Path();
    stanchionHole.moveTo(-0.18, 0.18);
    stanchionHole.lineTo(0.18, 0.18);
    stanchionHole.lineTo(0.1, 0.62);
    stanchionHole.lineTo(-0.1, 0.62);
    stanchionHole.closePath();
    stanchionShape.holes.push(stanchionHole);

    const stanchionGeo = new THREE.ExtrudeGeometry(stanchionShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    stanchionGeo.center();
    stanchionGeo.rotateY(Math.PI / 2);

    const basePlateGeo = new THREE.BoxGeometry(0.56, 0.07, 1.44);
    const cradleGeo = new THREE.TorusGeometry(0.47, 0.072, 12, 24, Math.PI);
    const topClampGeo = new THREE.TorusGeometry(0.465, 0.028, 10, 24, Math.PI);

    const anchorBoltGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.075, 6);
    const anchorBoltInstanced = new THREE.InstancedMesh(
      anchorBoltGeo,
      brassMat,
      saddleXs.length * 4,
    );
    let anchorIdx = 0;

    saddleXs.forEach((sx) => {
      const saddleGroup = new THREE.Group();
      const base = new THREE.Mesh(basePlateGeo, castIronMat);
      base.position.set(sx, 0.065, 0);
      base.castShadow = !isSoftwareGl;
      base.receiveShadow = !isSoftwareGl;
      saddleGroup.add(base);

      const frame = new THREE.Mesh(stanchionGeo, darkPipeCoatMat);
      frame.position.set(sx, 0.56, 0);
      frame.castShadow = !isSoftwareGl;
      saddleGroup.add(frame);

      const cradle = new THREE.Mesh(cradleGeo, castIronMat);
      cradle.rotation.y = Math.PI / 2;
      cradle.rotation.z = Math.PI;
      cradle.position.set(sx, pipeCenterY, 0);
      saddleGroup.add(cradle);

      const topStrap = new THREE.Mesh(topClampGeo, brushedSteelMat);
      topStrap.rotation.y = Math.PI / 2;
      topStrap.position.set(sx, pipeCenterY, 0);
      saddleGroup.add(topStrap);

      pipeAssembly.add(saddleGroup);

      [
        [-0.19, -0.6],
        [0.19, -0.6],
        [-0.19, 0.6],
        [0.19, 0.6],
      ].forEach(([dx, dz]) => {
        _pos.set(sx + dx, 0.1, dz);
        _quat.identity();
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        anchorBoltInstanced.setMatrixAt(anchorIdx++, _mat4);
      });
    });
    anchorBoltInstanced.instanceMatrix.needsUpdate = true;
    anchorBoltInstanced.computeBoundingSphere();
    pipeAssembly.add(anchorBoltInstanced);

    // Multi-Part Centrifugal Inlet Pump Skid (x = -5.85) with Lathe Volute, Cover Bolts & Nameplate
    const pumpGroup = new THREE.Group();
    pumpGroup.position.set(-5.85, pipeCenterY, 0);

    const voluteProfile = [
      new THREE.Vector2(0.0, -0.34),
      new THREE.Vector2(0.64, -0.34),
      new THREE.Vector2(0.78, -0.18),
      new THREE.Vector2(0.78, 0.18),
      new THREE.Vector2(0.64, 0.34),
      new THREE.Vector2(0.0, 0.34),
    ];
    const voluteGeo = new THREE.LatheGeometry(voluteProfile, 32);
    voluteGeo.rotateX(Math.PI / 2);
    const volute = new THREE.Mesh(voluteGeo, flowBodyMat);
    volute.castShadow = !isSoftwareGl;
    pumpGroup.add(volute);

    const dischargeNeck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.43, 0.56, 0.48, 24),
      brushedSteelMat,
    );
    dischargeNeck.rotation.z = Math.PI / 2;
    dischargeNeck.position.set(0.55, 0, 0);
    pumpGroup.add(dischargeNeck);

    const suctionPort = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.36, 0.44, 24),
      brushedSteelMat,
    );
    suctionPort.rotation.x = Math.PI / 2;
    suctionPort.position.set(0, 0, 0.46);
    pumpGroup.add(suctionPort);

    const suctionFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.08, 24),
      flangeSteelMat,
    );
    suctionFlange.rotation.x = Math.PI / 2;
    suctionFlange.position.set(0, 0, 0.66);
    pumpGroup.add(suctionFlange);

    // 10 perimeter brass bolts on volute inspection face
    const voluteBoltGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.08, 6);
    voluteBoltGeo.rotateX(Math.PI / 2);
    for (let vb = 0; vb < 10; vb++) {
      const ang = (vb / 10) * Math.PI * 2;
      const bMesh = new THREE.Mesh(voluteBoltGeo, brassMat);
      bMesh.position.set(Math.cos(ang) * 0.55, Math.sin(ang) * 0.55, 0.34);
      pumpGroup.add(bMesh);
    }

    const motorBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.43, 0.43, 0.96, 28),
      darkPipeCoatMat,
    );
    motorBody.rotation.z = Math.PI / 2;
    motorBody.position.set(-0.82, 0, 0);
    motorBody.castShadow = !isSoftwareGl;
    pumpGroup.add(motorBody);

    const finGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.025, 28);
    finGeo.rotateZ(Math.PI / 2);
    for (let f = 0; f < 11; f++) {
      const fin = new THREE.Mesh(finGeo, flangeSteelMat);
      fin.position.set(-1.18 + f * 0.072, 0, 0);
      pumpGroup.add(fin);
    }

    const fanShroud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.41, 0.28, 28),
      flowBodyMat,
    );
    fanShroud.rotation.z = Math.PI / 2;
    fanShroud.position.set(-1.38, 0, 0);
    pumpGroup.add(fanShroud);

    const fanGrillCap = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.025, 8, 20),
      brushedSteelMat,
    );
    fanGrillCap.rotation.y = Math.PI / 2;
    fanGrillCap.position.set(-1.52, 0, 0);
    pumpGroup.add(fanGrillCap);

    const motorJunction = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.32), flangeSteelMat);
    motorJunction.position.set(-0.82, 0.52, 0);
    pumpGroup.add(motorJunction);

    const junctionGland = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.14, 12),
      brassMat,
    );
    junctionGland.rotation.x = Math.PI / 2;
    junctionGland.position.set(-0.82, 0.52, -0.2);
    pumpGroup.add(junctionGland);

    const pumpNameplateTex = createPumpNameplateTexture(maxAnisotropy);
    const pumpNameplate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.23),
      new THREE.MeshBasicMaterial({ map: pumpNameplateTex }),
    );
    pumpNameplate.position.set(-0.82, 0.02, 0.498);
    pumpGroup.add(pumpNameplate);

    // Structural pump skid + rubber vibration mounts
    const pumpSkidTop = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 1.16), castIronMat);
    pumpSkidTop.position.set(-0.5, -0.62, 0);
    pumpSkidTop.castShadow = !isSoftwareGl;
    pumpGroup.add(pumpSkidTop);

    const pumpPedestalBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.68, 0.88),
      darkPipeCoatMat,
    );
    pumpPedestalBody.position.set(-0.5, -1.04, 0);
    pumpPedestalBody.castShadow = !isSoftwareGl;
    pumpGroup.add(pumpPedestalBody);

    [
      [-1.32, -0.48],
      [0.32, -0.48],
      [-1.32, 0.48],
      [0.32, 0.48],
    ].forEach(([px, pz]) => {
      const vibPad = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.09, 16), gasketRubberMat);
      vibPad.position.set(px, -1.41, pz);
      pumpGroup.add(vibPad);
    });

    pipeAssembly.add(pumpGroup);
    registerClickablePart('pump', [2.1, 1.85, 1.2], [-6.15, pipeCenterY - 0.1, 0]);

    // Heavy-Duty Flanged Industrial Gate Valves (x = -2.65 and x = +2.65)
    const buildGateValve = (xPos: number, partId: string) => {
      const vGrp = new THREE.Group();
      vGrp.position.set(xPos, pipeCenterY, 0);

      const valveProfile = [
        new THREE.Vector2(0.0, -0.24),
        new THREE.Vector2(0.54, -0.24),
        new THREE.Vector2(0.54, -0.18),
        new THREE.Vector2(0.46, -0.14),
        new THREE.Vector2(0.46, 0.14),
        new THREE.Vector2(0.54, 0.18),
        new THREE.Vector2(0.54, 0.24),
        new THREE.Vector2(0.0, 0.24),
      ];
      const valveBodyGeo = new THREE.LatheGeometry(valveProfile, 24);
      valveBodyGeo.rotateZ(Math.PI / 2);
      const valveBody = new THREE.Mesh(valveBodyGeo, flangeSteelMat);
      valveBody.castShadow = !isSoftwareGl;
      vGrp.add(valveBody);

      const bonnetFlange = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.08, 8),
        castIronMat,
      );
      bonnetFlange.position.set(0, 0.46, 0);
      vGrp.add(bonnetFlange);

      const bonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.34, 16), castIronMat);
      bonnet.position.set(0, 0.65, 0);
      vGrp.add(bonnet);

      // Dual angled yoke arch pillars
      [-0.14, 0.14].forEach((yx) => {
        const yokeArm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.4, 0.07), darkPipeCoatMat);
        yokeArm.position.set(yx, 0.94, 0);
        yokeArm.rotation.z = yx > 0 ? 0.14 : -0.14;
        vGrp.add(yokeArm);
      });
      const yokeBridge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.12), flangeSteelMat);
      yokeBridge.position.set(0, 1.12, 0);
      vGrp.add(yokeBridge);

      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.56, 14), brassMat);
      stem.position.set(0, 1.0, 0);
      vGrp.add(stem);

      const wheelAssembly = new THREE.Group();
      wheelAssembly.position.set(0, 1.24, 0);

      const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.044, 12, 28), valveWheelMat);
      wheelRim.rotation.x = Math.PI / 2;
      wheelRim.castShadow = !isSoftwareGl;
      wheelAssembly.add(wheelRim);

      const wheelHub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.085, 0.09, 16),
        brassMat,
      );
      wheelAssembly.add(wheelHub);

      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8), valveWheelMat);
        spoke.rotation.z = Math.PI / 2;
        spoke.rotation.y = ang;
        spoke.position.set(Math.cos(ang) * 0.17, 0, -Math.sin(ang) * 0.17);
        wheelAssembly.add(spoke);
      }

      vGrp.add(wheelAssembly);
      pipeAssembly.add(vGrp);
      registerClickablePart(partId, [0.75, 1.25, 0.75], [xPos, pipeCenterY + 0.85, 0]);
      return wheelAssembly;
    };

    const wheelV1 = buildGateValve(-2.65, 'valve1');
    const wheelV2 = buildGateValve(2.65, 'valve2');

    // Precision CNC-Beveled Inline Turbine Flowmeters with Live OLED Transmitter Head
    const flowHeadShape = new THREE.Shape();
    const hw = 0.38;
    const hh = 0.48;
    const ch = 0.1;
    flowHeadShape.moveTo(-hw + ch, -hh);
    flowHeadShape.lineTo(hw - ch, -hh);
    flowHeadShape.lineTo(hw, -hh + ch);
    flowHeadShape.lineTo(hw, hh - ch);
    flowHeadShape.lineTo(hw - ch, hh);
    flowHeadShape.lineTo(-hw + ch, hh);
    flowHeadShape.lineTo(-hw, hh - ch);
    flowHeadShape.lineTo(-hw, -hh + ch);
    flowHeadShape.closePath();

    const flowHousingGeo = new THREE.ExtrudeGeometry(flowHeadShape, {
      depth: 0.88,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 2,
    });
    flowHousingGeo.center();

    const buildFlowSensor = (xPos: number, tag: string, initFlow: number, partId: string) => {
      const grp = new THREE.Group();
      grp.position.set(xPos, pipeCenterY, 0);

      const housing = new THREE.Mesh(flowHousingGeo, flowBodyMat);
      housing.castShadow = !isSoftwareGl;
      grp.add(housing);

      const sightRing = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.042, 12, 28), brassMat);
      sightRing.position.set(0, 0, 0.48);
      grp.add(sightRing);

      const sightGlass = new THREE.Mesh(new THREE.CircleGeometry(0.31, 24), sightGlassMat);
      sightGlass.position.set(0, 0, 0.49);
      sightGlass.renderOrder = 4;
      grp.add(sightGlass);

      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.36, 16), brushedSteelMat);
      neck.position.set(0, 0.64, 0);
      grp.add(neck);

      const transmitter = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.36, 0.32),
        darkPipeCoatMat,
      );
      transmitter.position.set(0, 0.94, 0);
      transmitter.castShadow = !isSoftwareGl;
      grp.add(transmitter);

      const transmitterBezel = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.28, 0.04),
        brushedSteelMat,
      );
      transmitterBezel.position.set(0, 0.94, 0.165);
      grp.add(transmitterBezel);

      const oledTex = createFlowHeadOledTexture(tag, initFlow, maxAnisotropy);
      const oledMat = new THREE.MeshBasicMaterial({ map: oledTex });
      const oledPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.21), oledMat);
      oledPlane.position.set(0, 0.94, 0.188);
      grp.add(oledPlane);

      const m12Plug = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.042, 0.14, 12),
        brassMat,
      );
      m12Plug.rotation.x = Math.PI / 2;
      m12Plug.position.set(0, 0.94, -0.2);
      grp.add(m12Plug);

      const impellerGrp = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.54, 0.14), impellerMat);
        blade.rotation.x = (k / 5) * Math.PI;
        impellerGrp.add(blade);
      }
      grp.add(impellerGrp);
      pipeAssembly.add(grp);
      registerClickablePart(partId, [0.9, 1.5, 1.1], [xPos, pipeCenterY + 0.35, 0]);
      return { impellerGrp, oledMat, oledTex, lastKey: '' };
    };

    const flowHeadIn = buildFlowSensor(-4.25, 'F_in', readings.fin, 'fin');
    const flowHeadOut = buildFlowSensor(4.25, 'F_out', readings.fout, 'fout');

    // Dual Industrial Bourdon Pressure Gauge + 4-20mA Transducer Manifold (P1, P2, P3)
    const buildPressureGauge = (xPos: number, label: string, partId: string) => {
      const grp = new THREE.Group();
      grp.position.set(xPos, pipeCenterY, 0);

      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.24, 6), brassMat);
      boss.position.set(0, 0.65, 0);
      grp.add(boss);

      const teeBlock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.2), brassMat);
      teeBlock.position.set(0, 0.78, 0);
      grp.add(teeBlock);

      const tapHandle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.06), valveWheelMat);
      tapHandle.position.set(0.18, 0.78, 0);
      grp.add(tapHandle);

      // Rear-side 4-20mA Stainless Pressure Transmitter Cylinder + M12 Plug
      const xdcrBody = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085, 0.095, 0.34, 16),
        brushedSteelMat,
      );
      xdcrBody.rotation.x = Math.PI / 2;
      xdcrBody.position.set(0, 0.78, -0.24);
      grp.add(xdcrBody);

      const xdcrPlug = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.12, 12),
        brassMat,
      );
      xdcrPlug.rotation.x = Math.PI / 2;
      xdcrPlug.position.set(0, 0.78, -0.44);
      grp.add(xdcrPlug);

      const siphonCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.84, 0),
        new THREE.Vector3(0.12, 0.94, 0.1),
        new THREE.Vector3(-0.1, 1.02, 0.08),
        new THREE.Vector3(0, 1.1, 0),
      ]);
      const siphonMesh = new THREE.Mesh(
        new THREE.TubeGeometry(siphonCurve, 20, 0.032, 8, false),
        brassMat,
      );
      grp.add(siphonMesh);

      const dialHousing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.2, 32),
        brushedSteelMat,
      );
      dialHousing.rotation.x = Math.PI / 2;
      dialHousing.position.set(0, 1.4, 0);
      dialHousing.castShadow = !isSoftwareGl;
      grp.add(dialHousing);

      const dialFaceTex = createGaugeDialTexture(label, maxAnisotropy);
      const dialFace = new THREE.Mesh(
        new THREE.CircleGeometry(0.36, 28),
        new THREE.MeshBasicMaterial({ map: dialFaceTex }),
      );
      dialFace.position.set(0, 1.4, 0.104);
      grp.add(dialFace);

      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.375, 0.036, 12, 32), brassMat);
      bezel.position.set(0, 1.4, 0.102);
      grp.add(bezel);

      const needlePivot = new THREE.Group();
      needlePivot.position.set(0, 1.4, 0.114);
      const needleMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 0.25, 0.01),
        new THREE.MeshStandardMaterial({ color: '#B91C1C', roughness: 0.4 }),
      );
      needleMesh.position.y = 0.09;
      needlePivot.add(needleMesh);
      const needleCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.038, 0.038, 0.024, 14),
        castIronMat,
      );
      needleCap.rotation.x = Math.PI / 2;
      needlePivot.add(needleCap);
      grp.add(needlePivot);

      const gaugeLens = new THREE.Mesh(new THREE.CircleGeometry(0.36, 24), sightGlassMat);
      gaugeLens.position.set(0, 1.4, 0.124);
      gaugeLens.renderOrder = 4;
      grp.add(gaugeLens);

      pipeAssembly.add(grp);
      registerClickablePart(partId, [0.9, 1.45, 0.5], [xPos, pipeCenterY + 1.25, 0]);
      return { needlePivot, dialFaceTex };
    };

    const gaugeP1 = buildPressureGauge(-3.4, 'P1', 'p1');
    const gaugeP2 = buildPressureGauge(0.0, 'P2', 'p2');
    const gaugeP3 = buildPressureGauge(3.4, 'P3', 'p3');

    // Rear Stainless Cable Tray + Individual Armored Conduit Drops
    const cableTray = new THREE.Mesh(
      new THREE.BoxGeometry(8.9, 0.06, 0.16),
      flangeSteelMat,
    );
    cableTray.position.set(0, pipeCenterY + 0.56, -0.62);
    pipeAssembly.add(cableTray);

    const dropCurves = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-4.25, pipeCenterY + 0.94, -0.2),
        new THREE.Vector3(-4.25, pipeCenterY + 0.72, -0.58),
        new THREE.Vector3(-4.0, pipeCenterY + 0.56, -0.62),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-3.4, pipeCenterY + 0.78, -0.44),
        new THREE.Vector3(-3.4, pipeCenterY + 0.62, -0.62),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, pipeCenterY + 0.78, -0.44),
        new THREE.Vector3(0, pipeCenterY + 0.56, -0.62),
        new THREE.Vector3(0, 0.34, -0.62),
        new THREE.Vector3(0, 0.34, 1.24),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(3.4, pipeCenterY + 0.78, -0.44),
        new THREE.Vector3(3.4, pipeCenterY + 0.62, -0.62),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(4.25, pipeCenterY + 0.94, -0.2),
        new THREE.Vector3(4.25, pipeCenterY + 0.72, -0.58),
        new THREE.Vector3(4.0, pipeCenterY + 0.56, -0.62),
      ]),
    ];
    dropCurves.forEach((curve) => {
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.028, 8, false),
        gasketRubberMat,
      );
      pipeAssembly.add(tube);
    });

    // Grounded NEMA-4X Brushed-Steel Field Junction Pedestal + ESP32 DevKit + 16x2 I2C LCD
    const cabinetGroup = new THREE.Group();
    cabinetGroup.position.set(0, 0.74, 1.24);

    // Pedestal stand bolted to concrete floor
    const pedPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.72, 16), darkPipeCoatMat);
    pedPost.position.set(0, -0.37, 0);
    pedPost.castShadow = !isSoftwareGl;
    cabinetGroup.add(pedPost);

    const pedFoot = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.44), castIronMat);
    pedFoot.position.set(0, -0.71, 0);
    cabinetGroup.add(pedFoot);

    const cabShape = new THREE.Shape();
    const cw = 0.82;
    const chCab = 0.56;
    const cCh = 0.06;
    cabShape.moveTo(-cw + cCh, -chCab);
    cabShape.lineTo(cw - cCh, -chCab);
    cabShape.lineTo(cw, -chCab + cCh);
    cabShape.lineTo(cw, chCab - cCh);
    cabShape.lineTo(cw - cCh, chCab);
    cabShape.lineTo(-cw + cCh, chCab);
    cabShape.lineTo(-cw, chCab - cCh);
    cabShape.lineTo(-cw, -chCab + cCh);
    cabShape.closePath();

    const cabGeo = new THREE.ExtrudeGeometry(cabShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
    });
    cabGeo.center();

    const cabinetBody = new THREE.Mesh(cabGeo, darkPipeCoatMat);
    cabinetBody.castShadow = !isSoftwareGl;
    cabinetGroup.add(cabinetBody);

    // Top protective rain hood visor
    const rainHood = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.045, 0.48), brushedSteelMat);
    rainHood.position.set(0, 0.59, 0.04);
    cabinetGroup.add(rainHood);

    // Dual stainless compression door latches on right edge
    [-0.24, 0.24].forEach((ly) => {
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.09), brushedSteelMat);
      latch.position.set(0.84, ly, 0.14);
      cabinetGroup.add(latch);
    });

    // Recessed matte bezel backing
    const bezelPanel = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.94, 0.03), castIronMat);
    bezelPanel.position.set(0, 0.02, 0.202);
    cabinetGroup.add(bezelPanel);

    let lastCabinetKey = '';
    let cabinetTex = createCabinetDisplayTexture('STATUS: NORMAL', 'In:14.5 Out:14.3', 0, maxAnisotropy);
    const cabinetMat = new THREE.MeshBasicMaterial({ map: cabinetTex });
    const cabinetScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.44), cabinetMat);
    cabinetScreen.position.set(0, 0.22, 0.22);
    cabinetGroup.add(cabinetScreen);

    // Visible ESP32-WROOM DevKit PCB mounted cleanly beneath the 16x2 I2C LCD
    const espBoardTex = createEsp32BoardTexture(maxAnisotropy);
    const espBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.32),
      new THREE.MeshBasicMaterial({ map: espBoardTex }),
    );
    espBoard.position.set(-0.2, -0.22, 0.22);
    cabinetGroup.add(espBoard);

    // Protective front polycarbonate visor window over LCD + ESP32 board
    const cabVisorGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.88), sightGlassMat);
    cabVisorGlass.position.set(0, 0.02, 0.232);
    cabVisorGlass.renderOrder = 4;
    cabinetGroup.add(cabVisorGlass);

    // Machined piezo acoustic alert buzzer grille on bottom-right of bezel
    const buzzerRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.125, 0.125, 0.04, 24),
      brushedSteelMat,
    );
    buzzerRim.rotation.x = Math.PI / 2;
    buzzerRim.position.set(0.46, -0.22, 0.215);
    cabinetGroup.add(buzzerRim);

    const buzzerCenter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.05, 18),
      gasketRubberMat,
    );
    buzzerCenter.rotation.x = Math.PI / 2;
    buzzerCenter.position.set(0.46, -0.22, 0.22);
    cabinetGroup.add(buzzerCenter);

    // Bottom brass cable glands
    [-0.22, 0.0, 0.22].forEach((gx) => {
      const gland = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.1, 12), brassMat);
      gland.position.set(gx, -0.6, 0.02);
      cabinetGroup.add(gland);
    });

    // Industrial Dual-Horn Siren & 360° Ruby Strobe Beacon mounted atop Cabinet Rain Hood
    const sirenGroup = new THREE.Group();
    sirenGroup.position.set(0.62, 0.612, -0.02);

    // 1. Cast-iron mounting flange & 4 hex bolts + brass conduit elbow
    const sirenBaseFlange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.132, 0.036, 24),
      castIronMat,
    );
    sirenBaseFlange.position.set(0, 0.018, 0);
    sirenGroup.add(sirenBaseFlange);

    for (let b = 0; b < 4; b++) {
      const ang = (b / 4) * Math.PI * 2 + Math.PI / 4;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 6), brassMat);
      bolt.position.set(Math.cos(ang) * 0.095, 0.042, Math.sin(ang) * 0.095);
      sirenGroup.add(bolt);
    }

    const conduitElbow = new THREE.Mesh(
      new THREE.TorusGeometry(0.06, 0.018, 10, 18, Math.PI * 0.6),
      brassMat,
    );
    conduitElbow.position.set(-0.08, 0.06, 0);
    conduitElbow.rotation.z = Math.PI * 0.25;
    sirenGroup.add(conduitElbow);

    // 2. Brushed stainless riser mast
    const sirenMast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.044, 0.24, 18),
      brushedSteelMat,
    );
    sirenMast.position.set(0, 0.14, 0);
    sirenMast.castShadow = !isSoftwareGl;
    sirenGroup.add(sirenMast);

    // 3. Acoustic Louvered Driver Drum
    const sirenDriver = new THREE.Mesh(
      new THREE.CylinderGeometry(0.106, 0.106, 0.135, 24),
      darkPipeCoatMat,
    );
    sirenDriver.position.set(0, 0.31, 0);
    sirenDriver.castShadow = !isSoftwareGl;
    sirenGroup.add(sirenDriver);

    [-0.036, 0, 0.036].forEach((ly) => {
      const louver = new THREE.Mesh(
        new THREE.TorusGeometry(0.108, 0.01, 10, 24),
        brushedSteelMat,
      );
      louver.rotation.x = Math.PI / 2;
      louver.position.set(0, 0.31 + ly, 0);
      sirenGroup.add(louver);
    });

    // 4. Dual Flared Megaphone Acoustic Horns (LatheGeometry exponential profile)
    const hornProfile = [
      new THREE.Vector2(0.026, 0),
      new THREE.Vector2(0.034, 0.06),
      new THREE.Vector2(0.048, 0.12),
      new THREE.Vector2(0.072, 0.18),
      new THREE.Vector2(0.106, 0.235),
      new THREE.Vector2(0.098, 0.24),
      new THREE.Vector2(0.066, 0.18),
      new THREE.Vector2(0.042, 0.12),
      new THREE.Vector2(0.028, 0.06),
      new THREE.Vector2(0.02, 0),
    ];
    const hornGeo = new THREE.LatheGeometry(hornProfile, 24);
    hornGeo.rotateX(Math.PI / 2);

    const sirenHornsGroup = new THREE.Group();
    sirenHornsGroup.position.set(0, 0.31, 0);
    [-0.56, 0.56].forEach((yaw) => {
      const hornHolder = new THREE.Group();
      hornHolder.rotation.y = yaw;

      const hornBell = new THREE.Mesh(hornGeo, brushedSteelMat);
      hornBell.position.set(0, 0, 0.085);
      hornBell.castShadow = !isSoftwareGl;
      hornHolder.add(hornBell);

      const hornThroat = new THREE.Mesh(
        new THREE.ConeGeometry(0.04, 0.07, 16),
        castIronMat,
      );
      hornThroat.rotation.x = -Math.PI / 2;
      hornThroat.position.set(0, 0, 0.23);
      hornHolder.add(hornThroat);

      sirenHornsGroup.add(hornHolder);
    });
    sirenGroup.add(sirenHornsGroup);

    // 5. Strobe Beacon Collar Skirt
    const beaconSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.114, 0.124, 0.065, 24),
      castIronMat,
    );
    beaconSkirt.position.set(0, 0.405, 0);
    sirenGroup.add(beaconSkirt);

    // 6. Spinning Parabolic Reflector & Ruby Xenon/LED Core
    const sirenReflectorPivot = new THREE.Group();
    sirenReflectorPivot.position.set(0, 0.515, 0);

    const sirenBulbMat = new THREE.MeshStandardMaterial({
      color: '#FCA5A5',
      emissive: '#EF4444',
      emissiveIntensity: 0.22,
      roughness: 0.15,
      metalness: 0.1,
    });
    const sirenBulb = new THREE.Mesh(new THREE.SphereGeometry(0.044, 16, 16), sirenBulbMat);
    sirenReflectorPivot.add(sirenBulb);

    const reflectorShellMat = new THREE.MeshPhysicalMaterial({
      color: '#F8FAFC',
      metalness: 0.96,
      roughness: 0.08,
      side: THREE.DoubleSide,
    });
    const reflectorScoop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.074, 0.074, 0.115, 20, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
      reflectorShellMat,
    );
    reflectorScoop.position.set(0, 0, -0.018);
    sirenReflectorPivot.add(reflectorScoop);

    sirenGroup.add(sirenReflectorPivot);

    // 7. Fluted Translucent Ruby Polycarbonate Dome + Stainless Guard Ring
    const domePoints = [
      new THREE.Vector2(0.106, 0),
      new THREE.Vector2(0.106, 0.095),
      new THREE.Vector2(0.098, 0.145),
      new THREE.Vector2(0.075, 0.185),
      new THREE.Vector2(0.04, 0.208),
      new THREE.Vector2(0.0, 0.214),
    ];
    const sirenDomeMat = new THREE.MeshPhysicalMaterial({
      color: '#DC2626',
      emissive: '#DC2626',
      emissiveIntensity: 0.12,
      roughness: 0.12,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sirenDome = new THREE.Mesh(new THREE.LatheGeometry(domePoints, 28), sirenDomeMat);
    sirenDome.position.set(0, 0.435, 0);
    sirenDome.renderOrder = 6;
    sirenGroup.add(sirenDome);

    const domeGuardRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.114, 0.008, 10, 28),
      brushedSteelMat,
    );
    domeGuardRing.rotation.x = Math.PI / 2;
    domeGuardRing.position.set(0, 0.535, 0);
    sirenGroup.add(domeGuardRing);

    // 8. Dynamic Red Strobe PointLight (non-shadow-casting for high framerate)
    const sirenPointLight = new THREE.PointLight('#EF4444', 0, 10, 2);
    sirenPointLight.position.set(0, 0.54, 0);
    sirenGroup.add(sirenPointLight);

    cabinetGroup.add(sirenGroup);

    pipeAssembly.add(cabinetGroup);
    registerClickablePart('cabinet', [1.76, 1.25, 0.55], [0, 0.74, 1.24]);
    registerClickablePart('siren', [0.54, 0.78, 0.54], [0.62, 1.72, 1.22]);

    // 180 Elongated Micro-Bubbles / Flow Filaments suspended inside the continuous liquid column
    const particleCount = 180;
    const tracerGeo = new THREE.SphereGeometry(0.032, 8, 8);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: '#E0F2FE',
      transparent: true,
      opacity: 0.78,
    });
    const tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, particleCount);
    tracerMesh.frustumCulled = false;
    pipeAssembly.add(tracerMesh);

    const tracerOffsets = Array.from({ length: particleCount }, (_, i) => ({
      x: -5.0 + (i / particleCount) * 10.0,
      radial: 0.04 + (((i * 37) % 100) / 100) * 0.25,
      angle: ((i * 137.5) % 360) * (Math.PI / 180),
    }));

    // Continuous Pressurized Leak Jet Stream + Collar + Mist/Splash Droplets
    const leakAssembly = new THREE.Group();
    leakAssembly.position.set(-1.7, 0, 0);
    leakAssembly.visible = false;
    pipeAssembly.add(leakAssembly);

    const leakCollarMat = new THREE.MeshStandardMaterial({
      color: '#DC2626',
      emissive: '#991B1B',
      emissiveIntensity: 0.65,
      roughness: 0.4,
    });
    const leakCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.045, 12, 32),
      leakCollarMat,
    );
    leakCollar.rotation.y = Math.PI / 2;
    leakCollar.position.set(0, pipeCenterY, 0);
    leakAssembly.add(leakCollar);

    const leakJetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, pipeCenterY - 0.14, 0.4),
      new THREE.Vector3(0, pipeCenterY - 0.22, 0.66),
      new THREE.Vector3(0, pipeCenterY - 0.56, 0.88),
      new THREE.Vector3(0, 0.56, 1.0),
      new THREE.Vector3(0, 0.04, 1.04),
    ]);
    const leakJetTex = createLeakJetTexture(maxAnisotropy);
    const leakJetMat = new THREE.MeshBasicMaterial({
      map: leakJetTex,
      color: '#BAE6FD',
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const leakJetMesh = new THREE.Mesh(
      new THREE.TubeGeometry(leakJetCurve, 28, 0.075, 12, false),
      leakJetMat,
    );
    leakJetMesh.renderOrder = 5;
    leakAssembly.add(leakJetMesh);

    const sprayCount = 96;
    const sprayGeo = new THREE.SphereGeometry(0.036, 8, 8);
    const sprayMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      roughness: 0.1,
      transparent: true,
      opacity: 0.85,
    });
    const sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCount);
    sprayMesh.frustumCulled = false;
    leakAssembly.add(sprayMesh);

    const spraySeeds = Array.from({ length: sprayCount }, (_, i) => ({
      phase: i / sprayCount,
      spreadX: (((i * 29) % 100) / 100 - 0.5) * 0.72,
      spreadZ: 0.55 + (((i * 61) % 100) / 100) * 0.85,
    }));

    // High-Visibility Multi-Lump Mineral / Sediment Blockage Assembly (Section 2, x = +0.95, clear of cabinet & flanges)
    const blockageGroup = new THREE.Group();
    blockageGroup.position.set(0.95, pipeCenterY, 0);

    const blockageMat = new THREE.MeshStandardMaterial({
      color: '#92400E',
      emissive: '#B45309',
      emissiveIntensity: 0.42,
      roughness: 0.82,
      metalness: 0.08,
    });
    const blockageScaleMat = new THREE.MeshStandardMaterial({
      color: '#D97706',
      emissive: '#F59E0B',
      emissiveIntensity: 0.55,
      roughness: 0.72,
      metalness: 0.1,
    });
    const blockageCollarMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#D97706',
      emissiveIntensity: 0.9,
      roughness: 0.3,
      metalness: 0.35,
    });

    // Dense toroidal sediment plug constricting ~80% of the inner pipe bore
    const blockageCore = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.14, 18, 32),
      blockageMat,
    );
    blockageCore.rotation.y = Math.PI / 2;
    blockageCore.renderOrder = 4;
    blockageGroup.add(blockageCore);

    // Inner jagged scale ring narrowing the flow throat
    const blockageInnerLip = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.075, 14, 24),
      blockageScaleMat,
    );
    blockageInnerLip.rotation.y = Math.PI / 2;
    blockageInnerLip.renderOrder = 4;
    blockageGroup.add(blockageInnerLip);

    // 10 clustered irregular mineral nodules spanning along the restriction zone
    for (let k = 0; k < 10; k++) {
      const ang = (k / 10) * Math.PI * 2;
      const axialX = (((k % 5) - 2) / 2) * 0.24;
      const radOffset = k % 2 === 0 ? 0.18 : 0.24;
      const nodule = new THREE.Mesh(
        new THREE.DodecahedronGeometry(k % 2 === 0 ? 0.12 : 0.095, 0),
        k % 3 === 0 ? blockageScaleMat : blockageMat,
      );
      nodule.position.set(axialX, Math.cos(ang) * radOffset, Math.sin(ang) * radOffset);
      nodule.rotation.set(ang, axialX * 2, k * 0.6);
      nodule.renderOrder = 4;
      blockageGroup.add(nodule);
    }

    // External pulsing amber restriction clamp ring (remains visible even in Solid Steel wall mode)
    const blockageCollarRing = new THREE.Mesh(
      new THREE.TorusGeometry(barrelOuterR + 0.032, 0.036, 14, 36),
      blockageCollarMat,
    );
    blockageCollarRing.rotation.y = Math.PI / 2;
    blockageGroup.add(blockageCollarRing);

    // Overhead amber restriction beacon triangle so the blockage point is readable from any angle
    const blockageMarkerCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.14, 0.26, 4),
      blockageCollarMat,
    );
    blockageMarkerCone.rotation.z = Math.PI;
    blockageMarkerCone.position.set(0, 0.78, 0);
    blockageGroup.add(blockageMarkerCone);

    blockageGroup.visible = false;
    pipeAssembly.add(blockageGroup);
    registerClickablePart('blockage', [0.85, 1.05, 0.95], [0.95, pipeCenterY, 0]);

    // Sensor Fault Diagnostic Halo
    const faultHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.44, 0.54, 28),
      new THREE.MeshBasicMaterial({ color: '#D97706', side: THREE.DoubleSide }),
    );
    faultHalo.position.set(4.25, pipeCenterY + 0.92, 0);
    faultHalo.visible = false;
    pipeAssembly.add(faultHalo);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycast hover + click-vs-drag interaction
    let downX = 0;
    let downY = 0;
    let lastRaycastTime = 0;

    const updatePointerFromEvent = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      unlockAudio();
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastRaycastTime < 50) return;
      lastRaycastTime = now;

      updatePointerFromEvent(e);
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(clickableProxies, false);
      const hitId = hits.length > 0 ? (hits[0].object.userData.partId as string) : null;
      renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      setHoveredPartId(hitId);
    };

    const handlePointerUp = (e: PointerEvent) => {
      const moveDist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moveDist > 6) return;

      updatePointerFromEvent(e);
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(clickableProxies, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.partId as string;
        if (selectedPartIdRef.current === hitId) {
          triggerPartAction(hitId);
        } else {
          setSelectedPartId(hitId);
          if (hitId === 'valve1' || hitId === 'valve2' || hitId === 'sec1' || hitId === 'sec2') {
            triggerPartAction(hitId);
          }
        }
      } else {
        setSelectedPartId(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    const anchorPoints: { id: string; x: number; y: number; z: number }[] = [
      { id: 'F_IN', x: -4.25, y: pipeCenterY + 1.5, z: 0 },
      { id: 'P1', x: -3.4, y: pipeCenterY + 2.04, z: 0 },
      { id: 'SEC1', x: -1.7, y: pipeCenterY - 0.78, z: 0.5 },
      { id: 'P2', x: 0.0, y: pipeCenterY + 2.04, z: 0 },
      { id: 'SEC2', x: 1.7, y: pipeCenterY - 0.78, z: 0.5 },
      { id: 'P3', x: 3.4, y: pipeCenterY + 2.04, z: 0 },
      { id: 'F_OUT', x: 4.25, y: pipeCenterY + 1.5, z: 0 },
      { id: 'SIREN', x: 0.62, y: 2.24, z: 1.22 },
    ];

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let activeThemeMode: 'light' | 'dark' = themeRef.current;

    function tick() {
      if (disposed) return;

      const delta = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();
      const { readings: cur, classification: cls } = telemetryRef.current;

      if (themeRef.current !== activeThemeMode) {
        activeThemeMode = themeRef.current;
        const nextBgHex = activeThemeMode === 'dark' ? '#090D16' : '#CEDAE8';
        (scene.background as THREE.Color).set(nextBgHex);
        if (scene.fog instanceof THREE.Fog) {
          scene.fog.color.set(nextBgHex);
        }
        hemiLight.intensity = activeThemeMode === 'dark' ? 0.65 : 0.88;
      }

      // 1. Pipe Wall Mode
      const mode = wallModeRef.current;
      const isCutaway = mode === 'cutaway';
      backHalf1.visible = isCutaway;
      backHalf2.visible = isCutaway;
      glassWindow1.visible = isCutaway;
      glassWindow2.visible = isCutaway;
      section1Mesh.visible = !isCutaway;
      section2Mesh.visible = !isCutaway;
      if (!isCutaway) {
        const targetMat = mode === 'solid' ? brushedSteelMat : wireframeMat;
        if (section1Mesh.material !== targetMat) {
          section1Mesh.material = targetMat;
          section2Mesh.material = targetMat;
        }
      }

      // Section Indicator Band Colors
      if (cls.state === 1) {
        sec1RingMat.color.set('#DC2626');
        sec1RingMat.emissive.set('#991B1B');
        sec2RingMat.color.set('#0284C7');
        sec2RingMat.emissive.set('#0284C7');
      } else if (cls.state === 2) {
        sec1RingMat.color.set('#0284C7');
        sec1RingMat.emissive.set('#0284C7');
        sec2RingMat.color.set('#DC2626');
        sec2RingMat.emissive.set('#991B1B');
      } else if (cls.state === 3) {
        sec1RingMat.color.set('#D97706');
        sec1RingMat.emissive.set('#B45309');
        sec2RingMat.color.set('#D97706');
        sec2RingMat.emissive.set('#B45309');
      } else {
        sec1RingMat.color.set('#0284C7');
        sec1RingMat.emissive.set('#0284C7');
        sec2RingMat.color.set('#0284C7');
        sec2RingMat.emissive.set('#0284C7');
      }

      // 2. Smoothly Damp Camera Presets & Selection Halo
      if (cameraTargetRef.current.active) {
        const lambda = 7;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          cameraTargetRef.current.pos.x,
          lambda,
          delta,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          cameraTargetRef.current.pos.y,
          lambda,
          delta,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          cameraTargetRef.current.pos.z,
          lambda,
          delta,
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          cameraTargetRef.current.target.x,
          lambda,
          delta,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          cameraTargetRef.current.target.y,
          lambda,
          delta,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          cameraTargetRef.current.target.z,
          lambda,
          delta,
        );
        if (camera.position.distanceTo(cameraTargetRef.current.pos) < 0.03) {
          cameraTargetRef.current.active = false;
        }
      }

      controls.autoRotate = !isSoftwareGl && autoRotateRef.current;
      controls.update();

      const selId = selectedPartIdRef.current;
      if (selId && INTERACTIVE_PARTS[selId]) {
        const tgt = INTERACTIVE_PARTS[selId].focusTarget;
        selectionHalo.visible = true;
        selectionHalo.position.set(tgt[0], tgt[1], tgt[2]);
        selectionHalo.lookAt(camera.position);
      } else {
        selectionHalo.visible = false;
      }

      // 3. Spin Turbine Impellers & Interactive Gate Valve Handwheels
      flowHeadIn.impellerGrp.rotation.x += delta * cur.fin * 0.6;
      flowHeadOut.impellerGrp.rotation.x += delta * cur.fout * 0.6;

      // Update Flowmeter OLED digital heads when rounded 0.1 value changes
      const inOledKey = cur.fin.toFixed(1);
      if (inOledKey !== flowHeadIn.lastKey) {
        flowHeadIn.lastKey = inOledKey;
        const nextTex = createFlowHeadOledTexture('F_in', cur.fin, maxAnisotropy);
        flowHeadIn.oledMat.map = nextTex;
        flowHeadIn.oledMat.needsUpdate = true;
        flowHeadIn.oledTex.dispose();
        flowHeadIn.oledTex = nextTex;
      }
      const outOledKey = cur.fout.toFixed(1);
      if (outOledKey !== flowHeadOut.lastKey) {
        flowHeadOut.lastKey = outOledKey;
        const nextTex = createFlowHeadOledTexture('F_out', cur.fout, maxAnisotropy);
        flowHeadOut.oledMat.map = nextTex;
        flowHeadOut.oledMat.needsUpdate = true;
        flowHeadOut.oledTex.dispose();
        flowHeadOut.oledTex = nextTex;
      }

      wheelV1.rotation.y = THREE.MathUtils.damp(
        wheelV1.rotation.y,
        valveSpinTargetRef.current.v1 + (cls.state === 3 ? Math.PI * 0.6 : 0),
        8,
        delta,
      );
      wheelV2.rotation.y = THREE.MathUtils.damp(
        wheelV2.rotation.y,
        valveSpinTargetRef.current.v2 + (cls.state === 3 ? Math.PI * 0.6 : 0),
        8,
        delta,
      );

      // 4. Pressure Gauge Needles
      const toRad = (val: number) =>
        THREE.MathUtils.degToRad(130 - THREE.MathUtils.clamp(val / 5, 0, 1) * 260);
      gaugeP1.needlePivot.rotation.z = THREE.MathUtils.damp(
        gaugeP1.needlePivot.rotation.z,
        toRad(cur.p1),
        10,
        delta,
      );
      gaugeP2.needlePivot.rotation.z = THREE.MathUtils.damp(
        gaugeP2.needlePivot.rotation.z,
        toRad(cur.p2),
        10,
        delta,
      );
      gaugeP3.needlePivot.rotation.z = THREE.MathUtils.damp(
        gaugeP3.needlePivot.rotation.z,
        toRad(cur.p3),
        10,
        delta,
      );

      // 5. Cabinet LCD Display
      const cabinetKey = `${cls.state}|${cls.flowSummary}`;
      if (cabinetKey !== lastCabinetKey) {
        lastCabinetKey = cabinetKey;
        const nextTex = createCabinetDisplayTexture(
          cls.statusTitle,
          cls.flowSummary,
          cls.state,
          maxAnisotropy,
        );
        cabinetMat.map = nextTex;
        cabinetMat.needsUpdate = true;
        cabinetTex.dispose();
        cabinetTex = nextTex;
      }

      // 6. Animate Continuous Unbroken Multi-Span Liquid Stream + Micro-Bubbles
      const flowA = cur.fin;
      const flowB = cls.state === 1 ? cur.fout : cur.fin;
      const flowC = cur.fout;
      const venturiFactor = cls.state === 3 ? 1.45 : 1.0;

      // Scroll UV offsets continuously from inlet (-X, v=1) to outlet (+X, v=0)
      waterTexA.offset.y = (waterTexA.offset.y + delta * flowA * 0.14) % 1;
      waterInnerTexA.offset.y = (waterInnerTexA.offset.y + delta * flowA * 0.21) % 1;
      waterInnerTexA.offset.x = (waterInnerTexA.offset.x + delta * 0.08) % 1;

      waterTexB.offset.y = (waterTexB.offset.y + delta * flowB * 0.14 * venturiFactor) % 1;
      waterInnerTexB.offset.y =
        (waterInnerTexB.offset.y + delta * flowB * 0.21 * venturiFactor) % 1;
      waterInnerTexB.offset.x = (waterInnerTexB.offset.x + delta * 0.09) % 1;

      waterTexC.offset.y = (waterTexC.offset.y + delta * flowC * 0.14) % 1;
      waterInnerTexC.offset.y = (waterInnerTexC.offset.y + delta * flowC * 0.21) % 1;
      waterInnerTexC.offset.x = (waterInnerTexC.offset.x + delta * 0.08) % 1;

      waterOuterMatA.opacity = flowA > 0.15 ? 0.45 : 0.12;
      waterInnerMatA.opacity = flowA > 0.15 ? 0.5 : 0.08;
      waterOuterMatB.opacity =
        flowB > 0.15 ? (cls.state === 1 ? 0.34 : cls.state === 3 ? 0.28 : 0.45) : 0.12;
      waterInnerMatB.opacity =
        flowB > 0.15 ? (cls.state === 1 ? 0.36 : cls.state === 3 ? 0.3 : 0.5) : 0.08;
      waterOuterMatC.opacity =
        flowC > 0.15
          ? cls.state <= 2 && cls.state >= 1
            ? 0.34
            : cls.state === 3
              ? 0.22
              : 0.45
          : 0.12;
      waterInnerMatC.opacity =
        flowC > 0.15
          ? cls.state <= 2 && cls.state >= 1
            ? 0.36
            : cls.state === 3
              ? 0.24
              : 0.5
          : 0.08;

      const downstreamFill = cls.state === 1 ? 0.78 : cls.state === 3 ? 0.62 : 1.0;
      const tailFill =
        cls.state === 1 || cls.state === 2 ? 0.78 : cls.state === 3 ? 0.44 : 1.0;
      waterInnerB.scale.set(1, downstreamFill, downstreamFill);
      waterInnerC.scale.set(1, tailFill, tailFill);

      // Pulse floor directional flow chevrons subtly in direction of flow
      const maxFlow = Math.max(cur.fin, cur.fout);
      for (let c = 0; c < flowChevrons.length; c++) {
        const phase = ((elapsed * (0.5 + maxFlow * 0.08) - c * 0.16) % 1 + 1) % 1;
        const pulse = maxFlow > 0.2 ? 0.55 + 0.45 * Math.sin(phase * Math.PI * 2) : 0.2;
        flowChevrons[c].scale.setScalar(0.85 + pulse * 0.22);
      }

      // Elongated suspended micro-bubbles flowing seamlessly inside the liquid stream
      const leakBreakX = cls.state === 1 ? -1.7 : cls.state === 2 ? 1.7 : 999;
      for (let i = 0; i < particleCount; i++) {
        const p = tracerOffsets[i];
        const pastLeak = p.x > leakBreakX;
        const localRate = pastLeak ? cur.fout : cur.fin;
        const inRestriction = cls.state === 3 && Math.abs(p.x - 0.95) < 0.6;
        const speedBoost = inRestriction ? 1.85 : 1.0;

        p.x += delta * localRate * 0.28 * speedBoost;
        if (p.x > 5.05) p.x = -5.05;

        const radScale = inRestriction ? 0.22 : cls.state === 3 && p.x > 0.95 ? 0.48 : 1.0;
        _pos.set(
          p.x,
          pipeCenterY + Math.cos(p.angle + elapsed * 0.9) * p.radial * radScale,
          Math.sin(p.angle + elapsed * 0.9) * p.radial * radScale,
        );
        _quat.identity();
        const visibleScale = localRate > 0.15 ? 1 : 0.001;
        _scale.set(
          visibleScale * (2.2 + localRate * 0.08),
          visibleScale * 0.55,
          visibleScale * 0.55,
        );
        _mat4.compose(_pos, _quat, _scale);
        tracerMesh.setMatrixAt(i, _mat4);
      }
      tracerMesh.instanceMatrix.needsUpdate = true;

      // 7. Continuous Pressurized Leak Jet Stream + Splash + Ripple Puddle
      const hasLeak = cls.state === 1 || cls.state === 2;
      const showLeakVisuals = hasLeak && showLeakSprayRef.current;
      leakAssembly.visible = showLeakVisuals;
      spillPuddle.visible = showLeakVisuals;
      if (showLeakVisuals) {
        const leakX = cls.state === 1 ? -1.7 : 1.7;
        leakAssembly.position.x = leakX;
        spillPuddle.position.x = leakX;
        const puddleScale = 0.95 + Math.sin(elapsed * 3.4) * 0.07;
        spillPuddle.scale.set(puddleScale, puddleScale, 1);

        // Animate continuous foam streaks flowing OUT of pipe along TubeGeometry U axis
        leakJetTex.offset.x = (leakJetTex.offset.x - delta * 3.8) % 1;

        for (let i = 0; i < sprayCount; i++) {
          const seed = spraySeeds[i];
          const t = (elapsed * 1.75 + seed.phase) % 1;
          const sx = seed.spreadX * t;
          const sy = pipeCenterY - 0.2 + 0.3 * t - 2.2 * t * t;
          const sz = 0.42 + seed.spreadZ * t;
          _pos.set(sx, Math.max(0.032, sy), sz);
          _quat.identity();
          const dropScale = sy > 0.04 ? 1 - t * 0.35 : 0.01;
          _scale.set(dropScale, dropScale, dropScale);
          _mat4.compose(_pos, _quat, _scale);
          sprayMesh.setMatrixAt(i, _mat4);
        }
        sprayMesh.instanceMatrix.needsUpdate = true;
      }

      // 8. Partial Blockage Sediment Constriction & Pulsing Warning Collar
      blockageGroup.visible = cls.state === 3;
      if (cls.state === 3) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 4.2);
        const s = 1 + Math.sin(elapsed * 2.6) * 0.03;
        blockageGroup.scale.set(1, s, s);
        blockageCollarMat.emissiveIntensity = 0.65 + pulse * 1.15;
        blockageMarkerCone.position.y = 0.78 + Math.sin(elapsed * 4.2) * 0.07;
      }

      // 9. Sensor Fault Halo
      faultHalo.visible = cls.state === 4;
      if (cls.state === 4) {
        faultHalo.lookAt(camera.position);
        const s = 1 + Math.sin(elapsed * 4) * 0.08;
        faultHalo.scale.set(s, s, 1);
      }

      // 10. Emergency Siren Beacon & Dual-Horn Vibration on Leak, Blockage, Fault, or Siren Test
      const isWarningAlert = (cls.state === 3 || cls.state === 4) && !sirenTestActiveRef.current;
      const sirenActive = cls.alertActive || sirenTestActiveRef.current;
      if (sirenActive) {
        if (isWarningAlert) {
          sirenBulbMat.color.set('#FDE68A');
          sirenBulbMat.emissive.set('#F59E0B');
          sirenDomeMat.color.set('#D97706');
          sirenDomeMat.emissive.set('#D97706');
          sirenPointLight.color.set('#F59E0B');
        } else {
          sirenBulbMat.color.set('#FCA5A5');
          sirenBulbMat.emissive.set('#EF4444');
          sirenDomeMat.color.set('#DC2626');
          sirenDomeMat.emissive.set('#DC2626');
          sirenPointLight.color.set('#EF4444');
        }

        sirenReflectorPivot.rotation.y += delta * (isWarningAlert ? 6.2 : 11.5);
        const strobe = 0.5 + 0.5 * Math.sin(elapsed * (isWarningAlert ? 8.5 : 16.0));
        const pulse = Math.pow(strobe, 1.4);
        sirenBulbMat.emissiveIntensity = 1.6 + pulse * 3.8;
        sirenDomeMat.emissiveIntensity = 0.55 + pulse * 1.55;
        sirenDomeMat.opacity = 0.62 + pulse * 0.22;
        sirenPointLight.intensity = 1.8 + pulse * 6.4;

        const hornVibe = Math.sin(elapsed * (isWarningAlert ? 34 : 52)) * (isWarningAlert ? 0.022 : 0.032);
        sirenHornsGroup.rotation.z = hornVibe;
        sirenHornsGroup.scale.setScalar(1 + pulse * 0.035);
      } else {
        sirenBulbMat.color.set('#FCA5A5');
        sirenBulbMat.emissive.set('#EF4444');
        sirenDomeMat.color.set('#DC2626');
        sirenDomeMat.emissive.set('#DC2626');
        sirenPointLight.color.set('#EF4444');

        sirenBulbMat.emissiveIntensity = THREE.MathUtils.damp(
          sirenBulbMat.emissiveIntensity,
          0.22,
          10,
          delta,
        );
        sirenDomeMat.emissiveIntensity = THREE.MathUtils.damp(
          sirenDomeMat.emissiveIntensity,
          0.12,
          10,
          delta,
        );
        sirenDomeMat.opacity = THREE.MathUtils.damp(sirenDomeMat.opacity, 0.54, 10, delta);
        sirenPointLight.intensity = THREE.MathUtils.damp(sirenPointLight.intensity, 0, 10, delta);
        sirenHornsGroup.rotation.z = THREE.MathUtils.damp(sirenHornsGroup.rotation.z, 0, 12, delta);
        sirenHornsGroup.scale.setScalar(1);
      }

      // 11. Project Live 3D Telemetry Labels
      if (showLabelsRef.current && container) {
        const w = container.clientWidth;
        const h = container.clientHeight;
        for (let i = 0; i < anchorPoints.length; i++) {
          const pt = anchorPoints[i];
          const el = labelRefs.current[pt.id];
          if (!el) continue;

          _proj.set(pt.x, pt.y, pt.z).project(camera);
          const inFront = _proj.z >= -1 && _proj.z <= 1;
          if (!inFront) {
            el.style.opacity = '0';
            continue;
          }
          const screenX = ((_proj.x + 1) / 2) * w;
          const screenY = ((-_proj.y + 1) / 2) * h;
          el.style.opacity = '1';
          el.style.transform = `translate3d(${screenX.toFixed(1)}px, ${screenY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      steelTex.dispose();
      steelBumpTex.dispose();
      floorTex.dispose();
      floorLegendTex.dispose();
      shadowTex.dispose();
      puddleTex.dispose();
      waterTexA.dispose();
      waterTexB.dispose();
      waterTexC.dispose();
      waterInnerTexA.dispose();
      waterInnerTexB.dispose();
      waterInnerTexC.dispose();
      leakJetTex.dispose();
      pumpNameplateTex.dispose();
      flowHeadIn.oledTex.dispose();
      flowHeadOut.oledTex.dispose();
      espBoardTex.dispose();
      gaugeP1.dialFaceTex.dispose();
      gaugeP2.dialFaceTex.dispose();
      gaugeP3.dialFaceTex.dispose();
      cabinetTex.dispose();
      envTex.dispose();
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
    };
  }, []);

  const wallOptions: { id: PipeWallMode; label: string }[] = [
    { id: 'cutaway', label: 'Cutaway View' },
    { id: 'solid', label: 'Solid Steel' },
    { id: 'wireframe', label: 'CAD Wireframe' },
  ];

  const cameraOptions: { id: CameraPreset; label: string }[] = [
    { id: 'iso', label: 'Iso' },
    { id: 'front', label: 'Front' },
    { id: 'back', label: 'Back' },
    { id: 'top', label: 'Top' },
    { id: 'bottom', label: 'Bottom' },
    { id: 'left', label: 'Left' },
    { id: 'right', label: 'Right' },
  ];

  const simOptions: { id: SimPresetId; label: string; stateMatch: number }[] = [
    { id: 'normal', label: 'Normal', stateMatch: 0 },
    { id: 'leak1', label: 'Leak 1', stateMatch: 1 },
    { id: 'leak2', label: 'Leak 2', stateMatch: 2 },
    { id: 'blockage', label: 'Blockage', stateMatch: 3 },
    { id: 'fault', label: 'Fault', stateMatch: 4 },
  ];

  const badgeConfigs = [
    {
      id: 'F_IN',
      partId: 'fin',
      title: 'F_in',
      value: `${readings.fin.toFixed(1)} L/m (${Math.round(flowToPct(readings.fin))}%)`,
      alert: classification.state === 4 && readings.fin === 0 && readings.fout > 0.5,
    },
    {
      id: 'P1',
      partId: 'p1',
      title: 'P1',
      value: `${readings.p1.toFixed(2)} bar`,
      alert: false,
    },
    {
      id: 'SEC1',
      partId: 'sec1',
      title: 'Section 1',
      value: `ΔP1 ${classification.drop1.toFixed(2)} bar`,
      alert: classification.state === 1,
    },
    {
      id: 'P2',
      partId: 'p2',
      title: 'P2',
      value: `${readings.p2.toFixed(2)} bar`,
      alert: classification.state === 4 && readings.p2 - readings.p1 > 0.2,
    },
    {
      id: 'SEC2',
      partId: 'sec2',
      title: 'Section 2',
      value: `ΔP2 ${classification.drop2.toFixed(2)} bar`,
      alert: classification.state === 2,
    },
    {
      id: 'P3',
      partId: 'p3',
      title: 'P3',
      value: `${readings.p3.toFixed(2)} bar`,
      alert: classification.state === 4 && readings.p3 - readings.p2 > 0.2,
    },
    {
      id: 'F_OUT',
      partId: 'fout',
      title: 'F_out',
      value: `${readings.fout.toFixed(1)} L/m (${Math.round(flowToPct(readings.fout))}%)`,
      alert: classification.state === 4 && readings.fout - readings.fin > 0.5,
    },
    {
      id: 'SIREN',
      partId: 'siren',
      title: 'Siren',
      value:
        classification.alertActive || sirenTestActive
          ? sirenAudioEnabled
            ? 'SOUNDING'
            : 'STROBE'
          : 'STANDBY',
      alert: classification.alertActive || sirenTestActive,
    },
  ];

  const isLeaking = classification.state === 1 || classification.state === 2;
  const isWarningAlert = (classification.state === 3 || classification.state === 4) && !sirenTestActive;
  const isSirenActive = classification.alertActive || sirenTestActive;

  const focusOnLeak = (targetState?: number) => {
    const leakSection = (targetState ?? classification.state) === 2 ? 'sec2' : 'sec1';
    setSelectedPartId(leakSection);
    focusOnPart(leakSection);
  };

  const rawInspectedPart =
    (selectedPartId && INTERACTIVE_PARTS[selectedPartId]) ||
    (hoveredPartId && INTERACTIVE_PARTS[hoveredPartId]) ||
    null;

  const inspectedPart = rawInspectedPart
    ? {
        ...rawInspectedPart,
        subtitle:
          rawInspectedPart.id === 'sec1'
            ? `${thresholds.spanLengthM} m stainless steel spool with inspection window`
            : rawInspectedPart.id === 'sec2'
              ? `${thresholds.spanLengthM} m downstream spool with inspection window`
              : rawInspectedPart.id === 'blockage'
                ? `Internal mineral constriction throttling flow (< ${thresholds.blockageFlowMax.toFixed(1)} L/m) & raising ΔP (> ${thresholds.blockageDropThreshold.toFixed(2)} bar)`
                : rawInspectedPart.subtitle,
      }
    : null;

  const plainEnglishSummary = getPlainEnglishMonitorSummary(readings, classification);

  return (
    <div className="glass-panel rounded-2xl overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 glass-bar border-b">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-mono font-semibold tracking-wider text-[#334155] dark:text-[#CBD5E1] uppercase whitespace-nowrap">
            3D Interactive Pipeline Monitor
          </span>
          <span className="text-[#94A3B8] dark:text-[#64748B] hidden xl:inline" aria-hidden="true">
            |
          </span>
          <span className="text-xs font-mono text-[#475569] dark:text-[#94A3B8] hidden xl:inline">
            Drag to rotate 360° · Scroll to zoom · Click siren, valves, or pipes
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onInterfereSection && (
            <>
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  const next = classification.state === 1 ? 'normal' : 'leak1';
                  onInterfereSection(next);
                  if (next === 'leak1') {
                    setShowLeakSpray(true);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  classification.state === 1
                    ? 'bg-[#B91C1C] text-white border-[#B91C1C] shadow-sm'
                    : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
                }`}
              >
                <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                {classification.state === 1 ? 'Stop Leak 1' : 'Show Leak 1'}
              </button>

              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  const next = classification.state === 2 ? 'normal' : 'leak2';
                  onInterfereSection(next);
                  if (next === 'leak2') {
                    setShowLeakSpray(true);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  classification.state === 2
                    ? 'bg-[#B91C1C] text-white border-[#B91C1C] shadow-sm'
                    : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
                }`}
              >
                <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                {classification.state === 2 ? 'Stop Leak 2' : 'Show Leak 2'}
              </button>

              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  const next = classification.state === 3 ? 'normal' : 'blockage';
                  onInterfereSection(next);
                  if (next === 'blockage') {
                    setWallMode('cutaway');
                    setSelectedPartId('blockage');
                    focusOnPart('blockage');
                  } else if (selectedPartId === 'blockage') {
                    setSelectedPartId(null);
                  }
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  classification.state === 3
                    ? 'bg-[#B45309] text-white border-[#B45309] shadow-sm'
                    : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                {classification.state === 3 ? 'Clear Blockage' : 'Show Blockage'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              unlockAudio();
              onToggleSirenTest();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              sirenTestActive
                ? 'bg-[#DC2626] text-white border-[#DC2626] shadow-sm'
                : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
            }`}
          >
            <Siren className="w-3.5 h-3.5" aria-hidden="true" />
            {sirenTestActive ? 'Stop Siren Test' : 'Test Siren'}
          </button>

          <button
            type="button"
            onClick={() => {
              unlockAudio();
              onToggleSirenAudio();
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              sirenAudioEnabled
                ? isSirenActive
                  ? isWarningAlert
                    ? 'bg-[#B45309] text-white border-[#B45309]'
                    : 'bg-[#991B1B] text-white border-[#991B1B]'
                  : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
                : 'bg-[#E2E8F0] dark:bg-white/10 text-[#475569] dark:text-[#94A3B8] border-[#CBD5E1] dark:border-white/15'
            }`}
            title={sirenAudioEnabled ? 'Mute Siren Audio' : 'Enable Loud Siren Audio'}
          >
            {sirenAudioEnabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {sirenAudioEnabled ? 'Siren: Loud' : 'Siren: Muted'}
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedPartId(null);
              handleCameraPreset('iso');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] dark:text-[#E2E8F0] glass-btn rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Orbit
          </button>
        </div>
      </div>

      {/* Unobstructed 3D Canvas Viewport */}
      <div
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
            e.preventDefault();
            nudgeOrbit(-Math.PI / 10, 0);
          } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
            e.preventDefault();
            nudgeOrbit(Math.PI / 10, 0);
          } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
            e.preventDefault();
            nudgeOrbit(0, -Math.PI / 12);
          } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
            e.preventDefault();
            nudgeOrbit(0, Math.PI / 12);
          } else if (e.key === 'r' || e.key === 'R') {
            setSelectedPartId(null);
            handleCameraPreset('iso');
          }
        }}
        className="relative w-full h-[540px] sm:h-[600px] bg-[#CEDAE8] dark:bg-[#090D16] select-none overflow-hidden focus:outline-none"
      >
        {webglError ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-white/60 dark:bg-[#0B101B]/80 text-[#0F172A] dark:text-[#F1F5F9]">
            <Eye className="w-8 h-8 text-[#475569] dark:text-[#94A3B8] mb-3" />
            <p className="text-sm font-semibold mb-1">3D Viewport Unavailable</p>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] max-w-md">{webglError}</p>
          </div>
        ) : (
          <div
            ref={mountRef}
            className="w-full h-full cursor-grab active:cursor-grabbing"
            aria-label="Interactive 3D pipeline model. Drag to rotate 360 degrees and click valves, gauges, or pipe sections."
          />
        )}

        {/* Projected Live Sensor Readings Overlay */}
        {showLabels && !webglError && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
            {badgeConfigs.map((badge) => {
              const isSelected = selectedNode === badge.id || selectedPartId === badge.partId;
              return (
                <div
                  key={badge.id}
                  ref={(el) => {
                    labelRefs.current[badge.id] = el;
                  }}
                  onClick={() => {
                    setSelectedPartId(badge.partId);
                    if (badge.id === 'SEC1' || badge.id === 'SEC2') {
                      triggerPartAction(badge.partId);
                    } else {
                      focusOnPart(badge.partId);
                    }
                  }}
                  style={{ opacity: 0, left: 0, top: 0 }}
                  className={`pointer-events-auto cursor-pointer absolute px-2.5 py-1 rounded-lg border shadow-md font-mono transition-colors hover:border-[#0284C7] ${
                    badge.alert
                      ? 'bg-[#FEF2F2]/95 dark:bg-[#450A0A]/95 border-[#B91C1C] dark:border-red-500/70 text-[#B91C1C] dark:text-red-200'
                      : isSelected
                        ? 'bg-[#F0F9FF]/95 dark:bg-[#082F49]/95 border-[#0284C7] dark:border-sky-400 text-[#0369A1] dark:text-sky-200'
                        : 'bg-white/92 dark:bg-[#0D131F]/94 border-white dark:border-white/15 text-[#0F172A] dark:text-[#F1F5F9]'
                  }`}
                >
                  <div className="text-[10px] font-semibold uppercase tracking-wide opacity-80 leading-none">
                    {badge.title}
                  </div>
                  <div className="text-[11px] font-semibold tabular-nums mt-0.5 leading-none whitespace-nowrap">
                    {badge.value}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Top-Left Plain-English Status & Inspected Component Card (no backdrop-filter over WebGL) */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-start gap-2 max-w-[calc(100%-24px)]">
          <div className="pointer-events-auto bg-white/92 dark:bg-[#0D131F]/92 border border-white dark:border-white/15 rounded-xl px-3.5 py-2 shadow-md max-w-md">
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
              <div className="flex items-center gap-2">
                <span>Live 3D Monitoring</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                  ΔQ {classification.flowLoss.toFixed(2)} L/m ({classification.flowLossPct.toFixed(1)}%)
                </span>
              </div>
              {isSirenActive && (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-white text-[9px] font-bold tracking-wider ${
                    isWarningAlert ? 'bg-[#D97706]' : 'bg-[#DC2626]'
                  }`}
                >
                  <Siren className="w-2.5 h-2.5" aria-hidden="true" />
                  {sirenAudioEnabled
                    ? classification.state === 3 && !sirenTestActive
                      ? 'BLOCKAGE SIREN'
                      : classification.state === 4 && !sirenTestActive
                        ? 'FAULT SIREN'
                        : 'SIREN ACTIVE'
                    : 'STROBE ONLY'}
                </span>
              )}
            </div>
            <div
              className={`text-xs font-mono font-bold mt-0.5 tabular-nums ${
                classification.state === 0
                  ? 'text-[#047857] dark:text-emerald-400'
                  : classification.state <= 2
                    ? 'text-[#B91C1C] dark:text-red-400'
                    : 'text-[#B45309] dark:text-amber-400'
              }`}
            >
              {classification.statusTitle}
            </div>
            <p className="text-[11px] text-[#334155] dark:text-[#CBD5E1] mt-0.5 leading-snug">{plainEnglishSummary}</p>

            {(isSirenActive || (audioBlocked && isSirenActive && sirenAudioEnabled)) && (
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                {isLeaking && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      focusOnLeak();
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-lg cursor-pointer"
                  >
                    <Crosshair className="w-3 h-3" aria-hidden="true" />
                    Focus Leak
                  </button>
                )}
                {classification.state === 3 && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      setWallMode('cutaway');
                      setSelectedPartId('blockage');
                      focusOnPart('blockage');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#B45309] hover:bg-[#92400E] text-white rounded-lg cursor-pointer"
                  >
                    <Crosshair className="w-3 h-3" aria-hidden="true" />
                    Focus Blockage
                  </button>
                )}
                {isSirenActive && (
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudio();
                      setSelectedPartId('siren');
                      focusOnPart('siren');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#1E293B] hover:bg-[#0F172A] text-white rounded-lg cursor-pointer border border-white/10"
                  >
                    <Siren className="w-3 h-3" aria-hidden="true" />
                    Focus Siren
                  </button>
                )}
                {audioBlocked && isSirenActive && sirenAudioEnabled && (
                  <button
                    type="button"
                    onClick={() => unlockAudio()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-[#D97706] hover:bg-[#B45309] text-white rounded-lg cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" aria-hidden="true" />
                    Enable Siren Sound
                  </button>
                )}
              </div>
            )}
          </div>

          {inspectedPart && (
            <div className="pointer-events-auto bg-white/94 dark:bg-[#0D131F]/94 border border-[#0284C7] dark:border-sky-400/70 rounded-xl px-3.5 py-2 shadow-md flex items-center gap-3">
              <div>
                <div className="text-[11px] font-mono font-bold text-[#0284C7] dark:text-[#38BDF8]">
                  {inspectedPart.name}
                </div>
                <div className="text-[11px] text-[#334155] dark:text-[#CBD5E1]">{inspectedPart.subtitle}</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => focusOnPart(inspectedPart.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-[#E2E8F0] dark:bg-white/10 hover:bg-[#CBD5E1] dark:hover:bg-white/20 text-[#0F172A] dark:text-[#F1F5F9] rounded-lg cursor-pointer"
                >
                  <Crosshair className="w-3 h-3" aria-hidden="true" />
                  Focus
                </button>
                {inspectedPart.actionLabel && (
                  <button
                    type="button"
                    onClick={() => triggerPartAction(inspectedPart.id)}
                    className="px-2 py-1 text-[11px] font-semibold bg-[#0284C7] hover:bg-[#0369A1] text-white rounded-lg cursor-pointer"
                  >
                    {inspectedPart.actionLabel}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Unified Bottom Control Dock (no backdrop-filter over WebGL) */}
        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-10 w-[min(980px,96%)] flex flex-col items-center pointer-events-none">
          <button
            type="button"
            onClick={() => setDockOpen((prev) => !prev)}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1 text-[11px] font-mono font-medium text-[#0F172A] dark:text-[#E2E8F0] bg-white/92 dark:bg-[#0D131F]/92 border border-b-0 border-white dark:border-white/15 rounded-t-xl hover:bg-white dark:hover:bg-[#131C2E] transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                Hide Controls
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                Show 3D Controls
              </>
            )}
          </button>

          {dockOpen && (
            <div className="pointer-events-auto w-full bg-white/92 dark:bg-[#0D131F]/92 border border-white dark:border-white/15 rounded-xl px-3.5 py-2.5 shadow-lg flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Pipe Wall Mode */}
                <div className="flex items-center gap-1 bg-[#E2E8F0]/90 dark:bg-white/10 p-1 rounded-lg">
                  {wallOptions.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWallMode(opt.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        wallMode === opt.id
                          ? 'bg-[#1A2230] dark:bg-sky-500/25 text-white'
                          : 'text-[#374151] dark:text-[#CBD5E1] hover:text-[#1A2230] dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Directional Orbit Step Controls + Camera Angle Presets */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="flex items-center gap-0.5 bg-[#DFE3EA] dark:bg-white/10 p-1 rounded">
                    <button
                      type="button"
                      onClick={() => nudgeOrbit(-Math.PI / 6, 0)}
                      title="Rotate Left"
                      aria-label="Rotate Left"
                      className="p-1.5 text-[#1A2230] dark:text-[#E2E8F0] hover:bg-white dark:hover:bg-white/15 rounded transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => nudgeOrbit(Math.PI / 6, 0)}
                      title="Rotate Right"
                      aria-label="Rotate Right"
                      className="p-1.5 text-[#1A2230] dark:text-[#E2E8F0] hover:bg-white dark:hover:bg-white/15 rounded transition-colors cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => nudgeOrbit(0, -Math.PI / 8)}
                      title="Tilt Up"
                      aria-label="Tilt Up"
                      className="p-1.5 text-[#1A2230] dark:text-[#E2E8F0] hover:bg-white dark:hover:bg-white/15 rounded transition-colors cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => nudgeOrbit(0, Math.PI / 8)}
                      title="Tilt Down"
                      aria-label="Tilt Down"
                      className="p-1.5 text-[#1A2230] dark:text-[#E2E8F0] hover:bg-white dark:hover:bg-white/15 rounded transition-colors cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1 bg-[#DFE3EA] dark:bg-white/10 p-1 rounded overflow-x-auto">
                    {cameraOptions.map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => handleCameraPreset(cam.id)}
                        className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          activePreset === cam.id
                            ? 'bg-[#0369A1] text-white'
                            : 'text-[#374151] dark:text-[#CBD5E1] hover:text-[#1A2230] dark:hover:text-white'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Readings, Leak Spray & Auto-Orbit Toggles */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowLeakSpray((prev) => !prev)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showLeakSpray
                        ? 'bg-[#0284C7] text-white border-[#0284C7]'
                        : 'bg-white dark:bg-white/10 text-[#1A2230] dark:text-[#E2E8F0] border-[#8E98A8] dark:border-white/15 hover:bg-[#F1F5F9] dark:hover:bg-white/15'
                    }`}
                  >
                    {showLeakSpray ? 'Leak Spray: On' : 'Leak Spray: Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPartId('siren');
                      focusOnPart('siren');
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium rounded border bg-white dark:bg-white/10 text-[#1A2230] dark:text-[#E2E8F0] border-[#8E98A8] dark:border-white/15 hover:bg-[#F1F5F9] dark:hover:bg-white/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Focus Siren
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLabels((prev) => !prev)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showLabels
                        ? 'bg-[#1A2230] dark:bg-white/20 text-white border-[#1A2230] dark:border-white/25'
                        : 'bg-white dark:bg-white/10 text-[#1A2230] dark:text-[#E2E8F0] border-[#8E98A8] dark:border-white/15 hover:bg-[#F1F5F9] dark:hover:bg-white/15'
                    }`}
                  >
                    {showLabels ? 'Readings: On' : 'Readings: Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoRotate((prev) => !prev)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      autoRotate
                        ? 'bg-[#0369A1] text-white border-[#0369A1]'
                        : 'bg-white dark:bg-white/10 text-[#1A2230] dark:text-[#E2E8F0] border-[#8E98A8] dark:border-white/15 hover:bg-[#F1F5F9] dark:hover:bg-white/15'
                    }`}
                  >
                    {autoRotate ? 'Auto-Orbit: On' : 'Auto-Orbit: Off'}
                  </button>
                </div>
              </div>

              {/* Quick 1-Click Scenario Test Row inside the 3D Viewport */}
              {onInterfereSection && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] dark:border-white/10">
                  <span className="text-[11px] font-mono font-semibold text-[#525D6E] dark:text-[#94A3B8] uppercase tracking-wider">
                    Show Leaks &amp; Conditions in 3D:
                  </span>
                  <div className="flex flex-wrap items-center gap-1 bg-[#DFE3EA] dark:bg-white/10 p-1 rounded">
                    {simOptions.map((sim) => {
                      const isActive = classification.state === sim.stateMatch;
                      return (
                        <button
                          key={sim.id}
                          type="button"
                          onClick={() => {
                            unlockAudio();
                            onInterfereSection(sim.id);
                            if (sim.id === 'leak1' || sim.id === 'leak2') {
                              setShowLeakSpray(true);
                            } else if (sim.id === 'blockage') {
                              setWallMode('cutaway');
                            }
                          }}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isActive
                              ? sim.stateMatch === 0
                                ? 'bg-[#047857] text-white'
                                : sim.stateMatch <= 2
                                  ? 'bg-[#B91C1C] text-white'
                                  : 'bg-[#B45309] text-white'
                              : 'text-[#374151] dark:text-[#CBD5E1] hover:text-[#1A2230] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10'
                          }`}
                        >
                          {sim.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
