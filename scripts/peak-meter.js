
/* ZQ_PEAK_PFL_PATCH: lampu PEAK akurat (sample-peak, tidak ada sampel terlewat) */
(function () {
  'use strict';
  var CH_PEAK_DBFS = -3;      // CH1/CH2: pre-fader, setelah EQ (titik untuk atur GAIN)
  var MASTER_PEAK_DBFS = -3;  // MASTER: sinyal final sebelum ke speaker/driver
  var HOLD_MS = 400;          // lampu menahan nyala minimal sekian ms
  var FFT = 4096;
  var thrCh = Math.pow(10, CH_PEAK_DBFS / 20);
  var thrMaster = Math.pow(10, MASTER_PEAK_DBFS / 20);
  var buf = new Float32Array(FFT);
  var holdUntil = { master: 0 };
  var lastRead = new WeakMap();
  var masterTap = null;

  function makeTap(src, outIdx) {
    var an = audioCtx.createAnalyser();
    an.fftSize = FFT;
    an.smoothingTimeConstant = 0;
    if (outIdx === undefined) src.connect(an); else src.connect(an, outIdx);
    an._zqCtx = audioCtx;
    return an;
  }

  // puncak absolut sampel baru sejak pembacaan terakhir (tidak menghitung ulang sampel lama)
  function samplePeak(an) {
    var now = audioCtx.currentTime;
    var prev = lastRead.get(an);
    lastRead.set(an, now);
    var n = FFT;
    if (prev !== undefined) n = Math.min(FFT, Math.max(128, Math.ceil((now - prev) * audioCtx.sampleRate) + 256));
    an.getFloatTimeDomainData(buf);
    var peak = 0;
    for (var i = FFT - n; i < FFT; i++) {
      var a = buf[i] < 0 ? -buf[i] : buf[i];
      if (a > peak) peak = a;
    }
    return peak;
  }

  function paint(id, on) {
    var el = document.getElementById(id);
    if (!el) return;
    if (on) {
      el.style.background = 'radial-gradient(circle at 32% 28%, #ffffff 0%, #ff6b6b 24%, #ef4444 58%, #7f1d1d 100%)';
      el.style.borderColor = '#fecaca';
      el.style.boxShadow = '0 0 8px rgba(255,59,48,0.95), 0 0 16px rgba(220,38,38,0.65), inset 0 1px 2px rgba(255,255,255,0.85)';
    } else {
      el.style.background = 'radial-gradient(circle at 35% 30%, #3a1515 0%, #1d0b0b 65%, #0c0505 100%)';
      el.style.borderColor = 'rgba(255,255,255,0.14)';
      el.style.boxShadow = '0 1px 1px rgba(255,255,255,0.06), inset 0 1px 3px rgba(0,0,0,0.95)';
    }
  }

  function update(key, hit, nowMs) {
    if (hit) holdUntil[key] = nowMs + HOLD_MS;
    paint('clip-' + key, nowMs < holdUntil[key]);
  }

  function tick() {
    var nowMs = performance.now();
    var live = typeof audioCtx !== 'undefined' && audioCtx && audioCtx.state === 'running' && dsp && dsp.masterGain;
    if (!live) {
      Object.keys(dsp.ch || {}).forEach(function (ch) {
        holdUntil['ch' + ch] = 0;
        paint('clip-ch' + ch, false);
      });
      holdUntil.master = 0;
      paint('clip-master', false);
      return;
    }
    Object.keys(dsp.ch || {}).forEach(function (key) {
      var ch = Number(key);
      var c = dsp.ch[ch];
      var hit = false;
      if (c && c.eqHigh) {
        if (!c._zqPk || c._zqPk._zqCtx !== audioCtx) c._zqPk = makeTap(c.eqHigh);
        var p = samplePeak(c._zqPk);
        // tanpa kabel/sumber aktif = tidak ada sinyal di strip (seperti mixer asli)
        hit = !!c.zqPatched && p >= thrCh;
      }
      update('ch' + ch, hit, nowMs);
    });
    var mHit = false;
    if (dsp.splitter) {
      if (!masterTap || masterTap.L._zqCtx !== audioCtx) {
        masterTap = { L: makeTap(dsp.splitter, 0), R: makeTap(dsp.splitter, 1) };
      }
      mHit = Math.max(samplePeak(masterTap.L), samplePeak(masterTap.R)) >= thrMaster;
    }
    update('master', mHit, nowMs);
  }

  function loop() {
    try { tick(); } catch (e) { console.error('ZQ peak:', e); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
