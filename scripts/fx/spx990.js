(function (global) {
  'use strict';

  const presets = Object.freeze([
    { num: '01', name: 'HALL REVERB', sub: 'FDN Hall', detail: 'RT 2.4s • PRE 28ms', type: 'reverb', rt: 2.4, pre: 0.028, damping: 0.35 },
    { num: '02', name: 'ROOM REVERB', sub: 'FDN Room', detail: 'RT 0.7s • PRE 4ms', type: 'reverb', rt: 0.7, pre: 0.004, damping: 0.55 },
    { num: '03', name: 'VOCAL PLATE', sub: 'FDN Plate', detail: 'RT 1.6s • PRE 8ms', type: 'reverb', rt: 1.6, pre: 0.008, damping: 0.25 },
    { num: '04', name: 'GATE REVERB', sub: 'FDN Gate', detail: 'RT 0.8s • GATE', type: 'gate', rt: 0.8, pre: 0.006, damping: 0.4 },
    { num: '05', name: 'STEREO DELAY', sub: 'Digital Delay', detail: 'DLY 360ms • FB 35%', type: 'delay', delayMs: 360, feedback: 0.35 },
    { num: '06', name: 'CHORUS', sub: 'Modulation', detail: 'MOD 0.8Hz • DEPTH 3.5ms', type: 'chorus', rate: 0.8, depthMs: 3.5 },
    { num: '07', name: 'FLANGER', sub: 'Modulation', detail: 'MOD 0.25Hz • DEPTH 3ms', type: 'flanger', rate: 0.25, depthMs: 3 }
  ]);

  const workletSource = `const PRESETS = ${JSON.stringify(presets)};
class SPX990Processor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.presetIndex = 0;
    this.wetMix = 0.45;
    this.enabled = true;
    this.fade = 1;
    this.phase = [0, Math.PI * 0.5];
    this.delayBuffers = [
      new Float32Array(Math.ceil(sampleRate * 2.1)),
      new Float32Array(Math.ceil(sampleRate * 2.1))
    ];
    this.delayPositions = [0, 0];
    this.modBuffers = [
      new Float32Array(Math.ceil(sampleRate * 0.12)),
      new Float32Array(Math.ceil(sampleRate * 0.12))
    ];
    this.modPositions = [0, 0];
    this.envelopes = [0, 0];
    this.gateGains = [0, 0];
    this.preBuffers = [
      new Float32Array(Math.ceil(sampleRate * 0.2)),
      new Float32Array(Math.ceil(sampleRate * 0.2))
    ];
    this.prePositions = [0, 0];
    this.fdn = [0, 1].map(() => [0.0297, 0.0371, 0.0411, 0.0437].map(seconds => ({
      data: new Float32Array(Math.max(32, Math.round(sampleRate * seconds))),
      position: 0,
      damp: 0
    })));
    this.fdnFeedback = PRESETS.map(preset => new Float32Array(
      this.fdn[0].map(cell => Math.min(0.97, Math.pow(10, -3 * cell.data.length / (sampleRate * (preset.rt || 1)))))
    ));
    this.port.onmessage = event => {
      const data = event.data || {};
      if (Number.isInteger(data.presetIndex) && data.presetIndex >= 0 && data.presetIndex < PRESETS.length) {
        this.presetIndex = data.presetIndex;
        this.fade = 0;
      }
      if (Number.isFinite(data.wetMix)) this.wetMix = Math.max(0, Math.min(1, data.wetMix));
      if (typeof data.enabled === 'boolean') this.enabled = data.enabled;
    };
  }
  readDelay(buffer, position, delaySamples) {
    const length = buffer.length;
    let read = position - delaySamples;
    while (read < 0) read += length;
    const index = Math.floor(read);
    const next = index + 1 === length ? 0 : index + 1;
    const fraction = read - index;
    return buffer[index] * (1 - fraction) + buffer[next] * fraction;
  }
  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || !output[0]) return true;
    const preset = PRESETS[this.presetIndex];
    const leftIn = input && input[0];
    const rightIn = input && (input[1] || input[0]);
    const leftOut = output[0];
    const rightOut = output[1] || output[0];
    const fadeStep = 1 / Math.max(1, sampleRate * 0.025);
    for (let i = 0; i < leftOut.length; i++) {
      const targetFade = this.enabled ? 1 : 0;
      this.fade += Math.max(-fadeStep, Math.min(fadeStep, targetFade - this.fade));
      for (let channel = 0; channel < output.length; channel++) {
        const source = channel === 0 ? leftIn : rightIn;
        const dry = source ? source[i] : 0;
        const preBuffer = this.preBuffers[channel];
        const prePosition = this.prePositions[channel];
        const preDelaySamples = Math.min(preBuffer.length - 1, Math.round(sampleRate * (preset.pre || 0) ));
        const preDelayed = this.readDelay(preBuffer, prePosition, preDelaySamples);
        preBuffer[prePosition] = dry;
        this.prePositions[channel] = prePosition + 1 === preBuffer.length ? 0 : prePosition + 1;
        let wet = 0;
        if (preset.type === 'reverb' || preset.type === 'gate') {
          const lines = this.fdn[channel];
          const c0 = lines[0], c1 = lines[1], c2 = lines[2], c3 = lines[3];
          const damping = 1 - preset.damping;
          c0.damp += (c0.data[c0.position] - c0.damp) * damping;
          c1.damp += (c1.data[c1.position] - c1.damp) * damping;
          c2.damp += (c2.data[c2.position] - c2.damp) * damping;
          c3.damp += (c3.data[c3.position] - c3.damp) * damping;
          const sum = c0.damp + c1.damp + c2.damp + c3.damp;
          const inputSample = preDelayed * 0.35;
          const polarity = channel === 0 ? 1 : -1;
          const feedback = this.fdnFeedback[this.presetIndex];
          c0.data[c0.position] = inputSample * polarity + (sum * 0.5 - c0.damp) * feedback[0];
          c1.data[c1.position] = -inputSample * polarity + (sum * 0.5 - c1.damp) * feedback[1];
          c2.data[c2.position] = inputSample * polarity + (sum * 0.5 - c2.damp) * feedback[2];
          c3.data[c3.position] = -inputSample * polarity + (sum * 0.5 - c3.damp) * feedback[3];
          c0.position = c0.position + 1 === c0.data.length ? 0 : c0.position + 1;
          c1.position = c1.position + 1 === c1.data.length ? 0 : c1.position + 1;
          c2.position = c2.position + 1 === c2.data.length ? 0 : c2.position + 1;
          c3.position = c3.position + 1 === c3.data.length ? 0 : c3.position + 1;
          wet = (c0.damp - c1.damp + c2.damp - c3.damp) * 0.5;
          if (preset.type === 'gate') {
            const envelope = Math.abs(dry);
            const coeff = envelope > this.envelopes[channel] ? 0.02 : 0.0003;
            this.envelopes[channel] += (envelope - this.envelopes[channel]) * coeff;
            const targetGate = this.envelopes[channel] > 0.012 ? 1 : 0;
            const gateCoeff = targetGate ? 0.04 : 0.0008;
            this.gateGains[channel] += (targetGate - this.gateGains[channel]) * gateCoeff;
            wet *= this.gateGains[channel];
          }
        } else if (preset.type === 'delay') {
          const buffer = this.delayBuffers[channel];
          const position = this.delayPositions[channel];
          const delaySamples = Math.min(buffer.length - 2, Math.max(1, sampleRate * preset.delayMs / 1000));
          wet = this.readDelay(buffer, position, delaySamples);
          buffer[position] = dry + wet * preset.feedback;
          this.delayPositions[channel] = position + 1 === buffer.length ? 0 : position + 1;
        } else {
          const buffer = this.modBuffers[channel];
          const position = this.modPositions[channel];
          const baseMs = preset.type === 'flanger' ? 3.5 : 14;
          this.phase[channel] += 2 * Math.PI * preset.rate / sampleRate;
          if (this.phase[channel] >= 2 * Math.PI) this.phase[channel] -= 2 * Math.PI;
          const delayMs = baseMs + Math.sin(this.phase[channel]) * preset.depthMs;
          const delaySamples = Math.max(1, sampleRate * delayMs / 1000);
          wet = this.readDelay(buffer, position, delaySamples);
          const feedback = preset.type === 'flanger' ? 0.35 : 0.08;
          buffer[position] = dry + wet * feedback;
          this.modPositions[channel] = position + 1 === buffer.length ? 0 : position + 1;
        }
        const result = wet * this.wetMix * this.fade;
        if (channel === 0) leftOut[i] = result;
        else rightOut[i] = result;
      }
    }
    return true;
  }
}
registerProcessor('spx990-fx', SPX990Processor);`;

  const impulseCache = new Map();
  const meterBuffer = new Float32Array(256);
  const meterThresholds = [-42, -36, -30, -24, -18, -12, -6, -1];
  let meterLeds = [];
  let meterLastTime = 0;
  const meterPeaks = [-90, -90];

  function createFallbackImpulse(effect, sampleRate) {
    const key = effect.num;
    if (impulseCache.has(key)) return impulseCache.get(key);
    const length = Math.max(1, Math.floor(sampleRate * (effect.rt * 1.1 + (effect.pre || 0.004))));
    const buffer = audioCtx.createBuffer(2, length, sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let seed = 1931 + channel * 187 + Number(effect.num);
      for (let index = Math.floor(sampleRate * (effect.pre || 0.004)); index < length; index++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const noise = seed / 4294967296 * 2 - 1;
        const time = index / sampleRate;
        data[index] = noise * Math.exp(-6.9078 * time / effect.rt);
      }
    }
    impulseCache.set(key, buffer);
    return buffer;
  }

  function installNativeFallback(effect) {
    const ctx = audioCtx;
    const input = dsp.reverbInputGain;
    const output = dsp.reverbWet;
    if (effect.type === 'reverb' || effect.type === 'gate') {
      const convolver = ctx.createConvolver();
      convolver.buffer = createFallbackImpulse(effect, ctx.sampleRate);
      input.connect(convolver);
      convolver.connect(output);
      dsp.spxNative = { type: effect.type, convolver };
      dsp.spxNativeKey = effect.num;
      return;
    }
    const delay = ctx.createDelay(2);
    const feedback = ctx.createGain();
    const wet = ctx.createGain();
    delay.delayTime.value = effect.type === 'delay' ? effect.delayMs / 1000 : 0.014;
    feedback.gain.value = effect.feedback || 0.08;
    input.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(output);
    dsp.spxNative = { type: effect.type, delay, feedback, wet };
    dsp.spxNativeKey = effect.num;
  }

  function apply() {
    if (!audioCtx || !dsp.reverbInputGain || !dsp.reverbWet) return;
    const presetIndex = Math.max(0, Math.min(presets.length - 1, state.spx.presetIdx));
    const effect = presets[presetIndex];
    dsp.reverbInputGain.gain.setTargetAtTime(state.spx.inputLevel, audioCtx.currentTime, 0.02);

    if (dsp.spxNode) {
      dsp.spxNode.port.postMessage({
        presetIndex,
        wetMix: state.spx.wetMix,
        enabled: !!state.reverbOn
      });
      dsp.reverbWet.gain.setTargetAtTime(1, audioCtx.currentTime, 0.02);
      return;
    }

    if (dsp.spxNative && dsp.spxNativeKey !== effect.num) {
      if (dsp.spxNative.convolver) {
        dsp.reverbInputGain.disconnect(dsp.spxNative.convolver);
        dsp.spxNative.convolver.disconnect();
      }
      if (dsp.spxNative.delay) {
        dsp.reverbInputGain.disconnect(dsp.spxNative.delay);
        dsp.spxNative.delay.disconnect(dsp.spxNative.feedback);
        dsp.spxNative.delay.disconnect(dsp.spxNative.wet);
        dsp.spxNative.feedback.disconnect(dsp.spxNative.delay);
        dsp.spxNative.wet.disconnect();
      }
      dsp.spxNative = null;
    }
    if (!dsp.spxNative) {
      installNativeFallback(effect);
      dsp.spxNativeKey = effect.num;
    }
    if (dsp.spxNative.delay) {
      if (effect.type === 'delay') {
        dsp.spxNative.delay.delayTime.setTargetAtTime(effect.delayMs / 1000, audioCtx.currentTime, 0.03);
        dsp.spxNative.feedback.gain.setTargetAtTime(effect.feedback, audioCtx.currentTime, 0.03);
      } else {
        dsp.spxNative.delay.delayTime.setTargetAtTime(effect.type === 'flanger' ? 0.0035 : 0.014, audioCtx.currentTime, 0.03);
      }
      dsp.spxNative.wet.gain.setTargetAtTime(state.reverbOn ? state.spx.wetMix : 0, audioCtx.currentTime, 0.03);
    }
    dsp.reverbWet.gain.setTargetAtTime(dsp.spxNative.delay ? 1 : (state.reverbOn ? state.spx.wetMix : 0), audioCtx.currentTime, 0.03);
  }

  async function install() {
    if (!audioCtx || !dsp.reverbInputGain || !dsp.reverbWet || !dsp.spxOutSplitter) {
      throw new Error('Node routing SPX990 belum tersedia.');
    }
    if (dsp.spxContext === audioCtx) {
      apply();
      return;
    }
    if (dsp.spxContext) {
      if (dsp.spxNode) {
        try { dsp.spxNode.disconnect(); } catch (error) {}
      }
      if (dsp.spxNative) {
        [dsp.spxNative.convolver, dsp.spxNative.delay, dsp.spxNative.feedback, dsp.spxNative.wet]
          .filter(Boolean).forEach(node => { try { node.disconnect(); } catch (error) {} });
      }
      dsp.spxNative = null;
      dsp.spxNativeKey = null;
      dsp.spxNode = null;
      dsp.spxMeterSplitter = null;
      dsp.spxAnL = null;
      dsp.spxAnR = null;
    }
    if (dsp.spxNode) {
      try { dsp.spxNode.disconnect(); } catch (error) {}
    }
    try { dsp.reverbInputGain.disconnect(); } catch (error) {}

    let node = null;
    if (audioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        try {
          await audioCtx.audioWorklet.addModule(`data:text/javascript;base64,${btoa(workletSource)}`);
        } catch (dataUrlError) {
          const moduleUrl = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }));
          try {
            await audioCtx.audioWorklet.addModule(moduleUrl);
          } finally {
            URL.revokeObjectURL(moduleUrl);
          }
        }
        node = new AudioWorkletNode(audioCtx, 'spx990-fx', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'explicit'
        });
        node.addEventListener('processorerror', () => {
          console.error('SPX990 AudioWorklet mengalami kesalahan.');
          if (typeof showToast === 'function') showToast('SPX990 AudioWorklet gagal; aktifkan ulang audio untuk memulihkan.');
        });
        dsp.spxNode = node;
        dsp.reverbInputGain.connect(node);
        node.connect(dsp.reverbWet);
        dsp.spxFallbackActive = false;
      } catch (error) {
        console.error('SPX990 AudioWorklet tidak dapat dimuat; memakai fallback native:', error);
        installNativeFallback(presets[state.spx.presetIdx] || presets[0]);
        dsp.spxFallbackActive = true;
        if (typeof showToast === 'function') showToast(`SPX990 fallback native: ${error.message || error}`);
      }
    } else {
      installNativeFallback(presets[state.spx.presetIdx] || presets[0]);
      dsp.spxFallbackActive = true;
      if (typeof showToast === 'function') showToast('SPX990 memakai fallback native; efek tidak berjalan di AudioWorklet.');
    }
    dsp.reverbWet.connect(dsp.spxOutSplitter);
    if (!dsp.spxMeterSplitter) {
      dsp.spxMeterSplitter = audioCtx.createChannelSplitter(2);
      dsp.spxAnL = audioCtx.createAnalyser();
      dsp.spxAnR = audioCtx.createAnalyser();
      dsp.spxAnL.fftSize = 256;
      dsp.spxAnR.fftSize = 256;
      dsp.reverbWet.connect(dsp.spxMeterSplitter);
      dsp.spxMeterSplitter.connect(dsp.spxAnL, 0);
      dsp.spxMeterSplitter.connect(dsp.spxAnR, 1);
      meterLeds = [
        ...document.querySelectorAll('#spx-led-l .spx-mtr-dot'),
        ...document.querySelectorAll('#spx-led-r .spx-mtr-dot')
      ];
    }
    dsp.spxContext = audioCtx;
    apply();
  }

  function meterLoop(timestamp) {
    requestAnimationFrame(meterLoop);
    if (typeof dsp === 'undefined' || typeof audioCtx === 'undefined' ||
        !dsp.spxAnL || !dsp.spxAnR || !audioCtx || audioCtx.state !== 'running') return;
    const elapsed = meterLastTime ? Math.min(0.1, Math.max(0.001, (timestamp - meterLastTime) / 1000)) : 0.016;
    meterLastTime = timestamp;
    for (let channel = 0; channel < 2; channel++) {
      const analyser = channel === 0 ? dsp.spxAnL : dsp.spxAnR;
      analyser.getFloatTimeDomainData(meterBuffer);
      let peak = 0;
      for (let index = 0; index < meterBuffer.length; index++) peak = Math.max(peak, Math.abs(meterBuffer[index]));
      const db = 20 * Math.log10(peak + 1e-9);
      meterPeaks[channel] = Math.max(db, meterPeaks[channel] - 50 * elapsed);
      for (let index = 0; index < 8; index++) {
        const led = meterLeds[channel * 8 + index];
        if (!led) continue;
        const lit = meterPeaks[channel] >= meterThresholds[index];
        led.style.background = lit ? (index > 5 ? '#ef4444' : index > 3 ? '#facc15' : '#22c55e') : '';
      }
    }
  }

  global.RGSPX990 = Object.freeze({ presets, install, apply, workletSource });
  requestAnimationFrame(meterLoop);
})(window);
