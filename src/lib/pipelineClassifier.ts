export type PipelineStateCode = 0 | 1 | 2 | 3 | 4;

export interface SensorReadings {
  p1: number; // Upstream Pressure P1 (0 - 5.0 bar)
  p2: number; // Mid-Span Pressure P2 (0 - 5.0 bar)
  p3: number; // Downstream Pressure P3 (0 - 5.0 bar)
  fin: number; // Inlet Flow Fin (0 - 20.0 L/min)
  fout: number; // Outlet Flow Fout (0 - 20.0 L/min)
}

export const MAX_PRESSURE_BAR = 5.0;
export const MAX_FLOW_LPM = 20.0;

export function pressureToPct(bar: number): number {
  return Math.max(0, Math.min(100, (bar / MAX_PRESSURE_BAR) * 100));
}

export function flowToPct(lpm: number): number {
  return Math.max(0, Math.min(100, (lpm / MAX_FLOW_LPM) * 100));
}

export function calcFlowLossPct(fin: number, fout: number): number {
  if (Math.abs(fin) < 0.05) return 0;
  return ((fin - fout) / fin) * 100;
}

export interface PipelineClassification {
  state: PipelineStateCode;
  lcdLine1: string;
  lcdLine2: string;
  statusTitle: string;
  flowSummary: string;
  label: string;
  category: 'normal' | 'leak' | 'blockage' | 'fault';
  severity: 'normal' | 'warning' | 'critical';
  flowLoss: number;
  flowLossPct: number;
  drop1: number;
  drop2: number;
  totalDrop: number;
  buzzerIntervalMs: number | null;
  alertActive: boolean;
  diagnosis: string;
  recommendedAction: string;
}

export interface AlertHistoryEntry {
  id: string;
  timestamp: string;
  state: PipelineStateCode;
  category: 'normal' | 'leak' | 'blockage' | 'fault';
  label: string;
  section: string;
  readings: SensorReadings;
  flowLoss: number;
  drop1: number;
  drop2: number;
  diagnosis: string;
  source: 'Baseline Log' | 'Live Monitor' | 'Auto Alert';
}

export type PipeProfileId = 'standard' | 'home' | 'industrial' | 'custom';

export interface PipeConfig {
  profileId: PipeProfileId;
  pipeLengthM: number; // Total monitored pipe length across Section 1 + Section 2 (2.0 - 50.0 m)
  leakFlowThreshold: number; // Flow loss threshold ΔQ (0.3 - 5.0 L/min)
  blockageFlowMax: number; // Max inlet flow considered restricted (2.0 - 15.0 L/min)
  blockageDropBase: number; // Base pressure drop threshold at 6.8 m baseline (0.3 - 3.0 bar)
  autoScaleWithLength: boolean; // Adjust blockage ΔP threshold for natural pipe friction over length
}

export interface PipeProfilePreset {
  id: Exclude<PipeProfileId, 'custom'>;
  name: string;
  subtitle: string;
  config: PipeConfig;
}

export const DEFAULT_PIPE_CONFIG: PipeConfig = {
  profileId: 'standard',
  pipeLengthM: 6.8,
  leakFlowThreshold: 1.5,
  blockageFlowMax: 7.0,
  blockageDropBase: 1.0,
  autoScaleWithLength: true,
};

export const PIPE_PROFILES: PipeProfilePreset[] = [
  {
    id: 'standard',
    name: 'Standard Lab Rig (6.8 m)',
    subtitle: 'Original 2 × 3.4 m ESP32 testbed calibration',
    config: DEFAULT_PIPE_CONFIG,
  },
  {
    id: 'home',
    name: 'Small Home Pipe (4.0 m)',
    subtitle: 'High sensitivity for narrow residential lines',
    config: {
      profileId: 'home',
      pipeLengthM: 4.0,
      leakFlowThreshold: 0.6,
      blockageFlowMax: 4.5,
      blockageDropBase: 0.75,
      autoScaleWithLength: true,
    },
  },
  {
    id: 'industrial',
    name: 'Long Industrial Main (25.0 m)',
    subtitle: 'Accounts for longer-span friction drop & higher flow',
    config: {
      profileId: 'industrial',
      pipeLengthM: 25.0,
      leakFlowThreshold: 2.5,
      blockageFlowMax: 10.0,
      blockageDropBase: 1.2,
      autoScaleWithLength: true,
    },
  },
];

