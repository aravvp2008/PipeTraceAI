import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Gauge,
  Siren,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_PIPE_CONFIG,
  PipeConfig,
  PipelineClassification,
  SensorReadings,
  flowToPct,
  getEffectiveThresholds,
} from '../lib/pipelineClassifier';

interface PipelineDiagram2DProps {
  readings: SensorReadings;
  classification: PipelineClassification;
  selectedNode: string | null;
  onSelectNode: (nodeId: string) => void;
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

export const PipelineDiagram2D: React.FC<PipelineDiagram2DProps> = ({
  readings,
  classification,
  selectedNode,
  onSelectNode,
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
  const isDark = theme === 'dark';
  const thresholds = getEffectiveThresholds(pipeConfig);
  const { p1, p2, p3, fin, fout } = readings;
  const { state, drop1, drop2, flowLoss } = classification;

  const isLeak1 = state === 1;
  const isLeak2 = state === 2;
  const isLeaking = isLeak1 || isLeak2;
  const isBlockage = state === 3;
  const isFault = state === 4;
  const isSirenActive = classification.alertActive || sirenTestActive;
  const isWarningAlert = isSirenActive && !isLeaking && !sirenTestActive;

  const pressureToY = (bar: number) => {
    const clamped = Math.max(0, Math.min(5, bar));
    return 356 - (clamped / 5) * 64;
  };

  const p1Y = pressureToY(p1);
  const p2Y = pressureToY(p2);
  const p3Y = pressureToY(p3);

  const flowSpeedSec = fin > 0.2 ? Math.max(0.28, 2.4 - fin * 0.09) : 0;

  const statusColorClass =
    state === 0
      ? 'text-[#047857] dark:text-emerald-400'
      : state === 1 || state === 2
        ? 'text-[#B91C1C] dark:text-red-400'
        : 'text-[#B45309] dark:text-amber-400';

  const statusText =
    state === 0
      ? 'NOMINAL HYDRAULIC GRADIENT'
      : state === 1
        ? 'ACTIVE BREACH LOCALIZED: SECTION 1'
        : state === 2
          ? 'ACTIVE BREACH LOCALIZED: SECTION 2'
          : state === 3
            ? 'FLOW RESTRICTION: PARTIAL BLOCKAGE'
            : 'TELEMETRY ANOMALY: SENSOR / FLOW FAULT';

  const getDialAngle = (pressure: number) => {
    const ratio = Math.max(0, Math.min(1, pressure / 5));
    return -130 + ratio * 260;
  };

  return (
    <div className="glass-panel rounded-2xl overflow-hidden">
      {/* Schematic Title Header + Siren & Leak Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 glass-bar border-b">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-mono font-semibold tracking-wider text-[#334155] dark:text-[#CBD5E1] uppercase whitespace-nowrap">
            2D Hydraulic Schematic
          </span>
          <span className="text-[#94A3B8] dark:text-[#64748B] hidden xl:inline" aria-hidden="true">
            |
          </span>
          <span className="text-xs font-mono text-[#475569] dark:text-[#94A3B8] hidden xl:inline">
            5-Point Sensor Topology · {pipeConfig.pipeLengthM.toFixed(1)} m Line ({thresholds.spanLengthM} m / span)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onInterfereSection && (
            <>
              <button
                type="button"
                onClick={() => {
                  onUnlockSirenAudio?.();
                  onInterfereSection(isLeak1 ? 'normal' : 'leak1');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isLeak1
                    ? 'bg-[#B91C1C] text-white border-[#B91C1C] shadow-sm'
                    : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
                }`}
              >
                <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                {isLeak1 ? 'Stop Leak 1' : 'Show Leak 1'}
              </button>

              <button
                type="button"
                onClick={() => {
                  onUnlockSirenAudio?.();
                  onInterfereSection(isLeak2 ? 'normal' : 'leak2');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isLeak2
                    ? 'bg-[#B91C1C] text-white border-[#B91C1C] shadow-sm'
                    : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
                }`}
              >
                <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
                {isLeak2 ? 'Stop Leak 2' : 'Show Leak 2'}
              </button>

              <button
                type="button"
                onClick={() => {
                  onUnlockSirenAudio?.();
                  onInterfereSection(isBlockage ? 'normal' : 'blockage');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  isBlockage
                    ? 'bg-[#B45309] text-white border-[#B45309] shadow-sm'
                    : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                {isBlockage ? 'Clear Blockage' : 'Show Blockage'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              onUnlockSirenAudio?.();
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
              onUnlockSirenAudio?.();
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

          {audioBlocked && isSirenActive && sirenAudioEnabled && onUnlockSirenAudio && (
            <button
              type="button"
              onClick={onUnlockSirenAudio}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#D97706] hover:bg-[#B45309] text-white rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              Enable Sound
            </button>
          )}

          <div
            className={`flex items-center gap-1.5 text-xs font-mono font-semibold pl-1 ${statusColorClass}`}
          >
            {state === 0 ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : state === 1 || state === 2 ? (
              <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{statusText}</span>
          </div>
        </div>
      </div>

      {/* Responsive Engineering SVG Canvas */}
      <div className="p-3 sm:p-5 bg-white/45 dark:bg-white/[0.02]">
        <svg
          viewBox="0 0 1120 390"
          className="w-full h-auto select-none rounded-xl border border-white/80 dark:border-white/12 bg-white/75 dark:bg-[#080C14]/85"
          role="img"
          aria-label="2D PipeTrace AI hydraulic schematic showing inlet pump, flow sensors, pressure transducers P1 P2 P3, pipe sections 1 and 2, and live pressure gradient"
        >
          <defs>
            <pattern id="cadGridMinor" width="20" height="20" patternUnits="userSpaceOnUse">
              <path
                d="M 20 0 L 0 0 0 20"
                fill="none"
                stroke={isDark ? '#131D2D' : '#E8F1FA'}
                strokeWidth="0.75"
              />
            </pattern>
            <pattern id="cadGridMajor" width="100" height="100" patternUnits="userSpaceOnUse">
              <rect width="100" height="100" fill="url(#cadGridMinor)" />
              <path
                d="M 100 0 L 0 0 0 100"
                fill="none"
                stroke={isDark ? '#1D2B40' : '#D4E3F3'}
                strokeWidth="1"
              />
            </pattern>

            <linearGradient id="pipeMetalGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#94A3B8" />
              <stop offset="22%" stopColor="#E2E8F0" />
              <stop offset="55%" stopColor="#CBD5E1" />
              <stop offset="85%" stopColor="#64748B" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>

            <linearGradient id="waterFlowGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0284C7" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0.72" />
            </linearGradient>
          </defs>

          {/* Background CAD Grid */}
          <rect x="0" y="0" width="1120" height="390" fill="url(#cadGridMajor)" />
          <rect
            x="10"
            y="10"
            width="1100"
            height="370"
            fill="none"
            stroke={isDark ? '#2A3950' : '#B9C1CD'}
            strokeWidth="1"
          />

          {/* Section Dimension Markers (Top) */}
          <g className="font-mono" fill={isDark ? '#94A3B8' : '#374151'} fontSize="11">
            <line x1="305" y1="36" x2="560" y2="36" stroke="#64748B" strokeWidth="1" />
            <line x1="305" y1="30" x2="305" y2="42" stroke="#64748B" strokeWidth="1" />
            <line x1="560" y1="30" x2="560" y2="42" stroke="#64748B" strokeWidth="1" />
            <rect x="366" y="25" width="134" height="20" rx="3" fill={isDark ? '#0B111C' : '#FFFFFF'} />
            <text
              x="433"
              y="39"
              textAnchor="middle"
              fontWeight="600"
              fill={isLeak1 ? (isDark ? '#F87171' : '#B91C1C') : isDark ? '#E2E8F0' : '#1A2230'}
            >
              SECTION 1 (P1 → P2)
            </text>

            <line x1="560" y1="36" x2="815" y2="36" stroke="#64748B" strokeWidth="1" />
            <line x1="815" y1="30" x2="815" y2="42" stroke="#64748B" strokeWidth="1" />
            <rect x="621" y="25" width="134" height="20" rx="3" fill={isDark ? '#0B111C' : '#FFFFFF'} />
            <text
              x="688"
              y="39"
              textAnchor="middle"
              fontWeight="600"
              fill={isLeak2 ? (isDark ? '#F87171' : '#B91C1C') : isDark ? '#E2E8F0' : '#1A2230'}
            >
              SECTION 2 (P2 → P3)
            </text>
          </g>

          {/* Main Pipeline Outer Casing */}
          <rect
            x="115"
            y="138"
            width="890"
            height="48"
            rx="2"
            fill="url(#pipeMetalGrad)"
            stroke="#334155"
            strokeWidth="1.5"
          />

          {/* Interactive Section 1 Span Click Target */}
          <rect
            x="305"
            y="138"
            width="255"
            height="48"
            fill={isLeak1 ? '#DC2626' : 'transparent'}
            fillOpacity={isLeak1 ? 0.2 : 0}
            stroke={isLeak1 ? '#B91C1C' : 'transparent'}
            strokeWidth={isLeak1 ? 2 : 0}
            className="cursor-pointer"
            onClick={() => {
              onUnlockSirenAudio?.();
              onInterfereSection?.(isLeak1 ? 'normal' : 'leak1');
            }}
          >
            <title>Click Section 1 to simulate or clear a leak here</title>
          </rect>

          {/* Interactive Section 2 Span Click Target */}
          <rect
            x="560"
            y="138"
            width="255"
            height="48"
            fill={isLeak2 ? '#DC2626' : 'transparent'}
            fillOpacity={isLeak2 ? 0.2 : 0}
            stroke={isLeak2 ? '#B91C1C' : 'transparent'}
            strokeWidth={isLeak2 ? 2 : 0}
            className="cursor-pointer"
            onClick={() => {
              onUnlockSirenAudio?.();
              onInterfereSection?.(isLeak2 ? 'normal' : 'leak2');
            }}
          >
            <title>Click Section 2 to simulate or clear a leak here</title>
          </rect>

          {/* Inner Pipe Cutaway Channel */}
          <rect
            x="120"
            y="147"
            width="880"
            height="30"
            fill={isDark ? '#0D1524' : '#F1F5F9'}
            stroke="#64748B"
            strokeWidth="0.75"
          />

          {/* Water Column Fill */}
          <rect
            x="120"
            y="150"
            width="880"
            height="24"
            fill="url(#waterFlowGrad)"
            opacity={fin > 0.1 || fout > 0.1 ? 0.9 : 0.2}
          />

          {/* Animated Flow Streamlines */}
          {fin > 0.15 && (
            <g>
              <line
                x1="128"
                y1="158"
                x2="994"
                y2="158"
                stroke="#E0F2FE"
                strokeWidth="2"
                strokeDasharray="10 22"
                className="animate-flow-stream"
                style={{ animationDuration: `${flowSpeedSec}s` }}
              />
              <line
                x1="142"
                y1="166"
                x2="994"
                y2="166"
                stroke="#BAE6FD"
                strokeWidth="1.5"
                strokeDasharray="8 24"
                className="animate-flow-stream"
                style={{ animationDuration: `${flowSpeedSec * 1.15}s` }}
              />
            </g>
          )}

          {/* Partial Blockage Internal Constriction (placed in clear span x = 650..726 away from flanges) */}
          {isBlockage && (
            <g>
              {/* Starved downstream water overlay */}
              <rect
                x="708"
                y="150"
                width="292"
                height="24"
                fill={isDark ? '#0D1524' : '#F1F5F9'}
                opacity="0.45"
              />
              {/* Exterior amber restriction clamp ring */}
              <rect
                x="654"
                y="133"
                width="68"
                height="58"
                rx="3"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2.2"
                strokeDasharray="5 3"
              />
              {/* Top & bottom jagged mineral/sediment buildup constricting the bore */}
              <path
                d="M 650 147 L 664 156 L 678 159 L 690 160 L 704 158 L 716 154 L 726 147 Z"
                fill="#92400E"
                stroke="#F59E0B"
                strokeWidth="1.4"
              />
              <path
                d="M 650 177 L 664 168 L 678 164 L 690 163 L 704 165 L 716 169 L 726 177 Z"
                fill="#92400E"
                stroke="#F59E0B"
                strokeWidth="1.4"
              />
              {/* High-contrast blockage status callout badge */}
              <rect
                x="612"
                y="198"
                width="152"
                height="22"
                rx="3"
                fill={isDark ? '#451A03' : '#FFFBEB'}
                stroke={isDark ? '#FBBF24' : '#B45309'}
                strokeWidth="1.2"
              />
              <text
                x="688"
                y="213"
                textAnchor="middle"
                className="font-mono"
                fontSize="10"
                fontWeight="700"
                fill={isDark ? '#FDE68A' : '#B45309'}
              >
                BLOCKAGE: RESTRICTED FLOW
              </text>
            </g>
          )}

          {/* Flanged Pipe Joints */}
          {[140, 250, 360, 510, 610, 765, 865, 980].map((fx) => (
            <g key={fx}>
              <rect
                x={fx - 4}
                y="130"
                width="8"
                height="64"
                rx="1"
                fill="#94A3B8"
                stroke="#1E293B"
                strokeWidth="1.2"
              />
              <circle cx={fx} cy="135" r="1.5" fill="#1E293B" />
              <circle cx={fx} cy="189" r="1.5" fill="#1E293B" />
            </g>
          ))}

          {/* Inlet Supply Pump (Left) */}
          <g>
            <circle
              cx="74"
              cy="162"
              r="34"
              fill={isDark ? '#1E293B' : '#DFE3EA'}
              stroke={isDark ? '#94A3B8' : '#1A2230'}
              strokeWidth="2"
            />
            <polygon points="62,146 94,162 62,178" fill={isDark ? '#CBD5E1' : '#475569'} />
            <rect x="44" y="196" width="60" height="8" rx="1" fill="#334155" />
            <text
              x="74"
              y="222"
              textAnchor="middle"
              className="font-mono"
              fontSize="10"
              fontWeight="600"
              fill={isDark ? '#E2E8F0' : '#1A2230'}
            >
              SUPPLY PUMP
            </text>
          </g>

          {/* Outlet Discharge Header (Right) */}
          <g>
            <path
              d="M 1005 142 L 1045 142 L 1045 196 L 1066 196"
              fill="none"
              stroke={isDark ? '#64748B' : '#334155'}
              strokeWidth="12"
              strokeLinecap="square"
            />
            <rect
              x="1028"
              y="196"
              width="58"
              height="24"
              fill={isDark ? '#0C4A6E' : '#E0F2FE'}
              stroke="#0369A1"
              strokeWidth="1.5"
            />
            <text
              x="1057"
              y="234"
              textAnchor="middle"
              className="font-mono"
              fontSize="10"
              fontWeight="600"
              fill={isDark ? '#E2E8F0' : '#1A2230'}
            >
              OUTLET TANK
            </text>
          </g>

          {/* Leak Fracture & Spray Indicator */}
          {(isLeak1 || isLeak2) && (
            <g transform={`translate(${isLeak1 ? 433 : 688}, 186)`}>
              <polygon points="-8,0 0,-10 8,0" fill="#B91C1C" />
              <path
                d="M 0 0 C -14 20, -24 38, -28 54"
                fill="none"
                stroke="#0EA5E9"
                strokeWidth="2.5"
                strokeDasharray="4 4"
              />
              <path
                d="M 0 0 C 0 22, 0 40, 0 58"
                fill="none"
                stroke="#0EA5E9"
                strokeWidth="3"
                strokeDasharray="5 3"
              />
              <path
                d="M 0 0 C 14 20, 24 38, 28 54"
                fill="none"
                stroke="#0EA5E9"
                strokeWidth="2.5"
                strokeDasharray="4 4"
              />
              <rect
                x="-92"
                y="60"
                width="184"
                height="22"
                rx="3"
                fill={isDark ? '#450A0A' : '#FEF2F2'}
                stroke={isDark ? '#F87171' : '#B91C1C'}
                strokeWidth="1.2"
              />
              <text
                x="0"
                y="75"
                textAnchor="middle"
                className="font-mono"
                fontSize="10"
                fontWeight="600"
                fill={isDark ? '#FECACA' : '#B91C1C'}
              >
                LEAK LOSS: {flowLoss.toFixed(2)} L/m ({classification.flowLossPct.toFixed(1)}%)
              </text>
            </g>
          )}

          {/* Flow Sensor Fin */}
          <g
            transform="translate(195, 162)"
            onClick={() => onSelectNode('F_IN')}
            className="cursor-pointer"
          >
            <rect
              x="-24"
              y="-34"
              width="48"
              height="68"
              rx="4"
              fill={
                selectedNode === 'F_IN'
                  ? isDark
                    ? '#0C4A6E'
                    : '#E0F2FE'
                  : isDark
                    ? '#111827'
                    : '#FFFFFF'
              }
              stroke={isFault && fin === 0 && fout > 0.5 ? '#EF4444' : '#0284C7'}
              strokeWidth={selectedNode === 'F_IN' ? 2.5 : 1.75}
            />
            <circle
              cx="0"
              cy="0"
              r="14"
              fill={isDark ? '#1E293B' : '#DFE3EA'}
              stroke={isDark ? '#64748B' : '#334155'}
              strokeWidth="1.2"
            />
            <path d="M -8 0 L 8 0 M 0 -8 L 0 8" stroke="#0EA5E9" strokeWidth="2" />
            <text
              x="0"
              y="-46"
              textAnchor="middle"
              className="font-mono"
              fontSize="11"
              fontWeight="600"
              fill={isDark ? '#E2E8F0' : '#1A2230'}
            >
              Inlet Flow (F_in)
            </text>
            <rect
              x="-38"
              y="42"
              width="76"
              height="34"
              rx="3"
              fill={isDark ? '#0F172A' : '#1A2230'}
              stroke={isDark ? '#334155' : 'none'}
            />
            <text
              x="0"
              y="56"
              textAnchor="middle"
              className="font-mono"
              fontSize="11"
              fontWeight="600"
              fill="#FFFFFF"
            >
              {fin.toFixed(1)} L/m
            </text>
            <text
              x="0"
              y="69"
              textAnchor="middle"
              className="font-mono"
              fontSize="9.5"
              fontWeight="600"
              fill="#7DD3FC"
            >
              {Math.round(flowToPct(fin))}% cap
            </text>
          </g>

          {/* Pressure Transducers P1, P2, P3 */}
          {[
            { id: 'P1', label: 'Pressure P1', x: 305, val: p1 },
            { id: 'P2', label: 'Pressure P2', x: 560, val: p2 },
            { id: 'P3', label: 'Pressure P3', x: 815, val: p3 },
          ].map((sensor) => {
            const isSelected = selectedNode === sensor.id;
            const dialDeg = getDialAngle(sensor.val);
            const hasPhysicsViolation =
              isFault &&
              ((sensor.id === 'P2' && p2 - p1 > 0.2) ||
                (sensor.id === 'P3' && p3 - p2 > 0.2));

            return (
              <g
                key={sensor.id}
                transform={`translate(${sensor.x}, 100)`}
                onClick={() => onSelectNode(sensor.id)}
                className="cursor-pointer"
              >
                <rect x="-4" y="18" width="8" height="24" fill="#64748B" stroke="#1E293B" />
                <circle
                  cx="0"
                  cy="0"
                  r="24"
                  fill={
                    isSelected
                      ? isDark
                        ? '#0C4A6E'
                        : '#E0F2FE'
                      : isDark
                        ? '#111827'
                        : '#FFFFFF'
                  }
                  stroke={
                    hasPhysicsViolation
                      ? '#EF4444'
                      : isSelected
                        ? '#38BDF8'
                        : isDark
                          ? '#94A3B8'
                          : '#1A2230'
                  }
                  strokeWidth={isSelected ? 2.5 : 2}
                />
                <circle
                  cx="0"
                  cy="0"
                  r="18"
                  fill="none"
                  stroke={isDark ? '#334155' : '#CBD5E1'}
                  strokeWidth="1"
                />
                <g transform={`rotate(${dialDeg})`}>
                  <line x1="0" y1="3" x2="0" y2="-15" stroke="#EF4444" strokeWidth="2" />
                </g>
                <circle cx="0" cy="0" r="2.5" fill={isDark ? '#E2E8F0' : '#1A2230'} />

                <text
                  x="0"
                  y="-32"
                  textAnchor="middle"
                  className="font-mono"
                  fontSize="11"
                  fontWeight="600"
                  fill={isDark ? '#E2E8F0' : '#1A2230'}
                >
                  {sensor.label}
                </text>
                <rect
                  x="-32"
                  y="102"
                  width="64"
                  height="22"
                  rx="2"
                  fill={isDark ? '#111827' : '#DFE3EA'}
                  stroke={isDark ? '#334155' : '#8E98A8'}
                />
                <text
                  x="0"
                  y="117"
                  textAnchor="middle"
                  className="font-mono"
                  fontSize="11"
                  fontWeight="600"
                  fill={isDark ? '#F1F5F9' : '#1A2230'}
                >
                  {sensor.val.toFixed(2)} bar
                </text>
              </g>
            );
          })}

          {/* Flow Sensor Fout */}
          <g
            transform="translate(925, 162)"
            onClick={() => onSelectNode('F_OUT')}
            className="cursor-pointer"
          >
            <rect
              x="-24"
              y="-34"
              width="48"
              height="68"
              rx="4"
              fill={
                selectedNode === 'F_OUT'
                  ? isDark
                    ? '#0C4A6E'
                    : '#E0F2FE'
                  : isDark
                    ? '#111827'
                    : '#FFFFFF'
              }
              stroke={isFault && fout - fin > 0.5 ? '#EF4444' : '#0284C7'}
              strokeWidth={selectedNode === 'F_OUT' ? 2.5 : 1.75}
            />
            <circle
              cx="0"
              cy="0"
              r="14"
              fill={isDark ? '#1E293B' : '#DFE3EA'}
              stroke={isDark ? '#64748B' : '#334155'}
              strokeWidth="1.2"
            />
            <path d="M -8 0 L 8 0 M 0 -8 L 0 8" stroke="#0EA5E9" strokeWidth="2" />
            <text
              x="0"
              y="-46"
              textAnchor="middle"
              className="font-mono"
              fontSize="11"
              fontWeight="600"
              fill={isDark ? '#E2E8F0' : '#1A2230'}
            >
              Outlet Flow (F_out)
            </text>
            <rect
              x="-38"
              y="42"
              width="76"
              height="34"
              rx="3"
              fill={isDark ? '#0F172A' : '#1A2230'}
              stroke={isDark ? '#334155' : 'none'}
            />
            <text
              x="0"
              y="56"
              textAnchor="middle"
              className="font-mono"
              fontSize="11"
              fontWeight="600"
              fill="#FFFFFF"
            >
              {fout.toFixed(1)} L/m
            </text>
            <text
              x="0"
              y="69"
              textAnchor="middle"
              className="font-mono"
              fontSize="9.5"
              fontWeight="600"
              fill="#7DD3FC"
            >
              {Math.round(flowToPct(fout))}% cap
            </text>
          </g>

          {/* Bottom Embedded Hydraulic Gradient Plot */}
          <g>
            <rect
              x="220"
              y="268"
              width="680"
              height="98"
              rx="3"
              fill={isDark ? '#0B111C' : '#F8FAFC'}
              stroke={isDark ? '#263449' : '#B9C1CD'}
              strokeWidth="1"
            />
            <text
              x="232"
              y="284"
              className="font-mono"
              fontSize="10"
              fontWeight="600"
              fill={isDark ? '#94A3B8' : '#525D6E'}
            >
              HYDRAULIC HEAD PROFILE (0.00 – 5.00 bar)
            </text>

            {[292, 324, 356].map((gy, idx) => (
              <g key={gy}>
                <line
                  x1="280"
                  y1={gy}
                  x2="860"
                  y2={gy}
                  stroke={isDark ? '#1E293B' : '#CBD5E1'}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x="272"
                  y={gy + 3}
                  textAnchor="end"
                  className="font-mono"
                  fontSize="9"
                  fill={isDark ? '#94A3B8' : '#64748B'}
                >
                  {idx === 0 ? '5.0' : idx === 1 ? '2.5' : '0.0'}
                </text>
              </g>
            ))}

            <polyline
              points={`305,${p1Y} 560,${p2Y} 815,${p3Y}`}
              fill="none"
              stroke={state === 0 ? '#0EA5E9' : state === 1 || state === 2 ? '#EF4444' : '#F59E0B'}
              strokeWidth="2.5"
            />

            <circle
              cx="305"
              cy={p1Y}
              r="4.5"
              fill={isDark ? '#F8FAFC' : '#1A2230'}
              stroke={isDark ? '#0B111C' : '#FFFFFF'}
              strokeWidth="1.5"
            />
            <circle
              cx="560"
              cy={p2Y}
              r="4.5"
              fill={isDark ? '#F8FAFC' : '#1A2230'}
              stroke={isDark ? '#0B111C' : '#FFFFFF'}
              strokeWidth="1.5"
            />
            <circle
              cx="815"
              cy={p3Y}
              r="4.5"
              fill={isDark ? '#F8FAFC' : '#1A2230'}
              stroke={isDark ? '#0B111C' : '#FFFFFF'}
              strokeWidth="1.5"
            />

            <text
              x="433"
              y={Math.min(p1Y, p2Y) - 6}
              textAnchor="middle"
              className="font-mono"
              fontSize="10"
              fontWeight="600"
              fill={isLeak1 ? (isDark ? '#F87171' : '#B91C1C') : isDark ? '#CBD5E1' : '#374151'}
            >
              ΔP1 = {drop1.toFixed(2)} bar
            </text>
            <text
              x="688"
              y={Math.min(p2Y, p3Y) - 6}
              textAnchor="middle"
              className="font-mono"
              fontSize="10"
              fontWeight="600"
              fill={isLeak2 ? (isDark ? '#F87171' : '#B91C1C') : isDark ? '#CBD5E1' : '#374151'}
            >
              ΔP2 = {drop2.toFixed(2)} bar
            </text>

            <text
              x="886"
              y="284"
              textAnchor="end"
              className="font-mono"
              fontSize="10"
              fontWeight="600"
              fill={
                Math.abs(flowLoss) > thresholds.leakFlowThreshold
                  ? isDark
                    ? '#F87171'
                    : '#B91C1C'
                  : isDark
                    ? '#34D399'
                    : '#047857'
              }
            >
              ΔQ = {(fin - fout).toFixed(2)} L/min ({classification.flowLossPct.toFixed(1)}%)
            </text>
          </g>

          {/* 2D Interactive Emergency Siren & Strobe Beacon Unit */}
          <g
            transform="translate(1018, 62)"
            onClick={() => {
              onUnlockSirenAudio?.();
              onToggleSirenTest();
            }}
            className="cursor-pointer"
          >
            <title>Click Emergency Siren to test or toggle alarm</title>

            {/* Strobe Glow & Radial Flash Rings when Active */}
            {isSirenActive && (
              <g className="animate-siren-strobe">
                <circle
                  cx="0"
                  cy="-14"
                  r="32"
                  fill={isWarningAlert ? '#F59E0B' : '#EF4444'}
                  fillOpacity="0.22"
                />
                <circle
                  cx="0"
                  cy="-14"
                  r="24"
                  fill="none"
                  stroke={isWarningAlert ? '#D97706' : '#DC2626'}
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <line
                  x1="-28"
                  y1="-14"
                  x2="-18"
                  y2="-14"
                  stroke={isWarningAlert ? '#D97706' : '#DC2626'}
                  strokeWidth="2"
                />
                <line
                  x1="18"
                  y1="-14"
                  x2="28"
                  y2="-14"
                  stroke={isWarningAlert ? '#D97706' : '#DC2626'}
                  strokeWidth="2"
                />
                <line
                  x1="-22"
                  y1="-30"
                  x2="-14"
                  y2="-22"
                  stroke={isWarningAlert ? '#D97706' : '#DC2626'}
                  strokeWidth="2"
                />
                <line
                  x1="14"
                  y1="-22"
                  x2="22"
                  y2="-30"
                  stroke={isWarningAlert ? '#D97706' : '#DC2626'}
                  strokeWidth="2"
                />
                <line
                  x1="0"
                  y1="-40"
                  x2="0"
                  y2="-31"
                  stroke={isWarningAlert ? '#D97706' : '#DC2626'}
                  strokeWidth="2"
                />
              </g>
            )}

            {/* Dual Megaphone Acoustic Horns */}
            <polygon
              points="-10,2 -28,-6 -28,10"
              fill="#CBD5E1"
              stroke="#1E293B"
              strokeWidth="1.2"
            />
            <polygon
              points="10,2 28,-6 28,10"
              fill="#CBD5E1"
              stroke="#1E293B"
              strokeWidth="1.2"
            />

            {/* Acoustic Driver Drum & Mounting Flange */}
            <rect
              x="-12"
              y="-3"
              width="24"
              height="14"
              rx="2"
              fill="#334155"
              stroke="#0F172A"
              strokeWidth="1.2"
            />
            <rect x="-15" y="11" width="30" height="5" rx="1" fill="#1E293B" />

            {/* Ruby / Amber Strobe Dome */}
            <path
              d="M -10 -3 L -10 -15 A 10 11 0 0 1 10 -15 L 10 -3 Z"
              fill={isSirenActive ? (isWarningAlert ? '#F59E0B' : '#EF4444') : '#991B1B'}
              stroke={isWarningAlert ? '#78350F' : '#450A0A'}
              strokeWidth="1.3"
            />
            <circle
              cx="0"
              cy="-12"
              r="4"
              fill={isSirenActive ? (isWarningAlert ? '#FEF3C7' : '#FEF2F2') : '#FCA5A5'}
              opacity={isSirenActive ? 0.95 : 0.45}
            />

            {/* Status Readout Pill */}
            <rect
              x="-52"
              y="22"
              width="104"
              height="20"
              rx="4"
              fill={
                isSirenActive
                  ? isWarningAlert
                    ? isDark
                      ? '#451A03'
                      : '#FFFBEB'
                    : isDark
                      ? '#450A0A'
                      : '#FEF2F2'
                  : isDark
                    ? '#111827'
                    : '#FFFFFF'
              }
              stroke={
                isSirenActive
                  ? isWarningAlert
                    ? isDark
                      ? '#FBBF24'
                      : '#B45309'
                    : isDark
                      ? '#F87171'
                      : '#B91C1C'
                  : isDark
                    ? '#475569'
                    : '#94A3B8'
              }
              strokeWidth="1.2"
            />
            <text
              x="0"
              y="35"
              textAnchor="middle"
              className="font-mono"
              fontSize="9.5"
              fontWeight="700"
              fill={
                isSirenActive
                  ? isWarningAlert
                    ? isDark
                      ? '#FDE68A'
                      : '#B45309'
                    : isDark
                      ? '#FECACA'
                      : '#B91C1C'
                  : isDark
                    ? '#E2E8F0'
                    : '#334155'
              }
            >
              {isSirenActive
                ? sirenAudioEnabled
                  ? 'SIREN: SOUNDING'
                  : 'SIREN: STROBE'
                : 'SIREN: STANDBY'}
            </text>
          </g>
        </svg>
      </div>

      {/* Interactive Node Detail Strip */}
      <div className="px-5 py-2.5 glass-bar border-t flex flex-wrap items-center justify-between gap-3 text-xs text-[#334155] dark:text-[#CBD5E1]">
        <div className="flex items-center gap-2 font-mono">
          <Gauge className="w-3.5 h-3.5 text-[#0284C7] dark:text-[#38BDF8] shrink-0" aria-hidden="true" />
          <span>
            {selectedNode
              ? `Selected Sensor: ${selectedNode} — Click any sensor symbol or pipe section above to inspect or inject a fault.`
              : 'Click any sensor (P1–P3, F_in, F_out) to highlight, or click Section 1 / Section 2 pipe spans to toggle a leak.'}
          </span>
        </div>
        <span className="font-mono text-[#475569] dark:text-[#94A3B8] tabular-nums shrink-0">
          Total Head Drop (P1−P3): {classification.totalDrop.toFixed(2)} bar
        </span>
      </div>
    </div>
  );
};
