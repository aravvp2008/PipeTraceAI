/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bell,
  Box,
  Code2,
  Cpu,
  FileText,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { AlertsHistoryView } from './components/AlertsHistoryView';
import { FirmwareCodeView } from './components/FirmwareCodeView';
import { LandingCover } from './components/LandingCover';
import { LiveTelemetryChart, TelemetrySample } from './components/LiveTelemetryChart';
import { PipelineDiagram2D } from './components/PipelineDiagram2D';
import { PipelineViewer3D } from './components/PipelineViewer3D';
import { ProjectDetailsView } from './components/ProjectDetailsView';
import { TelemetryControls } from './components/TelemetryControls';
import { WokwiSimulationView } from './components/WokwiSimulationView';
import {
  AlertHistoryEntry,
  DEFAULT_PIPE_CONFIG,
  INITIAL_ALERT_HISTORY,
  PipeConfig,
  PipelineStateCode,
  SCENARIO_PRESETS,
  SensorReadings,
  classifyPipeline,
  createHistoryEntry,
  flowToPct,
} from './lib/pipelineClassifier';
import { SirenAlarmType, useSirenAlarm } from './lib/useSirenAlarm';

type WorkspaceTab =
  | 'hub'
  | 'diagnosis2d'
  | 'monitor3d'
  | 'wokwi'
  | 'alerts'
  | 'details'
  | 'code';