export interface EffectiveThresholds {
  leakFlowThreshold: number;
  blockageFlowMax: number;
  blockageDropThreshold: number;
  lengthFrictionAllowance: number;
  spanLengthM: number;
}

export function getEffectiveThresholds(config: PipeConfig = DEFAULT_PIPE_CONFIG): EffectiveThresholds {
  const lengthDelta = config.pipeLengthM - 6.8;
  const lengthFrictionAllowance = config.autoScaleWithLength
    ? Number((lengthDelta * 0.04).toFixed(2))
    : 0;
  const blockageDropThreshold = Number(
    Math.max(0.25, config.blockageDropBase + lengthFrictionAllowance).toFixed(2),
  );

  return {
    leakFlowThreshold: Number(config.leakFlowThreshold.toFixed(2)),
    blockageFlowMax: Number(config.blockageFlowMax.toFixed(1)),
    blockageDropThreshold,
    lengthFrictionAllowance,
    spanLengthM: Number((config.pipeLengthM / 2).toFixed(1)),
  };
}

/**
 * Hydraulic classification logic matching ESP32 firmware classifyPipeline(),
 * extended with configurable pipe length and alarm sensitivity thresholds.
 */
export function classifyPipeline(
  readings: SensorReadings,
  config: PipeConfig = DEFAULT_PIPE_CONFIG,
): PipelineClassification {
  const { p1, p2, p3, fin, fout } = readings;
  const flowLoss = fin - fout;
  const flowLossPct = calcFlowLossPct(fin, fout);
  const drop1 = p1 - p2;
  const drop2 = p2 - p3;
  const totalDrop = p1 - p3;
  const lcdLine2 = `In:${fin.toFixed(1)} Out:${fout.toFixed(1)}  `.slice(0, 16);
  const flowSummary = `In ${fin.toFixed(1)} (${Math.round(flowToPct(fin))}%) · Out ${fout.toFixed(1)} (${Math.round(flowToPct(fout))}%) L/m`;
  const thresholds = getEffectiveThresholds(config);

  // 1. Physics / Sensor Validity Check
  if (fout - fin > 0.5 || p2 - p1 > 0.2 || p3 - p2 > 0.2) {
    return {
      state: 4,
      lcdLine1: 'ERR: SENSOR/FLOW',
      lcdLine2,
      statusTitle: 'ERR: SENSOR/FLOW',
      flowSummary,
      label: 'Sensor or Physics Fault',
      category: 'fault',
      severity: 'warning',
      flowLoss,
      flowLossPct,
      drop1,
      drop2,
      totalDrop,
      buzzerIntervalMs: 700,
      alertActive: true,
      diagnosis:
        'Physical conservation violation detected: downstream pressure exceeds upstream head (>0.20 bar) or outlet flow exceeds inlet flow (>0.50 L/min).',
      recommendedAction:
        'Verify transducer zero-calibration, inspect signal wiring continuity, and bleed trapped air from sensor taps.',
    };
  }

  // 2. Active Leak Localization
  if (flowLoss > thresholds.leakFlowThreshold) {
    if (drop1 >= drop2) {
      return {
        state: 1,
        lcdLine1: 'LEAK: SECTION 1 ',
        lcdLine2,
        statusTitle: 'LEAK: SECTION 1',
        flowSummary,
        label: 'Active Leak — Section 1',
        category: 'leak',
        severity: 'critical',
        flowLoss,
        flowLossPct,
        drop1,
        drop2,
        totalDrop,
        buzzerIntervalMs: 200,
        alertActive: true,
        diagnosis: `Unaccounted volumetric loss of ${flowLoss.toFixed(2)} L/min (${flowLossPct.toFixed(1)}% of inlet; threshold > ${thresholds.leakFlowThreshold.toFixed(2)} L/min) with primary head drop across Section 1 (ΔP1 = ${drop1.toFixed(2)} bar ≥ ΔP2 = ${drop2.toFixed(2)} bar).`,
        recommendedAction:
          'Close upstream isolation valve ahead of P1, depressurize Section 1 span, and inspect flanged couplings.',
      };
    }

    return {
      state: 2,
      lcdLine1: 'LEAK: SECTION 2 ',
      lcdLine2,
      statusTitle: 'LEAK: SECTION 2',
      flowSummary,
      label: 'Active Leak — Section 2',
      category: 'leak',
      severity: 'critical',
      flowLoss,
      flowLossPct,
      drop1,
      drop2,
      totalDrop,
      buzzerIntervalMs: 200,
      alertActive: true,
      diagnosis: `Unaccounted volumetric loss of ${flowLoss.toFixed(2)} L/min (${flowLossPct.toFixed(1)}% of inlet; threshold > ${thresholds.leakFlowThreshold.toFixed(2)} L/min) with steeper hydraulic drop across Section 2 (ΔP2 = ${drop2.toFixed(2)} bar > ΔP1 = ${drop1.toFixed(2)} bar).`,
      recommendedAction:
        'Close mid-line isolation valve at P2, drain Section 2 span, and inspect downstream pipe wall integrity.',
    };
  }

  // 3. Partial Blockage Detection
  if (
    fin > 0.5 &&
    fin < thresholds.blockageFlowMax &&
    totalDrop > thresholds.blockageDropThreshold
  ) {
    return {
      state: 3,
      lcdLine1: 'WARN: BLOCKAGE  ',
      lcdLine2,
      statusTitle: 'WARN: BLOCKAGE',
      flowSummary,
      label: 'Partial Line Blockage',
      category: 'blockage',
      severity: 'warning',
      flowLoss,
      flowLossPct,
      drop1,
      drop2,
      totalDrop,
      buzzerIntervalMs: 700,
      alertActive: true,
      diagnosis: `Restricted volumetric flow (${fin.toFixed(2)} L/min · ${Math.round(flowToPct(fin))}% capacity < ${thresholds.blockageFlowMax.toFixed(1)} L/min) paired with elevated total pressure loss (${totalDrop.toFixed(2)} > ${thresholds.blockageDropThreshold.toFixed(2)} bar for ${config.pipeLengthM.toFixed(1)} m pipe) without mass divergence.`,
      recommendedAction:
        'Initiate backflush cleaning cycle, inspect inline strainer, and clear sediment buildup in Section 1–2.',
    };
  }

  // 4. Normal Operating State
  return {
    state: 0,
    lcdLine1: 'STATUS: NORMAL  ',
    lcdLine2,
    statusTitle: 'STATUS: NORMAL',
    flowSummary,
    label: 'Normal Operating Flow',
    category: 'normal',
    severity: 'normal',
    flowLoss,
    flowLossPct,
    drop1,
    drop2,
    totalDrop,
    buzzerIntervalMs: null,
    alertActive: false,
    diagnosis: `Inlet and outlet mass flow balanced within ${thresholds.leakFlowThreshold.toFixed(2)} L/min tolerance (${flowLossPct.toFixed(1)}% variance); hydraulic pressure gradient across ${config.pipeLengthM.toFixed(1)} m pipe declines normally across P1, P2, and P3.`,
    recommendedAction: 'Continuous automated monitoring active. No maintenance intervention required.',
  };
}

