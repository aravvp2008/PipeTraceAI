import React, { useState } from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEFAULT_PIPE_CONFIG,
  PIPE_PROFILES,
  PipeConfig,
  PipelineClassification,
  SCENARIO_PRESETS,
  SensorReadings,
  flowToPct,
  getEffectiveThresholds,
  pressureToPct,
} from '../lib/pipelineClassifier';

interface TelemetryControlsProps {
  readings: SensorReadings;
  classification: PipelineClassification;
  activePresetId: string | null;
  selectedNode: string | null;
  liveStream: boolean;
  onToggleLiveStream: () => void;
  onSelectPreset: (presetId: string) => void;
  onUpdateReading: (key: keyof SensorReadings, value: number) => void;
  onLogSnapshot: () => void;
  pipeConfig: PipeConfig;
  onUpdatePipeConfig: (next: PipeConfig) => void;
  onResetPipeConfig: () => void;
}

export const TelemetryControls: React.FC<TelemetryControlsProps> = ({
  readings,
  classification,
  activePresetId,
  selectedNode,
  liveStream,
  onToggleLiveStream,
  onSelectPreset,
  onUpdateReading,
  onLogSnapshot,
  pipeConfig,
  onUpdatePipeConfig,
  onResetPipeConfig,
}) => {
  const [justLogged, setJustLogged] = useState(false);
  const [tuningOpen, setTuningOpen] = useState(false);

  const thresholds = getEffectiveThresholds(pipeConfig);
  const isDefaultConfig =
    pipeConfig.pipeLengthM === DEFAULT_PIPE_CONFIG.pipeLengthM &&
    pipeConfig.leakFlowThreshold === DEFAULT_PIPE_CONFIG.leakFlowThreshold &&
    pipeConfig.blockageFlowMax === DEFAULT_PIPE_CONFIG.blockageFlowMax &&
    pipeConfig.blockageDropBase === DEFAULT_PIPE_CONFIG.blockageDropBase &&
    pipeConfig.autoScaleWithLength === DEFAULT_PIPE_CONFIG.autoScaleWithLength;

  const handleRecordClick = () => {
    onLogSnapshot();
    setJustLogged(true);
    window.setTimeout(() => setJustLogged(false), 1500);
  };

  const sliderConfigs: {
    key: keyof SensorReadings;
    nodeId: string;
    label: string;
    unit: string;
    min: number;
    max: number;
    step: number;
  }[] = [
    { key: 'p1', nodeId: 'P1', label: 'Pressure P1', unit: 'bar', min: 0, max: 5, step: 0.05 },
    { key: 'p2', nodeId: 'P2', label: 'Pressure P2', unit: 'bar', min: 0, max: 5, step: 0.05 },
    { key: 'p3', nodeId: 'P3', label: 'Pressure P3', unit: 'bar', min: 0, max: 5, step: 0.05 },
    { key: 'fin', nodeId: 'F_IN', label: 'Inlet Flow F_in', unit: 'L/m', min: 0, max: 20, step: 0.1 },
    { key: 'fout', nodeId: 'F_OUT', label: 'Outlet Flow F_out', unit: 'L/m', min: 0, max: 20, step: 0.1 },
  ];

  const severityClasses =
    classification.severity === 'normal'
      ? 'text-[#047857] dark:text-emerald-300 border-emerald-500/45 bg-emerald-50/80 dark:bg-emerald-500/15'
      : classification.severity === 'critical'
        ? 'text-[#B91C1C] dark:text-red-300 border-red-500/45 bg-red-50/80 dark:bg-red-500/15'
        : 'text-[#B45309] dark:text-amber-300 border-amber-500/45 bg-amber-50/80 dark:bg-amber-500/15';

  return (
    <div className="glass-panel rounded-2xl overflow-hidden">
      {/* Top Scenario Presets & Live Controls Bar */}
      <div className="px-5 py-3.5 glass-bar border-b flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SCENARIO_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap cursor-pointer ${
                activePresetId === preset.id
                  ? 'bg-[#0F172A]/90 dark:bg-sky-500/25 text-white border-[#0F172A] dark:border-sky-400/50 shadow-sm'
                  : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
              }`}
            >
              {preset.shortLabel}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTuningOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
              tuningOpen || !isDefaultConfig
                ? 'bg-[#0369A1] text-white border-[#0369A1] shadow-xs'
                : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
            }`}
            title="Adjust pipe length and alarm sensitivity thresholds for any real pipe"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Pipe &amp; Alarms ({pipeConfig.pipeLengthM.toFixed(1)} m)</span>
            {tuningOpen ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleLiveStream}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
              liveStream
                ? 'glass-btn-primary text-white'
                : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
            }`}
          >
            {liveStream ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                Live 500 ms: On
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Live 500 ms: Paused
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRecordClick}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold glass-btn-primary text-white rounded-lg transition-all cursor-pointer whitespace-nowrap"
          >
            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
            {justLogged ? 'Alert Logged' : 'Save Alert'}
          </button>
        </div>
      </div>

      {/* Collapsible Pipe Length & Alarm Sensitivity Tuning Drawer */}
      {tuningOpen && (
        <div className="px-5 py-4 bg-sky-50/55 dark:bg-sky-950/20 border-b border-white/75 dark:border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] dark:text-[#F8FAFC]">
                Pipe Setup &amp; Alarm Sensitivity Tuning
              </h3>
              <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-0.5">
                Pick a pipe preset or fine-tune pipe length and thresholds to match a home, lab, or long industrial line.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {PIPE_PROFILES.map((profile) => {
                const isSelected = pipeConfig.profileId === profile.id;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => onUpdatePipeConfig({ ...profile.config })}
                    title={profile.subtitle}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-all cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#0F172A]/90 dark:bg-sky-500/25 text-white border-[#0F172A] dark:border-sky-400/50'
                        : 'glass-btn text-[#0F172A] dark:text-[#E2E8F0]'
                    }`}
                  >
                    {profile.name}
                  </button>
                );
              })}

              {!isDefaultConfig && (
                <button
                  type="button"
                  onClick={onResetPipeConfig}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border glass-btn text-[#334155] dark:text-[#CBD5E1] cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Total Pipe Length */}
            <div className="glass-subcard rounded-xl p-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="tune-pipe-length"
                  className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]"
                >
                  Total Pipe Length
                </label>
                <span className="text-xs font-mono font-semibold text-[#0284C7] dark:text-sky-400 tabular-nums">
                  {pipeConfig.pipeLengthM.toFixed(1)} m
                </span>
              </div>
              <input
                id="tune-pipe-length"
                type="range"
                min={2.0}
                max={50.0}
                step={0.2}
                value={pipeConfig.pipeLengthM}
                onChange={(e) =>
                  onUpdatePipeConfig({
                    ...pipeConfig,
                    profileId: 'custom',
                    pipeLengthM: parseFloat(e.target.value),
                  })
                }
                className="pipe-slider w-full block"
              />
              <div className="flex justify-between text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8] mt-1">
                <span>{thresholds.spanLengthM} m / span</span>
                <span>
                  Friction {thresholds.lengthFrictionAllowance >= 0 ? '+' : ''}
                  {thresholds.lengthFrictionAllowance.toFixed(2)} bar
                </span>
              </div>
            </div>

            {/* Leak Sensitivity */}
            <div className="glass-subcard rounded-xl p-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="tune-leak-flow"
                  className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]"
                >
                  Leak Trigger (ΔQ &gt;)
                </label>
                <span className="text-xs font-mono font-semibold text-[#B91C1C] dark:text-red-400 tabular-nums">
                  {pipeConfig.leakFlowThreshold.toFixed(2)} L/m
                </span>
              </div>
              <input
                id="tune-leak-flow"
                type="range"
                min={0.3}
                max={5.0}
                step={0.1}
                value={pipeConfig.leakFlowThreshold}
                onChange={(e) =>
                  onUpdatePipeConfig({
                    ...pipeConfig,
                    profileId: 'custom',
                    leakFlowThreshold: parseFloat(e.target.value),
                  })
                }
                className="pipe-slider w-full block"
              />
              <div className="flex justify-between text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8] mt-1">
                <span>0.3 (Sensitive)</span>
                <span>5.0 L/m</span>
              </div>
            </div>

            {/* Blockage Flow Upper Bound */}
            <div className="glass-subcard rounded-xl p-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="tune-blockage-flow"
                  className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]"
                >
                  Blockage Max Flow
                </label>
                <span className="text-xs font-mono font-semibold text-[#B45309] dark:text-amber-400 tabular-nums">
                  &lt; {pipeConfig.blockageFlowMax.toFixed(1)} L/m
                </span>
              </div>
              <input
                id="tune-blockage-flow"
                type="range"
                min={2.0}
                max={15.0}
                step={0.5}
                value={pipeConfig.blockageFlowMax}
                onChange={(e) =>
                  onUpdatePipeConfig({
                    ...pipeConfig,
                    profileId: 'custom',
                    blockageFlowMax: parseFloat(e.target.value),
                  })
                }
                className="pipe-slider w-full block"
              />
              <div className="flex justify-between text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8] mt-1">
                <span>2.0 L/m</span>
                <span>15.0 L/m</span>
              </div>
            </div>

            {/* Blockage Base Pressure Drop */}
            <div className="glass-subcard rounded-xl p-3">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="tune-blockage-drop"
                  className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]"
                >
                  Blockage Drop (ΔP &gt;)
                </label>
                <span className="text-xs font-mono font-semibold text-[#B45309] dark:text-amber-400 tabular-nums">
                  {thresholds.blockageDropThreshold.toFixed(2)} bar
                </span>
              </div>
              <input
                id="tune-blockage-drop"
                type="range"
                min={0.3}
                max={3.0}
                step={0.05}
                value={pipeConfig.blockageDropBase}
                onChange={(e) =>
                  onUpdatePipeConfig({
                    ...pipeConfig,
                    profileId: 'custom',
                    blockageDropBase: parseFloat(e.target.value),
                  })
                }
                className="pipe-slider w-full block"
              />
              <div className="flex justify-between text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8] mt-1">
                <span>Base {pipeConfig.blockageDropBase.toFixed(2)}</span>
                <span>Effective {thresholds.blockageDropThreshold.toFixed(2)} bar</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer text-[#0F172A] dark:text-[#E2E8F0] font-medium">
              <input
                type="checkbox"
                checked={pipeConfig.autoScaleWithLength}
                onChange={(e) =>
                  onUpdatePipeConfig({
                    ...pipeConfig,
                    profileId: 'custom',
                    autoScaleWithLength: e.target.checked,
                  })
                }
                className="rounded border-slate-400 accent-[#0284C7] cursor-pointer"
              />
              <span>
                Auto-adjust blockage pressure threshold for natural friction over pipe length
              </span>
            </label>

            <div className="font-mono text-[11px] glass-subcard rounded-lg px-3 py-1.5 text-[#334155] dark:text-[#CBD5E1] tabular-nums">
              ESP32 Match: <span className="font-semibold">flowLoss &gt; {thresholds.leakFlowThreshold.toFixed(2)}</span> ·{' '}
              <span className="font-semibold">fin &lt; {thresholds.blockageFlowMax.toFixed(1)}</span> ·{' '}
              <span className="font-semibold">(p1 - p3) &gt; {thresholds.blockageDropThreshold.toFixed(2)}</span>
            </div>
          </div>
        </div>
      )}

      {/* 5 Sensor Interference Sliders */}
      <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {sliderConfigs.map((cfg) => {
          const val = readings[cfg.key];
          const isHighlighted = selectedNode === cfg.nodeId;
          return (
            <div
              key={cfg.key}
              className={`p-3 rounded-xl border transition-all ${
                isHighlighted
                  ? 'bg-sky-50/85 dark:bg-sky-500/15 border-sky-400/80 dark:border-sky-400/60 shadow-sm'
                  : 'glass-subcard'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <label
                  htmlFor={`slider-${cfg.key}`}
                  className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9]"
                >
                  {cfg.label}
                </label>
                <span className="text-xs font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums text-right">
                  {val.toFixed(cfg.step < 0.1 ? 2 : 1)}{' '}
                  <span className="text-[11px] font-normal text-[#475569] dark:text-[#94A3B8]">
                    {cfg.unit}
                  </span>
                  <span className="ml-1 text-[10px] font-semibold text-[#0284C7] dark:text-sky-400">
                    {Math.round(cfg.unit === 'bar' ? pressureToPct(val) : flowToPct(val))}%
                  </span>
                </span>
              </div>
              <input
                id={`slider-${cfg.key}`}
                type="range"
                min={cfg.min}
                max={cfg.max}
                step={cfg.step}
                value={val}
                onChange={(e) => onUpdateReading(cfg.key, parseFloat(e.target.value))}
                className="pipe-slider w-full block"
              />
              <div className="flex justify-between text-[10px] font-mono text-[#64748B] dark:text-[#94A3B8] mt-1">
                <span>{cfg.min}</span>
                <span>
                  {cfg.max} {cfg.unit}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom: LCD + Buzzer Module & Full Hydraulic Diagnosis */}
      <div className="px-5 py-4 bg-white/35 dark:bg-white/[0.03] border-t border-white/75 dark:border-white/10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 16x2 LCD + Piezo Buzzer Hardware Readout */}
        <div className="lg:col-span-5 glass-subcard rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="bg-[#0F172A]/95 p-2.5 rounded-lg border border-slate-600/80 flex-1 min-w-[200px] shadow-inner">
            <div className="text-[10px] font-mono text-[#CBD5E1] mb-1 uppercase tracking-wider">
              16×2 I2C LCD Display (0x27)
            </div>
            <div className="bg-[#88B038] text-[#121D05] font-mono font-semibold text-xs leading-snug px-3 py-1.5 rounded-sm border border-[#334155]">
              <div className="whitespace-pre">{classification.lcdLine1}</div>
              <div className="whitespace-pre">{classification.lcdLine2}</div>
            </div>
          </div>

          <div className="bg-white/75 dark:bg-white/5 border border-white/90 dark:border-white/12 rounded-lg px-3 py-2 text-center min-w-[130px] shadow-xs">
            <div className="text-[10px] font-mono uppercase text-[#475569] dark:text-[#94A3B8]">
              Piezo Buzzer
            </div>
            <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] mt-1">
              GPIO 25 Alarm
            </div>
            <div className="text-[11px] font-mono text-[#0284C7] dark:text-sky-400 mt-0.5">
              {classification.buzzerIntervalMs
                ? `${classification.buzzerIntervalMs} ms Beep`
                : 'Silent (Normal)'}
            </div>
          </div>
        </div>

        {/* Full Diagnostic Report & Recommended Action */}
        <div className="lg:col-span-7 glass-subcard rounded-xl p-3.5 flex flex-col justify-between gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                Hydraulic Diagnosis
              </span>
              <span
                className={`text-[11px] font-mono font-semibold border px-2 py-0.5 rounded-md ${severityClasses}`}
              >
                {classification.label}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#475569] dark:text-[#94A3B8] tabular-nums">
              <span>
                ΔQ: {classification.flowLoss.toFixed(2)} L/m ({classification.flowLossPct.toFixed(1)}%)
              </span>
              <span>ΔP1: {classification.drop1.toFixed(2)} bar</span>
              <span>ΔP2: {classification.drop2.toFixed(2)} bar</span>
              <span>Total Drop: {classification.totalDrop.toFixed(2)} bar</span>
            </div>
          </div>

          <p className="text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
            {classification.diagnosis}
          </p>
          <p className="text-xs text-[#0F172A] dark:text-[#E2E8F0] leading-relaxed pt-2 border-t border-slate-300/60 dark:border-white/10">
            <span className="font-semibold text-[#0284C7] dark:text-sky-400">
              Recommended Action:{' '}
            </span>
            {classification.recommendedAction}
          </p>
        </div>
      </div>
    </div>
  );
};
