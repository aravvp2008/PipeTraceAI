import React from 'react';

export const ProjectDetailsView: React.FC = () => {
  const workflowSteps = [
    {
      index: '01',
      title: 'Water Circulation & Test Span',
      detail:
        'A circulating supply pump drives water continuously through a segmented test pipeline divided into Section 1 (P1 to P2) and Section 2 (P2 to P3).',
    },
    {
      index: '02',
      title: 'Multi-Point Sensor Acquisition',
      detail:
        'Three pressure transducers (P1, P2, P3) along the line and dual volumetric flow sensors (F_in, F_out) measure pressure head and flow every 500 ms.',
    },
    {
      index: '03',
      title: 'Physics Guard & Leak Localization',
      detail:
        'The classifier checks physical conservation first, then evaluates volumetric divergence (Fin − Fout > 1.5 L/min) and compares ΔP1 against ΔP2 to pinpoint the leaking span.',
    },
    {
      index: '04',
      title: 'Blockage Detection & Early Alerts',
      detail:
        'Low throughput paired with high total pressure drop triggers a partial blockage warning on the LCD and drives distinct fast/slow acoustic buzzer alarms.',
    },
  ];

  const algorithmStates = [
    {
      state: 'State 4',
      condition: 'Sensor / Physics Fault',
      rule: '(Fout − Fin) > 0.50 L/min  OR  (P2 − P1) > 0.20 bar  OR  (P3 − P2) > 0.20 bar',
      lcd: 'ERR: SENSOR/FLOW',
      buzzer: '700 ms slow beep',
    },
    {
      state: 'State 1',
      condition: 'Active Leak — Section 1',
      rule: '(Fin − Fout) > 1.50 L/min  AND  (P1 − P2) ≥ (P2 − P3)',
      lcd: 'LEAK: SECTION 1',
      buzzer: '200 ms fast beep',
    },
    {
      state: 'State 2',
      condition: 'Active Leak — Section 2',
      rule: '(Fin − Fout) > 1.50 L/min  AND  (P2 − P3) > (P1 − P2)',
      lcd: 'LEAK: SECTION 2',
      buzzer: '200 ms fast beep',
    },
    {
      state: 'State 3',
      condition: 'Partial Blockage',
      rule: '0.50 < Fin < 7.00 L/min  AND  (P1 − P3) > 1.00 bar',
      lcd: 'WARN: BLOCKAGE',
      buzzer: '700 ms slow beep',
    },
    {
      state: 'State 0',
      condition: 'Normal Operating State',
      rule: 'All hydraulic balance and pressure conservation bounds satisfied',
      lcd: 'STATUS: NORMAL',
      buzzer: 'Silent',
    },
  ];

  const objectives = [
    'Detect active water leakage using coordinated pressure and flow sensors.',
    'Estimate and localize the affected pipe section by comparing upstream and downstream pressure drops.',
    'Identify partial blockages through low-flow and high-differential-pressure signatures.',
    'Classify pipeline operating conditions into normal, leaking, blocked, or sensor-fault states.',
    'Provide timely LCD status readouts and acoustic buzzer warnings for preventive maintenance.',
    'Deliver an affordable, scalable monitoring architecture suited for schools, hostels, residential buildings, and community water networks.',
  ];

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-2xl p-5">
        <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#475569] dark:text-[#94A3B8] mb-1">
          System Architecture &amp; Synopsis
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
          About PipeTrace AI
        </h1>
        <p className="text-sm text-[#334155] dark:text-[#CBD5E1] mt-1">
          Smart Water Leak Localization, Risk Prediction, and Blockage Detection System.
        </p>
      </div>

      {/* Introduction & Problem Statement */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-2xl p-6">
          <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-2">
            Introduction
          </h2>
          <p className="text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
            Water leakage and pipeline blockages lead to treated water wastage, elevated repair expenses, structural damage, and supply disruption. PipeTrace AI is a low-cost smart pipeline monitoring system combining multi-point pressure sensing, inlet/outlet flow metering, and algorithmic fault classification to localize leaks and detect restrictions early.
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-6">
          <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-2">
            Problem Statement
          </h2>
          <p className="text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
            In conventional pipeline networks, faults are typically noticed only after visible flooding or severe pressure drop—without identifying which span is responsible. PipeTrace AI continuously measures flow balance and pressure gradients so operators can distinguish normal flow, Section 1 or Section 2 leakage, partial blockage, and sensor anomalies immediately.
          </p>
        </div>
      </div>

      {/* 4-Step Working Principle */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 glass-bar border-b">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            How the System Works — 4-Stage Pipeline Diagnostic Cycle
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-white/75 dark:divide-white/10">
          {workflowSteps.map((step) => (
            <div key={step.index} className="p-5">
              <div className="text-xs font-mono font-semibold text-[#0284C7] dark:text-sky-400 mb-1.5">
                {step.index}.
              </div>
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-1.5">
                {step.title}
              </h3>
              <p className="text-xs text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                {step.detail}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Hydraulic Decision Rules Table */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 glass-bar border-b flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            Hydraulic Classification Rules &amp; Alert Thresholds
          </h2>
          <span className="text-xs font-mono text-[#475569] dark:text-[#94A3B8]">
            Evaluated every 500 ms
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-white/40 dark:bg-white/5 border-b border-white/75 dark:border-white/10 font-mono text-[#475569] dark:text-[#94A3B8] uppercase">
                <th className="py-2.5 px-4 font-semibold">State</th>
                <th className="py-2.5 px-4 font-semibold">Condition</th>
                <th className="py-2.5 px-4 font-semibold">Decision Threshold</th>
                <th className="py-2.5 px-4 font-semibold">16×2 LCD Output</th>
                <th className="py-2.5 px-4 font-semibold">Buzzer Alarm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/60 dark:divide-white/10">
              {algorithmStates.map((row) => (
                <tr
                  key={row.state}
                  className="hover:bg-white/45 dark:hover:bg-white/5 transition-colors"
                >
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#0284C7] dark:text-sky-400 whitespace-nowrap">
                    {row.state}
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-[#0F172A] dark:text-[#F1F5F9] whitespace-nowrap">
                    {row.condition}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#334155] dark:text-[#CBD5E1]">
                    {row.rule}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9] whitespace-nowrap">
                    {row.lcd}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#475569] dark:text-[#94A3B8] whitespace-nowrap">
                    {row.buzzer}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Core Objectives */}
      <div className="glass-panel rounded-2xl p-6">
        <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-4">
          Core Objectives &amp; Expected Outcomes
        </h2>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-sm text-[#334155] dark:text-[#CBD5E1]">
          {objectives.map((obj, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="font-mono text-xs font-semibold text-[#0284C7] dark:text-sky-400 mt-0.5 tabular-nums">
                0{idx + 1}.
              </span>
              <span className="leading-relaxed">{obj}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
