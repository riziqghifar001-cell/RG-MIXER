(function (global) {
  'use strict';

  const presets = Object.freeze([
    { num: '88', name: 'AMBIENCE', sub: 'Reverb2', detail: 'C40  C41  C22  C21', time: 0.24, fb: 0.36 },
    { num: '01', name: 'HALL REVERB', sub: 'LargeHall', detail: 'REV 2.4s • PRE 28ms', time: 0.38, fb: 0.48 },
    { num: '02', name: 'VOCAL PLATE', sub: 'Plate1', detail: 'REV 1.6s • HI-DAMP 8k', time: 0.29, fb: 0.40 },
    { num: '03', name: 'STEREO DELAY', sub: 'TempoDly', detail: 'DLY 360ms • FB 35%', time: 0.36, fb: 0.35 },
    { num: '04', name: 'SYMPHONIC', sub: 'Chorus', detail: 'MOD 0.8Hz • DEPTH 45%', time: 0.032, fb: 0.25 },
    { num: '05', name: 'ROOM REVERB', sub: 'Room1', detail: 'REV 0.7s • PRE 4ms', time: 0.18, fb: 0.28 },
    { num: '06', name: 'FLANGER', sub: 'StereoFlange', detail: 'MOD 0.25Hz • DEPTH 3ms', time: 0.006, fb: 0.42 }
  ]);

  const effects = {
    '88': { type: 'rev', rt: 0.8, pre: 0.004, hi0: 12000, hi1: 4500, build: 0.004, er: 1 },
    '01': { type: 'rev', rt: 2.4, pre: 0.028, hi0: 9000, hi1: 2500, build: 0.025, er: 1 },
    '02': { type: 'rev', rt: 1.6, pre: 0.008, hi0: 13000, hi1: 5500, build: 0.003, er: 0 },
    '03': { type: 'delay' },
    '04': { type: 'chorus', rate: 0.8, depth: 0.0035 },
    '05': { type: 'rev', rt: 0.7, pre: 0.004, hi0: 14000, hi1: 5000, build: 0.003, er: 1 },
    '06': { type: 'flanger', rate: 0.25, depth: 0.003 }
  };
  const impulseCache = new Map();
  const meterBuffer = new Float32Array(256);
  let impulseContext = null;
  let peakHold = [-90, -90];
  let lastFrameTime = 0;

  function seededRandom(seed) {
    return function () {
      seed |= 0;
      seed = seed + 0x6D2B79F5 | 0;
      let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
      value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
      return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
  }

  function createImpulse(effect, key) {
    if (impulseCache.has(key)) return impulseCache.get(key);

    const sampleRate = audioCtx.sampleRate;
    const preSamples = Math.floor(sampleRate * effect.pre);
    const length = Math.floor(sampleRate * (effect.rt * 1.15 + effect.pre + 0.05));
    const buffer = audioCtx.createBuffer(2, length, sampleRate);

    for (let channel = 0; channel < 2; channel++) {
      const samples = buffer.getChannelData(channel);
      const random = seededRandom(1234 + channel * 777 + parseInt(key, 10) * 31);
      let lowpass = 0;

      for (let index = preSamples; index < length; index++) {
        const time = (index - preSamples) / sampleRate;
        const envelope = Math.exp(-6.9078 * time / effect.rt) * Math.min(1, time / effect.build);
        const cutoff = effect.hi0 * Math.pow(effect.hi1 / effect.hi0, Math.min(1, time / effect.rt));
        const smoothing = Math.exp(-2 * Math.PI * cutoff / sampleRate);
        lowpass = smoothing * lowpass + (1 - smoothing) * (random() * 2 - 1);
        samples[index] = lowpass * envelope;
      }

      if (effect.er) {
        const taps = [7, 11, 17, 23, 31, 41, 53, 67, 79];
        taps.forEach((tap, index) => {
          const position = preSamples + Math.floor(sampleRate * tap * 0.001 * (1 + 0.07 * channel));
          if (position < length) {
            samples[position] += (index % 2 ? -1 : 1) * 0.55 * Math.pow(0.82, index) * (channel ? 0.9 : 1);
          }
        });
      }
    }

    impulseCache.set(key, buffer);
    return buffer;
  }

  function apply() {
    if (!dsp.spxConv) return;

    const preset = presets[state.spx.presetIdx] || presets[0];
    const effect = effects[preset.num] || effects['01'];
    const now = audioCtx.currentTime;
    const isReverb = effect.type === 'rev';
    const isModulated = effect.type === 'chorus' || effect.type === 'flanger';

    if (isReverb && dsp.spxIrKey !== preset.num) {
      dsp.spxConv.buffer = createImpulse(effect, preset.num);
      dsp.spxIrKey = preset.num;
    }
    dsp.spxConvGain.gain.setTargetAtTime(isReverb ? 1 : 0, now, 0.03);
    dsp.spxDlyGate.gain.setTargetAtTime(isReverb ? 0 : 1, now, 0.03);
    dsp.reverbDelay.delayTime.setTargetAtTime(preset.time, now, 0.02);
    dsp.reverbFeedback.gain.setTargetAtTime(preset.fb, now, 0.02);

    if (isModulated) {
      dsp.spxLfo.frequency.setTargetAtTime(effect.rate, now, 0.03);
      dsp.spxLfoGain.gain.setTargetAtTime(effect.depth, now, 0.03);
    } else {
      dsp.spxLfoGain.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  function install() {
    if (!audioCtx || !dsp.reverbInputGain || !dsp.reverbDelay || !dsp.reverbWet) {
      throw new Error('Node SPX990 belum tersedia');
    }
    if (dsp.spxContext === audioCtx) return;
    if (impulseContext !== audioCtx) {
      impulseCache.clear();
      impulseContext = audioCtx;
    }

    dsp.spxConv = audioCtx.createConvolver();
    dsp.spxConv.normalize = true;
    dsp.spxConvGain = audioCtx.createGain();
    dsp.spxConvGain.gain.value = 0;
    dsp.spxDlyGate = audioCtx.createGain();
    dsp.spxDlyGate.gain.value = 1;
    dsp.reverbDelay.disconnect(dsp.reverbWet);
    dsp.reverbDelay.connect(dsp.spxDlyGate);
    dsp.spxDlyGate.connect(dsp.reverbWet);
    dsp.reverbInputGain.connect(dsp.spxConv);
    dsp.spxConv.connect(dsp.spxConvGain);
    dsp.spxConvGain.connect(dsp.reverbWet);

    dsp.spxLfo = audioCtx.createOscillator();
    dsp.spxLfo.frequency.value = 0.8;
    dsp.spxLfoGain = audioCtx.createGain();
    dsp.spxLfoGain.gain.value = 0;
    dsp.spxLfo.connect(dsp.spxLfoGain);
    dsp.spxLfoGain.connect(dsp.reverbDelay.delayTime);
    dsp.spxLfo.start();

    const splitter = audioCtx.createChannelSplitter(2);
    dsp.reverbInputGain.connect(splitter);
    dsp.spxAnL = audioCtx.createAnalyser();
    dsp.spxAnR = audioCtx.createAnalyser();
    dsp.spxAnL.fftSize = 256;
    dsp.spxAnR.fftSize = 256;
    splitter.connect(dsp.spxAnL, 0);
    splitter.connect(dsp.spxAnR, 1);

    dsp.spxContext = audioCtx;
    apply();
  }

  function paintMeter(elements, isLit) {
    elements.forEach((element, index) => {
      const color = index >= elements.length - 2 ? '#ef4444' : index >= elements.length - 4 ? '#facc15' : '#22c55e';
      const active = isLit(index);
      element.style.background = active ? color : '';
      element.style.boxShadow = active ? `0 0 4px ${color}` : '';
    });
  }

  function meterLoop(timestamp) {
    requestAnimationFrame(meterLoop);
    if (!audioCtx || audioCtx.state !== 'running' || !dsp.spxAnL || !dsp.spxAnR) return;

    const elapsed = lastFrameTime ? Math.min(0.1, Math.max(0.001, (timestamp - lastFrameTime) / 1000)) : 0.016;
    lastFrameTime = timestamp;
    const thresholds = [-42, -36, -30, -24, -18, -12, -6, -1];
    [dsp.spxAnL, dsp.spxAnR].forEach((analyser, channel) => {
      analyser.getFloatTimeDomainData(meterBuffer);
      let peak = 0;
      for (let index = 0; index < meterBuffer.length; index++) peak = Math.max(peak, Math.abs(meterBuffer[index]));
      const level = 20 * Math.log10(peak + 1e-9);
      peakHold[channel] = level > peakHold[channel] ? level : peakHold[channel] - 50 * elapsed;
      const id = channel === 0 ? '#spx-led-l .spx-mtr-dot' : '#spx-led-r .spx-mtr-dot';
      const leds = document.querySelectorAll(id);
      paintMeter(leds, index => peakHold[channel] >= thresholds[index]);
    });
  }

  global.RGSPX990 = Object.freeze({ presets, install, apply });
  requestAnimationFrame(meterLoop);
})(window);
