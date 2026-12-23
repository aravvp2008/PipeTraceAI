import { useCallback, useEffect, useRef, useState } from 'react';

export type SirenAlarmType = 'off' | 'leak' | 'blockage' | 'fault';
export type SirenSoundMode = '2d' | '3d';

interface SirenAudioGraph {
  ctx: AudioContext;
  masterGain: GainNode;
  leakGain: GainNode;
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  oscSub: OscillatorNode;
  lfo: OscillatorNode;
  warnFilter: BiquadFilterNode;
  warnEnvGain: GainNode;
  warnOsc1: OscillatorNode;
  warnOsc2: OscillatorNode;
  warnSubOsc: OscillatorNode;
  warnSubGain: GainNode;
  warnFmOsc: OscillatorNode;
  warnFmGain: GainNode;
}

export function useSirenAlarm(
  isAlarmActive: boolean,
  audioEnabled: boolean,
  alarmType: SirenAlarmType = 'leak',
  soundMode: SirenSoundMode = '3d',
) {
  const [audioBlocked, setAudioBlocked] = useState(false);
  const graphRef = useRef<SirenAudioGraph | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const ensureGraph = useCallback((): SirenAudioGraph | null => {
    if (graphRef.current) return graphRef.current;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 10;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.14;

    // Channel A: Continuous wailing emergency siren for active water leaks & siren test
    const leakGain = ctx.createGain();
    leakGain.gain.value = 0;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2650;
    filter.Q.value = 2.4;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 720;
    const osc1Gain = ctx.createGain();
    osc1Gain.gain.value = 0.56;

    const osc2 = ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 729;
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.34;

    const oscSub = ctx.createOscillator();
    oscSub.type = 'triangle';
    oscSub.frequency.value = 360;
    const oscSubGain = ctx.createGain();
    oscSubGain.gain.value = 0.28;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 1.35;

    const lfoGainMain = ctx.createGain();
    lfoGainMain.gain.value = 430;

    const lfoGainSub = ctx.createGain();
    lfoGainSub.gain.value = 215;

    lfo.connect(lfoGainMain);
    lfoGainMain.connect(osc1.frequency);
    lfoGainMain.connect(osc2.frequency);

    lfo.connect(lfoGainSub);
    lfoGainSub.connect(oscSub.frequency);

    osc1.connect(osc1Gain);
    osc2.connect(osc2Gain);
    oscSub.connect(oscSubGain);

    osc1Gain.connect(filter);
    osc2Gain.connect(filter);
    oscSubGain.connect(filter);

    filter.connect(leakGain);
    leakGain.connect(compressor);

    // Channel B: Dedicated warning & fault soundtrack engine
    const warnFilter = ctx.createBiquadFilter();
    warnFilter.type = 'lowpass';
    warnFilter.frequency.value = 1200;
    warnFilter.Q.value = 2.0;

    const warnEnvGain = ctx.createGain();
    warnEnvGain.gain.value = 0;

    const warnOsc1 = ctx.createOscillator();
    warnOsc1.type = 'sawtooth';
    warnOsc1.frequency.value = 240;
    const warnOsc1Gain = ctx.createGain();
    warnOsc1Gain.gain.value = 0.56;

    const warnOsc2 = ctx.createOscillator();
    warnOsc2.type = 'triangle';
    warnOsc2.frequency.value = 360;
    const warnOsc2Gain = ctx.createGain();
    warnOsc2Gain.gain.value = 0.44;

    const warnSubOsc = ctx.createOscillator();
    warnSubOsc.type = 'sawtooth';
    warnSubOsc.frequency.value = 64;
    const warnSubGain = ctx.createGain();
    warnSubGain.gain.value = 0;

    // Audio-rate FM modulator for harsh metallic screech & dread growl during faults
    const warnFmOsc = ctx.createOscillator();
    warnFmOsc.type = 'sawtooth';
    warnFmOsc.frequency.value = 36;
    const warnFmGain = ctx.createGain();
    warnFmGain.gain.value = 0;

    warnFmOsc.connect(warnFmGain);
    warnFmGain.connect(warnOsc1.frequency);
    warnFmGain.connect(warnOsc2.frequency);

    warnOsc1.connect(warnOsc1Gain);
    warnOsc2.connect(warnOsc2Gain);
    warnSubOsc.connect(warnSubGain);
    warnOsc1Gain.connect(warnEnvGain);
    warnOsc2Gain.connect(warnEnvGain);
    warnSubGain.connect(warnEnvGain);
    warnEnvGain.connect(warnFilter);
    warnFilter.connect(compressor);

    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    osc1.start();
    osc2.start();
    oscSub.start();
    lfo.start();
    warnOsc1.start();
    warnOsc2.start();
    warnSubOsc.start();
    warnFmOsc.start();

    graphRef.current = {
      ctx,
      masterGain,
      leakGain,
      osc1,
      osc2,
      oscSub,
      lfo,
      warnFilter,
      warnEnvGain,
      warnOsc1,
      warnOsc2,
      warnSubOsc,
      warnSubGain,
      warnFmOsc,
      warnFmGain,
    };
    return graphRef.current;
  }, []);

  const unlockAudio = useCallback(() => {
    const graph = ensureGraph();
    if (!graph) return;
    if (graph.ctx.state === 'suspended') {
      graph.ctx
        .resume()
        .then(() => {
          setAudioBlocked(graph.ctx.state !== 'running');
        })
        .catch(() => {
          setAudioBlocked(true);
        });
    } else {
      setAudioBlocked(false);
    }
  }, [ensureGraph]);

  useEffect(() => {
    if (pulseTimerRef.current !== null) {
      window.clearInterval(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }

    const effectiveType: SirenAlarmType =
      !isAlarmActive || alarmType === 'off' ? 'off' : alarmType;
    const shouldSound = audioEnabled && effectiveType !== 'off';

    if (!shouldSound) {
      if (graphRef.current) {
        const { ctx, masterGain, leakGain, warnEnvGain } = graphRef.current;
        const now = ctx.currentTime;
        masterGain.gain.setTargetAtTime(0, now, 0.05);
        leakGain.gain.setTargetAtTime(0, now, 0.04);
        warnEnvGain.gain.cancelScheduledValues(now);
        warnEnvGain.gain.setTargetAtTime(0, now, 0.03);
      }
      setAudioBlocked(false);
      return;
    }

    const graph = ensureGraph();
    if (!graph) return;

    if (graph.ctx.state === 'suspended') {
      graph.ctx
        .resume()
        .then(() => {
          setAudioBlocked(graph.ctx.state !== 'running');
        })
        .catch(() => {
          setAudioBlocked(true);
        });
      setAudioBlocked(true);
    } else {
      setAudioBlocked(false);
    }

    const now = graph.ctx.currentTime;
    graph.masterGain.gain.setTargetAtTime(0.42, now, 0.04);

    if (effectiveType === 'leak') {
      graph.warnEnvGain.gain.cancelScheduledValues(now);
      graph.warnEnvGain.gain.setTargetAtTime(0, now, 0.025);
      graph.leakGain.gain.setTargetAtTime(1, now, 0.04);
      return;
    }

    // Mute continuous leak channel and drive dedicated warning/fault soundtrack pulses
    graph.leakGain.gain.setTargetAtTime(0, now, 0.03);

    const triggerWarningBeat = () => {
      const g = graphRef.current;
      if (!g) return;
      const t = g.ctx.currentTime;
      g.warnEnvGain.gain.cancelScheduledValues(t);

      if (soundMode === '3d') {
        if (effectiveType === 'blockage') {
          // 3D Simulation: Deep dual-harmonic hydraulic restriction klaxon soundtrack
          g.warnFmGain.gain.setValueAtTime(0, t);
          g.warnSubGain.gain.setValueAtTime(0, t);
          g.warnFilter.frequency.setValueAtTime(920, t);
          g.warnFilter.Q.setValueAtTime(3.2, t);
          g.warnOsc1.type = 'sawtooth';
          g.warnOsc2.type = 'triangle';

          g.warnOsc1.frequency.cancelScheduledValues(t);
          g.warnOsc2.frequency.cancelScheduledValues(t);
          g.warnOsc1.frequency.setValueAtTime(245, t);
          g.warnOsc1.frequency.exponentialRampToValueAtTime(205, t + 0.44);
          g.warnOsc2.frequency.setValueAtTime(367.5, t);
          g.warnOsc2.frequency.exponentialRampToValueAtTime(307.5, t + 0.44);

          g.warnEnvGain.gain.setValueAtTime(0.0001, t);
          g.warnEnvGain.gain.linearRampToValueAtTime(0.78, t + 0.035);
          g.warnEnvGain.gain.setValueAtTime(0.78, t + 0.31);
          g.warnEnvGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
        } else {
          // 3D Simulation: Horrifying dissonant tritone screech + FM metallic shriek + sub-bass dread klaxon
          g.warnFilter.frequency.cancelScheduledValues(t);
          g.warnFilter.frequency.setValueAtTime(3200, t);
          g.warnFilter.frequency.exponentialRampToValueAtTime(1150, t + 0.72);
          g.warnFilter.Q.setValueAtTime(4.8, t);

          g.warnOsc1.type = 'sawtooth';
          g.warnOsc2.type = 'square';
          g.warnSubOsc.type = 'sawtooth';
          g.warnSubGain.gain.setValueAtTime(0.42, t);

          g.warnFmOsc.type = 'sawtooth';
          g.warnFmOsc.frequency.setValueAtTime(37, t);
          g.warnFmGain.gain.cancelScheduledValues(t);
          g.warnFmGain.gain.setValueAtTime(96, t);
          g.warnFmGain.gain.setValueAtTime(135, t + 0.36);

          g.warnOsc1.frequency.cancelScheduledValues(t);
          g.warnOsc2.frequency.cancelScheduledValues(t);
          g.warnSubOsc.frequency.cancelScheduledValues(t);

          // Blast 1: Piercing tritone shriek dragging downward
          g.warnOsc1.frequency.setValueAtTime(740, t);
          g.warnOsc1.frequency.exponentialRampToValueAtTime(495, t + 0.33);
          g.warnOsc2.frequency.setValueAtTime(523, t); // Tritone clash against 740 Hz
          g.warnOsc2.frequency.exponentialRampToValueAtTime(350, t + 0.33);
          g.warnSubOsc.frequency.setValueAtTime(68, t);
          g.warnSubOsc.frequency.exponentialRampToValueAtTime(51, t + 0.33);

          // Blast 2: Grinding minor-second dread groan dragging into the abyss
          g.warnOsc1.frequency.setValueAtTime(466, t + 0.37);
          g.warnOsc1.frequency.exponentialRampToValueAtTime(248, t + 0.78);
          g.warnOsc2.frequency.setValueAtTime(494, t + 0.37); // Razor minor-second beating
          g.warnOsc2.frequency.exponentialRampToValueAtTime(263, t + 0.78);
          g.warnSubOsc.frequency.setValueAtTime(62, t + 0.37);
          g.warnSubOsc.frequency.exponentialRampToValueAtTime(42, t + 0.78);

          g.warnEnvGain.gain.setValueAtTime(0.0001, t);
          g.warnEnvGain.gain.linearRampToValueAtTime(0.82, t + 0.018);
          g.warnEnvGain.gain.setValueAtTime(0.76, t + 0.24);
          g.warnEnvGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);

          g.warnEnvGain.gain.setValueAtTime(0.0001, t + 0.37);
          g.warnEnvGain.gain.linearRampToValueAtTime(0.86, t + 0.39);
          g.warnEnvGain.gain.setValueAtTime(0.78, t + 0.62);
          g.warnEnvGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
        }
      } else {
        // 2D Schematic: 700 ms ESP32 piezo warning pulse (dissonant dual-tone buzz on fault)
        g.warnSubGain.gain.setValueAtTime(0, t);
        g.warnFilter.frequency.setValueAtTime(2400, t);
        g.warnFilter.Q.setValueAtTime(effectiveType === 'fault' ? 3.2 : 1.0, t);
        g.warnOsc1.type = effectiveType === 'fault' ? 'sawtooth' : 'square';
        g.warnOsc2.type = effectiveType === 'fault' ? 'square' : 'triangle';

        g.warnOsc1.frequency.cancelScheduledValues(t);
        g.warnOsc2.frequency.cancelScheduledValues(t);

        if (effectiveType === 'fault') {
          g.warnFmOsc.frequency.setValueAtTime(34, t);
          g.warnFmGain.gain.setValueAtTime(65, t);
          g.warnOsc1.frequency.setValueAtTime(830, t);
          g.warnOsc2.frequency.setValueAtTime(880, t);
          g.warnOsc1.frequency.exponentialRampToValueAtTime(590, t + 0.28);
          g.warnOsc2.frequency.exponentialRampToValueAtTime(625, t + 0.28);

          g.warnEnvGain.gain.setValueAtTime(0.0001, t);
          g.warnEnvGain.gain.linearRampToValueAtTime(0.55, t + 0.012);
          g.warnEnvGain.gain.setValueAtTime(0.52, t + 0.21);
          g.warnEnvGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.29);
        } else {
          g.warnFmGain.gain.setValueAtTime(0, t);
          g.warnOsc1.frequency.setValueAtTime(920, t);
          g.warnOsc2.frequency.setValueAtTime(460, t);

          g.warnEnvGain.gain.setValueAtTime(0.0001, t);
          g.warnEnvGain.gain.linearRampToValueAtTime(0.45, t + 0.012);
          g.warnEnvGain.gain.setValueAtTime(0.45, t + 0.19);
          g.warnEnvGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        }
      }
    };

    const intervalMs =
      soundMode === '3d' ? (effectiveType === 'blockage' ? 850 : 920) : 700;

    triggerWarningBeat();
    pulseTimerRef.current = window.setInterval(triggerWarningBeat, intervalMs);

    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearInterval(pulseTimerRef.current);
        pulseTimerRef.current = null;
      }
    };
  }, [isAlarmActive, audioEnabled, alarmType, soundMode, ensureGraph]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearInterval(pulseTimerRef.current);
        pulseTimerRef.current = null;
      }
      const graph = graphRef.current;
      if (!graph) return;
      try {
        graph.osc1.stop();
        graph.osc2.stop();
        graph.oscSub.stop();
        graph.lfo.stop();
        graph.warnOsc1.stop();
        graph.warnOsc2.stop();
        graph.warnSubOsc.stop();
        graph.warnFmOsc.stop();
        graph.ctx.close().catch(() => {});
      } catch {
        // Ignore already-closed audio context on unmount
      }
      graphRef.current = null;
    };
  }, []);

  return { audioBlocked, unlockAudio };
}