export interface ScenarioPreset {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  readings: SensorReadings;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'normal',
    name: 'Normal Operation',
    shortLabel: 'Normal Flow',
    description: 'Balanced 14.5 L/min flow with smooth friction pressure drop across both spans.',
    readings: { p1: 3.8, p2: 3.55, p3: 3.3, fin: 14.5, fout: 14.3 },
  },
  {
    id: 'leak1',
    name: 'Leak: Section 1',
    shortLabel: 'Leak Sec 1',
    description: 'Flow loss > 1.5 L/min with sharp pressure drop between P1 and P2.',
    readings: { p1: 3.9, p2: 2.35, p3: 2.1, fin: 15.2, fout: 10.4 },
  },
  {
    id: 'leak2',
    name: 'Leak: Section 2',
    shortLabel: 'Leak Sec 2',
    description: 'Flow loss > 1.5 L/min with primary pressure collapse between P2 and P3.',
    readings: { p1: 3.85, p2: 3.5, p3: 1.75, fin: 14.8, fout: 9.6 },
  },
  {
    id: 'blockage',
    name: 'Partial Blockage',
    shortLabel: 'Blockage',
    description: 'Restricted flow (< 7.0 L/min) with high upstream-to-downstream differential (> 1.0 bar).',
    readings: { p1: 4.35, p2: 3.6, p3: 2.75, fin: 4.2, fout: 4.05 },
  },
  {
    id: 'fault',
    name: 'Sensor / Physics Fault',
    shortLabel: 'Sensor Fault',
    description: 'Matches Wokwi test frame: Fin = 0.00 L/min while Fout = 7.49 L/min.',
    readings: { p1: 0.0, p2: 0.0, p3: 0.0, fin: 0.0, fout: 7.49 },
  },
];

