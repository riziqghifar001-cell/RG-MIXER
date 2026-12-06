(function (global) {
  'use strict';

  const DBU_AT_FS = 22;
  const workletSource = [
    "class Dbx160A extends AudioWorkletProcessor {",
    "  static get parameterDescriptors() { return [",
    "    { name: 'threshold', defaultValue: 0, minValue: -100, maxValue: 100, automationRate: 'k-rate' },",
    "    { name: 'ratio', defaultValue: 1, minValue: -100, maxValue: 100, automationRate: 'k-rate' },",
    "    { name: 'knee', defaultValue: 0, minValue: 0, maxValue: 100, automationRate: 'k-rate' } ]; }",
    "  constructor() { super(); this.ms = 1e-9; this.g = 0; this.n = 0; this.lvl = -90;",
    "    this.kr = 1 - Math.exp(-1 / (0.005 * sampleRate));",
    "    this.stepMs = 1000 / sampleRate; this.relStep = 125 / sampleRate; }",
    "  att(d) { return d <= 10 ? 0.0667 * d : d <= 20 ? 0.667 + (d - 10) * 0.3333 : d <= 30 ? 4 + (d - 20) * 0.6 : 10 + (d - 30) * 0.5; }",
    "  process(inputs, outputs, p) {",
    "    var inp = inputs[0], out = outputs[0];",
    "    if (!out || !out.length) return true;",
    "    var thr = p.threshold[0] - " + DBU_AT_FS + ", R = p.ratio[0], inv = R >= 19.5 ? 0 : 1 / R, W = p.knee[0] > 0 ? 20 : 0;",
    "    var hasIn = inp && inp.length > 0, a = hasIn ? inp[0] : null, b = hasIn ? (inp.length > 1 ? inp[1] : inp[0]) : null;",
    "    for (var i = 0; i < out[0].length; i++) {",
    "      var l = a ? a[i] : 0, r = b ? b[i] : 0;",
    "      this.ms += this.kr * ((l * l + r * r) * 0.5 - this.ms);",
    "      var L = 10 * Math.log10(this.ms + 1e-12), o = L - thr, t = 0;",
    "      if (W > 0 && 2 * Math.abs(o) <= W) { var x = o + W / 2; t = (1 - inv) * x * x / (2 * W); }",
    "      else if (o > 0) t = o * (1 - inv);",
    "      if (t > 60) t = 60;",
    "      if (t > this.g) { var d = t - this.g, st = this.att(d) * this.stepMs; this.g += d < st ? d : st; }",
    "      else if (t < this.g) { var dd = this.g - t; this.g -= dd < this.relStep ? dd : this.relStep; }",
    "      var gain = Math.exp(-this.g * 0.11512925);",
    "      out[0][i] = l * gain; if (out.length > 1) out[1][i] = r * gain;",
    "      this.lvl = L;",
    "    }",
    "    this.n += out[0].length;",
    "    if (this.n >= 1024) { this.n = 0; this.port.postMessage({ gr: this.g, lvl: this.lvl + " + DBU_AT_FS + " }); }",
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

  global.RGDbx160A = Object.freeze({ install, workletSource });
})(window);
