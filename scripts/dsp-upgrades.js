
/* ZQ-PRO2-DSP */
(function () {
  'use strict';
  var DBU_AT_FS = 22; // asumsi kalibrasi: -18 dBFS = +4 dBu  =>  0 dBFS = +22 dBu

  // ---------- dbx 160A: true-RMS, power-summing, program-dependent attack/release ----------
  var DBX_SRC = [
    "class Dbx160A extends AudioWorkletProcessor {",
    "  static get parameterDescriptors() { return [",
    "    { name: 'threshold', defaultValue: 0, minValue: -100, maxValue: 100, automationRate: 'k-rate' },",
    "    { name: 'ratio', defaultValue: 1, minValue: -100, maxValue: 100, automationRate: 'k-rate' },", /* ZQ_DBX160A_PATCH: ratio negatif (INFINITY+); dulu minValue: 1 */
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

  async function dbxInstall() {
    if (!audioCtx.audioWorklet || typeof AudioWorkletNode === 'undefined' || !dsp.mcSat) throw new Error('AudioWorklet tidak tersedia');
    try { await audioCtx.audioWorklet.addModule('data:text/javascript;base64,' + btoa(DBX_SRC)); }
    catch (e1) {
      var url = URL.createObjectURL(new Blob([DBX_SRC], { type: 'text/javascript' }));
      try { await audioCtx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    }
    var node = new AudioWorkletNode(audioCtx, 'dbx160a', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    node.threshold = node.parameters.get('threshold'); node.ratio = node.parameters.get('ratio'); node.knee = node.parameters.get('knee');
    node.gr = 0; node.lvl = -90; node.reduction = 0;
    node.port.onmessage = function (e) { node.gr = e.data.gr; node.lvl = e.data.lvl; node.reduction = -e.data.gr; };
    var native = dsp.compressor;
    /* ZQ_DBX160A_FIX_V2: dulu mcSat.disconnect(native) -> error karena routing patchbay sudah memutus mcSat dari kompresor */ try { dsp.dbxInBus.disconnect(native); } catch (e0) {} try { native.disconnect(dsp.compMakeupGain); } catch (e1) {}
    /* ZQ_DBX160A_FIX_V2: input worklet = jack DBX IN (dbxInBus), sama seperti kompresor native */ dsp.dbxInBus.connect(node); node.connect(dsp.compMakeupGain);
    dsp.compressorNative = native; dsp.compressor = node;
    applyDbxParameters();
  }

  // ---------- Yamaha SPX990: reverb konvolusi + chorus bermodulasi ----------
  var FX = {
    '88': { type: 'rev', rt: 0.8, pre: 0.004, hi0: 12000, hi1: 4500, build: 0.004, er: 1 },   // Ambience
    '01': { type: 'rev', rt: 2.4, pre: 0.028, hi0: 9000,  hi1: 2500, build: 0.025, er: 1 },   // Large Hall
    '02': { type: 'rev', rt: 1.6, pre: 0.008, hi0: 13000, hi1: 5500, build: 0.003, er: 0 },   // Plate
    '03': { type: 'dly' },
    '04': { type: 'cho', rate: 0.8, depth: 0.0035 }
  };
  var irCache = {};
  function prng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function makeIR(fx, key) {
    if (irCache[key]) return irCache[key];
    var sr = audioCtx.sampleRate, preN = Math.floor(sr * fx.pre), len = Math.floor(sr * (fx.rt * 1.15 + fx.pre + 0.05));
    var buf = audioCtx.createBuffer(2, len, sr);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch), rnd = prng(1234 + ch * 777 + parseInt(key, 10) * 31), lp = 0;
      for (var i = preN; i < len; i++) {
        var t = (i - preN) / sr, env = Math.exp(-6.9078 * t / fx.rt) * Math.min(1, t / fx.build);
        var fc = fx.hi0 * Math.pow(fx.hi1 / fx.hi0, Math.min(1, t / fx.rt));
        var a = Math.exp(-2 * Math.PI * fc / sr);
        lp = a * lp + (1 - a) * (rnd() * 2 - 1);
        d[i] = lp * env;
      }
      if (fx.er) {
        var taps = [7, 11, 17, 23, 31, 41, 53, 67, 79];
        for (var k = 0; k < taps.length; k++) {
          var pos = preN + Math.floor(sr * taps[k] * 0.001 * (1 + 0.07 * ch));
          if (pos < len) d[pos] += (k % 2 ? -1 : 1) * 0.55 * Math.pow(0.82, k) * (ch ? 0.9 : 1);
        }
      }
    }
    irCache[key] = buf; return buf;
  }

  function spxInstall() {
    var c = audioCtx;
    dsp.spxConv = c.createConvolver(); dsp.spxConv.normalize = true;
    dsp.spxConvGain = c.createGain(); dsp.spxConvGain.gain.value = 0;
    dsp.spxDlyGate = c.createGain(); dsp.spxDlyGate.gain.value = 1;
    try { dsp.reverbDelay.disconnect(dsp.reverbWet); } catch (e) {}
    dsp.reverbDelay.connect(dsp.spxDlyGate); dsp.spxDlyGate.connect(dsp.reverbWet);
    dsp.reverbInputGain.connect(dsp.spxConv); dsp.spxConv.connect(dsp.spxConvGain); dsp.spxConvGain.connect(dsp.reverbWet);
    dsp.spxLfo = c.createOscillator(); dsp.spxLfo.frequency.value = 0.8;
    dsp.spxLfoGain = c.createGain(); dsp.spxLfoGain.gain.value = 0;
    dsp.spxLfo.connect(dsp.spxLfoGain); dsp.spxLfoGain.connect(dsp.reverbDelay.delayTime); dsp.spxLfo.start();
    var sp = c.createChannelSplitter(2); dsp.reverbInputGain.connect(sp);
    dsp.spxAnL = c.createAnalyser(); dsp.spxAnR = c.createAnalyser(); dsp.spxAnL.fftSize = dsp.spxAnR.fftSize = 256;
    sp.connect(dsp.spxAnL, 0); sp.connect(dsp.spxAnR, 1);
    dsp.spxIrKey = null;
    spxApply();
  }

  function spxApply() {
    if (!dsp.spxConv) return;
    var p = SPX990_PRESETS[state.spx.presetIdx], fx = FX[p.num] || FX['01'], now = audioCtx.currentTime;
    if (fx.type === 'rev') {
      if (dsp.spxIrKey !== p.num) { dsp.spxConv.buffer = makeIR(fx, p.num); dsp.spxIrKey = p.num; }
      dsp.spxConvGain.gain.setTargetAtTime(1.0, now, 0.03); dsp.spxDlyGate.gain.setTargetAtTime(0, now, 0.03); dsp.spxLfoGain.gain.setTargetAtTime(0, now, 0.03);
    } else {
      dsp.spxConvGain.gain.setTargetAtTime(0, now, 0.03); dsp.spxDlyGate.gain.setTargetAtTime(1, now, 0.03);
      dsp.spxLfoGain.gain.setTargetAtTime(fx.type === 'cho' ? fx.depth : 0, now, 0.03);
      if (fx.type === 'cho') dsp.spxLfo.frequency.setTargetAtTime(fx.rate, now, 0.03);
    }
  }

  // ---------- Meter LED (sebelumnya tidak pernah dianimasikan) ----------
  var LVL = [-30, -24, -18, -12, -8, -4, 0, 4, 8, 12, 16, 20];
  var GRS = [0.5, 1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30];
  var SPXS = [-42, -36, -30, -24, -18, -12, -6, -1];
  function col(i, n) { return i >= n - 2 ? '#ef4444' : i >= n - 4 ? '#facc15' : '#22c55e'; }
  function paint(list, lit, red) {
    for (var i = 0; i < list.length; i++) {
      var on = lit(i);
      list[i].style.background = on ? (red ? '#ef4444' : col(i, list.length)) : '';
      list[i].style.boxShadow = on ? '0 0 4px ' + (red ? '#ef4444' : col(i, list.length)) : '';
    }
  }
  var buf = new Float32Array(256), hold = [-90, -90];
  function peakDb(an) { an.getFloatTimeDomainData(buf); var m = 0; for (var i = 0; i < buf.length; i++) { var v = Math.abs(buf[i]); if (v > m) m = v; } return 20 * Math.log10(m + 1e-9); }
  function loop() {
    requestAnimationFrame(loop);
    if (!window.audioCtx && typeof audioCtx === 'undefined') return;
    if (!audioCtx || audioCtx.state !== 'running') return;
    var n = dsp.compressor;
    if (false /* ZQ_DBX160A_PATCH: pewarna LED dbx lama dinonaktifkan, diganti loop baru */ && n && n.gr !== undefined) {
      paint(document.querySelectorAll('.dbx-lvl-dot'), function (i) { return n.lvl >= LVL[i]; }, false);
      paint(document.querySelectorAll('.dbx-gr-dot'), function (i) { return state.compressorOn && n.gr >= GRS[i]; }, true);
      var below = document.getElementById('dbx-led-below'), above = document.getElementById('dbx-led-above'), ab = state.compressorOn && n.lvl > state.dbx.threshold;
      if (below) { below.style.background = ab ? '#052e16' : '#34d399'; }
      if (above) { above.style.background = ab ? '#ef4444' : '#450a0a'; }
    }
    if (dsp.spxAnL) {
      [dsp.spxAnL, dsp.spxAnR].forEach(function (an, k) {
        var v = peakDb(an); hold[k] = v > hold[k] ? v : hold[k] - 1.2;
        paint(document.querySelectorAll(k ? '#spx-led-r .spx-mtr-dot' : '#spx-led-l .spx-mtr-dot'), function (i) { return hold[k] >= SPXS[i]; }, false);
      });
    }
  }

  // ---------- pasang ke engine yang sudah ada ----------
  var origInit = window.initAudioEngine, origSpx = window.applySpxParameters;
  window.initAudioEngine = function () {
    var r = origInit.apply(this, arguments);
    try { spxInstall(); } catch (e) { console.error('SPX990 upgrade gagal:', e); }
    dbxInstall().catch(function (e) { console.error('dbx 160A upgrade gagal:', e); if (typeof showToast === 'function') showToast('dbx 160A: memakai mode standar (AudioWorklet tidak tersedia)'); });
    return r;
  };
  window.applySpxParameters = function () { var r = origSpx.apply(this, arguments); try { spxApply(); } catch (e) {} return r; };
  window.ZQ_PRO2 = { dbxSrc: DBX_SRC, dbuAtFs: DBU_AT_FS };
  requestAnimationFrame(loop);
})();