export function createHistoryEntry(
  readings: SensorReadings,
  source: 'Baseline Log' | 'Live Monitor' | 'Auto Alert' = 'Live Monitor',
  customTimestamp?: string,
  config: PipeConfig = DEFAULT_PIPE_CONFIG,
): AlertHistoryEntry {
  const cls = classifyPipeline(readings, config);
  const section =
    cls.state === 1
      ? 'Section 1 (P1 → P2)'
      : cls.state === 2
        ? 'Section 2 (P2 → P3)'
        : cls.state === 3
          ? 'Main Bore (P1 → P3)'
          : cls.state === 4
            ? 'Sensor Array'
            : 'All Spans Nominal';

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: customTimestamp ?? new Date().toISOString(),
    state: cls.state,
    category: cls.category,
    label: cls.label,
    section,
    readings: { ...readings },
    flowLoss: cls.flowLoss,
    drop1: cls.drop1,
    drop2: cls.drop2,
    diagnosis: cls.diagnosis,
    source,
  };
}

export const INITIAL_ALERT_HISTORY: AlertHistoryEntry[] = [
  createHistoryEntry(
    { p1: 3.8, p2: 3.55, p3: 3.3, fin: 14.5, fout: 14.3 },
    'Baseline Log',
    '2026-12-13T09:42:10.000Z',
  ),
  createHistoryEntry(
    { p1: 3.9, p2: 2.35, p3: 2.1, fin: 15.2, fout: 10.4 },
    'Baseline Log',
    '2026-12-13T09:18:45.000Z',
  ),
  createHistoryEntry(
    { p1: 4.35, p2: 3.6, p3: 2.75, fin: 4.2, fout: 4.05 },
    'Baseline Log',
    '2026-12-13T08:51:22.000Z',
  ),
  createHistoryEntry(
    { p1: 3.85, p2: 3.5, p3: 1.75, fin: 14.8, fout: 9.6 },
    'Baseline Log',
    '2026-12-13T08:14:05.000Z',
  ),
  createHistoryEntry(
    { p1: 3.75, p2: 3.52, p3: 3.28, fin: 13.8, fout: 13.65 },
    'Baseline Log',
    '2026-12-13T07:45:00.000Z',
  ),
  createHistoryEntry(
    { p1: 0.0, p2: 0.0, p3: 0.0, fin: 0.0, fout: 7.49 },
    'Baseline Log',
    '2026-12-13T07:10:18.000Z',
  ),
];

export interface PinMapping {
  component: string;
  symbol: string;
  pin: string;
  signal: string;
  range: string;
  placement: string;
}

export const HARDWARE_PINOUT: PinMapping[] = [
  {
    component: 'Pressure Transducer P1',
    symbol: 'P1_PIN',
    pin: 'GPIO 34',
    signal: 'Analog ADC1_CH6',
    range: '0.00 – 5.00 bar',
    placement: 'Upstream Inlet Header (Top-Left)',
  },
  {
    component: 'Pressure Transducer P2',
    symbol: 'P2_PIN',
    pin: 'GPIO 35',
    signal: 'Analog ADC1_CH7',
    range: '0.00 – 5.00 bar',
    placement: 'Mid-Span Manifold (Mid-Left)',
  },
  {
    component: 'Pressure Transducer P3',
    symbol: 'P3_PIN',
    pin: 'GPIO 32',
    signal: 'Analog ADC1_CH4',
    range: '0.00 – 5.00 bar',
    placement: 'Downstream Header (Bottom-Left)',
  },
  {
    component: 'Inlet Flow Sensor Fin',
    symbol: 'F_IN_PIN',
    pin: 'GPIO 33',
    signal: 'Analog ADC1_CH5',
    range: '0.00 – 20.00 L/min',
    placement: 'Pump Discharge / Inlet (Top-Right)',
  },
  {
    component: 'Outlet Flow Sensor Fout',
    symbol: 'F_OUT_PIN',
    pin: 'GPIO 26',
    signal: 'Analog ADC2_CH9',
    range: '0.00 – 20.00 L/min',
    placement: 'Terminal Outlet (Mid-Right)',
  },
  {
    component: 'Piezo Alert Buzzer',
    symbol: 'BUZZER_PIN',
    pin: 'GPIO 25',
    signal: 'Digital Output',
    range: '200 ms / 700 ms cadence',
    placement: 'Control Enclosure Front',
  },
  {
    component: '16x2 Character LCD',
    symbol: 'lcd(0x27, 16, 2)',
    pin: 'I2C (SDA 21 / SCL 22)',
    signal: 'I2C Bus @ 0x27',
    range: '500 ms Refresh',
    placement: 'Top Telemetry Bezel',
  },
];

