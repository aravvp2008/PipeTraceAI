import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Droplets,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { AlertHistoryEntry, calcFlowLossPct, flowToPct } from '../lib/pipelineClassifier';

interface AlertsHistoryViewProps {
  history: AlertHistoryEntry[];
  autoLogEnabled: boolean;
  onToggleAutoLog: () => void;
  onLogCurrent: () => void;
  onLoadEntryToMonitor: (entry: AlertHistoryEntry) => void;
  onClearHistory: () => void;
}

type CategoryFilter = 'all' | 'leak' | 'blockage' | 'normal' | 'fault';

export const AlertsHistoryView: React.FC<AlertsHistoryViewProps> = ({
  history,
  autoLogEnabled,
  onToggleAutoLog,
  onLogCurrent,
  onLoadEntryToMonitor,
  onClearHistory,
}) => {
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const counts = useMemo(() => {
    return {
      all: history.length,
      leak: history.filter((e) => e.category === 'leak').length,
      blockage: history.filter((e) => e.category === 'blockage').length,
      normal: history.filter((e) => e.category === 'normal').length,
      fault: history.filter((e) => e.category === 'fault').length,
    };
  }, [history]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((entry) => {
      if (filter !== 'all' && entry.category !== filter) return false;
      if (!q) return true;
      return (
        entry.label.toLowerCase().includes(q) ||
        entry.section.toLowerCase().includes(q) ||
        entry.diagnosis.toLowerCase().includes(q)
      );
    });
  }, [history, filter, searchQuery]);

  const handleExportCsv = () => {
    const headers = [
      'Timestamp',
      'Condition',
      'Category',
      'Section',
      'P1 (bar)',
      'P2 (bar)',
      'P3 (bar)',
      'F_in (L/min)',
      'F_out (L/min)',
      'Flow Loss (L/min)',
      'Flow Loss (%)',
      'Drop1 (bar)',
      'Drop2 (bar)',
      'Source',
    ];
    const rows = filtered.map((e) => [
      e.timestamp,
      `"${e.label}"`,
      e.category,
      `"${e.section}"`,
      e.readings.p1.toFixed(2),
      e.readings.p2.toFixed(2),
      e.readings.p3.toFixed(2),
      e.readings.fin.toFixed(1),
      e.readings.fout.toFixed(1),
      e.flowLoss.toFixed(2),
      calcFlowLossPct(e.readings.fin, e.readings.fout).toFixed(1),
      e.drop1.toFixed(2),
      e.drop2.toFixed(2),
      e.source,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pipetrace-alert-history-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const formatTimestamp = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const filterTabs: { id: CategoryFilter; label: string; count: number }[] = [
    { id: 'all', label: 'All Events', count: counts.all },
    { id: 'leak', label: 'Leakages', count: counts.leak },
    { id: 'blockage', label: 'Blockages', count: counts.blockage },
    { id: 'normal', label: 'Normal', count: counts.normal },
    { id: 'fault', label: 'Sensor Fault', count: counts.fault },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
            Pipeline Event Ledger
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Alerts &amp; Hydraulic Condition History
          </h2>
          <p className="text-sm text-[#334155] dark:text-[#CBD5E1] mt-1">
            Review recorded leakage incidents, partial blockage warnings, and normal operating checks across all monitored pipeline spans.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleAutoLog}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              autoLogEnabled
                ? 'bg-[#047857] text-white border-[#047857] shadow-xs'
                : 'glass-btn text-[#334155] dark:text-[#CBD5E1]'
            }`}
            title="Automatically save new leaks, blockages, and sensor faults to history"
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            {autoLogEnabled ? 'Auto-Save Alerts: On' : 'Auto-Save Alerts: Off'}
          </button>
          <button
            type="button"
            onClick={onLogCurrent}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white glass-btn-primary rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Record Current State
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F172A] dark:text-[#F1F5F9] glass-btn rounded-lg transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onClearHistory}
            disabled={history.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] glass-btn hover:text-[#B91C1C] dark:hover:text-red-400 rounded-lg transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear Log
          </button>
        </div>
      </div>

      {/* 4-Column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-white/75 dark:divide-white/10 glass-panel overflow-hidden">
        <div className="p-4 min-w-0">
          <div className="text-xs font-mono text-[#475569] dark:text-[#94A3B8] uppercase">
            Total Logged Checks
          </div>
          <div className="text-2xl font-bold text-[#0F172A] dark:text-[#F8FAFC] mt-1 tabular-nums">
            {counts.all}
          </div>
        </div>
        <div className="p-4 min-w-0">
          <div className="text-xs font-mono text-[#B91C1C] dark:text-red-400 uppercase">
            Leakage Alerts
          </div>
          <div className="text-2xl font-bold text-[#B91C1C] dark:text-red-400 mt-1 tabular-nums">
            {counts.leak}
          </div>
        </div>
        <div className="p-4 min-w-0">
          <div className="text-xs font-mono text-[#B45309] dark:text-amber-400 uppercase">
            Blockage Warnings
          </div>
          <div className="text-2xl font-bold text-[#B45309] dark:text-amber-400 mt-1 tabular-nums">
            {counts.blockage}
          </div>
        </div>
        <div className="p-4 min-w-0">
          <div className="text-xs font-mono text-[#047857] dark:text-emerald-400 uppercase">
            Normal Conditions
          </div>
          <div className="text-2xl font-bold text-[#047857] dark:text-emerald-400 mt-1 tabular-nums">
            {counts.normal}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar + Full History Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-4 py-3 glass-bar border-b flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 glass-subcard p-1 rounded-xl">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#0F172A]/90 dark:bg-sky-500/25 dark:border dark:border-sky-400/40 text-white shadow-xs'
                    : 'text-[#0F172A] dark:text-[#CBD5E1] hover:bg-white/75 dark:hover:bg-white/10'
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              className="w-3.5 h-3.5 text-[#475569] dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by section or diagnosis..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white/75 dark:bg-white/5 border border-white/90 dark:border-white/15 rounded-lg text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] dark:focus:border-sky-400 shadow-inner"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center bg-white/30 dark:bg-white/[0.02]">
            <p className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              No Matching Pipeline Records
            </p>
            <p className="text-xs text-[#475569] dark:text-[#94A3B8] mt-1 mb-4">
              Adjust your filter criteria or record a snapshot from the active 2D &amp; 3D monitor.
            </p>
            <button
              type="button"
              onClick={onLogCurrent}
              className="px-4 py-2 text-xs font-semibold text-white glass-btn-primary rounded-lg transition-all cursor-pointer"
            >
              Log First Entry
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/40 dark:bg-white/5 border-b border-white/75 dark:border-white/10 text-[11px] font-mono text-[#475569] dark:text-[#94A3B8] uppercase">
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Condition</th>
                  <th className="py-3 px-4 font-semibold">Affected Span</th>
                  <th className="py-3 px-4 font-semibold text-right">P1 / P2 / P3 (bar)</th>
                  <th className="py-3 px-4 font-semibold text-right">F_in / F_out (L/m)</th>
                  <th className="py-3 px-4 font-semibold text-right">Loss (ΔQ)</th>
                  <th className="py-3 px-4 font-semibold">Diagnostic Summary</th>
                  <th className="py-3 px-4 font-semibold text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/60 dark:divide-white/10 text-xs">
                {filtered.map((entry) => {
                  const tone =
                    entry.category === 'normal'
                      ? 'text-[#047857] dark:text-emerald-400'
                      : entry.category === 'leak'
                        ? 'text-[#B91C1C] dark:text-red-400'
                        : 'text-[#B45309] dark:text-amber-400';

                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-white/45 dark:hover:bg-white/5 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-[#475569] dark:text-[#94A3B8] whitespace-nowrap tabular-nums">
                        <div>{formatTimestamp(entry.timestamp)}</div>
                        <div className="text-[10px] opacity-80 mt-0.5">{entry.source}</div>
                      </td>
                      <td className={`py-3 px-4 font-semibold whitespace-nowrap ${tone}`}>
                        <span className="inline-flex items-center gap-1.5">
                          {entry.category === 'normal' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : entry.category === 'leak' ? (
                            <Droplets className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          {entry.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[#0F172A] dark:text-[#F1F5F9] whitespace-nowrap">
                        {entry.section}
                      </td>
                      <td className="py-3 px-4 font-mono text-right text-[#0F172A] dark:text-[#E2E8F0] whitespace-nowrap tabular-nums">
                        {entry.readings.p1.toFixed(2)} / {entry.readings.p2.toFixed(2)} /{' '}
                        {entry.readings.p3.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 font-mono text-right text-[#0F172A] dark:text-[#E2E8F0] whitespace-nowrap tabular-nums">
                        <div>
                          {entry.readings.fin.toFixed(1)} / {entry.readings.fout.toFixed(1)}
                        </div>
                        <div className="text-[10px] text-[#475569] dark:text-[#94A3B8]">
                          {Math.round(flowToPct(entry.readings.fin))}% /{' '}
                          {Math.round(flowToPct(entry.readings.fout))}%
                        </div>
                      </td>
                      <td
                        className={`py-3 px-4 font-mono text-right font-semibold whitespace-nowrap tabular-nums ${
                          Math.abs(entry.flowLoss) > 1.5
                            ? 'text-[#B91C1C] dark:text-red-400'
                            : 'text-[#334155] dark:text-[#CBD5E1]'
                        }`}
                      >
                        <div>{entry.flowLoss.toFixed(2)}</div>
                        <div className="text-[10px] opacity-85">
                          {calcFlowLossPct(entry.readings.fin, entry.readings.fout).toFixed(1)}%
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#334155] dark:text-[#CBD5E1] min-w-[240px]">
                        {entry.diagnosis}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onLoadEntryToMonitor(entry)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] dark:text-sky-300 bg-sky-50/85 dark:bg-sky-500/15 hover:bg-sky-100/90 dark:hover:bg-sky-500/25 border border-sky-200/90 dark:border-sky-400/35 rounded-lg transition-colors cursor-pointer"
                        >
                          Replay in 2D/3D
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
