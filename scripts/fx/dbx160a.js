(function (global) {
  'use strict';

  const DBU_AT_FS = 22;

  function computeGainReduction(inputLevelDb, thresholdDb, ratio, kneeWidthDb) {
    const safeRatio = Math.max(1, ratio);
    const slope = safeRatio >= 100 ? 1 : 1 - 1 / safeRatio;
    const overThresholdDb = inputLevelDb - thresholdDb;
    const halfKneeDb = Math.max(0, kneeWidthDb) / 2;

    if (halfKneeDb > 0 && overThresholdDb > -halfKneeDb && overThresholdDb < halfKneeDb) {
      return slope * Math.pow(overThresholdDb + halfKneeDb, 2) / (4 * halfKneeDb);
    }
    return Math.max(0, overThresholdDb) * slope;
  }

  function ratioFromPosition(position) {
    if (!Number.isFinite(position)) throw new TypeError('dbx ratio position must be finite.');
    const slopes = [1, 1 / 2, 1 / 3, 1 / 4, 1 / 6, 1 / 10, 1 / 20, 0];
    const normalized = Math.max(0, Math.min(1, position));
    const scaled = normalized * (slopes.length - 1);
    const index = Math.min(slopes.length - 2, Math.floor(scaled));
    const fraction = scaled - index;
    const slope = slopes[index] + (slopes[index + 1] - slopes[index]) * fraction;

    if (slope <= 0) return { R: 100, label: '\u221E : 1' };
    const ratio = Math.min(100, 1 / slope);
    return ratio >= 100
      ? { R: 100, label: '\u221E : 1' }
      : { R: ratio, label: `${ratio.toFixed(1)} : 1` };
  }

  function thresholdToDbfs(thresholdDbu) {
    if (!Number.isFinite(thresholdDbu)) throw new TypeError('dbx threshold must be finite.');
    return thresholdDbu - DBU_AT_FS;
  }

  function nativeFallbackRatio(ratio) {
    if (!Number.isFinite(ratio)) throw new TypeError('dbx ratio must be finite.');
    return Math.max(1, Math.min(20, ratio));
  }

  function measureLevelDbu(samples) {
    if (!samples || !samples.length) throw new TypeError('dbx meter requires audio samples.');
    let sumSquares = 0;
    for (let index = 0; index < samples.length; index++) {
      sumSquares += samples[index] * samples[index];
    }
    return sumSquares > 0
      ? 10 * Math.log10(sumSquares / samples.length) + DBU_AT_FS
      : -90;
  }

  const workletSource = [
    `const DBU_AT_FS = ${DBU_AT_FS};`,
    `const computeGainReduction = ${computeGainReduction.toString()};`,
    "class Dbx160A extends AudioWorkletProcessor {",
    "  static get parameterDescriptors() { return [",
    "    { name: 'threshold', defaultValue: -18, minValue: -100, maxValue: 100, automationRate: 'k-rate' },",
    "    { name: 'ratio', defaultValue: 4, minValue: 1, maxValue: 100, automationRate: 'k-rate' },",
    "    { name: 'knee', defaultValue: 20, minValue: 0, maxValue: 100, automationRate: 'k-rate' },",
    "    { name: 'attack', defaultValue: 0.005, minValue: 0.0001, maxValue: 0.1, automationRate: 'k-rate' },",
    "    { name: 'release', defaultValue: 0.125, minValue: 0.01, maxValue: 2, automationRate: 'k-rate' } ]; }",
    "  constructor() { super(); this.g = 0; this.n = 0; this.lvl = -90;",
    "    this.rmsWindow = new Float32Array(Math.max(1, Math.round(sampleRate * 0.01)));",
    "    this.rmsSum = 0; this.rmsIndex = 0; }",
    "  process(inputs, outputs, p) {",
    "    var inp = inputs[0], out = outputs[0];",
    "    if (!out || !out.length || !out[0]) return true;",
    "    var threshold = p.threshold[0], ratio = Math.max(1, p.ratio[0]), knee = Math.max(0, p.knee[0]);",
    "    var attack = Math.max(0.0001, p.attack[0]), release = Math.max(0.01, p.release[0]);",
    "    var attackCoeff = 1 - Math.exp(-1 / (attack * sampleRate));",
    "    var releaseCoeff = 1 - Math.exp(-1 / (release * sampleRate));",
    "    var hasIn = inp && inp.length > 0, left = hasIn ? inp[0] : null;",
    "    var right = hasIn ? (inp.length > 1 ? inp[1] : inp[0]) : null;",
    "    for (var i = 0; i < out[0].length; i++) {",
    "      var l = left ? left[i] : 0, r = right ? right[i] : 0;",
    "      var power = (l * l + r * r) * 0.5;",
    "      this.rmsSum += power - this.rmsWindow[this.rmsIndex];",
    "      this.rmsWindow[this.rmsIndex] = power;",
    "      this.rmsIndex = (this.rmsIndex + 1) % this.rmsWindow.length;",
    "      var levelDb = 10 * Math.log10(Math.max(1e-12, this.rmsSum / this.rmsWindow.length)) + DBU_AT_FS;",
    "      var target = computeGainReduction(levelDb, threshold, ratio, knee);",
    "      if (ratio <= 1) this.g = 0;",
    "      else this.g += (target - this.g) * (target > this.g ? attackCoeff : releaseCoeff);",
    "      var gain = Math.exp(-this.g * 0.11512925464970229);",
    "      out[0][i] = l * gain;",
    "      if (out.length > 1 && out[1]) out[1][i] = r * gain;",
    "      this.lvl = levelDb;",
    "    }",
    "    this.n += out[0].length;",
    "    if (this.n >= 1024) { this.n = 0; this.port.postMessage({ gr: this.g, lvl: this.lvl }); }",
    "    return true;",
    "  }",
    "}",
    "registerProcessor('dbx160a', Dbx160A);"
  ].join('\n');

  async function install() {
    if (!audioCtx.audioWorklet || typeof AudioWorkletNode === 'undefined' || !dsp.mcSat) {
      throw new Error('AudioWorklet tidak tersedia');
    }
    if (dsp.compressorWorklet) return;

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

    const node = new AudioWorkletNode(audioCtx, 'dbx160a', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers'
    });
    node.threshold = node.parameters.get('threshold');
    node.ratio = node.parameters.get('ratio');
    node.knee = node.parameters.get('knee');
    node.attack = node.parameters.get('attack');
    node.release = node.parameters.get('release');
    node.gr = 0;
    node.lvl = -90;
    node.reduction = 0;
    node.port.onmessage = (event) => {
      node.gr = event.data.gr;
      node.lvl = event.data.lvl;
      node.reduction = -event.data.gr;
    };
    node.addEventListener('processorerror', () => {
      console.error('dbx 160A AudioWorklet mengalami kesalahan.');
    });

    const nativeCompressor = dsp.compressor;
    try {
      dsp.dbxInBus.disconnect(nativeCompressor);
    } catch (error) {
      // The patchbay may already have disconnected this route.
    }
    try {
      nativeCompressor.disconnect(dsp.compMakeupGain);
    } catch (error) {
      // The patchbay may already have disconnected this route.
    }
    dsp.dbxInBus.connect(node);
    node.connect(dsp.compMakeupGain);
    dsp.compressorNative = nativeCompressor;
    dsp.compressor = node;
    dsp.compressorWorklet = true;
    applyDbxParameters();
  }

  global.RGDbx160A = Object.freeze({
    DBU_AT_FS,
    computeGainReduction,
    ratioFromPosition,
    thresholdToDbfs,
    nativeFallbackRatio,
    measureLevelDbu,
    install,
    workletSource
  });
})(window);