export const ESP32_FIRMWARE_SOURCE = `#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

// Sensor Pins (Left side = Pressures, Right side = Flows)
#define P1_PIN 34       // Top-Left: P1
#define P2_PIN 35       // Mid-Left: P2
#define P3_PIN 32       // Bottom-Left: P3
#define F_IN_PIN 33     // Top-Right: Fin
#define F_OUT_PIN 26    // Mid-Right: Fout

// Alarm Output
#define BUZZER_PIN 25

float P1 = 0, P2 = 0, P3 = 0;
float F_in = 0, F_out = 0;

// 0=Normal, 1=Leak Sec 1, 2=Leak Sec 2, 3=Blockage, 4=Sensor/Physics Fault
int state = 0;

unsigned long lastUpdate = 0;
unsigned long lastBeep = 0;
bool beepOn = false;

void setup() {
  Serial.begin(115200);
  pinMode(BUZZER_PIN, OUTPUT);

  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("PipeTrace AI");
  lcd.setCursor(0, 1);
  lcd.print("System Ready...");
  delay(1000);
  lcd.clear();
}

int classifyPipeline(float p1, float p2, float p3, float fin, float fout) {
  float flowLoss = fin - fout;
  float drop1 = p1 - p2;
  float drop2 = p2 - p3;

  // 1. Check Physics / Sensor Validity
  if ((fout - fin) > 0.5 || (p2 - p1) > 0.2 || (p3 - p2) > 0.2) {
    return 4; // Abnormal / Sensor Fault
  }

  // 2. Active Leak: Inlet flow is significantly higher than outlet flow
  if (flowLoss > 1.5) {
    if (drop1 >= drop2) return 1; // Leak in Section 1
    else return 2;                // Leak in Section 2
  }

  // 3. Partial Blockage: Low flow across pipe + high upstream pressure drop
  if (fin > 0.5 && fin < 7.0 && (p1 - p3) > 1.0) {
    return 3;
  }

  // 4. Normal Operating State
  return 0;
}

void handleAlerts() {
  unsigned long now = millis();

  if (state == 0) {
    digitalWrite(BUZZER_PIN, LOW);
    beepOn = false;
  } 
  else if (state == 1 || state == 2) {
    // Fast beep for leak (200ms)
    if (now - lastBeep >= 200) {
      lastBeep = now;
      beepOn = !beepOn;
      digitalWrite(BUZZER_PIN, beepOn);
    }
  } 
  else if (state == 3 || state == 4) {
    // Slow beep for blockage or sensor fault (700ms)
    if (now - lastBeep >= 700) {
      lastBeep = now;
      beepOn = !beepOn;
      digitalWrite(BUZZER_PIN, beepOn);
    }
  }
}

void loop() {
  handleAlerts();

  if (millis() - lastUpdate >= 500) {
    lastUpdate = millis();

    P1 = (analogRead(P1_PIN) / 4095.0) * 5.0;
    P2 = (analogRead(P2_PIN) / 4095.0) * 5.0;
    P3 = (analogRead(P3_PIN) / 4095.0) * 5.0;
    F_in = (analogRead(F_IN_PIN) / 4095.0) * 20.0;
    F_out = (analogRead(F_OUT_PIN) / 4095.0) * 20.0;

    state = classifyPipeline(P1, P2, P3, F_in, F_out);

    lcd.setCursor(0, 0);
    if (state == 0)      lcd.print("STATUS: NORMAL  ");
    else if (state == 1) lcd.print("LEAK: SECTION 1 ");
    else if (state == 2) lcd.print("LEAK: SECTION 2 ");
    else if (state == 3) lcd.print("WARN: BLOCKAGE  ");
    else if (state == 4) lcd.print("ERR: SENSOR/FLOW");

    lcd.setCursor(0, 1);
    lcd.printf("In:%.1f Out:%.1f  ", F_in, F_out);

    Serial.printf("P1:%.2f P2:%.2f P3:%.2f | Fin:%.2f Fout:%.2f | State:%d\\n", 
                  P1, P2, P3, F_in, F_out, state);
  }

  delay(20);
}`;