const HISTORY_STORAGE_KEY = 'pipetrace_alert_history_v1';
const THEME_STORAGE_KEY = 'pipetrace_theme_v1';
const AUTO_LOG_STORAGE_KEY = 'pipetrace_auto_log_v1';
const PIPE_CONFIG_STORAGE_KEY = 'pipetrace_pipe_config_v1';

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString(undefined, {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // Fallback to original light glass theme
    }
    return 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  const [entered, setEntered] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('hub');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  const [baseReadings, setBaseReadings] = useState<SensorReadings>(SCENARIO_PRESETS[0].readings);
  const [liveReadings, setLiveReadings] = useState<SensorReadings>(SCENARIO_PRESETS[0].readings);
  const [liveStream, setLiveStream] = useState(true);
  const [activePresetId, setActivePresetId] = useState<string | null>(SCENARIO_PRESETS[0].id);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [sirenAudioEnabled, setSirenAudioEnabled] = useState(true);
  const [sirenTestActive, setSirenTestActive] = useState(false);
  const [autoLogEnabled, setAutoLogEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTO_LOG_STORAGE_KEY);
      if (saved === 'false') return false;
    } catch {
      // Fallback to enabled
    }
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_LOG_STORAGE_KEY, String(autoLogEnabled));
    } catch {
      // Ignore storage quota errors
    }
  }, [autoLogEnabled]);

  const [pipeConfig, setPipeConfig] = useState<PipeConfig>(() => {
    try {
      const saved = localStorage.getItem(PIPE_CONFIG_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed.pipeLengthM === 'number') {
          return { ...DEFAULT_PIPE_CONFIG, ...parsed };
        }
      }
    } catch {
      // Fallback to default lab calibration
    }
    return DEFAULT_PIPE_CONFIG;
  });

  useEffect(() => {
    try {
      localStorage.setItem(PIPE_CONFIG_STORAGE_KEY, JSON.stringify(pipeConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [pipeConfig]);

  const [trendSamples, setTrendSamples] = useState<TelemetrySample[]>(() => {
    const init = SCENARIO_PRESETS[0].readings;
    const initState = classifyPipeline(init).state;
    return Array.from({ length: 12 }, () => ({
      timeLabel: nowTimeLabel(),
      readings: { ...init },
      state: initState,
    }));
  });

  const [history, setHistory] = useState<AlertHistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Fallback to seeded log
    }
    return INITIAL_ALERT_HISTORY;
  });

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  // Realistic 500 ms hydraulic telemetry & trend sampling loop
  useEffect(() => {
    if (!liveStream) {
      setLiveReadings(baseReadings);
      return;
    }

    let step = 0;
    const timer = window.setInterval(() => {
      step += 1;
      const wave = Math.sin(step * 0.7);
      const ripple = (amp: number, val: number) =>
        val > 0.05
          ? Math.max(0, Number((val + (Math.random() - 0.5) * amp + wave * amp * 0.25).toFixed(2)))
          : 0;

      const next: SensorReadings = {
        p1: Math.min(5, ripple(0.04, baseReadings.p1)),
        p2: Math.min(5, ripple(0.04, baseReadings.p2)),
        p3: Math.min(5, ripple(0.04, baseReadings.p3)),
        fin: Math.min(20, ripple(0.24, baseReadings.fin)),
        fout: Math.min(20, ripple(0.24, baseReadings.fout)),
      };

      const cls = classifyPipeline(next, pipeConfig);
      setLiveReadings(next);
      setTrendSamples((prev) => [
        ...prev.slice(-29),
        { timeLabel: nowTimeLabel(), readings: next, state: cls.state },
      ]);
    }, 500);

    return () => window.clearInterval(timer);
  }, [liveStream, baseReadings, pipeConfig]);

  const classification = useMemo(
    () => classifyPipeline(liveReadings, pipeConfig),
    [liveReadings, pipeConfig],
  );
  const isMonitoringTab = activeTab === 'diagnosis2d' || activeTab === 'monitor3d';
  const alarmType: SirenAlarmType = sirenTestActive
    ? 'leak'
    : classification.state === 1 || classification.state === 2
      ? 'leak'
      : classification.state === 3
        ? 'blockage'
        : classification.state === 4
          ? 'fault'
          : 'off';
  const sirenSoundMode = activeTab === 'monitor3d' ? '3d' : '2d';

  useEffect(() => {
    if (!isMonitoringTab && sirenTestActive) {
      setSirenTestActive(false);
    }
  }, [isMonitoringTab, sirenTestActive]);

  const { audioBlocked, unlockAudio } = useSirenAlarm(
    isMonitoringTab && alarmType !== 'off',
    sirenAudioEnabled,
    alarmType,
    sirenSoundMode,
  );

  const lastLoggedStateRef = useRef<PipelineStateCode>(classifyPipeline(SCENARIO_PRESETS[0].readings).state);
  const lastAutoLogTimeRef = useRef<Record<number, number>>({});
  const latestReadingsRef = useRef<SensorReadings>(liveReadings);
  latestReadingsRef.current = liveReadings;
  const latestPipeConfigRef = useRef<PipeConfig>(pipeConfig);
  latestPipeConfigRef.current = pipeConfig;

  const appendHistorySnapshot = (
    targetReadings: SensorReadings,
    source: AlertHistoryEntry['source'] = 'Live Monitor',
  ) => {
    const entry = createHistoryEntry(targetReadings, source, undefined, latestPipeConfigRef.current);
    setHistory((prev) => [entry, ...prev].slice(0, 120));
  };

  // Automatically record new leaks, blockages, or sensor faults when telemetry transitions into an alert state
  useEffect(() => {
    const currentState = classification.state;
    if (currentState === 0) {
      lastLoggedStateRef.current = 0;
      return;
    }
    if (!autoLogEnabled) {
      lastLoggedStateRef.current = currentState;
      return;
    }
    if (lastLoggedStateRef.current === currentState) {
      return;
    }

    const timer = window.setTimeout(() => {
      const settledReadings = latestReadingsRef.current;
      const settledCls = classifyPipeline(settledReadings, latestPipeConfigRef.current);
      if (settledCls.state === 0 || settledCls.state !== currentState) return;

      const now = Date.now();
      const prevSameStateAt = lastAutoLogTimeRef.current[settledCls.state] ?? 0;
      if (now - prevSameStateAt < 3000) {
        lastLoggedStateRef.current = settledCls.state;
        return;
      }

      lastLoggedStateRef.current = settledCls.state;
      lastAutoLogTimeRef.current[settledCls.state] = now;
      appendHistorySnapshot(settledReadings, 'Auto Alert');
    }, 400);

    return () => window.clearTimeout(timer);
  }, [classification.state, autoLogEnabled]);

  const handleSelectPreset = (presetId: string) => {
    unlockAudio();
    const preset = SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setBaseReadings({ ...preset.readings });
    setLiveReadings({ ...preset.readings });
    setActivePresetId(preset.id);
    const cls = classifyPipeline(preset.readings, latestPipeConfigRef.current);
    lastLoggedStateRef.current = cls.state;
    lastAutoLogTimeRef.current[cls.state] = Date.now();
    setTrendSamples((prev) => [
      ...prev.slice(-29),
      { timeLabel: nowTimeLabel(), readings: { ...preset.readings }, state: cls.state },
    ]);
    appendHistorySnapshot(preset.readings, 'Live Monitor');
  };

  const handleUpdateReading = (key: keyof SensorReadings, value: number) => {
    unlockAudio();
    setActivePresetId(null);
    setBaseReadings((prev) => {
      const updated = { ...prev, [key]: value };
      const cls = classifyPipeline(updated, latestPipeConfigRef.current);
      setLiveReadings(updated);
      setTrendSamples((samples) => [
        ...samples.slice(-29),
        { timeLabel: nowTimeLabel(), readings: updated, state: cls.state },
      ]);
      return updated;
    });
  };

  const handleLoadEntryToMonitor = (entry: AlertHistoryEntry) => {
    const cls = classifyPipeline(entry.readings, latestPipeConfigRef.current);
    lastLoggedStateRef.current = cls.state;
    lastAutoLogTimeRef.current[cls.state] = Date.now();
    setBaseReadings({ ...entry.readings });
    setLiveReadings({ ...entry.readings });
    setActivePresetId(null);
    setActiveTab('diagnosis2d');
    setMobileNavOpen(false);
  };

  if (!entered) {
    return (
      <LandingCover
        theme={theme}
        onChangeTheme={setTheme}
        onGetStarted={() => {
          setEntered(true);
          setActiveTab('hub');
        }}
      />
    );
  }

  const moduleTabs: {
    id: Exclude<WorkspaceTab, 'hub'>;
    index: string;
    label: string;
    summary: string;
    metric: string;
    count?: number;
    icon: typeof Activity;
  }[] = [
    {
      id: 'diagnosis2d',
      index: '01',
      label: '2D System Diagnosis',
      summary:
        'Contains the live 2D pipe schematic, 500 ms telemetry simulation, fault presets, sensor sliders, LCD status, buzzer alarm, and trend graphs.',
      metric: `ΔQ ${classification.flowLoss.toFixed(2)} L/min (${classification.flowLossPct.toFixed(1)}%)`,
      icon: Activity,
    },
    {
      id: 'monitor3d',
      index: '02',
      label: '3D Live Monitoring',
      summary:
        'Contains the 360° rotatable 3D pipeline twin with live sensor readings on the pipe, cutaway/wireframe views, leak spray, and trend graphs.',
      metric: '360° Orbit · 7 Views',
      icon: Box,
    },
    {
      id: 'wokwi',
      index: '03',
      label: 'Wokwi Simulation',
      summary:
        'Contains the live embedded Wokwi ESP32 hardware project (#481877651150089217) with circuit wiring, code editor, and view switchers.',
      metric: 'Project #481877651150089217',
      icon: Cpu,
    },
    {
      id: 'alerts',
      index: '04',
      label: 'Alerts & History',
      summary:
        'Contains the searchable log of leakages, partial blockages, sensor faults, and normal conditions with CSV export and 2D/3D replay.',
      metric: `${history.length} Recorded Checks`,
      count: history.length,
      icon: Bell,
    },
    {
      id: 'details',
      index: '05',
      label: 'Project Details',
      summary:
        'Contains the project introduction, problem statement, 4-step working principle, hydraulic decision rules, and core objectives.',
      metric: 'Synopsis · 6 Objectives',
      icon: FileText,
    },
    {
      id: 'code',
      index: '06',
      label: 'Firmware Code',
      summary:
        'Contains the full ESP32 Arduino sketch (sketch.ino), an interactive Line-by-Line Code Explainer Bot, and the 12-bit GPIO hardware pinout table.',
      metric: 'sketch.ino · 12-bit ADC',
      icon: Code2,
    },
  ];

  const activeNavTitle =
    activeTab === 'hub'
      ? 'Project Tabs'
      : moduleTabs.find((n) => n.id === activeTab)?.label ?? 'Project Tabs';

  return (
    <div className="h-[100dvh] overflow-hidden flex glass-backdrop text-[#0F172A] dark:text-[#F1F5F9] relative">
      <div className="pointer-events-none absolute inset-0 glass-grid-overlay" aria-hidden="true" />

      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0F172A]/35 dark:bg-black/65 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* SIDEWAYS NAVIGATION SIDEBAR */}
      <aside
        className={`fixed lg:static top-0 left-0 z-50 h-[100dvh] w-60 shrink-0 glass-sidebar border-r flex flex-col justify-between transition-transform duration-200 overflow-y-auto ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="h-14 px-4 border-b border-white/75 dark:border-white/10 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveTab('hub')}
              className="text-base font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap cursor-pointer"
            >
              PipeTrace AI
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1.5 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-white cursor-pointer"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Project Tabs */}
          <nav className="p-2.5 space-y-1" aria-label="Workspace Navigation">
            <button
              type="button"
              onClick={() => {
                setActiveTab('hub');
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'hub'
                  ? 'bg-[#0F172A]/90 dark:bg-sky-500/20 dark:border dark:border-sky-400/35 text-white shadow-sm'
                  : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-white/60 dark:hover:bg-white/10 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>All Project Tabs</span>
            </button>

            <div className="my-1.5 border-t border-white/70 dark:border-white/10" />

            {moduleTabs.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0F172A]/90 dark:bg-sky-500/20 dark:border dark:border-sky-400/35 text-white shadow-sm'
                      : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-white/60 dark:hover:bg-white/10 hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        isActive ? 'text-[#CBD5E1]' : 'text-[#475569] dark:text-[#94A3B8]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Live Summary */}
        <div className="p-3.5 border-t border-white/75 dark:border-white/10 bg-white/40 dark:bg-white/5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
            Live LCD Status
          </div>
          <div
            className={`text-xs font-mono font-semibold mt-0.5 truncate ${
              classification.severity === 'normal'
                ? 'text-[#047857] dark:text-emerald-400'
                : classification.severity === 'critical'
                  ? 'text-[#B91C1C] dark:text-red-400'
                  : 'text-[#B45309] dark:text-amber-400'
            }`}
          >
            {classification.statusTitle}
          </div>
          <div className="text-[11px] font-mono text-[#334155] dark:text-[#CBD5E1] mt-0.5 tabular-nums truncate">
            {classification.flowSummary}
          </div>
        </div>
      </aside>

      {/* MAIN WORKSPACE COLUMN */}
      <div className="relative z-10 flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {/* Top Workspace Header with Prominent Back / Theme Switcher / Exit Button */}
        <header className="h-14 shrink-0 glass-header border-b px-4 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 -ml-1 text-[#0F172A] dark:text-[#F1F5F9] hover:bg-white/60 dark:hover:bg-white/10 rounded-lg cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTab === 'hub') {
                  setEntered(false);
                } else {
                  setActiveTab('hub');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] glass-btn rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              {activeTab === 'hub' ? 'Back' : 'Back to Tabs'}
            </button>

            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-[#475569] dark:text-[#94A3B8] font-medium hidden sm:inline">
                PipeTrace AI
              </span>
              <span className="text-[#94A3B8] dark:text-[#64748B] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                {activeNavTitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Light (Original) vs Dark (Black Glass) Theme Switcher */}
            <div
              className="flex items-center gap-0.5 p-0.5 glass-subcard rounded-lg"
              role="group"
              aria-label="Website Theme"
            >
              <button
                type="button"
                onClick={() => setTheme('light')}
                title="Switch to original light glassy theme"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  theme === 'light'
                    ? 'bg-[#0F172A]/90 text-white shadow-xs'
                    : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-white/60 dark:hover:bg-white/10'
                }`}
              >
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Light</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                title="Switch to black glassy dark theme"
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  theme === 'dark'
                    ? 'bg-sky-500/25 text-white border border-sky-400/40 shadow-xs'
                    : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-white/60 dark:hover:bg-white/10'
                }`}
              >
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Dark</span>
              </button>
            </div>

            {activeTab !== 'hub' && (
              <button
                type="button"
                onClick={() => setEntered(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#334155] dark:text-[#E2E8F0] glass-btn rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Exit
              </button>
            )}
            {activeTab === 'diagnosis2d' ? (
              <button
                type="button"
                onClick={() => setActiveTab('monitor3d')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white glass-btn-primary rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open 3D Live Monitor
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('diagnosis2d')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white glass-btn-primary rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open 2D Diagnosis
              </button>
            )}
          </div>
        </header>

        {/* ACTIVE TAB WORKSPACE (Scrollable on all screen sizes, including short laptops) */}
        <main
          ref={mainRef}
          className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain ${
            activeTab === 'hub' ? 'p-3 sm:p-5' : 'p-5 sm:p-7'
          }`}
        >
          {activeTab === 'hub' ? (
            <div className="min-h-full flex flex-col gap-3">
              {/* Top Live Telemetry Summary Banner */}
              <div className="shrink-0 glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                    Interactive Project Tabs
                  </p>
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                    Select a Module to Open Its Details
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums min-w-0">
                  <div className="glass-subcard rounded-lg px-2.5 py-1 max-w-full truncate">
                    <span className="text-[#475569] dark:text-[#94A3B8] mr-1.5">STATUS:</span>
                    <span
                      className={`font-semibold ${
                        classification.severity === 'normal'
                          ? 'text-[#047857] dark:text-emerald-400'
                          : classification.severity === 'critical'
                            ? 'text-[#B91C1C] dark:text-red-400'
                            : 'text-[#B45309] dark:text-amber-400'
                      }`}
                    >
                      {classification.label}
                    </span>
                  </div>
                  <div className="glass-subcard rounded-lg px-2.5 py-1 text-[#0F172A] dark:text-[#E2E8F0] whitespace-nowrap">
                    P1 {liveReadings.p1.toFixed(2)} · P2 {liveReadings.p2.toFixed(2)} · P3{' '}
                    {liveReadings.p3.toFixed(2)} bar
                  </div>
                  <div className="glass-subcard rounded-lg px-2.5 py-1 text-[#0F172A] dark:text-[#E2E8F0] whitespace-nowrap">
                    In {liveReadings.fin.toFixed(1)} ({Math.round(flowToPct(liveReadings.fin))}%) · Out {liveReadings.fout.toFixed(1)} ({Math.round(flowToPct(liveReadings.fout))}%) L/m
                  </div>
                </div>
              </div>

              {/* 6-Tab Selection Grid */}
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 auto-rows-fr gap-3 pb-2">
                {moduleTabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <div
                      key={tab.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setActiveTab(tab.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveTab(tab.id);
                        }
                      }}
                      className="w-full h-full min-h-[170px] min-w-0 glass-panel hover:bg-white/80 dark:hover:bg-white/10 hover:border-sky-400/70 dark:hover:border-sky-400/45 rounded-2xl p-4 grid grid-rows-[auto_1fr_auto] gap-2.5 text-left transition-all cursor-pointer group"
                    >
                      <div className="w-full flex items-center justify-between gap-2 pb-2 border-b border-slate-300/60 dark:border-white/10">
                        <span className="text-xs font-mono font-semibold text-[#0284C7] dark:text-sky-400">
                          {tab.index}.
                        </span>
                        <Icon
                          className="w-4 h-4 text-[#475569] dark:text-[#94A3B8] group-hover:text-[#0284C7] dark:group-hover:text-sky-400 transition-colors shrink-0"
                          aria-hidden="true"
                        />
                      </div>

                      <div className="w-full min-w-0 self-center">
                        <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          {tab.label}
                        </h2>
                        <p className="text-xs text-[#334155] dark:text-[#CBD5E1] mt-1.5 leading-relaxed break-words">
                          {tab.summary}
                        </p>
                      </div>

                      <div className="w-full pt-2 border-t border-slate-300/60 dark:border-white/10 flex items-center justify-between gap-2 min-w-0">
                        <span className="text-[11px] font-mono text-[#475569] dark:text-[#94A3B8] tabular-nums truncate min-w-0">
                          {tab.metric}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0284C7] dark:text-sky-400 whitespace-nowrap shrink-0 group-hover:translate-x-0.5 transition-transform">
                          Open Tab
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="max-w-6xl mx-auto space-y-6 pb-8">
              {activeTab === 'diagnosis2d' && (
                <>
                  <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                        Hydraulic Fault Isolation
                      </p>
                      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">
                        2D System Diagnosis &amp; Live Simulation
                      </h1>
                      <p className="text-sm text-[#334155] dark:text-[#CBD5E1] mt-1">
                        Click any pipe section or sensor node below, adjust live pressure and flow inputs, and observe the ESP32 16×2 LCD and emergency siren response.
                      </p>
                    </div>
                    <div className="font-mono text-xs glass-subcard rounded-xl px-3.5 py-2 text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                      <div>Active Classification: {classification.label}</div>
                      <div className="text-[#475569] dark:text-[#94A3B8] mt-0.5">
                        ΔQ {classification.flowLoss.toFixed(2)} L/min ({classification.flowLossPct.toFixed(1)}%) · Total Drop{' '}
                        {classification.totalDrop.toFixed(2)} bar
                      </div>
                    </div>
                  </div>

                  <TelemetryControls
                    readings={liveReadings}
                    classification={classification}
                    activePresetId={activePresetId}
                    selectedNode={selectedNode}
                    liveStream={liveStream}
                    onToggleLiveStream={() => setLiveStream((prev) => !prev)}
                    onSelectPreset={handleSelectPreset}
                    onUpdateReading={handleUpdateReading}
                    onLogSnapshot={() => appendHistorySnapshot(liveReadings)}
                    pipeConfig={pipeConfig}
                    onUpdatePipeConfig={setPipeConfig}
                    onResetPipeConfig={() => setPipeConfig(DEFAULT_PIPE_CONFIG)}
                  />

                  <PipelineDiagram2D
                    readings={liveReadings}
                    classification={classification}
                    selectedNode={selectedNode}
                    onSelectNode={(nodeId) =>
                      setSelectedNode((prev) => (prev === nodeId ? null : nodeId))
                    }
                    onInterfereSection={handleSelectPreset}
                    sirenAudioEnabled={sirenAudioEnabled}
                    onToggleSirenAudio={() => setSirenAudioEnabled((prev) => !prev)}
                    sirenTestActive={sirenTestActive}
                    onToggleSirenTest={() => setSirenTestActive((prev) => !prev)}
                    audioBlocked={audioBlocked}
                    onUnlockSirenAudio={unlockAudio}
                    theme={theme}
                    pipeConfig={pipeConfig}
                  />

                  <LiveTelemetryChart
                    samples={trendSamples}
                    classification={classification}
                    liveStream={liveStream}
                    theme={theme}
                  />
                </>
              )}

              {activeTab === 'monitor3d' && (
                <>
                  <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                        Interactive 360° Digital Twin
                      </p>
                      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] mt-0.5">
                        3D Diagnosis &amp; Live Monitoring System
                      </h1>
                      <p className="text-sm text-[#334155] dark:text-[#CBD5E1] mt-1">
                        Rotate and inspect the 3D pipe assembly from all directions with live sensor readings anchored onto the pipe, cutaway wall modes, and simulated fault injection.
                      </p>
                    </div>
                    <div className="font-mono text-xs glass-subcard rounded-xl px-3.5 py-2 text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                      <div>Active Classification: {classification.label}</div>
                      <div className="text-[#475569] dark:text-[#94A3B8] mt-0.5">
                        P1 {liveReadings.p1.toFixed(2)} · P2 {liveReadings.p2.toFixed(2)} · P3{' '}
                        {liveReadings.p3.toFixed(2)} bar
                      </div>
                    </div>
                  </div>

                  <TelemetryControls
                    readings={liveReadings}
                    classification={classification}
                    activePresetId={activePresetId}
                    selectedNode={selectedNode}
                    liveStream={liveStream}
                    onToggleLiveStream={() => setLiveStream((prev) => !prev)}
                    onSelectPreset={handleSelectPreset}
                    onUpdateReading={handleUpdateReading}
                    onLogSnapshot={() => appendHistorySnapshot(liveReadings)}
                    pipeConfig={pipeConfig}
                    onUpdatePipeConfig={setPipeConfig}
                    onResetPipeConfig={() => setPipeConfig(DEFAULT_PIPE_CONFIG)}
                  />

                  <PipelineViewer3D
                    readings={liveReadings}
                    classification={classification}
                    selectedNode={selectedNode}
                    onInterfereSection={handleSelectPreset}
                    sirenAudioEnabled={sirenAudioEnabled}
                    onToggleSirenAudio={() => setSirenAudioEnabled((prev) => !prev)}
                    sirenTestActive={sirenTestActive}
                    onToggleSirenTest={() => setSirenTestActive((prev) => !prev)}
                    audioBlocked={audioBlocked}
                    onUnlockSirenAudio={unlockAudio}
                    theme={theme}
                    pipeConfig={pipeConfig}
                  />

                  <LiveTelemetryChart
                    samples={trendSamples}
                    classification={classification}
                    liveStream={liveStream}
                    theme={theme}
                  />
                </>
              )}

              {activeTab === 'wokwi' && <WokwiSimulationView />}

              {activeTab === 'alerts' && (
                <AlertsHistoryView
                  history={history}
                  autoLogEnabled={autoLogEnabled}
                  onToggleAutoLog={() => setAutoLogEnabled((prev) => !prev)}
                  onLogCurrent={() => appendHistorySnapshot(liveReadings, 'Live Monitor')}
                  onLoadEntryToMonitor={handleLoadEntryToMonitor}
                  onClearHistory={() => setHistory([])}
                />
              )}

              {activeTab === 'details' && <ProjectDetailsView />}

              {activeTab === 'code' && <FirmwareCodeView />}
            </div>
          )}
        </main>

        {/* Quiet Compact Footer */}
        <footer className="h-8 shrink-0 glass-bar border-t px-4 sm:px-5 text-[11px] text-[#334155] dark:text-[#CBD5E1] flex items-center justify-between gap-3">
          <span>PipeTrace AI · Smart Water Leak Localization &amp; Blockage Monitoring</span>
          <span className="font-mono text-[#475569] dark:text-[#94A3B8]">
            {liveStream ? 'Live 500 ms Simulation Active' : 'Static Inspection Mode'}
          </span>
        </footer>
      </div>
    </div>
  );
}
