import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { ESP32_FIRMWARE_SOURCE, HARDWARE_PINOUT } from '../lib/pipelineClassifier';

interface LineExplanation {
  lineNumber: number;
  section: string;
  explanation: string;
}

interface BotChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  lineNumber?: number;
}

type WalkSpeed = 'fast' | 'normal' | 'slow';

const WALK_INTERVAL_MS: Record<WalkSpeed, number> = {
  fast: 1600,
  normal: 2800,
  slow: 4500,
};

export const FirmwareCodeView: React.FC = () => {
  const [copied, setCopied] = useState(false);

  const codeLines = useMemo(() => ESP32_FIRMWARE_SOURCE.split('\n'), []);
  const nonEmptyLineNumbers = useMemo(
    () =>
      codeLines
        .map((line, idx) => (line.trim().length > 0 ? idx + 1 : null))
        .filter((num): num is number => num !== null),
    [codeLines],
  );

  const [botOpen, setBotOpen] = useState(false);
  const [botTab, setBotTab] = useState<'walkthrough' | 'chat'>('walkthrough');
  const [selectedLine, setSelectedLine] = useState<number>(1);
  const [autoWalk, setAutoWalk] = useState(false);
  const [walkSpeed, setWalkSpeed] = useState<WalkSpeed>('normal');

  const [overview, setOverview] = useState<string>('');
  const [lineExplanations, setLineExplanations] = useState<Record<number, LineExplanation>>({});
  const [streamingExplain, setStreamingExplain] = useState(false);
  const [streamComplete, setStreamComplete] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<BotChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const codeRowRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const abortControllerRef = useRef<AbortController | null>(null);

  const explainedCount = Object.keys(lineExplanations).length;
  const hasLoadedExplanations = explainedCount > 0;

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleCopy = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(ESP32_FIRMWARE_SOURCE).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      });
    }
  };

  const startContinuousExplanationStream = async (resetExisting = false) => {
    if (streamingExplain) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (resetExisting) {
      setLineExplanations({});
      setOverview('');
      setStreamComplete(false);
      setSelectedLine(nonEmptyLineNumbers[0] ?? 1);
    }

    setStreamingExplain(true);
    setExplainError(null);
    setAutoWalk(false);

    let receivedAnyLine = !resetExisting && hasLoadedExplanations;

    try {
      const response = await fetch('/api/firmware/explain-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: ESP32_FIRMWARE_SOURCE }),
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('text/event-stream') || !response.body) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || 'Failed to stream line-by-line code explanations.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      const handleEventPayload = (rawPayload: string) => {
        if (!rawPayload) return;
        const parsed = JSON.parse(rawPayload) as {
          type?: string;
          overview?: string;
          lineNumber?: number;
          section?: string;
          explanation?: string;
          error?: string;
        };

        if (parsed.type === 'overview' && parsed.overview) {
          setOverview(parsed.overview);
        } else if (
          parsed.type === 'line' &&
          typeof parsed.lineNumber === 'number' &&
          typeof parsed.explanation === 'string'
        ) {
          receivedAnyLine = true;
          const lineNum = parsed.lineNumber;
          setLineExplanations((prev) => ({
            ...prev,
            [lineNum]: {
              lineNumber: lineNum,
              section: parsed.section || 'Firmware',
              explanation: parsed.explanation!,
            },
          }));
        } else if (parsed.type === 'error') {
          throw new Error(parsed.error || 'Stream interrupted while explaining firmware.');
        } else if (parsed.type === 'done') {
          setStreamComplete(true);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });

        let boundary = sseBuffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = sseBuffer.slice(0, boundary);
          sseBuffer = sseBuffer.slice(boundary + 2);
          for (const line of block.split('\n')) {
            if (line.startsWith('data:')) {
              handleEventPayload(line.slice(5).trim());
            }
          }
          boundary = sseBuffer.indexOf('\n\n');
        }
      }

      if (sseBuffer.trim()) {
        for (const line of sseBuffer.split('\n')) {
          if (line.startsWith('data:')) {
            handleEventPayload(line.slice(5).trim());
          }
        }
      }

      setStreamComplete(true);
      if (receivedAnyLine) {
        setSelectedLine((prev) => prev || nonEmptyLineNumbers[0] || 1);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setExplainError(
        err instanceof Error ? err.message : 'Unable to stream line-by-line explanations.',
      );
    } finally {
      setStreamingExplain(false);
    }
  };

  const handleToggleBot = () => {
    const nextOpen = !botOpen;
    setBotOpen(nextOpen);
    if (!nextOpen) {
      setAutoWalk(false);
      abortControllerRef.current?.abort();
      setStreamingExplain(false);
      return;
    }

    if (!hasLoadedExplanations && !streamingExplain) {
      void startContinuousExplanationStream(true);
    }
  };

  const handleSelectCodeLine = (lineNumber: number) => {
    setSelectedLine(lineNumber);
    setAutoWalk(false);
    if (!botOpen) {
      setBotOpen(true);
      if (!hasLoadedExplanations && !streamingExplain) {
        void startContinuousExplanationStream(false);
      }
    }
  };

  const stepLine = (direction: -1 | 1) => {
    const currentIdx = nonEmptyLineNumbers.indexOf(selectedLine);
    if (currentIdx === -1) {
      const fallback =
        direction === 1
          ? nonEmptyLineNumbers.find((n) => n > selectedLine) ?? nonEmptyLineNumbers[0]
          : [...nonEmptyLineNumbers].reverse().find((n) => n < selectedLine) ??
            nonEmptyLineNumbers[nonEmptyLineNumbers.length - 1];
      if (fallback) setSelectedLine(fallback);
      return;
    }

    const nextIdx =
      (currentIdx + direction + nonEmptyLineNumbers.length) % nonEmptyLineNumbers.length;
    setSelectedLine(nonEmptyLineNumbers[nextIdx]);
  };

  // Continuous line-by-line auto-walkthrough across the entire file (only when user clicks Auto Walk)
  useEffect(() => {
    if (!botOpen || !autoWalk || streamingExplain || !hasLoadedExplanations) return;

    const timer = window.setInterval(() => {
      setSelectedLine((prev) => {
        const idx = nonEmptyLineNumbers.indexOf(prev);
        if (idx === -1) return nonEmptyLineNumbers[0] ?? 1;
        if (idx >= nonEmptyLineNumbers.length - 1) {
          setAutoWalk(false);
          return prev;
        }
        return nonEmptyLineNumbers[idx + 1];
      });
    }, WALK_INTERVAL_MS[walkSpeed]);

    return () => window.clearInterval(timer);
  }, [botOpen, autoWalk, streamingExplain, hasLoadedExplanations, nonEmptyLineNumbers, walkSpeed]);

  // Keep active code line scrolled neatly into view when stepping manually or auto-walking
  useEffect(() => {
    if (!botOpen || streamingExplain) return;
    const rowEl = codeRowRefs.current[selectedLine];
    if (rowEl) {
      rowEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedLine, botOpen, streamingExplain]);

  const askBotQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loadingChat) return;

    const userMsg: BotChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      lineNumber: selectedLine,
    };

    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setChatError(null);
    setLoadingChat(true);

    try {
      const response = await fetch('/api/firmware/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: ESP32_FIRMWARE_SOURCE,
          question: trimmed,
          selectedLine,
          selectedCode: codeLines[selectedLine - 1] ?? '',
          history: chatMessages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = (await response.json()) as { answer?: string; error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Bot could not answer right now.');
      }

      const botMsg: BotChatMessage = {
        id: `b-${Date.now()}`,
        role: 'bot',
        text: data.answer || 'No response received.',
      };
      setChatMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to ask the firmware bot.');
    } finally {
      setLoadingChat(false);
    }
  };

  const activeLineText = codeLines[selectedLine - 1] ?? '';
  const activeExplanation = lineExplanations[selectedLine];
  const currentWalkIndex = Math.max(0, nonEmptyLineNumbers.indexOf(selectedLine));
  const progressPct = Math.round(
    (Math.min(explainedCount, nonEmptyLineNumbers.length) / Math.max(1, nonEmptyLineNumbers.length)) *
      100,
  );

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
            Embedded Microcontroller Source
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
            ESP32 Firmware &amp; Hardware Pinout
          </h1>
          <p className="text-sm text-[#334155] dark:text-[#CBD5E1] mt-1">
            Production Arduino/ESP32 sketch driving the 500 ms ADC sampling loop, hydraulic classifier, 16×2 I2C LCD display, and acoustic buzzer alarm.
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleBot}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
            botOpen
              ? 'bg-[#0F172A]/90 dark:bg-sky-500/20 text-white border-[#0F172A] dark:border-sky-400/50 hover:bg-[#1E293B] dark:hover:bg-sky-500/30'
              : 'glass-btn-primary text-white'
          }`}
        >
          <Bot className="w-4 h-4" aria-hidden="true" />
          {botOpen ? 'Hide Line-by-Line Bot' : 'Code Explainer Bot (Continuous Line-by-Line)'}
        </button>
      </div>

      {/* Code Viewer + Continuous Line-by-Line Bot Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Sticky Numbered Clickable Source Code Viewer */}
        <div
          className={`glass-panel rounded-2xl overflow-hidden ${
            botOpen ? 'xl:col-span-6 xl:sticky xl:top-4' : 'xl:col-span-12'
          }`}
        >
          <div className="px-4 sm:px-5 py-3.5 glass-bar border-b flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-xs font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                sketch.ino — ESP32 PipeTrace AI Firmware
              </span>
              <span className="text-[11px] font-mono text-[#475569] dark:text-[#94A3B8] whitespace-nowrap">
                {codeLines.length} lines
              </span>
            </div>

            <div className="flex items-center gap-2">
              {!botOpen && (
                <button
                  type="button"
                  onClick={handleToggleBot}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold glass-btn-primary text-white rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                  Explain Whole Code
                </button>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold glass-btn rounded-lg text-[#0F172A] dark:text-[#F1F5F9] transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400" aria-hidden="true" />
                    Copied Source
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Firmware
                  </>
                )}
              </button>
            </div>
          </div>

          <div
            className={`bg-[#0F172A]/95 overflow-x-auto py-3 font-mono text-xs leading-6 ${
              botOpen ? 'max-h-[76vh] overflow-y-auto' : ''
            }`}
          >
            {codeLines.map((lineText, idx) => {
              const lineNum = idx + 1;
              const isSelected = botOpen && selectedLine === lineNum;
              const isBlank = lineText.trim().length === 0;
              return (
                <button
                  key={lineNum}
                  ref={(el) => {
                    codeRowRefs.current[lineNum] = el;
                  }}
                  type="button"
                  onClick={() => handleSelectCodeLine(lineNum)}
                  className={`w-full flex items-start text-left px-3 sm:px-4 py-0.5 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0C4A6E]/85 text-white'
                      : 'text-[#E2E8F0] hover:bg-[#1E293B]'
                  }`}
                >
                  <span
                    className={`w-9 shrink-0 select-none text-right pr-3 tabular-nums ${
                      isSelected ? 'text-[#38BDF8] font-semibold' : 'text-[#64748B]'
                    }`}
                  >
                    {lineNum}
                  </span>
                  <span className="whitespace-pre font-mono flex-1">
                    {isBlank ? ' ' : lineText}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Continuous Line-by-Line Code Explainer Bot Panel */}
        {botOpen && (
          <div className="xl:col-span-6 glass-panel rounded-2xl overflow-hidden flex flex-col">
            {/* Bot Header */}
            <div className="px-4 py-3 glass-bar border-b flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg glass-btn-primary text-white flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    Continuous Firmware Code Explainer Bot
                  </h2>
                  <p className="text-[11px] font-mono text-[#475569] dark:text-[#94A3B8] truncate tabular-nums">
                    {streamingExplain
                      ? `Streaming explanations: ${explainedCount} / ${nonEmptyLineNumbers.length} instructions (${progressPct}%)`
                      : streamComplete
                        ? `All ${explainedCount} instructions explained continuously`
                        : `Line ${selectedLine} of ${codeLines.length}`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setBotOpen(false);
                  setAutoWalk(false);
                  abortControllerRef.current?.abort();
                  setStreamingExplain(false);
                }}
                className="p-1.5 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10 rounded-lg cursor-pointer shrink-0"
                aria-label="Close code explainer bot"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sub-mode Switcher & Continuous Controls */}
            <div className="px-4 py-2.5 bg-white/40 dark:bg-white/5 border-b border-white/75 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBotTab('walkthrough')}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    botTab === 'walkthrough'
                      ? 'bg-[#0F172A]/90 dark:bg-sky-500/25 dark:border dark:border-sky-400/40 text-white shadow-xs'
                      : 'glass-btn text-[#334155] dark:text-[#CBD5E1]'
                  }`}
                >
                  Continuous Line-by-Line
                </button>
                <button
                  type="button"
                  onClick={() => setBotTab('chat')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    botTab === 'chat'
                      ? 'bg-[#0F172A]/90 dark:bg-sky-500/25 dark:border dark:border-sky-400/40 text-white shadow-xs'
                      : 'glass-btn text-[#334155] dark:text-[#CBD5E1]'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  Ask Bot
                </button>
              </div>

              <button
                type="button"
                onClick={() => void startContinuousExplanationStream(true)}
                disabled={streamingExplain}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Restart Stream
              </button>
            </div>

            {botTab === 'walkthrough' ? (
              <div className="p-4 space-y-4">
                {/* Progress bar during streaming */}
                {(streamingExplain || hasLoadedExplanations) && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#475569] dark:text-[#94A3B8] tabular-nums">
                      <span>
                        {streamingExplain
                          ? 'Generating continuous line-by-line guide...'
                          : 'Continuous Full-Sketch Coverage'}
                      </span>
                      <span>
                        {explainedCount} / {nonEmptyLineNumbers.length} lines ({progressPct}%)
                      </span>
                    </div>
                    <div className="h-1.5 bg-white/70 dark:bg-white/10 rounded-full overflow-hidden border border-white/80 dark:border-white/15">
                      <div
                        className="h-full bg-[#0284C7] transition-all duration-300"
                        style={{ width: `${Math.min(100, progressPct)}%` }}
                      />
                    </div>
                  </div>
                )}

                {explainError && (
                  <div className="p-3.5 rounded-xl bg-red-50/85 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 text-xs text-[#991B1B] dark:text-red-300 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <div className="font-semibold">Unable to generate explanation</div>
                        <p className="mt-1 leading-relaxed">{explainError}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void startContinuousExplanationStream(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold glass-btn-primary text-white rounded-lg cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Retry Continuous Explanation
                    </button>
                  </div>
                )}

                {overview && (
                  <div className="p-3 glass-subcard rounded-xl text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Whole-Sketch Summary: </span>
                    {overview}
                  </div>
                )}

                {/* Active Line Spotlight & Auto-Walk Controls */}
                <div className="border border-sky-400/70 dark:border-sky-400/40 bg-sky-50/75 dark:bg-sky-500/12 rounded-xl p-3.5 space-y-2.5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-[#0284C7] dark:text-[#38BDF8] tabular-nums">
                      LINE {selectedLine} ({currentWalkIndex + 1}/{nonEmptyLineNumbers.length})
                      {activeExplanation?.section ? ` · ${activeExplanation.section}` : ''}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Continuous walk speed"
                        value={walkSpeed}
                        onChange={(e) => setWalkSpeed(e.target.value as WalkSpeed)}
                        className="px-2 py-1 text-[11px] font-mono bg-white/85 dark:bg-[#0F172A] border border-white dark:border-white/15 rounded-lg text-[#0F172A] dark:text-[#F1F5F9]"
                      >
                        <option value="fast">Fast (1.6s)</option>
                        <option value="normal">Normal (2.8s)</option>
                        <option value="slow">Slow (4.5s)</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setAutoWalk(false);
                          stepLine(-1);
                        }}
                        className="p-1 glass-btn rounded-lg text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer"
                        title="Previous line"
                        aria-label="Previous line"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        disabled={streamingExplain || !hasLoadedExplanations}
                        onClick={() => {
                          if (
                            !autoWalk &&
                            currentWalkIndex >= nonEmptyLineNumbers.length - 1
                          ) {
                            setSelectedLine(nonEmptyLineNumbers[0] ?? 1);
                          }
                          setAutoWalk((prev) => !prev);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer disabled:opacity-50 ${
                          autoWalk
                            ? 'bg-[#0F172A]/90 dark:bg-sky-500/25 text-white border-[#0F172A] dark:border-sky-400/50'
                            : 'glass-btn text-[#0F172A] dark:text-[#F1F5F9]'
                        }`}
                      >
                        {autoWalk ? (
                          <>
                            <Pause className="w-3 h-3" aria-hidden="true" />
                            Pause Walk
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" aria-hidden="true" />
                            Auto Walk
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setAutoWalk(false);
                          stepLine(1);
                        }}
                        className="p-1 glass-btn rounded-lg text-[#0F172A] dark:text-[#F1F5F9] cursor-pointer"
                        title="Next line"
                        aria-label="Next line"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <pre className="p-2.5 bg-[#0F172A]/95 text-[#E2E8F0] rounded-lg text-[11px] font-mono overflow-x-auto border border-white/10">
                    <code>{activeLineText.trim() || '(blank spacing line)'}</code>
                  </pre>

                  <p className="text-xs text-[#0F172A] dark:text-[#F1F5F9] leading-relaxed">
                    {activeLineText.trim().length === 0
                      ? 'Blank spacing line separating logical blocks for readability.'
                      : activeExplanation?.explanation ||
                        (streamingExplain
                          ? 'Waiting for this line in the live stream...'
                          : 'Click Restart Stream to generate this line explanation.')}
                  </p>
                </div>

                {/* Full Continuous Line-by-Line Walkthrough Narrative */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8]">
                      Continuous Full-Code Walkthrough (Lines 1 – {codeLines.length})
                    </span>
                    {streamingExplain && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#0284C7] dark:text-[#38BDF8]">
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        Streaming...
                      </span>
                    )}
                  </div>

                  <div className="glass-subcard rounded-xl divide-y divide-white/75 dark:divide-white/10 overflow-hidden">
                    {nonEmptyLineNumbers.map((lineNum) => {
                      const exp = lineExplanations[lineNum];
                      const raw = codeLines[lineNum - 1] ?? '';
                      const isActive = selectedLine === lineNum;
                      return (
                        <button
                          key={lineNum}
                          type="button"
                          onClick={() => {
                            setAutoWalk(false);
                            setSelectedLine(lineNum);
                          }}
                          className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-sky-50/80 dark:bg-sky-500/15'
                              : 'hover:bg-white/55 dark:hover:bg-white/5'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span
                              className={`text-[11px] font-mono font-bold tabular-nums ${
                                isActive
                                  ? 'text-[#0284C7] dark:text-[#38BDF8]'
                                  : 'text-[#0F172A] dark:text-[#F8FAFC]'
                              }`}
                            >
                              Line {lineNum}
                            </span>
                            {exp?.section && (
                              <span className="text-[10px] font-mono text-[#475569] dark:text-[#94A3B8] uppercase">
                                {exp.section}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[#0284C7] dark:text-[#38BDF8] break-all mb-1.5">
                            {raw.trim()}
                          </div>
                          <p className="text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                            {exp ? (
                              exp.explanation
                            ) : streamingExplain ? (
                              <span className="text-[#64748B] dark:text-[#94A3B8] italic">
                                Waiting in stream queue...
                              </span>
                            ) : (
                              <span className="text-[#64748B] dark:text-[#94A3B8]">
                                Not yet generated — click Restart Stream.
                              </span>
                            )}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              /* Ask Bot Interactive Q&A */
              <div className="p-4 flex flex-col gap-3">
                <div className="p-2.5 glass-subcard rounded-xl text-[11px] font-mono text-[#334155] dark:text-[#CBD5E1] truncate">
                  Focused on Line {selectedLine}:{' '}
                  <span className="text-[#0F172A] dark:text-[#F8FAFC] font-semibold">
                    {activeLineText.trim() || '(blank line)'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    `Explain line ${selectedLine} in simple words`,
                    'Why divide analogRead by 4095.0?',
                    'How does classifyPipeline tell Section 1 vs Section 2 leak?',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void askBotQuestion(prompt)}
                      disabled={loadingChat}
                      className="text-[11px] px-2.5 py-1 glass-btn rounded-lg text-[#0F172A] dark:text-[#F1F5F9] transition-all cursor-pointer text-left disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>

                <div className="glass-subcard rounded-xl p-3 h-[340px] overflow-y-auto space-y-2.5">
                  {chatMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[#475569] dark:text-[#94A3B8] px-4">
                      <Bot className="w-6 h-6 text-[#0284C7] dark:text-[#38BDF8] mb-2" aria-hidden="true" />
                      <p className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        Ask anything about sketch.ino
                      </p>
                      <p className="mt-1">
                        Click any line on the left or pick a prompt above to get a clear explanation.
                      </p>
                    </div>
                  ) : (
                    chatMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`p-2.5 rounded-xl text-xs leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-[#0F172A]/90 dark:bg-sky-500/25 dark:border dark:border-sky-400/35 text-white ml-6 shadow-xs'
                            : 'bg-white/80 dark:bg-white/10 border border-white dark:border-white/15 text-[#0F172A] dark:text-[#F1F5F9] mr-4 shadow-xs'
                        }`}
                      >
                        <div className="text-[10px] font-mono uppercase opacity-75 mb-1">
                          {msg.role === 'user'
                            ? `You${msg.lineNumber ? ` · Line ${msg.lineNumber}` : ''}`
                            : 'Firmware Bot'}
                        </div>
                        <div className="whitespace-pre-wrap">{msg.text}</div>
                      </div>
                    ))
                  )}
                  {loadingChat && (
                    <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8] p-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7] dark:text-[#38BDF8]" />
                      Thinking...
                    </div>
                  )}
                </div>

                {chatError && (
                  <div className="p-2.5 rounded-xl bg-red-50/85 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 text-xs text-[#991B1B] dark:text-red-300">
                    {chatError}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void askBotQuestion(chatInput);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={`Ask about line ${selectedLine} or the firmware...`}
                    className="flex-1 px-3 py-2 text-xs bg-white/80 dark:bg-white/5 border border-white dark:border-white/15 rounded-lg text-[#0F172A] dark:text-[#F1F5F9] dark:placeholder:text-[#64748B] focus:outline-none focus:border-[#0284C7] shadow-inner"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim() || loadingChat}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold glass-btn-primary text-white rounded-lg disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    Ask
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Complete Hardware Pinout Mapping Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 glass-bar border-b flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            GPIO Channel &amp; Peripheral Allocation
          </h2>
          <span className="text-xs font-mono text-[#475569] dark:text-[#94A3B8]">12-bit ADC (0–4095)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/40 dark:bg-white/5 border-b border-white/75 dark:border-white/10 text-xs font-mono text-[#475569] dark:text-[#94A3B8] uppercase">
                <th className="py-2.5 px-4 font-semibold">Component</th>
                <th className="py-2.5 px-4 font-semibold">Symbol</th>
                <th className="py-2.5 px-4 font-semibold">ESP32 Pin</th>
                <th className="py-2.5 px-4 font-semibold">Interface</th>
                <th className="py-2.5 px-4 font-semibold">Scaled Range</th>
                <th className="py-2.5 px-4 font-semibold">Placement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/60 dark:divide-white/10 text-xs">
              {HARDWARE_PINOUT.map((row) => (
                <tr key={row.symbol} className="hover:bg-white/45 dark:hover:bg-white/5 transition-colors">
                  <td className="py-2.5 px-4 font-medium text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">
                    {row.component}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#0284C7] dark:text-[#38BDF8] whitespace-nowrap">
                    {row.symbol}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">
                    {row.pin}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#475569] dark:text-[#94A3B8] whitespace-nowrap">
                    {row.signal}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#334155] dark:text-[#CBD5E1] whitespace-nowrap tabular-nums">
                    {row.range}
                  </td>
                  <td className="py-2.5 px-4 text-[#334155] dark:text-[#CBD5E1]">{row.placement}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
