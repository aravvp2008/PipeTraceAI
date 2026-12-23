import React, { useState } from 'react';
import { ExternalLink, RotateCcw } from 'lucide-react';

type WokwiViewMode = 'default' | 'split' | 'diagram' | 'code';

const WOKWI_PROJECT_URL = 'https://wokwi.com/projects/481877651150089217';

export const WokwiSimulationView: React.FC = () => {
  const [viewMode, setViewMode] = useState<WokwiViewMode>('default');
  const [reloadKey, setReloadKey] = useState(0);

  const iframeSrc =
    viewMode === 'default' ? WOKWI_PROJECT_URL : `${WOKWI_PROJECT_URL}?view=${viewMode}`;

  const viewOptions: { id: WokwiViewMode; label: string }[] = [
    { id: 'default', label: 'Full Project' },
    { id: 'split', label: 'Split View' },
    { id: 'diagram', label: 'Circuit Only' },
    { id: 'code', label: 'Code Only' },
  ];

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
            Embedded Hardware Workspace
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            Wokwi ESP32 Project
          </h1>
          <p className="text-sm text-[#334155] dark:text-[#CBD5E1] mt-1">
            Live embedded Wokwi project (#481877651150089217) with the ESP32 board, 16×2 I2C LCD, piezo buzzer, and five analog sensor channels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 glass-subcard p-1 rounded-xl">
            {viewOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewMode(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === opt.id
                    ? 'bg-[#0F172A]/90 dark:bg-sky-500/25 dark:border dark:border-sky-400/40 text-white shadow-xs'
                    : 'text-[#0F172A] dark:text-[#CBD5E1] hover:bg-white/75 dark:hover:bg-white/10'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setReloadKey((prev) => prev + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold glass-btn text-[#0F172A] dark:text-[#F1F5F9] rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reload
          </button>

          <a
            href={WOKWI_PROJECT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold glass-btn-primary text-white rounded-lg transition-all whitespace-nowrap shrink-0"
          >
            Open in Wokwi
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Embedded Live Wokwi Project Frame */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3 glass-bar border-b flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] uppercase">
            Wokwi Embedded Workspace · #481877651150089217
          </span>
          <span className="text-xs font-mono text-[#475569] dark:text-[#94A3B8] truncate">
            {iframeSrc}
          </span>
        </div>

        <iframe
          key={`${viewMode}-${reloadKey}`}
          src={iframeSrc}
          title="PipeTrace AI Wokwi ESP32 Project 481877651150089217"
          allow="clipboard-read; clipboard-write; fullscreen"
          className="w-full h-[660px] sm:h-[740px] border-0 bg-[#0F172A] block"
        />
      </div>
    </div>
  );
};
