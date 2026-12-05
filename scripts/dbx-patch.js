
/* ZQ_DBX160A_PATCH: dbx 160A mengikuti hardware - ratio 1:1..inf..-1:1 (INFINITY+), SLAVE, DISPLAY INPUT/OUTPUT, 3 LED threshold, 19 LED level, 12 LED G/R */
(function () {
  'use strict';
  var LVL = [-40, -30, -20, -15, -10, -8, -6, -5, -4, -3, -2, -1, 0, 1, 2, 4, 6, 10, 20];
  var GRS = [40, 30, 20, 15, 10, 8, 6, 5, 4, 3, 2, 1];
  var SLOPES = [1, 1 / 2, 1 / 3, 1 / 4, 1 / 6, 1 / 10, 0, -1 / 5, -1 / 2, -1]; // 1:1 2:1 3:1 4:1 6:1 10:1 inf -5:1 -2:1 -1:1
  var DEF_POS = 3 / 9;      // 4:1
  var METER_CAL_DB = 0;     // kalibrasi meter (hardware: trimpot belakang). 0 = skala meter langsung dBu
  var OE_HALF = 10;         // setengah lebar OverEasy (dB), harus sama dengan lebar knee worklet (20 dB)
  var lvlDots = [], grDots = [], dispLvl = -90, lastT = 0;

  function $(id) { return document.getElementById(id); }

  function ratioFromPos(p) {
    p = Math.max(0, Math.min(1, p));
    var u = p * 9, k = Math.min(8, Math.floor(u)), f = u - k;
    var s = SLOPES[k] + (SLOPES[k + 1] - SLOPES[k]) * f, R, label;
    if (Math.abs(s) < 0.01) { R = 100; label = '\u221E : 1'; }
    else {
      R = 1 / s;
      if (R >= 19.5) { R = 100; label = '\u221E : 1'; }
      else label = (R < 0 ? '-' : '') + Math.abs(R).toFixed(1) + ' : 1';
    }
    return { R: R, label: label };
  }

  var origApply = window.applyDbxParameters;
  window.applyDbxParameters = function () {
    var n = (typeof dsp !== 'undefined') ? dsp.compressor : null;
    if (typeof audioCtx === 'undefined' || !audioCtx || !n) return;
    if (!n.parameters) return origApply.apply(this, arguments); // fallback: kompresor native
    var now = audioCtx.currentTime, d = state.dbx, on = state.compressorOn, comp = on && !d.slave;
    n.threshold.setTargetAtTime(comp ? d.threshold : 0, now, 0.015);
    n.ratio.setTargetAtTime(comp ? d.ratio : 1, now, 0.015);
    n.knee.setTargetAtTime(d.overEasy ? 18 : 0, now, 0.015);
    dsp.compMakeupGain.gain.setTargetAtTime(on ? dbToGain(d.outputGain) : 1, now, 0.015);
  };

  function paintStatic() {
    var d = state.dbx, s = $('zq-dbx-slave-led'), i = $('zq-dbx-led-in'), o = $('zq-dbx-led-out');
    if (s) { s.style.background = d.slave ? '#f59e0b' : '#451a03'; s.style.boxShadow = d.slave ? '0 0 5px #f59e0b' : ''; }
    if (i) { i.style.background = d.display === 'in' ? '#34d399' : '#052e16'; i.style.boxShadow = d.display === 'in' ? '0 0 5px #34d399' : ''; }
    if (o) { o.style.background = d.display === 'out' ? '#34d399' : '#052e16'; o.style.boxShadow = d.display === 'out' ? '0 0 5px #34d399' : ''; }
  }

  window.toggleDbxSlave = function () {
    state.dbx.slave = !state.dbx.slave;
    paintStatic();
    window.applyDbxParameters();
    if (typeof showToast === 'function') showToast('dbx 160A SLAVE: ' + (state.dbx.slave ? 'ON (tidak ada unit MASTER terhubung, tanpa gain reduction)' : 'OFF (MASTER)'));
  };

  window.toggleDbxDisplay = function () {
    state.dbx.display = state.dbx.display === 'in' ? 'out' : 'in';
    paintStatic();
    if (typeof showToast === 'function') showToast('dbx 160A DISPLAY: ' + (state.dbx.display === 'in' ? 'INPUT' : 'OUTPUT'));
  };

  function grid19(box, count, cls) {
    var dots = [], i, cell, dot;
    box.className = '';
    box.style.cssText = 'display:grid;grid-template-columns:repeat(19,12px);';
    box.innerHTML = '';
    for (i = 0; i < 19; i++) {
      cell = document.createElement('span');
      cell.style.cssText = 'width:12px;height:10px;display:flex;align-items:center;justify-content:center;';
      if (i < count) {
        dot = document.createElement('span');
        dot.className = cls;
        dot.style.cssText = 'width:8px;height:8px;border-radius:50%;background:#27272a;';
        cell.appendChild(dot);
        dots.push(dot);
      }
      box.appendChild(cell);
    }
    return dots;
  }

  function setup() {
    var lc = $('dbx-level-leds'), gc = $('dbx-gr-leds'), below = $('dbx-led-below'), above = $('dbx-led-above'), byp = $('dbx-bypass-led');
    if (!lc || !gc || !below || !above || !byp) return;
    var d = state.dbx, old;
    if (typeof d.slave !== 'boolean') d.slave = false;
    if (d.display !== 'out') d.display = 'in';
    if (typeof d.ratioPos !== 'number') d.ratioPos = DEF_POS;

    // meter: 19 LED level + 12 LED G/R, satu skala cetak bersama
    lvlDots = grid19(lc, 19, 'zq-dbx-lvl');
    grDots = grid19(gc, 12, 'zq-dbx-gr');
    old = $('zq-dbx-scale'); if (old) old.remove();
    var sr = document.createElement('div'), sp = document.createElement('span'), g = document.createElement('div');
    sr.id = 'zq-dbx-scale'; sr.className = 'flex items-center gap-1';
    sp.className = 'w-9';
    g.style.cssText = 'display:grid;grid-template-columns:repeat(19,12px);font-size:5px;line-height:6px;color:#a1a1aa;font-family:monospace;text-align:center;';
    LVL.forEach(function (v) {
      var s = document.createElement('span');
      s.style.cssText = 'width:12px;white-space:nowrap;overflow:visible;';
      s.textContent = v > 0 ? '+' + v : String(v);
      g.appendChild(s);
    });
    sr.appendChild(sp); sr.appendChild(g);
    lc.parentNode.after(sr);

    // lebarkan panel supaya tombol baru muat (overflow-x-auto induknya sudah ada)
    var panel = lc.closest('.min-w-\\[860px\\]');
    if (panel) panel.style.minWidth = '1180px';

    // switch DISPLAY (INPUT/OUTPUT) + 2 LED
    old = $('zq-dbx-display'); if (old) old.remove();
    var col = lc.parentNode.parentNode, db = document.createElement('div');
    db.id = 'zq-dbx-display';
    db.className = 'flex flex-col items-center border-l border-zinc-800 pl-3 shrink-0';
    db.innerHTML =
      '<div class="flex items-center gap-1" style="font-size:6px;color:#a1a1aa;font-family:monospace;"><span id="zq-dbx-led-in" style="width:8px;height:8px;border-radius:50%;"></span>INPUT</div>' +
      '<button type="button" id="zq-dbx-display-btn" class="w-4 h-4 rounded-full bg-zinc-800 border-2 border-zinc-600 hover:border-zinc-400 shadow-inner" style="margin:3px 0;"></button>' +
      '<div class="flex items-center gap-1" style="font-size:6px;color:#a1a1aa;font-family:monospace;"><span id="zq-dbx-led-out" style="width:8px;height:8px;border-radius:50%;"></span>OUTPUT</div>' +
      '<span class="text-[7px] font-mono-tech font-bold text-zinc-400 mt-1">DISPLAY</span>';
    col.parentNode.insertBefore(db, col);
    $('zq-dbx-display-btn').onclick = window.toggleDbxDisplay;

    // switch SLAVE di antara BYPASS dan OVEREASY
    old = $('zq-dbx-slave'); if (old) old.remove();
    var bb = byp.closest('button'), sb = document.createElement('button');
    sb.id = 'zq-dbx-slave'; sb.type = 'button'; sb.className = bb.className;
    sb.innerHTML =
      '<span id="zq-dbx-slave-led" class="w-2 h-2 rounded-full mb-1" style="border:1px solid #78350f;"></span>' +
      '<span class="w-4 h-4 rounded-full bg-zinc-800 border-2 border-zinc-600 group-hover:border-zinc-400 shadow-inner"></span>' +
      '<span class="text-[7px] font-mono-tech font-bold text-zinc-400 mt-1">SLAVE</span>';
    sb.onclick = window.toggleDbxSlave;
    bb.after(sb);

    // LED threshold ketiga (amber = daerah OverEasy) di antara BELOW dan ABOVE
    old = $('zq-dbx-oe-row'); if (old) old.remove();
    var rb = below.parentNode, ro = document.createElement('div');
    ro.id = 'zq-dbx-oe-row'; ro.className = rb.className; ro.title = 'OverEasy region';
    ro.innerHTML = '<span id="zq-dbx-led-oe" class="w-2 h-2 rounded-full"></span><span></span>';
    rb.after(ro);

    // knob RATIO: 1:1 .. inf:1 .. -1:1
    bindGenericKnob('dbx-knob-ratio', 0, 1, d.ratioPos, DEF_POS, function (p) {
      d.ratioPos = p;
      var r = ratioFromPos(p);
      d.ratio = r.R;
      $('dbx-val-ratio').textContent = r.label;
      window.applyDbxParameters();
    });
    var r0 = ratioFromPos(d.ratioPos);
    d.ratio = r0.R;
    $('dbx-val-ratio').textContent = r0.label;

    paintStatic();
    window.applyDbxParameters();
  }

  function led(el, on, c, off) {
    if (!el) return;
    el.style.background = on ? c : off;
    el.style.boxShadow = on ? '0 0 4px ' + c : '';
  }

  function loop(t) {
    requestAnimationFrame(loop);
    var dt = lastT ? Math.min(0.1, Math.max(0.001, (t - lastT) / 1000)) : 0.016, i;
    lastT = t;
    if (!lvlDots.length) return;
    var d = state.dbx, n = (typeof dsp !== 'undefined') ? dsp.compressor : null;
    var live = typeof audioCtx !== 'undefined' && audioCtx && audioCtx.state === 'running' && n;
    var lvlIn = -90, gr = 0;
    if (live) {
      if (n.gr !== undefined) { lvlIn = n.lvl; gr = (state.compressorOn && !d.slave) ? n.gr : 0; }
      else { gr = state.compressorOn ? -(n.reduction || 0) : 0; }
    }
    if (gr < 0) gr = 0;
    var lvlOut = state.compressorOn ? lvlIn - gr + d.outputGain : lvlIn;
    var shown = (d.display === 'in' ? lvlIn : lvlOut) + METER_CAL_DB;
    dispLvl = shown > dispLvl ? shown : Math.max(shown, dispLvl - 50 * dt);

    for (i = 0; i < lvlDots.length; i++) {
      led(lvlDots[i], dispLvl >= LVL[i], LVL[i] <= 0 ? '#22c55e' : LVL[i] <= 4 ? '#facc15' : '#ef4444', '#27272a');
    }
    for (i = 0; i < grDots.length; i++) {
      led(grDots[i], gr >= GRS[i], '#ef4444', '#450a0a');
    }

    var o = lvlIn - d.threshold, below, amber, above;
    if (d.overEasy) { below = o < -OE_HALF; amber = Math.abs(o) <= OE_HALF; above = o > OE_HALF; }
    else { below = o < 0; amber = false; above = o >= 0; }
    led($('dbx-led-below'), below, '#34d399', '#052e16');
    led($('zq-dbx-led-oe'), amber, '#f59e0b', '#451a03');
    led($('dbx-led-above'), above, '#ef4444', '#450a0a');
  }

  var origInitRack = window.initOutboardRackUI;
  window.initOutboardRackUI = function () {
    var r = origInitRack.apply(this, arguments);
    try { setup(); } catch (e) { console.error('ZQ_DBX160A_PATCH setup gagal:', e); }
    return r;
  };
  try { setup(); } catch (e) { console.error('ZQ_DBX160A_PATCH setup gagal:', e); }
  window.ZQ_DBX160A = { ratioFromPos: ratioFromPos };
  requestAnimationFrame(loop);
})();
