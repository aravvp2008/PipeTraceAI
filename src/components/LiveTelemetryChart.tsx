import React, { useState } from 'react';
import {
  PipelineClassification,
  SensorReadings,
  flowToPct,
  pressureToPct,
} from '../lib/pipelineClassifier';

export interface TelemetrySample {
  timeLabel: string;
  readings: SensorReadings;
  state: number;
}

interface LiveTelemetryChartProps {
  samples: TelemetrySample[];
  classification: PipelineClassification;
  liveStream: boolean;
  theme?: 'light' | 'dark';
}

export const LiveTelemetryChart: React.FC<LiveTelemetryChartProps> = ({
  samples,
  classification,
  liveStream,
  theme = 'light',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const isDark = theme === 'dark';

  const width = 560;
  const height = 148;
  const padL = 34;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const activeSamples = samples.length > 0 ? samples : [];
  const count = Math.max(activeSamples.length, 2);

  const xForIndex = (idx: number) => {
    if (activeSamples.length <= 1) return padL + plotW;
    return padL + (idx / (count - 1)) * plotW;
  };

  const buildPolyline = (getter: (s: TelemetrySample) => number, maxVal: number) => {
    if (activeSamples.length === 0) return '';
    if (activeSamples.length === 1) {
      const y = padT + plotH - (Math.min(maxVal, Math.max(0, getter(activeSamples[0]))) / maxVal) * plotH;
      return `${padL},${y.toFixed(1)} ${padL + plotW},${y.toFixed(1)}`;
    }
    return activeSamples
      .map((s, i) => {
        const x = xForIndex(i);
        const val = Math.min(maxVal, Math.max(0, getter(s)));
        const y = padT + plotH - (val / maxVal) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const inspectedSample =
    hoverIdx !== null && activeSamples[hoverIdx]
      ? activeSamples[hoverIdx]
      : activeSamples[activeSamples.length - 1];

  const gridLineColor = isDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0';
  const axisTextColor = isDark ? '#94A3B8' : '#64748B';
  const crosshairColor = isDark ? '#94A3B8' : '#475569';
  const p1LineColor = isDark ? '#F1F5F9' : '#1A2230';
  const p2LineColor = isDark ? '#38BDF8' : '#0369A1';
  const p3LineColor = isDark ? '#FBBF24' : '#B45309';

  return (
    <div className="glass-panel rounded-2xl overflow-hidden">
      <div className="px-5 py-3 glass-bar border-b flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[#0F172A] dark:text-[#F8FAFC]">
            Real-Time Hydraulic Trend Monitor
          </span>
          <span className="text-[#94A3B8] dark:text-[#64748B]" aria-hidden="true">
            |
          </span>
          <span className="text-xs font-mono text-[#475569] dark:text-[#94A3B8]">
            {liveStream ? 'Streaming 500 ms telemetry window' : 'Stream Paused'}
          </span>
        </div>

        {inspectedSample && (
          <div className="text-xs font-mono text-[#334155] dark:text-[#CBD5E1] tabular-nums">
            {inspectedSample.timeLabel} · Fin {inspectedSample.readings.fin.toFixed(1)} ({Math.round(flowToPct(inspectedSample.readings.fin))}%) · Fout{' '}
            {inspectedSample.readings.fout.toFixed(1)} L/m ({Math.round(flowToPct(inspectedSample.readings.fout))}%) · P1 {inspectedSample.readings.p1.toFixed(2)} bar ({Math.round(pressureToPct(inspectedSample.readings.p1))}%)
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-white/75 dark:divide-white/10">
        {/* Flow Rate Trend (F_in vs F_out) */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Volumetric Flow Rate (L/min)
            </span>
            <div className="flex items-center gap-4 text-[11px] font-mono">
              <span className="text-[#0284C7] dark:text-sky-400 font-semibold">— F_in</span>
              <span className="text-[#B91C1C] dark:text-red-400 font-semibold">-- F_out</span>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto bg-white/60 dark:bg-[#080C14]/80 border border-white/85 dark:border-white/12 rounded-xl"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 5, 10, 15, 20].map((tick) => {
              const y = padT + plotH - (tick / 20) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke={gridLineColor}
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    className="font-mono"
                    fontSize="9"
                    fill={axisTextColor}
                  >
                    {tick}
                  </text>
                </g>
              );
            })}

            <polyline
              points={buildPolyline((s) => s.readings.fin, 20)}
              fill="none"
              stroke={isDark ? '#38BDF8' : '#0369A1'}
              strokeWidth="2.2"
            />
            <polyline
              points={buildPolyline((s) => s.readings.fout, 20)}
              fill="none"
              stroke={isDark ? '#F87171' : '#B91C1C'}
              strokeWidth="2"
              strokeDasharray="5 3"
            />

            {hoverIdx !== null && activeSamples[hoverIdx] && (
              <line
                x1={xForIndex(hoverIdx)}
                y1={padT}
                x2={xForIndex(hoverIdx)}
                y2={padT + plotH}
                stroke={crosshairColor}
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}

            {/* Hover hit zones */}
            {activeSamples.map((_, i) => (
              <rect
                key={i}
                x={xForIndex(i) - plotW / count / 2}
                y={padT}
                width={Math.max(8, plotW / count)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            ))}
          </svg>
        </div>

        {/* Multi-Point Pressure Trend (P1, P2, P3) */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Line Pressure Profile (bar)
            </span>
            <div className="flex items-center gap-3 text-[11px] font-mono">
              <span className="text-[#0F172A] dark:text-[#F1F5F9] font-semibold">— P1</span>
              <span className="text-[#0284C7] dark:text-sky-400 font-semibold">— P2</span>
              <span className="text-[#B45309] dark:text-amber-400 font-semibold">— P3</span>
            </div>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto bg-white/60 dark:bg-[#080C14]/80 border border-white/85 dark:border-white/12 rounded-xl"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 1.25, 2.5, 3.75, 5].map((tick) => {
              const y = padT + plotH - (tick / 5) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={width - padR}
                    y2={y}
                    stroke={gridLineColor}
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 5}
                    y={y + 3}
                    textAnchor="end"
                    className="font-mono"
                    fontSize="9"
                    fill={axisTextColor}
                  >
                    {tick.toFixed(1)}
                  </text>
                </g>
              );
            })}

            <polyline
              points={buildPolyline((s) => s.readings.p1, 5)}
              fill="none"
              stroke={p1LineColor}
              strokeWidth="2"
            />
            <polyline
              points={buildPolyline((s) => s.readings.p2, 5)}
              fill="none"
              stroke={p2LineColor}
              strokeWidth="2"
            />
            <polyline
              points={buildPolyline((s) => s.readings.p3, 5)}
              fill="none"
              stroke={p3LineColor}
              strokeWidth="2"
            />

            {hoverIdx !== null && activeSamples[hoverIdx] && (
              <line
                x1={xForIndex(hoverIdx)}
                y1={padT}
                x2={xForIndex(hoverIdx)}
                y2={padT + plotH}
                stroke={crosshairColor}
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}

            {activeSamples.map((_, i) => (
              <rect
                key={i}
                x={xForIndex(i) - plotW / count / 2}
                y={padT}
                width={Math.max(8, plotW / count)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            ))}
          </svg>
        </div>
      </div>

      <div className="px-5 py-2 glass-bar border-t flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#475569] dark:text-[#94A3B8]">
        <span>Active Classifier: {classification.label}</span>
        <span className="tabular-nums">
          Flow Loss (ΔQ): {classification.flowLoss.toFixed(2)} L/min ({classification.flowLossPct.toFixed(1)}%) · Total Drop: {classification.totalDrop.toFixed(2)} bar
        </span>
      </div>
    </div>
  );
};
