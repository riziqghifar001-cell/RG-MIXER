
    const DN360_FREQS = [
      25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200,
      250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000,
      2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000
    ];

    const SPX990_PRESETS = [
      { num: '88', name: 'AMBIENCE', sub: 'Reverb2', detail: 'C40  C41  C22  C21', time: 0.24, fb: 0.36 },
      { num: '01', name: 'HALL REVERB', sub: 'LargeHall', detail: 'REV 2.4s • PRE 28ms', time: 0.38, fb: 0.48 },
      { num: '02', name: 'VOCAL PLATE', sub: 'Plate1', detail: 'REV 1.6s • HI-DAMP 8k', time: 0.29, fb: 0.40 },
      { num: '03', name: 'STEREO DELAY', sub: 'TempoDly', detail: 'DLY 360ms • FB 35%', time: 0.36, fb: 0.35 },
      { num: '04', name: 'SYMPHONIC', sub: 'Chorus', detail: 'MOD 0.8Hz • DEPTH 45%', time: 0.032, fb: 0.25 }
    ];

    const state = {
      audioStarted: false,
      activeTab: 'mixer',
      eqxBypass: false,
      compressorOn: false,
      reverbOn: false,
      dbx: {
        threshold: -18,
        ratio: 4,
        outputGain: 2,
        overEasy: true
      },
      spx: {
        presetIdx: 0,
        inputLevel: 0.85,
        wetMix: 0.45
      },
      outputSinkId: 'default',
      outputDeviceLabel: 'Default playback device',
      outputLevel: 1.0,
      selectedJack: null,
      focusedTarget: 'ch1',
      rearZoom: 1,
      hardwareDevices: {
        inputs: [],
        outputs: []
      },
      unitPower: {
        'pwr-unit1': true,
        'pwr-unit2': true
      },
      dn360: {
        a: { scale: 12, hpf30: false, levelDb: 0, bands: new Array(30).fill(0) },
        b: { scale: 12, hpf30: false, levelDb: 0, bands: new Array(30).fill(0) }
      },
      cables: [
        { from: 'src_ch1', to: 'mix_line1', color: '#f59e0b' },
        { from: 'src_ch2', to: 'mix_line2', color: '#f59e0b' },
        { from: 'mix_ins1_send', to: 'eqx_a_in', color: '#38bdf8' },
        { from: 'eqx_a_out', to: 'mix_ins1_ret', color: '#a855f7' },
        { from: 'mix_aux1_out', to: 'spx_in', color: '#fb7185' },
        { from: 'spx_out_l', to: 'mix_ret_l', color: '#2dd4bf' },
        { from: 'spx_out_r', to: 'mix_ret_r', color: '#2dd4bf' },
        { from: 'mix_out_l', to: 'sys_in_l', color: '#22c55e' },
        { from: 'mix_out_r', to: 'sys_in_r', color: '#22c55e' }
      ],      channels: {
        1: {
          gain: 0, high: 0, hiMidFreq: 3000, hiMidGain: 0, loMidFreq: 400, loMidGain: 0, low: 0, aux1: -60, aux2: -60, pan: 0,
          faderDb: 0, mute: false, solo: false, source: 'internal', inputDeviceId: 'default'
        },
        2: {
          gain: 0, high: 0, hiMidFreq: 3000, hiMidGain: 0, loMidFreq: 400, loMidGain: 0, low: 0, aux1: -60, aux2: -60, pan: 0,
          faderDb: 0, mute: false, solo: false, source: 'internal', inputDeviceId: 'default'
        }
      },
      master: {
        faderDb: 0
      }
    };

    let audioCtx = null;
    const dsp = {
      ch: { 1: {}, 2: {} },
      masterGain: null,
      outputLevelGain: null,
      compressor: null,
      compMakeupGain: null,
      reverbInputGain: null,
      reverbDelay: null,
      reverbFeedback: null,
      reverbWet: null,
      splitter: null,
      analyserL: null,
      analyserR: null,
      analyserSpectrum: null,
      internalTimer: null
    };

    function initUI() {
      const knobSpecs = [
        { key: 'gain', label: 'GAIN', min: -60, max: 20, defaultVal: 0, unit: ' dB', leftTag: '-60', rightTag: '+20' },
        { key: 'high', label: 'HIGH', min: -15, max: 15, defaultVal: 0, unit: ' dB', leftTag: '-15', rightTag: '+15' },
        { key: 'hiMidFreq', label: 'H-MID FRQ', min: 600, max: 10000, defaultVal: 3000, unit: 'Hz', leftTag: '600', rightTag: '10k' },
        { key: 'hiMidGain', label: 'H-MID GN',  min: -15, max: 15, defaultVal: 0, unit: ' dB', leftTag: '-15', rightTag: '+15' },
        { key: 'loMidFreq', label: 'L-MID FRQ', min: 80, max: 1600, defaultVal: 400, unit: 'Hz', leftTag: '80', rightTag: '1k6' },
        { key: 'loMidGain', label: 'L-MID GN',  min: -15, max: 15, defaultVal: 0, unit: ' dB', leftTag: '-15', rightTag: '+15' },
        { key: 'low',  label: 'LOW',  min: -15, max: 15, defaultVal: 0, unit: ' dB', leftTag: '-15', rightTag: '+15' },
        { key: 'aux1', label: 'AUX 1', min: -60, max: 10, defaultVal: -60, unit: ' dB', leftTag: '-60', rightTag: '+10' },
        { key: 'aux2', label: 'AUX 2', min: -60, max: 10, defaultVal: -60, unit: ' dB', leftTag: '-60', rightTag: '+10' },
        { key: 'pan',  label: 'PAN',  min: -1, max: 1, defaultVal: 0, unit: '', leftTag: 'L', rightTag: 'R' }
      ];

      [1, 2].forEach(ch => {
        const container = document.getElementById(`knobs-ch${ch}`);
        container.innerHTML = '';
        knobSpecs.forEach(spec => {
          container.appendChild(createRotaryKnob(ch, spec, state.channels[ch][spec.key]));
        });

        const faderBox = document.getElementById(`fader-box-${ch}`);
        faderBox.innerHTML = '';
        faderBox.appendChild(
          createVerticalFader(`ch${ch}`, state.channels[ch].faderDb, false, (db) => {
            state.channels[ch].faderDb = db;
            applyChannelGain(ch);
          })
        );
      });

      const masterBox = document.getElementById('fader-box-master');
      masterBox.innerHTML = '';
      masterBox.appendChild(
        createVerticalFader('master', state.master.faderDb, true, (db) => {
          state.master.faderDb = db;
          applyMasterGain();
        })
      );

      ['vu-left', 'vu-right'].forEach(id => {
        const col = document.getElementById(id);
        col.innerHTML = '';
        for (let i = 0; i < 24; i++) {
          const seg = document.createElement('div');
          seg.className = 'vu-seg flex-1 rounded-[2px] bg-zinc-900 transition-colors duration-75';
          col.appendChild(seg);
        }
      });

      initOutboardRackUI();
      renderSourceLists();
      renderOutputDevices();
      applyFocusTargetUI();
      renderDN360();
      updatePatchStatus();
      scanAudioHardware(false);
    }

    function initOutboardRackUI() {
      // Build dbx 160A LEDs
      const lvlContainer = document.getElementById('dbx-level-leds');
      const grContainer = document.getElementById('dbx-gr-leds');
      lvlContainer.innerHTML = '';
      grContainer.innerHTML = '';
      for (let i = 0; i < 12; i++) {
        const lDot = document.createElement('span');
        lDot.className = 'dbx-lvl-dot w-2 h-2 rounded-full bg-zinc-800';
        lvlContainer.appendChild(lDot);

        const gDot = document.createElement('span');
        gDot.className = 'dbx-gr-dot w-2 h-2 rounded-full bg-red-950';
        grContainer.appendChild(gDot);
      }

      // Build SPX990 L/R LEDs
      ['spx-led-l', 'spx-led-r'].forEach(id => {
        const el = document.getElementById(id);
        el.innerHTML = '';
        for (let i = 0; i < 8; i++) {
          const d = document.createElement('span');
          d.className = 'spx-mtr-dot w-1.5 h-2 rounded-xs bg-zinc-800';
          el.appendChild(d);
        }
      });

      // Bind dbx 160A interactive knobs
      bindGenericKnob('dbx-knob-thresh', -40, 20, state.dbx.threshold, -18, (val) => {
        state.dbx.threshold = val;
        document.getElementById('dbx-val-thresh').textContent = `${val > 0 ? '+' : ''}${val.toFixed(0)} dBu`;
        applyDbxParameters();
      });

      bindGenericKnob('dbx-knob-ratio', 1, 20, state.dbx.ratio, 4, (val) => {
        state.dbx.ratio = val;
        document.getElementById('dbx-val-ratio').textContent = val >= 19.5 ? '∞ : 1' : `${val.toFixed(1)} : 1`;
        applyDbxParameters();
      });

      bindGenericKnob('dbx-knob-gain', -20, 20, state.dbx.outputGain, 2, (val) => {
        state.dbx.outputGain = val;
        document.getElementById('dbx-val-gain').textContent = `${val > 0 ? '+' : ''}${val.toFixed(1)} dB`;
        applyDbxParameters();
      });

      // Bind SPX990 interactive knobs
      bindGenericKnob('spx-knob-input', 0, 100, state.spx.inputLevel * 100, 85, (val) => {
        state.spx.inputLevel = val / 100;
        document.getElementById('spx-val-input').textContent = `${Math.round(val)}%`;
        applySpxParameters();
      });

      bindGenericKnob('spx-knob-mix', 0, 100, state.spx.wetMix * 100, 45, (val) => {
        state.spx.wetMix = val / 100;
        updateSpxLcd();
        applySpxParameters();
      });

      updateSpxLcd();
    }

    function bindGenericKnob(elId, min, max, initialVal, defaultVal, onChange) {
      const el = document.getElementById(elId);
      if (!el) return;
      let current = initialVal;
      let startY = 0;
      let startVal = initialVal;

      function updateAngle(v) {
        const norm = (v - min) / (max - min);
        const deg = -135 + norm * 270;
        el.style.transform = `rotate(${deg}deg)`;
      }
      updateAngle(current);

      el.onpointerdown = (e) => {
        e.preventDefault();
        el.setPointerCapture(e.pointerId);
        startY = e.clientY;
        startVal = current;
      };
      el.onpointermove = (e) => {
        if (!el.hasPointerCapture(e.pointerId)) return;
        const delta = startY - e.clientY;
        current = Math.max(min, Math.min(max, startVal + (delta / 110) * (max - min)));
        updateAngle(current);
        onChange(current);
      };
      el.ondblclick = () => {
        current = defaultVal;
        updateAngle(current);
        onChange(current);
      };
    }

    function setUnityFlatAll() {
      [1, 2].forEach(ch => {
        Object.assign(state.channels[ch], {
          gain: 0, high: 0, hiMidFreq: 3000, hiMidGain: 0, loMidFreq: 400, loMidGain: 0, low: 0, aux1: -60, aux2: -60, pan: 0, faderDb: 0
        });
        ['gain', 'high', 'hiMidFreq', 'hiMidGain', 'loMidFreq', 'loMidGain', 'low', 'aux1', 'aux2', 'pan'].forEach(k => {
          updateChannelDSPParam(ch, k, state.channels[ch][k]);
        });
        applyChannelGain(ch);
      });
      state.master.faderDb = 0;
      applyMasterGain();
      state.outputLevel = 1.0;
      document.getElementById('level-output-slider').value = 100;
      setOutputLevel(100);
      resetEqx();
      initUI();
      showToast('Semua parameter diset ke UNITY FLAT 0.0 dB (suara persis sumber)');
    }

    function createRotaryKnob(ch, spec, initialVal) {
      const wrap = document.createElement('div');
      wrap.className = ['gain', 'high', 'low', 'pan'].includes(spec.key) ? 'col-span-2 flex flex-col items-center w-full' : 'flex flex-col items-center w-full';

      const title = document.createElement('span');
      title.className = 'text-[9px] sm:text-[10px] font-bold tracking-wider text-zinc-400 mb-0.5';
      title.textContent = spec.label;
      wrap.appendChild(title);

      const dialRow = document.createElement('div');
      dialRow.className = 'flex items-center justify-center gap-1 touch-control cursor-ns-resize';

      const leftLbl = document.createElement('span');
      leftLbl.className = 'text-[8px] font-mono-tech text-zinc-500 w-4 text-right';
      leftLbl.textContent = spec.leftTag;

      const rightLbl = document.createElement('span');
      rightLbl.className = 'text-[8px] font-mono-tech text-zinc-500 w-4 text-left';
      rightLbl.textContent = spec.rightTag;

      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('viewBox', '0 0 64 64');
      svg.setAttribute('class', 'analog-knob w-10 h-10 sm:w-11 sm:h-11 overflow-visible');

      const uid = `knob_${ch}_${spec.key}`;
      const defs = document.createElementNS(svgNS, 'defs');
      defs.innerHTML = `
        <linearGradient id="${uid}_skirt" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#515653" />
          <stop offset="18%" stop-color="#252a29" />
          <stop offset="52%" stop-color="#090c0c" />
          <stop offset="82%" stop-color="#303533" />
          <stop offset="100%" stop-color="#090b0b" />
        </radialGradient>
        <radialGradient id="${uid}_cap" cx="31%" cy="23%" r="82%">
          <stop offset="0%" stop-color="#fff9e9" />
          <stop offset="28%" stop-color="#e4dcc9" />
          <stop offset="66%" stop-color="#a39f91" />
          <stop offset="91%" stop-color="#68675f" />
          <stop offset="100%" stop-color="#393a36" />
        </radialGradient>
        <linearGradient id="${uid}_hub" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#fff5d8" />
          <stop offset="42%" stop-color="#b29a66" />
          <stop offset="100%" stop-color="#443b28" />
        </linearGradient>
        <filter id="${uid}_shadow" x="-35%" y="-35%" width="180%" height="190%">
          <feDropShadow dx="1.2" dy="2.8" stdDeviation="2.4" flood-color="#000000" flood-opacity="0.9" />
        </filter>
        <clipPath id="${uid}_faceClip">
          <circle cx="32" cy="32" r="14.35" />
        </clipPath>
        <linearGradient id="${uid}_grain" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.12" />
          <stop offset="50%" stop-color="#ffffff" stop-opacity="0.025" />
          <stop offset="100%" stop-color="#101312" stop-opacity="0.13" />
        </linearGradient>
      `;
      svg.appendChild(defs);

      const addSvg = (tag, attrs, parent = svg) => {
        const element = document.createElementNS(svgNS, tag);
        Object.entries(attrs).forEach(([name, value]) => element.setAttribute(name, String(value)));
        parent.appendChild(element);
        return element;
      };

      const bgArc = document.createElementNS(svgNS, 'path');
      bgArc.setAttribute('d', describeArc(32, 32, 27.5, -135, 135));
      bgArc.setAttribute('fill', 'none');
      bgArc.setAttribute('stroke', '#171a19');
      bgArc.setAttribute('stroke-width', '2.4');
      bgArc.setAttribute('stroke-linecap', 'round');

      const valArc = document.createElementNS(svgNS, 'path');
      valArc.setAttribute('fill', 'none');
      valArc.setAttribute('stroke', '#c8aa72');
      valArc.setAttribute('stroke-width', '2.4');
      valArc.setAttribute('stroke-linecap', 'round');

      addSvg('path', { d: describeArc(32, 32, 27.5, -135, 135), fill: 'none', stroke: '#69532f', 'stroke-width': '0.55', 'stroke-linecap': 'round', opacity: '0.8' });

      svg.appendChild(bgArc);
      svg.appendChild(valArc);

      for (let index = 0; index <= 10; index++) {
        const angle = (-135 + index * 27 - 90) * Math.PI / 180;
        const major = index % 2 === 0;
        const inner = major ? 22.4 : 23.2;
        const outer = major ? 25.1 : 24.9;
        addSvg('line', {
          x1: 32 + Math.cos(angle) * inner,
          y1: 32 + Math.sin(angle) * inner,
          x2: 32 + Math.cos(angle) * outer,
          y2: 32 + Math.sin(angle) * outer,
          stroke: major ? '#d2c19b' : '#858a85',
          'stroke-width': major ? '0.9' : '0.55',
          'stroke-linecap': 'round',
          opacity: major ? '0.8' : '0.48'
        });
      }

      addSvg('circle', { cx: '32', cy: '32', r: '21.5', fill: `url(#${uid}_skirt)`, stroke: '#080a0a', 'stroke-width': '1.1', filter: `url(#${uid}_shadow)` });
      addSvg('circle', { cx: '32', cy: '32', r: '20.8', fill: 'none', stroke: '#a7ada8', 'stroke-width': '0.65', 'stroke-opacity': '0.62' });

      for (let index = 0; index < 36; index++) {
        const angle = index * Math.PI * 2 / 36;
        const inner = 15.8;
        const outer = 20.25;
        addSvg('line', {
          x1: 32 + Math.cos(angle) * inner,
          y1: 32 + Math.sin(angle) * inner,
          x2: 32 + Math.cos(angle) * outer,
          y2: 32 + Math.sin(angle) * outer,
          stroke: index % 2 === 0 ? '#c1ad80' : '#030505',
          'stroke-width': index % 2 === 0 ? '0.55' : '0.7',
          'stroke-linecap': 'butt',
          opacity: index % 2 === 0 ? '0.6' : '0.8'
        });
      }

      addSvg('circle', { cx: '32', cy: '32', r: '15.55', fill: '#171611', stroke: '#d0b475', 'stroke-width': '0.7', 'stroke-opacity': '0.9' });
      addSvg('circle', { cx: '32', cy: '32', r: '14.8', fill: `url(#${uid}_cap)`, stroke: '#3f3828', 'stroke-width': '0.7' });
      addSvg('circle', { cx: '32', cy: '32', r: '14.15', fill: 'none', stroke: '#f5e8c7', 'stroke-width': '0.35', 'stroke-opacity': '0.3' });

      const grain = addSvg('g', { 'clip-path': `url(#${uid}_faceClip)` });
      for (let index = 0; index < 13; index++) {
        const y = 19 + index * 2.15;
        addSvg('line', {
          x1: '17',
          y1: y,
          x2: '47',
          y2: y,
          stroke: index % 2 === 0 ? '#ffffff' : '#171b19',
          'stroke-width': '0.35',
          opacity: index % 2 === 0 ? '0.11' : '0.07'
        }, grain);
      }
      addSvg('circle', { cx: '32', cy: '32', r: '14.2', fill: `url(#${uid}_grain)`, 'clip-path': `url(#${uid}_faceClip)` });
      addSvg('path', { d: 'M 22 25 A 13 13 0 0 1 35 19', fill: 'none', stroke: '#ffffff', 'stroke-width': '0.75', 'stroke-linecap': 'round', opacity: '0.3' });

      const pointer = addSvg('g', {});
      addSvg('line', { x1: '32', y1: '30', x2: '32', y2: '17.5', stroke: '#171a18', 'stroke-width': '3.2', 'stroke-linecap': 'round' }, pointer);
      addSvg('line', { x1: '32', y1: '29.5', x2: '32', y2: '18', stroke: '#fffdf5', 'stroke-width': '1.35', 'stroke-linecap': 'round' }, pointer);
      addSvg('circle', { cx: '32', cy: '32', r: '2.5', fill: `url(#${uid}_hub)`, stroke: '#252a28', 'stroke-width': '0.55' });
      addSvg('circle', { cx: '32', cy: '32', r: '0.8', fill: '#f5f2e9', opacity: '0.85' });

      svg.appendChild(pointer);

      dialRow.appendChild(leftLbl);
      dialRow.appendChild(svg);
      dialRow.appendChild(rightLbl);
      wrap.appendChild(dialRow);

      const readout = document.createElement('span');
      readout.className = 'text-[9px] sm:text-[10px] font-mono-tech font-bold text-zinc-200 mt-0.5';
      wrap.appendChild(readout);

      function updateVisual(val) {
        const norm = (val - spec.min) / (spec.max - spec.min);
        const angle = -135 + norm * 270;
        pointer.setAttribute('transform', `rotate(${angle} 32 32)`);

        if (spec.key === 'aux1' || spec.key === 'aux2' || spec.key === 'gain') {
          const startAng = -135;
          if (angle > startAng + 1) {
            valArc.setAttribute('d', describeArc(32, 32, 26, startAng, angle));
          } else {
            valArc.setAttribute('d', '');
          }
        } else {
          if (Math.abs(angle) > 1) {
            valArc.setAttribute('d', describeArc(32, 32, 26, Math.min(0, angle), Math.max(0, angle)));
          } else {
            valArc.setAttribute('d', '');
          }
        }

        if (spec.key === 'pan') {
          if (Math.abs(val) < 0.04) readout.textContent = 'C';
          else readout.textContent = val < 0 ? `L${Math.round(Math.abs(val) * 100)}` : `R${Math.round(val * 100)}`;
        } else if (spec.key === 'hiMidFreq' || spec.key === 'loMidFreq') { readout.textContent = val >= 1000 ? (val / 1000).toFixed(2) + 'kHz' : Math.round(val) + 'Hz'; } else if ((spec.key === 'aux1' || spec.key === 'aux2') && val <= -59) {
          readout.textContent = 'OFF';
        } else {
          const sign = val > 0 ? '+' : '';
          readout.textContent = `${sign}${val.toFixed(1)}${spec.unit}`;
        }
      }

      updateVisual(initialVal);

      let startY = 0;
      let startVal = initialVal;

      dialRow.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        dialRow.setPointerCapture(e.pointerId);
        startY = e.clientY;
        startVal = state.channels[ch][spec.key];
      });

      dialRow.addEventListener('pointermove', (e) => {
        if (!dialRow.hasPointerCapture(e.pointerId)) return;
        const deltaY = startY - e.clientY;
        const range = spec.max - spec.min;
        let next = startVal + (deltaY / 130) * range;
        next = Math.max(spec.min, Math.min(spec.max, next));
        state.channels[ch][spec.key] = next;
        updateVisual(next);
        updateChannelDSPParam(ch, spec.key, next);
      });

      dialRow.addEventListener('dblclick', () => {
        state.channels[ch][spec.key] = spec.defaultVal;
        updateVisual(spec.defaultVal);
        updateChannelDSPParam(ch, spec.key, spec.defaultVal);
      });

      return wrap;
    }

    function createVerticalFader(id, initialDb, isMaster, onChange) {
      const wrapper = document.createElement('div');
      wrapper.className = 'flex flex-col items-center select-none w-full';

      const trackBox = document.createElement('div');
      trackBox.className = 'm32-fader-well relative w-full max-w-[92px] h-[188px] sm:h-[208px] rounded-xl flex items-center justify-center touch-control cursor-ns-resize px-1.5';

      const m32Scale = [
        { db: 10, label: '10' },
        { db: 5,  label: '5'  },
        { db: 0,  label: '0'  },
        { db: -5, label: '5'  },
        { db: -10, label: '10' },
        { db: -20, label: '20' },
        { db: -30, label: '30' },
        { db: -40, label: '40' },
        { db: -50, label: '50' },
        { db: -60, label: '∞'  }
      ];

      function dbToNorm(db) { return Math.max(0, Math.min(1, (db + 60) / 70)); }
      function normToDb(norm) { return norm * 70 - 60; }

      const capHeight = 48;
      const topPad = 14;
      const bottomPad = 14;

      m32Scale.forEach(item => {
        const norm = dbToNorm(item.db);
        const pct = (1 - norm);

        const row = document.createElement('div');
        row.className = 'absolute left-1.5 right-1.5 flex items-center justify-between pointer-events-none';
        row.style.top = `calc(${topPad + capHeight / 2}px + ${pct} * (100% - ${topPad + bottomPad + capHeight}px))`;
        row.style.transform = 'translateY(-50%)';

        const isUnity = item.db === 0;
        const tickColor = isUnity ? 'bg-amber-400' : 'bg-zinc-200/85';
        const textColor = isUnity ? 'text-amber-400 font-black' : 'text-zinc-300 font-bold';

        row.innerHTML = `
          <div class="flex items-center gap-1">
            <span class="w-2.5 h-[1.5px] ${tickColor}"></span>
            <span class="text-[7px] font-mono-tech ${textColor} leading-none">${item.label}</span>
          </div>
          <div class="flex items-center gap-1">
            <span class="text-[7px] font-mono-tech ${textColor} leading-none">${item.label}</span>
            <span class="w-2.5 h-[1.5px] ${tickColor}"></span>
          </div>
        `;
        trackBox.appendChild(row);
      });

      const slot = document.createElement('div');
      slot.className = 'm32-slot-groove w-[5px] rounded-full relative z-10';
      slot.style.height = `calc(100% - ${topPad + bottomPad}px)`;
      trackBox.appendChild(slot);

      const cap = document.createElement('div');
      cap.className = `m32-fader-cap z-20 ${isMaster ? 'm32-fader-cap-master' : ''}`;
      cap.innerHTML = `<div class="m32-fader-line"></div>`;
      trackBox.appendChild(cap);

      const dbLabel = document.createElement('div');
      dbLabel.className = 'text-[10px] font-mono-tech font-bold text-zinc-200 mt-1.5 bg-zinc-950/90 border border-zinc-800 px-2 py-0.5 rounded';

      function setFaderPosition(db) {
        const norm = dbToNorm(db);
        const pct = 1 - norm;
        cap.style.top = `calc(${topPad}px + ${pct} * (100% - ${topPad + bottomPad + capHeight}px))`;
        dbLabel.textContent = db <= -59.5 ? '-∞ dB' : `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
      }

      setFaderPosition(initialDb);

      function handlePointer(clientY) {
        const rect = trackBox.getBoundingClientRect();
        const travelPx = rect.height - (topPad + bottomPad + capHeight);
        const relY = clientY - rect.top - (topPad + capHeight / 2);
        const norm = 1 - Math.max(0, Math.min(1, relY / travelPx));
        const db = normToDb(norm);
        setFaderPosition(db);
        onChange(db);
      }

      trackBox.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        trackBox.setPointerCapture(e.pointerId);
        handlePointer(e.clientY);
      });

      trackBox.addEventListener('pointermove', (e) => {
        if (!trackBox.hasPointerCapture(e.pointerId)) return;
        handlePointer(e.clientY);
      });

      trackBox.addEventListener('dblclick', () => {
        setFaderPosition(0);
        onChange(0);
      });

      wrapper.appendChild(trackBox);
      wrapper.appendChild(dbLabel);
      return wrapper;
    }

    function polarToCartesian(cx, cy, r, angleDeg) {
      const rad = ((angleDeg - 90) * Math.PI) / 180.0;
      return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
    }

    function describeArc(cx, cy, r, startAngle, endAngle) {
      const start = polarToCartesian(cx, cy, r, endAngle);
      const end = polarToCartesian(cx, cy, r, startAngle);
      const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
      return ['M', start.x, start.y, 'A', r, r, 0, largeArcFlag, 0, end.x, end.y].join(' ');
    }

    // =========================================================================
    // WINDOWS DRIVER & VIRTUAL CABLE ENUMERATION
    // =========================================================================
    function classifyDriverBadge(label) {
      const lower = (label || '').toLowerCase();
      if (lower.includes('cable') || lower.includes('vb-audio') || lower.includes('voicemeeter') || lower.includes('virtual')) {
        return 'VIRTUAL';
      }
      if (lower.includes('scarlett') || lower.includes('focusrite') || lower.includes('usb') || lower.includes('orca') || lower.includes('steinberg') || lower.includes('behringer')) {
        return 'USB/PRO';
      }
      return 'AUDIO';
    }

    async function scanAudioHardware(requestPermission = false) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        showToast('Browser ini tidak menyediakan akses perangkat audio. Gunakan browser terbaru melalui HTTPS atau localhost.');
        return;
      }

      if (requestPermission) {
        try {
          const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          tempStream.getTracks().forEach(t => t.stop());
        } catch (err) {
          showToast('Izin mikrofon diperlukan untuk membaca nama perangkat audio');
        }
      }

      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter(d => d.kind === 'audioinput');
      const outputs = devices.filter(d => d.kind === 'audiooutput');

      state.hardwareDevices.inputs = inputs;
      state.hardwareDevices.outputs = outputs;

      document.getElementById('stat-devices').textContent = `${inputs.length} In / ${outputs.length} Out`;

      [1, 2].forEach(ch => {
        const sel = document.getElementById(`hw-in-select-${ch}`);
        const prevVal = state.channels[ch].inputDeviceId;
        sel.innerHTML = '';

        if (inputs.length === 0) {
          const opt = document.createElement('option');
          opt.value = 'default';
          opt.textContent = 'Default input device (Pilih Scan Driver)';
          sel.appendChild(opt);
        } else {
          inputs.forEach((dev, idx) => {
            const opt = document.createElement('option');
            opt.value = dev.deviceId;
            const cleanName = dev.label || `Input Driver #${idx + 1}`;
            const badge = classifyDriverBadge(cleanName);
            opt.textContent = `[${badge}] ${cleanName}`;
            sel.appendChild(opt);
          });
        }

        if ([...sel.options].some(o => o.value === prevVal)) {
          sel.value = prevVal;
        } else if (sel.options.length > 0) {
          state.channels[ch].inputDeviceId = sel.options[0].value;
        }
      });

      const outSel = document.getElementById('hw-out-select');
      const prevSink = state.outputSinkId;
      outSel.innerHTML = '';

      if (outputs.length === 0) {
        const opt = document.createElement('option');
        opt.value = 'default';
        opt.textContent = 'Default playback device';
        outSel.appendChild(opt);
      } else {
        outputs.forEach((dev, idx) => {
          const opt = document.createElement('option');
          opt.value = dev.deviceId;
          const cleanName = dev.label || `Output Driver #${idx + 1}`;
          const badge = classifyDriverBadge(cleanName);
          opt.textContent = `[${badge}] ${cleanName}`;
          outSel.appendChild(opt);
        });
      }

      if ([...outSel.options].some(o => o.value === prevSink)) {
        outSel.value = prevSink;
      }

      renderOutputDevices();
      if (requestPermission) {
        showToast(`Ditemukan ${inputs.length} input dan ${outputs.length} output audio`);
      }
    }

    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {

    }

    function renderSourceLists() {
      const sources = [
        { id: 'internal', label: 'Synth',   icon: '🎵' },
        { id: 'file',     label: 'File',    icon: '📁' },
        { id: 'driver',   label: 'Driver',  icon: '🔌' },
        { id: 'system',   label: 'Capture', icon: '🖥️' }
      ];

      [1, 2].forEach(ch => {
        const container = document.getElementById(`source-list-${ch}`);
        container.innerHTML = '';
        sources.forEach(src => {
          const active = state.channels[ch].source === src.id;
          const btn = document.createElement('button');
          btn.onclick = () => selectChannelSource(ch, src.id);
          btn.className = `flex flex-col items-center justify-center py-1.5 px-1 rounded-lg border text-center transition ${
            active
              ? 'bg-amber-500/20 border-amber-500 text-amber-300 shadow-sm font-extrabold'
              : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:border-zinc-700 font-semibold'
          }`;
          btn.innerHTML = `
            <span class="text-xs leading-none mb-0.5">${src.icon}</span>
            <span class="text-[10px] tracking-tight">${src.label}</span>
          `;
          container.appendChild(btn);
        });

        const hwBox = document.getElementById(`hw-in-box-${ch}`);
        hwBox.classList.toggle('hidden', state.channels[ch].source !== 'driver');
      });
    }

    function renderOutputDevices() {
      const container = document.getElementById('output-device-list');
      container.innerHTML = '';

      const list = state.hardwareDevices.outputs.length > 0
        ? state.hardwareDevices.outputs
        : [{ deviceId: 'default', label: 'Default playback device' }];

      list.forEach((dev, idx) => {
        const label = dev.label || `Output Device #${idx + 1}`;
        const badge = classifyDriverBadge(label);
        const active = state.outputSinkId === dev.deviceId;
        const btn = document.createElement('button');
        btn.onclick = () => {
          document.getElementById('hw-out-select').value = dev.deviceId;
          selectOutputSinkDevice(dev.deviceId);
        };
        btn.className = `flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-left transition ${
          active
            ? 'bg-amber-500/15 border-amber-500 text-zinc-100'
            : 'bg-zinc-900/60 border-zinc-800/90 text-zinc-400 hover:border-zinc-700'
        }`;
        btn.innerHTML = `
          <span class="flex items-center gap-1.5 text-[11px] font-mono-tech truncate pr-2">
            <span class="px-1 py-0.2 rounded text-[8px] font-bold ${
              badge === 'VIRTUAL' ? 'bg-sky-500/20 text-sky-300' :
              badge === 'USB/PRO' ? 'bg-emerald-500/20 text-emerald-300' :
              'bg-zinc-800 text-zinc-300'
            }">${badge}</span>
            <span class="truncate">${label}</span>
          </span>
          <span class="w-2.5 h-2.5 rounded-full shrink-0 ${
            active ? 'bg-amber-400 shadow shadow-amber-400' : 'bg-zinc-700'
          }"></span>
        `;
        container.appendChild(btn);
      });
    }

    async function selectOutputSinkDevice(sinkId) {
      state.outputSinkId = sinkId;
      const outSel = document.getElementById('hw-out-select');
      const selectedOption = outSel.options[outSel.selectedIndex];
      const label = selectedOption ? selectedOption.textContent : sinkId;
      state.outputDeviceLabel = label;

      document.getElementById('info-output-text').textContent = `Output aktif: ${label}`;
      renderOutputDevices();

      if (!audioCtx) initAudioEngine();

      if (typeof audioCtx.setSinkId === 'function') {
        try {
          await audioCtx.setSinkId(sinkId === 'default' ? '' : sinkId);
          showToast(`Output dirutekan ke: ${label}`);
        } catch (err) {
          showToast(`Gagal pindah output: ${err.message}`);
        }
      }
    }

    async function bindHardwareInputDevice(ch, deviceId) {
      state.channels[ch].inputDeviceId = deviceId;
      if (state.channels[ch].source === 'driver') {
        await rebindHardwareInput(ch);
      }
    }

    async function rebindHardwareInput(ch) {
      if (!audioCtx) initAudioEngine();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
        updatePowerUI();
      }

      if (dsp.ch[ch].activeStream) {
        dsp.ch[ch].activeStream.getTracks().forEach(t => t.stop());
        dsp.ch[ch].activeStream = null;
      }
      if (dsp.ch[ch].streamSourceNode) {
        try { dsp.ch[ch].streamSourceNode.disconnect(); } catch (e) {}
        dsp.ch[ch].streamSourceNode = null;
      }

      const rawMode = document.getElementById(`raw-audio-${ch}`).checked;
      const devId = state.channels[ch].inputDeviceId;

      const audioConstraints = {
        echoCancellation: !rawMode,
        noiseSuppression: !rawMode,
        autoGainControl: !rawMode,
        channelCount: 2
      };
      if (devId && devId !== 'default') {
        audioConstraints.deviceId = { exact: devId };
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
        dsp.ch[ch].activeStream = stream;
        const srcNode = audioCtx.createMediaStreamSource(stream);
        dsp.ch[ch].streamSourceNode = srcNode;
        srcNode.connect(dsp.ch[ch].inputBus);

        await scanAudioHardware(false);
        const sel = document.getElementById(`hw-in-select-${ch}`);
        const devLabel = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : 'Audio input device';
        document.getElementById(`ch${ch}-file-name`).textContent = devLabel;
        showToast(`CH ${ch} terhubung ke ${devLabel}`);
      } catch (err) {
        showToast(`Gagal membuka driver input CH ${ch}: ${err.message}`);
      }
    }

    async function toggleAudioEngine() {
      if (!audioCtx) initAudioEngine();
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
        state.audioStarted = true;
      } else if (audioCtx.state === 'running') {
        await audioCtx.suspend();
        state.audioStarted = false;
      }
      updatePowerUI();
    }

    function updatePowerUI() {
      const running = audioCtx && audioCtx.state === 'running';
      const dot = document.getElementById('engine-dot');
      const statusText = document.getElementById('engine-status-text');
      const btn = document.getElementById('btn-power-audio');
      const btnLabel = document.getElementById('btn-power-label');

      if (running) {
        dot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse';
        statusText.textContent = 'DSP LIVE';
        statusText.className = 'text-emerald-400';
        btn.className = 'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-amber-500 hover:bg-amber-400 text-black shadow-lg transition active:scale-95';
        btnLabel.textContent = 'AUDIO AKTIF';
      } else {
        dot.className = 'w-1.5 h-1.5 rounded-full bg-zinc-500';
        statusText.textContent = 'STANDBY';
        statusText.className = 'text-zinc-400';
        btn.className = 'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg transition active:scale-95';
        btnLabel.textContent = 'AKTIFKAN AUDIO';
      }
    }

    function initAudioEngine() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContextClass({ latencyHint: 'interactive' });

      if (typeof audioCtx.setSinkId === 'function' && state.outputSinkId && state.outputSinkId !== 'default') {
        audioCtx.setSinkId(state.outputSinkId).catch(() => {});
      }

      document.getElementById('stat-samplerate').textContent = `${(audioCtx.sampleRate / 1000).toFixed(1)} kHz`;

      dsp.masterGain = audioCtx.createGain();
      const mcWarm = audioCtx.createBiquadFilter();
      mcWarm.type = 'peaking';
      mcWarm.frequency.value = 180;
      mcWarm.Q.value = 0.8;
      mcWarm.gain.value = 1.8;
      const mcPres = audioCtx.createBiquadFilter();
      mcPres.type = 'peaking';
      mcPres.frequency.value = 3200;
      mcPres.Q.value = 1.2;
      mcPres.gain.value = 0.3;
      const mcAir = audioCtx.createBiquadFilter();
      mcAir.type = 'highshelf';
      mcAir.frequency.value = 9000;
      mcAir.gain.value = -1;
      const mcSat = audioCtx.createWaveShaper();
      const satCurve = new Float32Array(65536);
      const satDrive = 1.2;
      for (let i = 0; i < satCurve.length; i++) {
        const x = (i * 2) / satCurve.length - 1;
        satCurve[i] = Math.tanh(x * satDrive) / Math.tanh(satDrive);
      }
      mcSat.curve = satCurve;
      mcSat.oversample = '2x';
      dsp.outputLevelGain = audioCtx.createGain();
      dsp.outputLevelGain.gain.value = state.outputLevel;

      // dbx 160A Dynamics Compressor + Makeup Gain
      dsp.compressor = audioCtx.createDynamicsCompressor();
      dsp.compressor.knee.value = state.dbx.overEasy ? 18 : 0;
      dsp.compressor.threshold.value = 0; // Unity when off
      dsp.compressor.ratio.value = 1;     // 1:1 when off
      dsp.compressor.attack.value = 0.004;
      dsp.compressor.release.value = 0.14;

      dsp.compMakeupGain = audioCtx.createGain();
      dsp.compMakeupGain.gain.value = 1.0;

      // Yamaha SPX990 Multi-FX Bus (Delay / Reverb / Chorus)
      dsp.reverbInputGain = audioCtx.createGain();
      dsp.reverbInputGain.gain.value = state.spx.inputLevel;
      dsp.reverbDelay = audioCtx.createDelay(2.0);
      dsp.reverbDelay.delayTime.value = SPX990_PRESETS[0].time;
      dsp.reverbFeedback = audioCtx.createGain();
      dsp.reverbFeedback.gain.value = SPX990_PRESETS[0].fb;
      dsp.reverbWet = audioCtx.createGain();
      dsp.reverbWet.gain.value = 0.0;

      dsp.reverbInputGain.connect(dsp.reverbDelay);
      dsp.reverbDelay.connect(dsp.reverbFeedback);
      dsp.reverbFeedback.connect(dsp.reverbDelay);
      dsp.reverbDelay.connect(dsp.reverbWet);
      dsp.reverbWet.connect(dsp.masterGain);

      dsp.splitter = audioCtx.createChannelSplitter(2);
      dsp.analyserL = audioCtx.createAnalyser();
      dsp.analyserR = audioCtx.createAnalyser();
      dsp.analyserSpectrum = audioCtx.createAnalyser();
      dsp.analyserL.fftSize = 256;
      dsp.analyserR.fftSize = 256;
      dsp.analyserSpectrum.fftSize = 2048; dsp.analyserSpectrum.smoothingTimeConstant = 0.72;

      // ZQ_REAR_PATCH_V1: Master, System Output, 2 Aux Buses, Stereo Return & Outboard Patch Nodes
      dsp.masterGain.connect(mcWarm); mcWarm.connect(mcPres); mcPres.connect(mcAir); mcAir.connect(mcSat); mcSat.connect(dsp.compressor); dsp.mcSat = mcSat;
      dsp.compressor.connect(dsp.compMakeupGain);

      dsp.masterBusSplitter = audioCtx.createChannelSplitter(2);
      dsp.masterOutL = audioCtx.createGain();
      dsp.masterOutR = audioCtx.createGain();
      dsp.masterBusSplitter.connect(dsp.masterOutL, 0);
      dsp.masterBusSplitter.connect(dsp.masterOutR, 1);

      dsp.sysInL = audioCtx.createGain();
      dsp.sysInR = audioCtx.createGain();
      dsp.sysMerger = audioCtx.createChannelMerger(2);
      dsp.sysMerger.connect(dsp.outputLevelGain);

      dsp.aux1OutBus = audioCtx.createGain();
      dsp.aux2OutBus = audioCtx.createGain();

      dsp.retInL = audioCtx.createGain();
      dsp.retInR = audioCtx.createGain();
      dsp.retMerger = audioCtx.createChannelMerger(2);

      dsp.dbxInBus = audioCtx.createGain();

      dsp.spxInL = audioCtx.createGain();
      dsp.spxInR = audioCtx.createGain();
      dsp.spxInMerger = audioCtx.createChannelMerger(2);
      dsp.spxInMerger.connect(dsp.reverbInputGain);
      dsp.spxOutSplitter = audioCtx.createChannelSplitter(2);
      dsp.spxOutL = audioCtx.createGain();
      dsp.spxOutR = audioCtx.createGain();
      dsp.reverbWet.connect(dsp.spxOutSplitter);
      dsp.spxOutSplitter.connect(dsp.spxOutL, 0);
      dsp.spxOutSplitter.connect(dsp.spxOutR, 1);

      dsp.outputLevelGain.connect(dsp.analyserSpectrum);
      dsp.outputLevelGain.connect(dsp.splitter);
      dsp.splitter.connect(dsp.analyserL, 0);
      dsp.splitter.connect(dsp.analyserR, 1);
      dsp.outputLevelGain.connect(audioCtx.destination);

      [1, 2].forEach(ch => {
        const c = dsp.ch[ch];
        const bankKey = ch === 1 ? 'a' : 'b';
        c.inputBus = audioCtx.createGain();
        c.lineInBus = audioCtx.createGain();
        c.trimGain = audioCtx.createGain();
        c.insRetBus = audioCtx.createGain();
        c.eqxInBus = audioCtx.createGain();

        c.hpf30 = audioCtx.createBiquadFilter();
        c.hpf30.type = 'highpass';
        c.hpf30.frequency.value = 30;
        c.hpf30.Q.value = 0.707;

        c.hpfBypassGain = audioCtx.createGain();
        c.hpfBypassGain.gain.value = 1;
        c.hpfActiveGain = audioCtx.createGain();
        c.hpfActiveGain.gain.value = 0;
        c.hpfMerge = audioCtx.createGain();

        c.eqxFilters = DN360_FREQS.map(freq => {
          const f = audioCtx.createBiquadFilter();
          f.type = 'peaking';
          f.frequency.value = freq;
          f.Q.value = 4.5;
          f.gain.value = 0;
          return f;
        });
        for (let i = 0; i < c.eqxFilters.length - 1; i++) {
          c.eqxFilters[i].connect(c.eqxFilters[i + 1]);
        }

        c.dnLevelGain = audioCtx.createGain();
        c.dnLevelGain.gain.value = dbToGain(state.dn360[bankKey].levelDb);

        c.eqxInBus.connect(c.hpfBypassGain);
        c.eqxInBus.connect(c.hpf30);
        c.hpf30.connect(c.hpfActiveGain);
        c.hpfBypassGain.connect(c.hpfMerge);
        c.hpfActiveGain.connect(c.hpfMerge);
        c.hpfMerge.connect(c.eqxFilters[0]);
        c.eqxFilters[c.eqxFilters.length - 1].connect(c.dnLevelGain);

        c.eqLow = audioCtx.createBiquadFilter();
        c.eqLow.type = 'lowshelf';
        c.eqLow.frequency.value = 100;

        c.eqHiMid = audioCtx.createBiquadFilter(); c.eqHiMid.type = 'peaking'; c.eqHiMid.frequency.value = 3000; c.eqHiMid.Q.value = 1.2;
        c.eqLoMid = audioCtx.createBiquadFilter(); c.eqLoMid.type = 'peaking'; c.eqLoMid.frequency.value = 400; c.eqLoMid.Q.value = 1.2;

        c.eqHigh = audioCtx.createBiquadFilter();
        c.eqHigh.type = 'highshelf';
        c.eqHigh.frequency.value = 8000;

        c.panner = audioCtx.createStereoPanner();
        c.faderGain = audioCtx.createGain();
        c.aux1Gain = audioCtx.createGain();
        c.aux2Gain = audioCtx.createGain();
        c.chAnalyser = audioCtx.createAnalyser();
        c.chAnalyser.fftSize = 128;

        c.lineInBus.connect(c.trimGain);
        c.eqLow.connect(c.eqLoMid); c.eqLoMid.connect(c.eqHiMid); c.eqHiMid.connect(c.eqHigh);
        c.eqHigh.connect(c.panner);
        c.panner.connect(c.faderGain);
        c.faderOutGain = audioCtx.createGain(); c.faderOutGain.gain.value = 1; c.pflGain = audioCtx.createGain(); c.pflGain.gain.value = 0; c.faderGain.connect(c.faderOutGain); c.faderOutGain.connect(c.chAnalyser); c.panner.connect(c.pflGain); c.pflGain.connect(c.chAnalyser);
        c.faderGain.connect(c.aux1Gain);
        c.faderGain.connect(c.aux2Gain);
        c.aux1Gain.connect(dsp.aux1OutBus);
        c.aux2Gain.connect(dsp.aux2OutBus);

        ['gain', 'high', 'hiMidFreq', 'hiMidGain', 'loMidFreq', 'loMidGain', 'low', 'aux1', 'aux2', 'pan'].forEach(k => {
          updateChannelDSPParam(ch, k, state.channels[ch][k]);
        });
        applyChannelGain(ch);
      });

      applyDbxParameters();
      applySpxParameters();
      applyMasterGain();
      recomputeAudioRouting();
      setTimeout(() => { if (typeof recomputeAudioRouting === 'function') recomputeAudioRouting(); }, 80);      startInternalSynthLoop();
      showToast('ZQ Audio DSP Engine Aktif');
    }

    function startInternalSynthLoop() {
      if (dsp.internalTimer) clearInterval(dsp.internalTimer);
      let step = 0;
      const ch1Notes = [261.63, 329.63, 392.00, 493.88, 392.00, 329.63, 293.66, 392.00];
      const ch2Bass  = [65.41, 65.41, 82.41, 98.00, 73.42, 73.42, 98.00, 82.41];

      dsp.internalTimer = setInterval(() => {
        if (!audioCtx || audioCtx.state !== 'running') return;
        const now = audioCtx.currentTime;

        if (state.channels[1].source === 'internal') {
          const osc = audioCtx.createOscillator();
          const env = audioCtx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(ch1Notes[step % ch1Notes.length], now);
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
          env.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
          osc.connect(env);
          env.connect(dsp.ch[1].inputBus);
          osc.start(now);
          osc.stop(now + 0.25);
        }

        if (state.channels[2].source === 'internal' && step % 2 === 0) {
          const osc = audioCtx.createOscillator();
          const env = audioCtx.createGain();
          osc.type = 'sawtooth';
          const filter = audioCtx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 320;
          osc.frequency.setValueAtTime(ch2Bass[(step / 2) % ch2Bass.length], now);
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(0.22, now + 0.03);
          env.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
          osc.connect(filter);
          filter.connect(env);
          env.connect(dsp.ch[2].inputBus);
          osc.start(now);
          osc.stop(now + 0.45);
        }

        step++;
      }, 260);
    }

    async function selectChannelSource(ch, sourceType) {
      if (dsp.ch[ch].activeStream) {
        dsp.ch[ch].activeStream.getTracks().forEach(t => t.stop());
        dsp.ch[ch].activeStream = null;
      }
      if (dsp.ch[ch].streamSourceNode) {
        try { dsp.ch[ch].streamSourceNode.disconnect(); } catch (e) {}
        dsp.ch[ch].streamSourceNode = null;
      }
      if (dsp.ch[ch].audioEl) {
        dsp.ch[ch].audioEl.pause();
      }

      state.channels[ch].source = sourceType;
      renderSourceLists();
      const filePlayButton = document.getElementById(`btn-file-play-${ch}`);
      filePlayButton.classList.toggle('hidden', sourceType !== 'file' || !dsp.ch[ch].audioEl);
      filePlayButton.textContent = 'PUTAR';

      if (sourceType === 'file') {
        // Keep the file picker in the original user gesture for iOS Safari.
        document.getElementById(`file-input-${ch}`).click();
        return;
      }

      if (!audioCtx) await toggleAudioEngine();

      if (sourceType === 'internal') {
        document.getElementById(`ch${ch}-file-name`).textContent = ch === 1 ? 'Synth Loop A' : 'Bass Groove B';
      } else if (sourceType === 'driver') {
        await rebindHardwareInput(ch);
      } else if (sourceType === 'system') {
        try {
          const stream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false
            }
          });
          dsp.ch[ch].activeStream = stream;
          if (stream.getAudioTracks().length === 0) { // no-system-audio
            stream.getTracks().forEach(t => t.stop());
            dsp.ch[ch].activeStream = null;
            showToast('Tidak ada audio dibagikan. Centang "Share audio" saat memilih tab/layar.');
            throw new Error('no-system-audio');
          }
          const sysNode = audioCtx.createMediaStreamSource(stream);
          dsp.ch[ch].streamSourceNode = sysNode;
          sysNode.connect(dsp.ch[ch].inputBus);
          document.getElementById(`ch${ch}-file-name`).textContent = 'System / Tab Audio';
          showToast(`CH ${ch}: Audio Sistem terhubung (Raw)`);
        } catch (err) {
          state.channels[ch].source = 'internal';
          renderSourceLists();
        }
      }
    }

    function handleFileUpload(ch, event) {
      const file = event.target.files[0];
      if (!file) return;
      if (!audioCtx) initAudioEngine();

      const url = URL.createObjectURL(file);
      let audioEl = dsp.ch[ch].audioEl;
      if (!audioEl) {
        audioEl = new Audio();
        audioEl.crossOrigin = 'anonymous';
        audioEl.loop = true;
        dsp.ch[ch].audioEl = audioEl;
        const mediaNode = audioCtx.createMediaElementSource(audioEl);
        mediaNode.connect(dsp.ch[ch].inputBus);
      }
      if (audioEl.dataset.url) URL.revokeObjectURL(audioEl.dataset.url);
      audioEl.dataset.url = url;
      audioEl.src = url;
      audioEl.load();
      event.target.value = '';

      const playButton = document.getElementById(`btn-file-play-${ch}`);
      playButton.classList.remove('hidden');
      playButton.textContent = 'PUTAR';
      document.getElementById(`ch${ch}-file-name`).textContent = file.name;
      showToast('File siap. Tekan PUTAR untuk mendengarkan.');
    }

    function toggleFilePlayback(ch) {
      const audioEl = dsp.ch[ch].audioEl;
      const playButton = document.getElementById(`btn-file-play-${ch}`);
      if (!audioEl || !audioEl.src) {
        showToast('Pilih file audio terlebih dahulu.');
        return;
      }

      if (!audioEl.paused) {
        audioEl.pause();
        playButton.textContent = 'PUTAR';
        return;
      }

      if (!audioCtx) initAudioEngine();
      const resumePromise = audioCtx.state === 'suspended'
        ? audioCtx.resume()
        : Promise.resolve();
      const playbackPromise = audioEl.play();

      Promise.all([resumePromise, playbackPromise]).then(() => {
        state.audioStarted = true;
        updatePowerUI();
        playButton.textContent = 'JEDA';
        showToast(`CH ${ch} memutar: ${document.getElementById(`ch${ch}-file-name`).textContent}`);
      }).catch(err => {
        playButton.textContent = 'PUTAR';
        const message = err.name === 'NotAllowedError'
          ? 'Safari menolak pemutaran. Tekan PUTAR setelah file dipilih.'
          : err.name === 'NotSupportedError'
            ? 'Format file ini tidak didukung browser. Coba MP3 atau WAV.'
            : `Gagal memutar file: ${err.message}`;
        showToast(message);
      });
    }

    function dbToGain(db) {
      if (db <= -59.5) return 0;
      return Math.pow(10, db / 20);
    }

    function updateChannelDSPParam(ch, key, val) {
      if (!audioCtx) return;
      const c = dsp.ch[ch];
      const now = audioCtx.currentTime;
      if (key === 'gain') c.trimGain.gain.setTargetAtTime(dbToGain(val), now, 0.015);
      if (key === 'high') c.eqHigh.gain.setTargetAtTime(val, now, 0.015);
      if (key === 'hiMidFreq') c.eqHiMid.frequency.setTargetAtTime(val, now, 0.015);
      if (key === 'hiMidGain') c.eqHiMid.gain.setTargetAtTime(val, now, 0.015);
      if (key === 'loMidFreq') c.eqLoMid.frequency.setTargetAtTime(val, now, 0.015);
      if (key === 'loMidGain') c.eqLoMid.gain.setTargetAtTime(val, now, 0.015);
      if (key === 'low')  c.eqLow.gain.setTargetAtTime(val, now, 0.015);
      if (key === 'aux1') c.aux1Gain.gain.setTargetAtTime(dbToGain(val), now, 0.015);
      if (key === 'aux2') c.aux2Gain.gain.setTargetAtTime(dbToGain(val), now, 0.015);
      if (key === 'pan')  c.panner.pan.setTargetAtTime(val, now, 0.015);
    }

    function applyChannelGain(ch) {
      if (!audioCtx) return;
      const anySolo = state.channels[1].solo || state.channels[2].solo;
      const chState = state.channels[ch];
      const audible = !chState.mute && (!anySolo || chState.solo);
      const target = audible ? dbToGain(chState.faderDb) : 0;
      dsp.ch[ch].faderGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.015);
      /* ZQ_PEAK_PFL_PATCH: SOLO = PFL (pre-fader, abaikan posisi fader); tanpa SOLO = post-fader */
      const zqC = dsp.ch[ch];
      if (zqC.faderOutGain) zqC.faderOutGain.gain.setTargetAtTime(anySolo ? 0 : 1, audioCtx.currentTime, 0.015);
      if (zqC.pflGain) zqC.pflGain.gain.setTargetAtTime((anySolo && chState.solo) ? 1 : 0, audioCtx.currentTime, 0.015);
    }

    function applyMasterGain() {
      if (!audioCtx) return;
      dsp.masterGain.gain.setTargetAtTime(dbToGain(state.master.faderDb), audioCtx.currentTime, 0.015);
    }

    function setOutputLevel(val) {
      state.outputLevel = val / 100;
      document.getElementById('level-output-val').textContent = `${val}%`;
      if (audioCtx && dsp.outputLevelGain) {
        dsp.outputLevelGain.gain.setTargetAtTime(state.outputLevel, audioCtx.currentTime, 0.015);
      }
    }

    function toggleMute(ch) {
      state.channels[ch].mute = !state.channels[ch].mute;
      const btn = document.getElementById(`mute-ch${ch}`);
      btn.className = state.channels[ch].mute
        ? 'py-1.5 rounded-lg text-[10px] sm:text-xs font-extrabold tracking-wider bg-red-600 text-white shadow shadow-red-600/40 transition'
        : 'py-1.5 rounded-lg text-[10px] sm:text-xs font-extrabold tracking-wider border border-red-900/60 bg-red-950/30 text-red-400 hover:bg-red-900/40 transition';
      applyChannelGain(1);
      applyChannelGain(2);
    }

    function toggleSolo(ch) {
      state.channels[ch].solo = !state.channels[ch].solo;
      const btn = document.getElementById(`solo-ch${ch}`);
      btn.className = state.channels[ch].solo
        ? 'py-1.5 rounded-lg text-[10px] sm:text-xs font-extrabold tracking-wider bg-amber-500 text-black shadow shadow-amber-500/40 transition'
        : 'py-1.5 rounded-lg text-[10px] sm:text-xs font-extrabold tracking-wider border border-amber-900/60 bg-amber-950/30 text-amber-400 hover:bg-amber-900/40 transition';
      applyChannelGain(1);
      applyChannelGain(2);
    }

    // =========================================================================
    // KLARK TEKNIK DN360 LOGIC
    // =========================================================================
    function formatDN360Freq(f) {
      if (f === 31.5) return '31';
      if (f === 1250) return '1K25';
      if (f === 1600) return '1K6';
      if (f === 2500) return '2K5';
      if (f === 3150) return '3K15';
      if (f === 6300) return '6K3';
      return f >= 1000 ? `${f / 1000}K` : `${f}`;
    }

    function renderDN360() {
      const freqRow = document.getElementById('dn360-freqs-inner');
      freqRow.innerHTML = '';
      DN360_FREQS.forEach(f => {
        const sp = document.createElement('span');
        sp.className = 'w-5 text-center shrink-0';
        sp.textContent = formatDN360Freq(f);
        freqRow.appendChild(sp);
      });

      ['a', 'b'].forEach(bankKey => {
        const container = document.getElementById(`dn360-faders-${bankKey}`);
        container.innerHTML = '';
        const bankState = state.dn360[bankKey];
        const chNum = bankKey === 'a' ? 1 : 2;

        document.getElementById(`dn360-top-lbl-${bankKey}-l`).textContent = `+${bankState.scale}`;
        document.getElementById(`dn360-bot-lbl-${bankKey}-l`).textContent = `-${bankState.scale}`;
        document.getElementById(`dn360-top-lbl-${bankKey}-r`).textContent = `+${bankState.scale}`;
        document.getElementById(`dn360-bot-lbl-${bankKey}-r`).textContent = `-${bankState.scale}`;

        DN360_FREQS.forEach((freq, idx) => {
          const col = document.createElement('div');
          col.className = 'w-5 flex flex-col items-center justify-center touch-control cursor-ns-resize shrink-0';

          const track = document.createElement('div');
          track.className = 'dn360-fader-track flex items-center justify-center';

          const cap = document.createElement('div');
          cap.className = 'dn360-fader-cap absolute';

          function updateCapPos(dbVal) {
            const maxScale = bankState.scale;
            const clamped = Math.max(-maxScale, Math.min(maxScale, dbVal));
            const norm = (clamped + maxScale) / (maxScale * 2);
            const topPx = (1 - norm) * (92 - 20);
            cap.style.top = `${topPx}px`;
          }

          updateCapPos(bankState.bands[idx]);
          track.appendChild(cap);
          col.appendChild(track);

          let startY = 0;
          let startDb = bankState.bands[idx];

          col.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            col.setPointerCapture(e.pointerId);
            startY = e.clientY;
            startDb = bankState.bands[idx];
          });

          col.addEventListener('pointermove', (e) => {
            if (!col.hasPointerCapture(e.pointerId)) return;
            const deltaY = startY - e.clientY;
            const maxScale = bankState.scale;
            let nextDb = startDb + (deltaY / 36) * maxScale;
            nextDb = Math.max(-maxScale, Math.min(maxScale, nextDb));
            bankState.bands[idx] = nextDb;
            updateCapPos(nextDb);
            applyEqxFilter(chNum, idx, nextDb);
            document.getElementById('eqx-readout').textContent =
              `${bankKey.toUpperCase()} • ${formatDN360Freq(freq)} : ${nextDb > 0 ? '+' : ''}${nextDb.toFixed(1)} dB`;
          });

          col.addEventListener('dblclick', () => {
            bankState.bands[idx] = 0;
            updateCapPos(0);
            applyEqxFilter(chNum, idx, 0);
            document.getElementById('eqx-readout').textContent =
              `${bankKey.toUpperCase()} • ${formatDN360Freq(freq)} : 0.0 dB`;
          });

          container.appendChild(col);
        });

        bindDN360LevelKnob(bankKey, chNum);
      });
    }

    function bindDN360LevelKnob(bankKey, chNum) {
      const knobEl = document.getElementById(`dn360-knob-${bankKey}`);
      const bankState = state.dn360[bankKey];
      let startY = 0;
      let startDb = bankState.levelDb;

      function updateKnobAngle(db) {
        const angle = (db / 12) * 130;
        knobEl.style.transform = `rotate(${angle}deg)`;
      }
      updateKnobAngle(bankState.levelDb);

      knobEl.onpointerdown = (e) => {
        e.preventDefault();
        knobEl.setPointerCapture(e.pointerId);
        startY = e.clientY;
        startDb = bankState.levelDb;
      };

      knobEl.onpointermove = (e) => {
        if (!knobEl.hasPointerCapture(e.pointerId)) return;
        const deltaY = startY - e.clientY;
        let nextDb = startDb + (deltaY / 60) * 12;
        nextDb = Math.max(-24, Math.min(6, nextDb));
        bankState.levelDb = nextDb;
        updateKnobAngle(nextDb);
        if (audioCtx && dsp.ch[chNum].dnLevelGain) {
          dsp.ch[chNum].dnLevelGain.gain.setTargetAtTime(dbToGain(nextDb), audioCtx.currentTime, 0.015);
        }
        document.getElementById('eqx-readout').textContent =
          `${bankKey.toUpperCase()} LEVEL : ${nextDb > 0 ? '+' : ''}${nextDb.toFixed(1)} dB`;
      };

      knobEl.ondblclick = () => {
        bankState.levelDb = 0;
        updateKnobAngle(0);
        if (audioCtx && dsp.ch[chNum].dnLevelGain) {
          dsp.ch[chNum].dnLevelGain.gain.setTargetAtTime(1, audioCtx.currentTime, 0.015);
        }
      };
    }

    function toggleDn360Scale(bankKey) {
      const b = state.dn360[bankKey];
      b.scale = b.scale === 12 ? 6 : 12;
      document.getElementById(`dn360-scale-thumb-${bankKey}`).style.marginTop = b.scale === 12 ? '0px' : '8px';
      renderDN360();
    }

    function toggleDn360Hpf(bankKey) {
      const b = state.dn360[bankKey];
      const chNum = bankKey === 'a' ? 1 : 2;
      b.hpf30 = !b.hpf30;
      document.getElementById(`dn360-hpf-thumb-${bankKey}`).style.marginTop = b.hpf30 ? '0px' : '8px';

      if (audioCtx && dsp.ch[chNum].hpfActiveGain) {
        const now = audioCtx.currentTime;
        dsp.ch[chNum].hpfActiveGain.gain.setTargetAtTime(b.hpf30 ? 1 : 0, now, 0.015);
        dsp.ch[chNum].hpfBypassGain.gain.setTargetAtTime(b.hpf30 ? 0 : 1, now, 0.015);
      }
      showToast(`DN360 Bank ${bankKey.toUpperCase()} 30Hz HPF: ${b.hpf30 ? 'IN' : 'OUT'}`);
    }

    function applyEqxFilter(ch, bandIdx, val) {
      if (!audioCtx || !dsp.ch[ch].eqxFilters) return;
      const effectiveGain = state.eqxBypass ? 0 : val;
      dsp.ch[ch].eqxFilters[bandIdx].gain.setTargetAtTime(effectiveGain, audioCtx.currentTime, 0.015);
    }

    function toggleEqxBypass() {
      state.eqxBypass = !state.eqxBypass;
      const btn = document.getElementById('btn-eqx-bypass');
      btn.textContent = state.eqxBypass ? 'DN360 EQ: BYPASSED' : 'DN360 EQ: ACTIVE';
      btn.className = state.eqxBypass
        ? 'px-3 py-1.5 rounded-xl text-xs font-extrabold bg-red-600 text-white transition'
        : 'px-3 py-1.5 rounded-xl text-xs font-extrabold border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 transition';

      ['a', 'b'].forEach((bankKey, i) => {
        const chNum = i + 1;
        state.dn360[bankKey].bands.forEach((v, idx) => applyEqxFilter(chNum, idx, v));
      });
    }

    function resetEqx() {
      ['a', 'b'].forEach((bankKey, i) => {
        const chNum = i + 1;
        state.dn360[bankKey].bands.fill(0);
        state.dn360[bankKey].levelDb = 0;
        if (audioCtx && dsp.ch[chNum].dnLevelGain) {
          dsp.ch[chNum].dnLevelGain.gain.setTargetAtTime(1, audioCtx.currentTime, 0.015);
        }
        for (let b = 0; b < 30; b++) applyEqxFilter(chNum, b, 0);
      });
      renderDN360();
      document.getElementById('eqx-readout').textContent = 'A & B • FLAT 0.0 dB';
    }

    // =========================================================================
    // DBX 160A & YAMAHA SPX990 REAL DSP CONTROLS
    // =========================================================================
    function applyDbxParameters() {
      if (!audioCtx || !dsp.compressor) return;
      const now = audioCtx.currentTime;
      if (state.compressorOn) {
        dsp.compressor.threshold.setTargetAtTime(state.dbx.threshold, now, 0.015);
        dsp.compressor.ratio.setTargetAtTime(state.dbx.ratio, now, 0.015);
        dsp.compressor.knee.setTargetAtTime(state.dbx.overEasy ? 18 : 0, now, 0.015);
        dsp.compMakeupGain.gain.setTargetAtTime(dbToGain(state.dbx.outputGain), now, 0.015);
      } else {
        dsp.compressor.threshold.setTargetAtTime(0, now, 0.015);
        dsp.compressor.ratio.setTargetAtTime(1, now, 0.015);
        dsp.compMakeupGain.gain.setTargetAtTime(1.0, now, 0.015);
      }
    }

    function toggleDbxBypass() {
      toggleCompressor();
    }

    function toggleDbxOverEasy() {
      state.dbx.overEasy = !state.dbx.overEasy;
      const led = document.getElementById('dbx-overeasy-led');
      led.className = state.dbx.overEasy
        ? 'w-2 h-2 rounded-full bg-emerald-400 shadow shadow-emerald-400 mb-1'
        : 'w-2 h-2 rounded-full bg-zinc-700 mb-1';
      applyDbxParameters();
      showToast(`dbx 160A OverEasy: ${state.dbx.overEasy ? 'ON' : 'HARD KNEE'}`);
    }

    function toggleCompressor() {
      state.compressorOn = !state.compressorOn;
      const btn = document.getElementById('btn-toggle-comp');
      const bypassLed = document.getElementById('dbx-bypass-led');
      const rearBadge = document.getElementById('rear-dbx-badge');

      btn.textContent = state.compressorOn ? 'TERPASANG (ON)' : 'PASANG KE RAK (OFF)';
      btn.className = state.compressorOn
        ? 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-amber-500 text-black transition'
        : 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-zinc-800 text-zinc-200 border border-zinc-700 hover:border-amber-500 transition';

      bypassLed.className = state.compressorOn
        ? 'w-2 h-2 rounded-full bg-red-950 border border-red-900 mb-1'
        : 'w-2 h-2 rounded-full bg-red-500 shadow shadow-red-500 mb-1';

      if (rearBadge) {
        rearBadge.textContent = state.compressorOn ? 'ACTIVE IN RACK' : 'BYPASSED';
        rearBadge.className = state.compressorOn
          ? 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400'
          : 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400';
      }

      applyDbxParameters();
      showToast(`dbx 160A Compressor ${state.compressorOn ? 'AKTIF' : 'BYPASS'}`);
    }

    function updateSpxLcd() {
      const p = SPX990_PRESETS[state.spx.presetIdx];
      document.getElementById('spx-prog-num').textContent = p.num;
      document.getElementById('spx-lcd-line1-l').textContent = p.name;
      document.getElementById('spx-lcd-line1-r').textContent = p.sub;
      document.getElementById('spx-lcd-line2').textContent = `${p.detail} • WET ${Math.round(state.spx.wetMix * 100)}%`;
    }

    function cycleSpxPreset(dir) {
      state.spx.presetIdx = (state.spx.presetIdx + dir + SPX990_PRESETS.length) % SPX990_PRESETS.length;
      updateSpxLcd();
      applySpxParameters();
      showToast(`SPX990 Preset: ${SPX990_PRESETS[state.spx.presetIdx].name}`);
    }

    function applySpxParameters() {
      if (!audioCtx || !dsp.reverbWet) return;
      const now = audioCtx.currentTime;
      const p = SPX990_PRESETS[state.spx.presetIdx];
      dsp.reverbInputGain.gain.setTargetAtTime(state.spx.inputLevel, now, 0.02);
      dsp.reverbDelay.delayTime.setTargetAtTime(p.time, now, 0.02);
      dsp.reverbFeedback.gain.setTargetAtTime(p.fb, now, 0.02);
      dsp.reverbWet.gain.setTargetAtTime(state.reverbOn ? state.spx.wetMix : 0.0, now, 0.02);
    }

    function toggleReverb() {
      state.reverbOn = !state.reverbOn;
      const btn = document.getElementById('btn-toggle-reverb');
      const rearBadge = document.getElementById('rear-spx-badge');

      btn.textContent = state.reverbOn ? 'TERPASANG (ON)' : 'PASANG KE RAK (OFF)';
      btn.className = state.reverbOn
        ? 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-amber-500 text-black transition'
        : 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-zinc-800 text-zinc-200 border border-zinc-700 hover:border-amber-500 transition';

      if (rearBadge) {
        rearBadge.textContent = state.reverbOn ? 'ACTIVE IN RACK' : 'BYPASSED';
        rearBadge.className = state.reverbOn
          ? 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400'
          : 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400';
      }

      // Auto-send subtle AUX 1 if user enables SPX990 while both AUX are completely off
      if (state.reverbOn && state.channels[1].aux1 <= -59 && state.channels[2].aux1 <= -59) {
        state.channels[1].aux1 = -10;
        state.channels[2].aux1 = -12;
        updateChannelDSPParam(1, 'aux1', -10);
        updateChannelDSPParam(2, 'aux1', -12);
        initUI();
      }

      applySpxParameters();
      showToast(`Yamaha SPX990 FX ${state.reverbOn ? 'AKTIF (AUX 1 Send terhubung)' : 'BYPASS'}`);
    }

    // =========================================================================
    // REAR PANEL PATCHBAY & CABLES (ZQ_REAR_PATCH_V1)
    // =========================================================================
    let activeDragPatch = null;

    const JACK_DEFS = {
      src_ch1:       { dir: 'out', unit: 'pwr-unit1', label: 'AUDIO SOURCE CH 1' },
      src_ch2:       { dir: 'out', unit: 'pwr-unit1', label: 'AUDIO SOURCE CH 2' },
      sys_in_l:      { dir: 'in',  unit: 'pwr-unit1', label: 'INPUT AUDIO SISTEM L' },
      sys_in_r:      { dir: 'in',  unit: 'pwr-unit1', label: 'INPUT AUDIO SISTEM R' },
      mix_line1:     { dir: 'in',  unit: 'pwr-unit2', label: 'MIXER CH 1 LINE IN' },
      mix_ins1_send: { dir: 'out', unit: 'pwr-unit2', label: 'MIXER CH 1 INSERT SEND' },
      mix_ins1_ret:  { dir: 'in',  unit: 'pwr-unit2', label: 'MIXER CH 1 INSERT RETURN' },
      mix_line2:     { dir: 'in',  unit: 'pwr-unit2', label: 'MIXER CH 2 LINE IN' },
      mix_ins2_send: { dir: 'out', unit: 'pwr-unit2', label: 'MIXER CH 2 INSERT SEND' },
      mix_ins2_ret:  { dir: 'in',  unit: 'pwr-unit2', label: 'MIXER CH 2 INSERT RETURN' },
      mix_aux1_out:  { dir: 'out', unit: 'pwr-unit2', label: 'MIXER AUX 1 OUTPUT' },
      mix_aux2_out:  { dir: 'out', unit: 'pwr-unit2', label: 'MIXER AUX 2 OUTPUT' },
      mix_ret_l:     { dir: 'in',  unit: 'pwr-unit2', label: 'MIXER RETURN L (MONO)' },
      mix_ret_r:     { dir: 'in',  unit: 'pwr-unit2', label: 'MIXER RETURN R' },
      mix_out_l:     { dir: 'out', unit: 'pwr-unit2', label: 'MIXER MAIN OUT L' },
      mix_out_r:     { dir: 'out', unit: 'pwr-unit2', label: 'MIXER MAIN OUT R' },
      eqx_a_in:      { dir: 'in',  unit: null,        label: 'DN360 CH-A INPUT' },
      eqx_a_out:     { dir: 'out', unit: null,        label: 'DN360 CH-A OUTPUT' },
      eqx_b_in:      { dir: 'in',  unit: null,        label: 'DN360 CH-B INPUT' },
      eqx_b_out:     { dir: 'out', unit: null,        label: 'DN360 CH-B OUTPUT' },
      dbx_in:        { dir: 'in',  unit: null,        label: 'DBX 160A INPUT' },
      dbx_out:       { dir: 'out', unit: null,        label: 'DBX 160A OUTPUT' },
      spx_in:        { dir: 'in',  unit: null,        label: 'SPX990 IN L (MONO)' },
      spx_in_r:      { dir: 'in',  unit: null,        label: 'SPX990 IN R' },
      spx_out_l:     { dir: 'out', unit: null,        label: 'SPX990 OUT L' },
      spx_out_r:     { dir: 'out', unit: null,        label: 'SPX990 OUT R' }
    };

    function hasCable(a, b) {
      return state.cables.some(c => (c.from === a && c.to === b) || (c.from === b && c.to === a));
    }

    function isJackOccupied(jackId) {
      return state.cables.some(c => c.from === jackId || c.to === jackId);
    }

    function getJackCenterInSvg(jackId, container, baseRect, scaleX, scaleY) {
      const el = document.querySelector(`[data-jack="${jackId}"]`);
      if (!el) return null;
      const bore = el.querySelector('.hw-trs-bore') || el;
      const r = bore.getBoundingClientRect();
      return {
        x: (r.left + r.width / 2 - baseRect.left) / scaleX,
        y: (r.top + r.height / 2 - baseRect.top) / scaleY
      };
    }

    function setRearBanner(text) {
      const banner = document.getElementById('rear-banner-msg');
      if (banner) banner.textContent = text;
    }

    function clearJackSelections() {
      state.selectedJack = null;
      document.querySelectorAll('.hw-trs-jack').forEach(el => el.classList.remove('selected'));
    }

    function toggleCableMode() {
      clearJackSelections();
      setRearBanner('Mode KABEL aktif: Tap atau tarik kabel dari satu jack ke jack tujuan.');
      showToast('Mode Kabel Patch aktif');
    }

    function setRearZoom(scale) {
      state.rearZoom = scale;
      const wrapper = document.getElementById('patchbay-zoom-wrapper');
      if (wrapper) {
        wrapper.style.transform = `scale(${scale})`;
        wrapper.style.marginBottom = scale > 1 ? '210px' : '0px';
      }
      document.getElementById('zoom-btn-1').className = scale === 1
        ? 'px-2.5 py-1 rounded-lg bg-amber-500 text-black text-xs font-black'
        : 'px-2.5 py-1 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700 text-xs font-black';
      document.getElementById('zoom-btn-2').className = scale > 1
        ? 'px-2.5 py-1 rounded-lg bg-amber-500 text-black text-xs font-black'
        : 'px-2.5 py-1 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700 text-xs font-black';
      requestAnimationFrame(() => renderPatchCables());
    }

    function toggleUnitPower(switchId, unitName) {
      state.unitPower[switchId] = !state.unitPower[switchId];
      const sw = document.getElementById(switchId);
      const isOn = state.unitPower[switchId];
      sw.classList.toggle('off', !isOn);
      setRearBanner(`${unitName}: POWER ${isOn ? 'ON (AC 220V)' : 'OFF'}`);
      showToast(`${unitName} ${isOn ? 'Dinyalakan' : 'Dimatikan'}`);
      recomputeAudioRouting();
    }

    function handleJackPointerDown(e, jackId) {
      e.preventDefault();
      e.stopPropagation();

      const container = document.getElementById('patchbay-container');
      const el = document.querySelector(`[data-jack="${jackId}"]`);

      if (container && el) {
        const baseRect = container.getBoundingClientRect();
        const scaleX = baseRect.width / (container.offsetWidth || 1);
        const scaleY = baseRect.height / (container.offsetHeight || 1);
        const pt = getJackCenterInSvg(jackId, container, baseRect, scaleX, scaleY);
        const startX = pt ? pt.x : 0;
        const startY = pt ? pt.y : 0;

        activeDragPatch = {
          fromJack: jackId,
          startX,
          startY,
          currX: startX,
          currY: startY,
          moved: false
        };

        const onMove = (ev) => {
          if (!activeDragPatch) return;
          const cx = (ev.clientX - baseRect.left) / scaleX;
          const cy = (ev.clientY - baseRect.top) / scaleY;
          if (Math.hypot(cx - activeDragPatch.startX, cy - activeDragPatch.startY) > 12) {
            activeDragPatch.moved = true;
          }
          activeDragPatch.currX = cx;
          activeDragPatch.currY = cy;
          renderPatchCables();
        };

        const onUp = (ev) => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);

          if (!activeDragPatch) return;
          const dragInfo = activeDragPatch;
          activeDragPatch = null;

          if (dragInfo.moved) {
            const targetEl = document.elementFromPoint(ev.clientX, ev.clientY);
            const targetJackEl = targetEl ? targetEl.closest('[data-jack]') : null;
            if (targetJackEl && targetJackEl.dataset.jack !== dragInfo.fromJack) {
              connectOrToggleJacks(dragInfo.fromJack, targetJackEl.dataset.jack);
            } else {
              renderPatchCables();
            }
          } else {
            handleJackClick(jackId);
            renderPatchCables();
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      } else {
        handleJackClick(jackId);
      }
    }

    function connectOrToggleJacks(jackA, jackB) {
      const defA = JACK_DEFS[jackA] || { dir: 'io', label: jackA };
      const defB = JACK_DEFS[jackB] || { dir: 'io', label: jackB };
      const labelA = defA.label;
      const labelB = defB.label;

      const existingIdx = state.cables.findIndex(c =>
        (c.from === jackA && c.to === jackB) ||
        (c.from === jackB && c.to === jackA)
      );

      if (existingIdx >= 0) {
        state.cables.splice(existingIdx, 1);
        setRearBanner(`Kabel dilepas dari ${labelA} ↔ ${labelB}`);
        showToast(`Kabel dilepas: ${labelB}`);
        clearJackSelections();
        renderPatchCables();
        recomputeAudioRouting();
        return;
      }

      if (isJackOccupied(jackA)) {
        setRearBanner(`Lubang ${labelA} sudah terisi kabel! Lepas dulu kabel pada lubang tersebut.`);
        showToast(`Lubang ${labelA} sudah terisi kabel`);
        clearJackSelections();
        renderPatchCables();
        return;
      }

      if (isJackOccupied(jackB)) {
        setRearBanner(`Lubang ${labelB} sudah terisi kabel! Lepas dulu kabel pada lubang tersebut.`);
        showToast(`Lubang ${labelB} sudah terisi kabel`);
        clearJackSelections();
        renderPatchCables();
        return;
      }

      if (defA.dir === defB.dir && (defA.dir === 'out' || defA.dir === 'in')) {
        const jenis = defA.dir === 'out' ? 'OUTPUT ke OUTPUT' : 'INPUT ke INPUT';
        setRearBanner(`Tidak bisa menyambung ${jenis} (${labelA} ↔ ${labelB})`);
        showToast(`Tidak bisa menyambung ${jenis}`);
        clearJackSelections();
        renderPatchCables();
        return;
      }

      const outJack = defA.dir === 'out' ? jackA : jackB;
      const inJack  = defA.dir === 'out' ? jackB : jackA;
      const outLabel = (JACK_DEFS[outJack] || {}).label || outJack;
      const inLabel  = (JACK_DEFS[inJack]  || {}).label || inJack;

      const palette = ['#f59e0b', '#22c55e', '#38bdf8', '#a855f7', '#fb7185', '#2dd4bf', '#f97316'];
      const color = palette[state.cables.length % palette.length];
      state.cables.push({ from: outJack, to: inJack, color });
      setRearBanner(`Kabel terpasang: ${outLabel} → ${inLabel}`);
      showToast(`Terhubung: ${outLabel} → ${inLabel}`);

      clearJackSelections();
      renderPatchCables();
      recomputeAudioRouting();
    }

    function handleJackClick(jackId) {
      const label = (JACK_DEFS[jackId] || {}).label || jackId;

      if (!state.selectedJack) {
        state.selectedJack = jackId;
        document.querySelectorAll('.hw-trs-jack').forEach(p => p.classList.remove('selected'));
        const el = document.querySelector(`[data-jack="${jackId}"]`);
        if (el) el.classList.add('selected');
        setRearBanner(`Jack dipilih: ${label} — pilih jack tujuan`);
        showToast(`Pilih jack tujuan dari ${label}`);
        return;
      }

      if (state.selectedJack === jackId) {
        clearJackSelections();
        setRearBanner('Pemilihan jack dibatalkan');
        return;
      }

      connectOrToggleJacks(state.selectedJack, jackId);
    }

    function disconnectAllCables() {
      state.cables = [];
      clearJackSelections();
      renderPatchCables();
      recomputeAudioRouting();
      setRearBanner('Semua kabel dilepas (0 terpasang)');
      showToast('Semua kabel dilepas!');
    }

    function restoreDefaultCables() {
      state.cables = [
        { from: 'src_ch1', to: 'mix_line1', color: '#f59e0b' },
        { from: 'src_ch2', to: 'mix_line2', color: '#f59e0b' },
        { from: 'mix_ins1_send', to: 'eqx_a_in', color: '#38bdf8' },
        { from: 'eqx_a_out', to: 'mix_ins1_ret', color: '#a855f7' },
        { from: 'mix_aux1_out', to: 'spx_in', color: '#fb7185' },
        { from: 'spx_out_l', to: 'mix_ret_l', color: '#2dd4bf' },
        { from: 'spx_out_r', to: 'mix_ret_r', color: '#2dd4bf' },
        { from: 'mix_out_l', to: 'sys_in_l', color: '#22c55e' },
        { from: 'mix_out_r', to: 'sys_in_r', color: '#22c55e' }
      ];
      clearJackSelections();
      renderPatchCables();
      recomputeAudioRouting();
      setRearBanner('Default routing studio terpasang (9 kabel — Insert, Aux 1, Stereo Return, Main Out)');
      showToast('Default routing studio terpasang');
    }

    function renderPatchCables() {
      const container = document.getElementById('patchbay-container');
      const svg = document.getElementById('patch-svg');
      document.getElementById('cable-count').textContent = state.cables.length;

      if (!container || container.offsetParent === null) return;
      const baseRect = container.getBoundingClientRect();
      const scaleX = baseRect.width / (container.offsetWidth || 1);
      const scaleY = baseRect.height / (container.offsetHeight || 1);

      let paths = '';
      state.cables.forEach((cable, index) => {
        const p1 = getJackCenterInSvg(cable.from, container, baseRect, scaleX, scaleY);
        const p2 = getJackCenterInSvg(cable.to, container, baseRect, scaleX, scaleY);
        if (!p1 || !p2) return;

        const x1 = p1.x;
        const y1 = p1.y;
        const x2 = p2.x;
        const y2 = p2.y;

        const sag = Math.max(44, Math.abs(x2 - x1) * 0.26 + 34 + (index % 3) * 8);
        const cy1 = y1 + sag;
        const cy2 = y2 + sag;

        paths += `
          <g class="pointer-events-auto cursor-pointer" onclick="removeCableByIndex(${index})">
            <path d="M ${x1} ${y1 + 7} C ${x1} ${cy1 + 9}, ${x2} ${cy2 + 9}, ${x2} ${y2 + 7}"
                  fill="none" stroke="rgba(0,0,0,0.85)" stroke-width="9" stroke-linecap="round" />
            <path d="M ${x1} ${y1} C ${x1} ${cy1}, ${x2} ${cy2}, ${x2} ${y2}"
                  fill="none" stroke="${cable.color}" stroke-width="6.5" stroke-linecap="round" />
            <path d="M ${x1} ${y1 - 1.4} C ${x1} ${cy1 - 1.4}, ${x2} ${cy2 - 1.4}, ${x2} ${y2 - 1.4}"
                  fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.8" stroke-linecap="round" />
            <!-- Plug 1 masuk pas ke bore 21px (r=9.5) -->
            <circle cx="${x1}" cy="${y1}" r="9.5" fill="#18181b" stroke="#71717a" stroke-width="1.2" />
            <circle cx="${x1}" cy="${y1}" r="7.2" fill="${cable.color}" stroke="#09090b" stroke-width="1.2" />
            <circle cx="${x1}" cy="${y1}" r="3.4" fill="#18181b" />
            <circle cx="${x1}" cy="${y1}" r="1.6" fill="#f4f4f5" />
            <!-- Plug 2 masuk pas ke bore 21px (r=9.5) -->
            <circle cx="${x2}" cy="${y2}" r="9.5" fill="#18181b" stroke="#71717a" stroke-width="1.2" />
            <circle cx="${x2}" cy="${y2}" r="7.2" fill="${cable.color}" stroke="#09090b" stroke-width="1.2" />
            <circle cx="${x2}" cy="${y2}" r="3.4" fill="#18181b" />
            <circle cx="${x2}" cy="${y2}" r="1.6" fill="#f4f4f5" />
          </g>
        `;
      });

      if (activeDragPatch && activeDragPatch.moved) {
        const { startX, startY, currX, currY } = activeDragPatch;
        const sag = Math.max(40, Math.abs(currX - startX) * 0.25 + 30);
        paths += `
          <g class="pointer-events-none">
            <path d="M ${startX} ${startY} C ${startX} ${startY + sag}, ${currX} ${currY + sag}, ${currX} ${currY}"
                  fill="none" stroke="#f59e0b" stroke-width="6" stroke-dasharray="8 4" stroke-linecap="round" />
            <circle cx="${startX}" cy="${startY}" r="8.5" fill="#f59e0b" stroke="#000" stroke-width="2" />
            <circle cx="${currX}" cy="${currY}" r="7.5" fill="#ffffff" stroke="#f59e0b" stroke-width="2.5" />
          </g>
        `;
      }

      svg.innerHTML = paths;
    }

    function removeCableByIndex(idx) {
      const removed = state.cables[idx];
      if (!removed) return;
      const lblA = (JACK_DEFS[removed.from] || {}).label || removed.from;
      const lblB = (JACK_DEFS[removed.to] || {}).label || removed.to;
      state.cables.splice(idx, 1);
      renderPatchCables();
      recomputeAudioRouting();
      setRearBanner(`Kabel dilepas dari ${lblA} ↔ ${lblB}`);
      showToast(`Kabel dilepas: ${lblA} ↔ ${lblB}`);
    }

    function recomputeAudioRouting() {
      updatePatchStatus();
      if (!audioCtx || !dsp.masterGain || !dsp.sysMerger) return;

      const sourcePowerOn = state.unitPower['pwr-unit1'] !== false;
      const mixerPowerOn  = state.unitPower['pwr-unit2'] !== false;

      // 1. Bersihkan koneksi dinamis pada seluruh jack patch
      const dynamicOutNodes = [
        dsp.ch[1].inputBus, dsp.ch[2].inputBus,
        dsp.ch[1].trimGain, dsp.ch[2].trimGain,
        dsp.ch[1].dnLevelGain, dsp.ch[2].dnLevelGain,
        dsp.ch[1].chAnalyser, dsp.ch[2].chAnalyser,
        dsp.aux1OutBus, dsp.aux2OutBus,
        dsp.masterOutL, dsp.masterOutR,
        dsp.compMakeupGain,
        dsp.spxOutL, dsp.spxOutR,
        dsp.retInL, dsp.retInR, dsp.retMerger,
        dsp.sysInL, dsp.sysInR,
        dsp.spxInL, dsp.spxInR,
        dsp.dbxInBus,
        dsp.masterBusSplitter
      ];
      dynamicOutNodes.forEach(n => { if (n) { try { n.disconnect(); } catch (e) {} } });
      if (dsp.mcSat) { try { dsp.mcSat.disconnect(); } catch (e) {} }

      // 2. Koneksi internal tetap dalam masing-masing unit
      if (dsp.mcSat && dsp.masterBusSplitter) {
        dsp.mcSat.connect(dsp.masterBusSplitter);
        dsp.masterBusSplitter.connect(dsp.masterOutL, 0);
        dsp.masterBusSplitter.connect(dsp.masterOutR, 1);
      }

      if (dsp.dbxInBus && dsp.compressor) {
        dsp.dbxInBus.connect(dsp.compressor);
      }

      // SPX990 Input (Mono-normalled jika hanya IN L yang dicolok)
      const spxInLConnected = isJackOccupied('spx_in');
      const spxInRConnected = isJackOccupied('spx_in_r');
      if (spxInLConnected && spxInRConnected) {
        dsp.spxInL.connect(dsp.spxInMerger, 0, 0);
        dsp.spxInR.connect(dsp.spxInMerger, 0, 1);
      } else if (spxInLConnected) {
        dsp.spxInL.connect(dsp.spxInMerger, 0, 0);
        dsp.spxInL.connect(dsp.spxInMerger, 0, 1);
      } else if (spxInRConnected) {
        dsp.spxInR.connect(dsp.spxInMerger, 0, 0);
        dsp.spxInR.connect(dsp.spxInMerger, 0, 1);
      }

      // 3. Jalur internal Mixer (aktif saat MIXER PWR ON)
      if (mixerPowerOn) {
        dsp.ch[1].chAnalyser.connect(dsp.masterGain);
        dsp.ch[2].chAnalyser.connect(dsp.masterGain);

        // Stereo Aux Return (Mono-normalled jika hanya RET L yang dicolok)
        const retLConnected = isJackOccupied('mix_ret_l');
        const retRConnected = isJackOccupied('mix_ret_r');
        if (retLConnected && retRConnected) {
          dsp.retInL.connect(dsp.retMerger, 0, 0);
          dsp.retInR.connect(dsp.retMerger, 0, 1);
          dsp.retMerger.connect(dsp.masterGain);
        } else if (retLConnected) {
          dsp.retInL.connect(dsp.retMerger, 0, 0);
          dsp.retInL.connect(dsp.retMerger, 0, 1);
          dsp.retMerger.connect(dsp.masterGain);
        } else if (retRConnected) {
          dsp.retInR.connect(dsp.retMerger, 0, 1);
          dsp.retMerger.connect(dsp.masterGain);
        }
      }

      // Channel Insert Return (Normalled langsung dari trimGain ke eqLow jika INS RTN tidak dicolok)
      [1, 2].forEach(ch => {
        const c = dsp.ch[ch];
        const bankKey = ch === 1 ? 'a' : 'b';
        const retJack = ch === 1 ? 'mix_ins1_ret' : 'mix_ins2_ret';
        c.hpfActiveGain.gain.value = state.dn360[bankKey].hpf30 ? 1 : 0;
        c.hpfBypassGain.gain.value = state.dn360[bankKey].hpf30 ? 0 : 1;

        if (isJackOccupied(retJack)) {
          c.insRetBus.connect(c.eqLow);
        } else {
          c.trimGain.connect(c.eqLow);
        }
      });

      // 4. System Output L & R (aktif saat Unit 1 POWER ON)
      if (sourcePowerOn) {
        dsp.sysInL.connect(dsp.sysMerger, 0, 0);
        dsp.sysInR.connect(dsp.sysMerger, 0, 1);
      }

      // 5. Peta Node Audio untuk setiap Jack di Panel Belakang
      const outMap = {
        src_ch1:       sourcePowerOn ? dsp.ch[1].inputBus : null,
        src_ch2:       sourcePowerOn ? dsp.ch[2].inputBus : null,
        mix_ins1_send: mixerPowerOn  ? dsp.ch[1].trimGain : null,
        mix_ins2_send: mixerPowerOn  ? dsp.ch[2].trimGain : null,
        mix_aux1_out:  mixerPowerOn  ? dsp.aux1OutBus : null,
        mix_aux2_out:  mixerPowerOn  ? dsp.aux2OutBus : null,
        mix_out_l:     mixerPowerOn  ? dsp.masterOutL : null,
        mix_out_r:     mixerPowerOn  ? dsp.masterOutR : null,
        eqx_a_out:     dsp.ch[1].dnLevelGain,
        eqx_b_out:     dsp.ch[2].dnLevelGain,
        dbx_out:       dsp.compMakeupGain,
        spx_out_l:     dsp.spxOutL,
        spx_out_r:     dsp.spxOutR
      };

      const inMap = {
        mix_line1:    dsp.ch[1].lineInBus,
        mix_line2:    dsp.ch[2].lineInBus,
        mix_ins1_ret: dsp.ch[1].insRetBus,
        mix_ins2_ret: dsp.ch[2].insRetBus,
        mix_ret_l:    dsp.retInL,
        mix_ret_r:    dsp.retInR,
        eqx_a_in:     dsp.ch[1].eqxInBus,
        eqx_b_in:     dsp.ch[2].eqxInBus,
        dbx_in:       dsp.dbxInBus,
        spx_in:       dsp.spxInL,
        spx_in_r:     dsp.spxInR,
        sys_in_l:     dsp.sysInL,
        sys_in_r:     dsp.sysInR
      };

      let ch1HasSignal = false;
      let ch2HasSignal = false;

      state.cables.forEach(cable => {
        const defFrom = JACK_DEFS[cable.from];
        const outId = (defFrom && defFrom.dir === 'out') ? cable.from : cable.to;
        const inId  = (defFrom && defFrom.dir === 'out') ? cable.to : cable.from;

        const srcNode = outMap[outId];
        const dstNode = inMap[inId];
        if (!srcNode || !dstNode) return;

        if (inId === 'mix_line1') ch1HasSignal = true;
        if (inId === 'mix_line2') ch2HasSignal = true;

        // Sisipkan micro-delay 1ms jika Aux Out dikirim balik ke jalur Mixer agar bebas siklus zero-delay WebAudio
        const isFeedbackPotential = (outId === 'mix_aux1_out' || outId === 'mix_aux2_out') &&
          ['mix_line1', 'mix_line2', 'mix_ins1_ret', 'mix_ins2_ret', 'mix_ret_l', 'mix_ret_r'].includes(inId);

        if (isFeedbackPotential) {
          const guardDelay = audioCtx.createDelay(0.05);
          guardDelay.delayTime.value = 0.001;
          srcNode.connect(guardDelay);
          guardDelay.connect(dstNode);
        } else {
          srcNode.connect(dstNode);
        }
      });

      dsp.ch[1].zqPatched = mixerPowerOn && ch1HasSignal;
      dsp.ch[2].zqPatched = mixerPowerOn && ch2HasSignal;
    }

    function updatePatchStatus() {
      const ins1 = isJackOccupied('mix_ins1_send') || isJackOccupied('mix_ins1_ret');
      const ins2 = isJackOccupied('mix_ins2_send') || isJackOccupied('mix_ins2_ret');
      const aux1 = isJackOccupied('mix_aux1_out');
      const aux2 = isJackOccupied('mix_aux2_out');
      const ret  = isJackOccupied('mix_ret_l') || isJackOccupied('mix_ret_r');
      const stat = document.getElementById('stat-insert');
      if (!stat) return;

      const tags = [];
      if (ins1 && ins2) tags.push('INS 1+2');
      else if (ins1) tags.push('INS 1');
      else if (ins2) tags.push('INS 2');
      if (aux1) tags.push('AUX1');
      if (aux2) tags.push('AUX2');
      if (ret)  tags.push('RET');

      stat.textContent = tags.length > 0 ? tags.join(' • ') : 'Direct (Unpatched)';
    }

    // =========================================================================
    // VISUAL METERS (MIXER VU + DBX 160A GR METER + SPX990 METER)
    // =========================================================================
    function startVisualLoop() {
      const specCanvas = document.getElementById('spectrum-canvas');
      const ctx = specCanvas.getContext('2d');


      const dbxLvlDots = document.querySelectorAll('.dbx-lvl-dot');
      const dbxGrDots = document.querySelectorAll('.dbx-gr-dot');
      const spxDots = document.querySelectorAll('.spx-mtr-dot');

      const timeDataL = new Float32Array(256);
      const timeDataR = new Float32Array(256);
      let smoothDbL = -60, smoothDbR = -60;
      let peakHoldL = 0, peakHoldR = 0, holdTimerL = 0, holdTimerR = 0, lastTs = performance.now();
      const freqData = new Uint8Array(1024); const specPeaks = new Float32Array(64);

      function render(nowTs = performance.now()) {
        const dt = Math.min(0.1, Math.max(0, (nowTs - lastTs) / 1000));
        lastTs = nowTs;
        if (specCanvas.width !== specCanvas.clientWidth || specCanvas.height !== specCanvas.clientHeight) {
          specCanvas.width = specCanvas.clientWidth;
          specCanvas.height = specCanvas.clientHeight;
        }

        let levelL = 0;
        let levelR = 0;

        let peakL = 0, peakR = 0;
        if (audioCtx && audioCtx.state === 'running' && dsp.analyserL) {
          dsp.analyserL.getFloatTimeDomainData(timeDataL);
          dsp.analyserR.getFloatTimeDomainData(timeDataR);
          let sumL = 0, sumR = 0;
          for (let i = 0; i < timeDataL.length; i++) {
            const vL = timeDataL[i]; const vR = timeDataR[i];
            const aL = Math.abs(vL); const aR = Math.abs(vR);
            if (aL > peakL) peakL = aL; if (aR > peakR) peakR = aR;
            sumL += vL * vL; sumR += vR * vR;
          }
          const rmsL = Math.sqrt(sumL / timeDataL.length);
          const rmsR = Math.sqrt(sumR / timeDataR.length);
          const instDbL = Math.max(-60, 20 * Math.log10(Math.max(rmsL, peakL * 0.7071, 1e-5)));
          const instDbR = Math.max(-60, 20 * Math.log10(Math.max(rmsR, peakR * 0.7071, 1e-5)));
          smoothDbL = instDbL > smoothDbL ? smoothDbL + (instDbL - smoothDbL) * 0.55 : smoothDbL + (instDbL - smoothDbL) * 0.14;
          smoothDbR = instDbR > smoothDbR ? smoothDbR + (instDbR - smoothDbR) * 0.55 : smoothDbR + (instDbR - smoothDbR) * 0.14;
        } else {
          smoothDbL += (-60 - smoothDbL) * 0.14;
          smoothDbR += (-60 - smoothDbR) * 0.14;
        }
        const dbToMeterNorm = (db) => {
          if (db <= -40) return Math.max(0, ((db + 60) / 20) * 0.125);
          if (db <= -20) return 0.125 + ((db + 40) / 20) * 0.25;
          if (db <= -6)  return 0.375 + ((db + 20) / 14) * 0.375;
          return Math.min(1, 0.75 + ((db + 6) / 6) * 0.25);
        };
        levelL = dbToMeterNorm(smoothDbL);
        levelR = dbToMeterNorm(smoothDbR);

        if (levelL >= peakHoldL) { peakHoldL = levelL; holdTimerL = 1.1; } else if (holdTimerL > 0) { holdTimerL -= dt; } else { peakHoldL = Math.max(0, peakHoldL - dt * 0.45); }
        if (levelR >= peakHoldR) { peakHoldR = levelR; holdTimerR = 1.1; } else if (holdTimerR > 0) { holdTimerR -= dt; } else { peakHoldR = Math.max(0, peakHoldR - dt * 0.45); }
        updateLEDColumn(document.querySelectorAll('#vu-left .vu-seg'), levelL, peakHoldL);
        updateLEDColumn(document.querySelectorAll('#vu-right .vu-seg'), levelR, peakHoldR);
      (function(){
        const isRun = typeof audioCtx !== "undefined" && audioCtx && audioCtx.state === "running";
        const stepDt = (typeof dt !== "undefined" && isFinite(dt) && dt > 0) ? Math.min(dt, 0.1) : 0.016;
        function isChannelMuted(strip, chIdx) {
          if (typeof state !== "undefined" && state) {
            if (state.muted && (state.muted["ch" + chIdx] || state.muted[chIdx] || state.muted[chIdx - 1])) return true;
            if (Array.isArray(state.channels) && state.channels[chIdx - 1] && state.channels[chIdx - 1].mute) return true;
            if (state["muteCh" + chIdx]) return true;
          }
          if (!strip) return false;
          const btns = Array.from(strip.querySelectorAll("button, [role='button'], label"));
          for (const b of btns) {
            if ((b.textContent || "").trim().toUpperCase() === "MUTE") {
              const aria = b.getAttribute("aria-pressed");
              if (aria === "true" || b.dataset.active === "true" || b.classList.contains("active") || b.classList.contains("is-active") || b.classList.contains("muted")) {
                return true;
              }
              const bg = getComputedStyle(b).backgroundColor || "";
              if (/rgb\(\s*(18[0-9]|19[0-9]|2[0-4][0-9]|25[0-5])\s*,\s*([0-6][0-9])\s*,\s*([0-6][0-9])\s*\)/i.test(bg)) {
                return true;
              }
            }
          }
          return false;
        }
        function readAnalyserPeak(node) {
          if (!node || typeof node.getFloatTimeDomainData !== "function") return 0;
          if (!window._hwChWaveBuf) window._hwChWaveBuf = new Float32Array(256);
          node.getFloatTimeDomainData(window._hwChWaveBuf);
          let mx = 0;
          for (let i = 0; i < window._hwChWaveBuf.length; i++) {
            const v = Math.abs(window._hwChWaveBuf[i]);
            if (v > mx) mx = v;
          }
          return mx;
        }
        function getChannelPeak(strip, chIdx) {
          if (!isRun || isChannelMuted(strip, chIdx)) return 0;
          let peak = 0;
          const roots = [];
          if (typeof dsp !== "undefined" && dsp) roots.push(dsp);
          if (typeof window !== "undefined") roots.push(window);
          const seen = new Set();
          for (const rObj of roots) {
            if (!rObj || typeof rObj !== "object") continue;
            const queue = [{ val: rObj, depth: 0, matchedCh: false }];
            while (queue.length > 0) {
              const { val, depth, matchedCh } = queue.shift();
              if (!val || typeof val !== "object" || seen.has(val) || depth > 3) continue;
              seen.add(val);
              if (matchedCh && typeof val.getFloatTimeDomainData === "function") {
                peak = Math.max(peak, readAnalyserPeak(val));
                continue;
              }
              const keys = depth === 1 && rObj === window
                ? Object.keys(val).filter(k => new RegExp("(ch|channel|input|strip|meter|peak|dsp|audio).*" + chIdx + "|" + chIdx + ".*(ch|channel|input)", "i").test(k))
                : Object.keys(val);
              for (const k of keys) {
                const kl = k.toLowerCase();
                if (kl.includes("master") || kl.includes("spectrum") || kl.includes("paz") || kl.includes("bus")) continue;
                const prop = val[k];
                const isChKey = kl.includes("ch" + chIdx) || kl.includes("channel" + chIdx) || kl.includes("input" + chIdx) || kl === String(chIdx - 1);
                if (Array.isArray(prop) && (kl.includes("ch") || kl.includes("channel") || kl.includes("input") || kl.includes("strip"))) {
                  if (prop[chIdx - 1] && typeof prop[chIdx - 1] === "object") {
                    queue.push({ val: prop[chIdx - 1], depth: depth + 1, matchedCh: true });
                  }
                  continue;
                }
                if ((matchedCh || isChKey) && typeof prop === "number" && isFinite(prop) && (kl.includes("peak") || kl.includes("level") || kl.includes("meter") || kl.includes("rms"))) {
                  peak = Math.max(peak, prop);
                } else if (prop && typeof prop === "object") {
                  queue.push({ val: prop, depth: depth + 1, matchedCh: matchedCh || isChKey });
                }
              }
            }
          }
          return peak;
        }
        function findPeakParts(root) {
          if (!root) return { leds: [], texts: [] };
          const leds = [];
          const texts = [];
          const all = Array.from(root.querySelectorAll("span, div, button, i, b"));
          all.forEach(el => {
            const txt = (el.textContent || "").trim().toUpperCase();
            if (el.children.length === 0 && (txt === "PEAK" || txt === "CLIP")) {
              texts.push(el);
              const parent = el.parentElement;
              if (parent) {
                const sibs = Array.from(parent.querySelectorAll("span, div, i")).filter(s => s !== el && s.children.length === 0 && (s.textContent || "").trim() === "");
                sibs.forEach(s => leds.push(s));
              }
            } else if (el.children.length === 0 && (txt === "" || txt === "0") && ((el.id && /clip|peak/i.test(el.id)) || (el.className && typeof el.className === "string" && /clip|peak|led|dot/i.test(el.className)))) {
              const inStripHeader = el.closest("[id*='strip'], [id*='meter'], [class*='header'], [class*='clip'], [class*='peak']");
              if (inStripHeader) leds.push(el);
            }
          });
          return { leds: Array.from(new Set(leds)), texts: Array.from(new Set(texts)) };
        }
        function applyHardwarePeakLED(root, trig, forceOff) {
          const { leds, texts } = findPeakParts(root);
          texts.forEach(t => {
            if (t.textContent.trim() !== "PEAK") t.textContent = "PEAK";
            t.style.backgroundColor = "transparent";
            t.style.color = "#9ca3af";
            t.style.boxShadow = "none";
            t.classList.remove("active", "bg-red-600", "text-white");
          });
          leds.forEach(led => {
            if (forceOff) {
              led.dataset.peakHold = "0";
            } else if (trig) {
              led.dataset.peakHold = "0.5";
            } else {
              led.dataset.peakHold = String(Math.max(0, (parseFloat(led.dataset.peakHold || "0") - stepDt)));
            }
            const hold = parseFloat(led.dataset.peakHold || "0");
            const on = !forceOff && hold > 0;
            const glow = Math.min(1, hold / 0.25);
            led.style.borderRadius = "9999px";
            led.style.borderWidth = "1px";
            led.style.borderStyle = "solid";
            if (on) {
              led.style.background = "radial-gradient(circle at 32% 28%, #ffffff 0%, #ff6b6b 24%, #ef4444 58%, #7f1d1d 100%)";
              led.style.borderColor = "#fecaca";
              led.style.boxShadow = `0 0 ${Math.round(4 + glow * 8)}px rgba(255, 59, 48, ${(0.65 + glow * 0.35).toFixed(2)}), 0 0 ${Math.round(10 + glow * 14)}px rgba(220, 38, 38, ${(0.35 + glow * 0.35).toFixed(2)}), inset 0 1px 2px rgba(255,255,255,0.85)`;
              led.style.transform = `scale(${(1 + glow * 0.06).toFixed(3)})`;
            } else {
              led.style.background = "radial-gradient(circle at 35% 30%, #3a1515 0%, #1d0b0b 65%, #0c0505 100%)";
              led.style.borderColor = "rgba(255, 255, 255, 0.12)";
              led.style.boxShadow = "0 1px 1px rgba(255,255,255,0.06), inset 0 1px 3px rgba(0,0,0,0.95)";
              led.style.transform = "scale(1)";
            }
            led.classList.toggle("active", on);
          });
        }
        const mPeak = Math.max(
          typeof peakL !== "undefined" ? peakL : 0,
          typeof peakR !== "undefined" ? peakR : 0,
          typeof levelL !== "undefined" ? levelL : 0,
          typeof levelR !== "undefined" ? levelR : 0
        );
        const mRoot = document.getElementById("master-strip") || document;
        /* ZQ_PEAK_PFL_PATCH: LED lama dinonaktifkan, diganti modul peak baru */
        [1, 2].forEach(ch => {
          const cRoot = document.getElementById("channel-strip-" + ch);
          const muted = isChannelMuted(cRoot, ch);
          const cPeak = getChannelPeak(cRoot, ch);
          /* ZQ_PEAK_PFL_PATCH: LED lama dinonaktifkan, diganti modul peak baru */
        });
      })();
        drawPAZSpectrum(dt);

        requestAnimationFrame(render);
      }


        requestAnimationFrame(render);
    }

    function updateLEDColumn(segs, level, peakLevel = 0) {
      const activeCount = Math.round(level * segs.length);
      const peakIdx = peakLevel > 0.02 ? Math.min(segs.length - 1, Math.max(0, Math.round(peakLevel * segs.length) - 1)) : -1;
      segs.forEach((seg, idx) => {
        const isPeakDot = idx === peakIdx && idx >= activeCount;
        if (idx < activeCount || isPeakDot) {
          if (idx >= 21) seg.className = 'vu-seg flex-1 rounded-[2px] bg-red-500 shadow-sm shadow-red-500';
          else if (idx >= 17) seg.className = 'vu-seg flex-1 rounded-[2px] bg-orange-400';
          else if (idx >= 13) seg.className = 'vu-seg flex-1 rounded-[2px] bg-yellow-400';
          else seg.className = 'vu-seg flex-1 rounded-[2px] bg-emerald-400';
        } else {
          if (idx >= 21) seg.className = 'vu-seg flex-1 rounded-[2px] bg-red-950/60';
          else if (idx >= 17) seg.className = 'vu-seg flex-1 rounded-[2px] bg-orange-950/50';
          else if (idx >= 13) seg.className = 'vu-seg flex-1 rounded-[2px] bg-yellow-950/50';
          else seg.className = 'vu-seg flex-1 rounded-[2px] bg-emerald-950/50';
        }
      });
    }

    function selectFocusTarget(target) {
      state.focusedTarget = target;
      applyFocusTargetUI();
    }
    function applyFocusTargetUI() {
      const t = state.focusedTarget || 'ch1';
      const s1 = document.getElementById('channel-strip-1');
      const s2 = document.getElementById('channel-strip-2');
      const sm = document.getElementById('master-strip');
      if (s1) s1.style.boxShadow = t === 'ch1' ? '0 0 0 2px #f59e0b, 0 0 18px rgba(245,158,11,0.35), inset 0 1px 0 rgba(255,255,255,0.18)' : '';
      if (s2) s2.style.boxShadow = t === 'ch2' ? '0 0 0 2px #f59e0b, 0 0 18px rgba(245,158,11,0.35), inset 0 1px 0 rgba(255,255,255,0.18)' : '';
      if (sm) sm.style.boxShadow = t === 'master' ? '0 0 0 2px #f59e0b, 0 0 18px rgba(245,158,11,0.35), inset 0 1px 0 rgba(255,255,255,0.18)' : '';
      const b1 = document.getElementById('routing-box-ch1');
      const b2 = document.getElementById('routing-box-ch2');
      const bm = document.getElementById('routing-box-master');
      if (b1) b1.classList.toggle('hidden', t !== 'ch1');
      if (b2) b2.classList.toggle('hidden', t !== 'ch2');
      if (bm) bm.classList.toggle('hidden', t !== 'master');
      const bs = document.getElementById('spectrum-box');
      if (bs) bs.classList.toggle('hidden', t !== 'master');
    }
                    window._pazFreeze = false;
window._pazShowMax = true;
window._pazLFRes = 40;
window._pazWeight = "=";
window._pazDetect = "PEAK";
window._pazRespMs = 160;
window._pazCycleLF = function () {
  window._pazLFRes = window._pazLFRes === 40 ? 120 : 40;
  const b = document.getElementById("paz-btn-lf");
  if (b) b.textContent = "LF:" + window._pazLFRes + "Hz";
};
window._pazCycleWt = function () {
  window._pazWeight = window._pazWeight === "=" ? "A" : "=";
  const b = document.getElementById("paz-btn-wt");
  if (b) b.textContent = "WT:" + window._pazWeight;
};
window._pazCycleDet = function () {
  window._pazDetect = window._pazDetect === "PEAK" ? "RMS" : "PEAK";
  const b = document.getElementById("paz-btn-det");
  if (b) b.textContent = window._pazDetect;
};
window._pazCycleRsp = function () {
  window._pazRespMs = window._pazRespMs === 160 ? 320 : (window._pazRespMs === 320 ? 80 : 160);
  const b = document.getElementById("paz-btn-rsp");
  if (b) b.textContent = window._pazRespMs + "ms";
};
window._pazToggleFrz = function () {
  window._pazFreeze = !window._pazFreeze;
  const b = document.getElementById("paz-btn-frz");
  if (b) b.className = window._pazFreeze
    ? "px-1.5 py-0.5 rounded bg-sky-600 text-white border border-sky-400 font-bold"
    : "px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-200 border border-sky-700/60";
};
window._pazToggleMax = function () {
  window._pazShowMax = !window._pazShowMax;
  const b = document.getElementById("paz-btn-max");
  if (b) b.className = window._pazShowMax
    ? "px-1.5 py-0.5 rounded bg-amber-950/80 hover:bg-amber-900 text-amber-300 border border-amber-600/60"
    : "px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700";
};
window._pazClearMax = function () {
  if (window._pazMaxHold) window._pazMaxHold.fill(-80);
};
function aWeightDb(f) {
  const f2 = f * f;
  const num = 12194 * 12194 * f2 * f2;
  const den = (f2 + 20.6 * 20.6) * Math.sqrt((f2 + 107.7 * 107.7) * (f2 + 737.9 * 737.9)) * (f2 + 12194 * 12194);
  if (den <= 0) return -80;
  return 20 * Math.log10(Math.max(1e-9, num / den)) + 2.0;
}
function drawPAZSpectrum(dt) {
  const spCanvas = document.getElementById("spectrum-canvas");
  if (!spCanvas || spCanvas.offsetParent === null) return;
  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.max(200, spCanvas.clientWidth || 340);
  const cssH = Math.max(140, spCanvas.clientHeight || 172);
  if (spCanvas.width !== Math.round(cssW * dpr) || spCanvas.height !== Math.round(cssH * dpr)) {
    spCanvas.width = Math.round(cssW * dpr);
    spCanvas.height = Math.round(cssH * dpr);
  }
  const ctx = spCanvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const bg = ctx.createLinearGradient(0, 0, 0, cssH);
  bg.addColorStop(0, "#081738");
  bg.addColorStop(0.55, "#112f6b");
  bg.addColorStop(1, "#050d22");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cssW, cssH);

  const splitH = Math.max(76, Math.round(cssH * 0.6));
  const plotL = 24, plotR = cssW - 8, plotT = 6, plotB = splitH - 14;
  const plotW = Math.max(50, plotR - plotL);
  const plotH = Math.max(34, plotB - plotT);
  const nyq = (audioCtx ? audioCtx.sampleRate : 48000) / 2;
  const minF = 6, maxF = Math.min(20000, nyq);
  const fToX = (f) => plotL + (Math.log(Math.max(minF, Math.min(maxF, f)) / minF) / Math.log(maxF / minF)) * plotW;
  const dbToY = (db) => plotT + ((0 - Math.max(-80, Math.min(0, db))) / 80) * plotH;

  ctx.strokeStyle = "rgba(147, 197, 253, 0.22)";
  ctx.lineWidth = 1;
  ctx.font = "8.5px monospace";
  ctx.textAlign = "right";
  [0, -20, -40, -60, -80].forEach((d) => {
    const y = Math.round(dbToY(d)) + 0.5;
    ctx.beginPath(); ctx.moveTo(plotL, y); ctx.lineTo(plotR, y); ctx.stroke();
    ctx.fillStyle = "rgba(219, 234, 254, 0.8)";
    ctx.fillText(String(d), plotL - 3, y + 3);
  });

  const pazFreqs = [8, 16, 31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  ctx.textAlign = "center";
  pazFreqs.forEach((f) => {
    if (f <= maxF) {
      const x = Math.round(fToX(f)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, plotT); ctx.lineTo(x, plotB); ctx.stroke();
      ctx.fillStyle = "rgba(219, 234, 254, 0.85)";
      ctx.fillText(String(f), x, splitH - 3);
    }
  });

  const binCount = dsp.analyserSpectrum ? dsp.analyserSpectrum.frequencyBinCount : 1024;
  if (!window._pazFloatBuf || window._pazFloatBuf.length !== binCount) window._pazFloatBuf = new Float32Array(binCount);
  const pts = 128;
  if (!window._pazMaxHold || window._pazMaxHold.length !== pts) window._pazMaxHold = new Float32Array(pts).fill(-80);
  if (!window._pazSmoothCur || window._pazSmoothCur.length !== pts) window._pazSmoothCur = new Float32Array(pts).fill(-80);

  const isRun = audioCtx && audioCtx.state === "running" && dsp.analyserSpectrum;
  if (isRun && !window._pazFreeze) dsp.analyserSpectrum.getFloatFrequencyData(window._pazFloatBuf);

  const alpha = 1 - Math.exp(-Math.max(0.004, dt) / Math.max(0.04, window._pazRespMs / 1000));
  const curPts = [];
  const maxPts = [];

  for (let i = 0; i < pts; i++) {
    const tNorm = i / (pts - 1);
    const fCenter = minF * Math.pow(maxF / minF, tNorm);
    const bwOct = window._pazLFRes === 120 && fCenter < 180 ? 0.35 : 0.14;
    const f0 = Math.max(minF, fCenter * Math.pow(2, -bwOct * 0.5));
    const f1 = Math.min(maxF, fCenter * Math.pow(2, bwOct * 0.5));
    const b0 = Math.max(1, Math.floor((f0 / nyq) * binCount));
    const b1 = Math.min(binCount - 1, Math.max(b0, Math.ceil((f1 / nyq) * binCount)));

    let targetDb = -80;
    if (isRun && !window._pazFreeze) {
      if (window._pazDetect === "RMS") {
        let sumPow = 0, cnt = 0;
        for (let b = b0; b <= b1; b++) {
          const lin = Math.pow(10, (window._pazFloatBuf[b] + 10) / 20);
          sumPow += lin * lin;
          cnt++;
        }
        const rmsLin = cnt > 0 ? Math.sqrt(sumPow / cnt) : 0;
        targetDb = 20 * Math.log10(Math.max(1e-4, rmsLin));
      } else {
        let mx = -100;
        for (let b = b0; b <= b1; b++) {
          const v = window._pazFloatBuf[b] + 10;
          if (v > mx) mx = v;
        }
        targetDb = mx;
      }
      if (window._pazWeight === "A") targetDb += aWeightDb(fCenter);
      targetDb = Math.max(-80, Math.min(0, targetDb));
      window._pazSmoothCur[i] += (targetDb - window._pazSmoothCur[i]) * alpha;
    } else if (!isRun && !window._pazFreeze) {
      window._pazSmoothCur[i] = Math.max(-80, window._pazSmoothCur[i] - dt * 28);
    }

    const curVal = window._pazSmoothCur[i];
    if (!window._pazFreeze) {
      if (curVal >= window._pazMaxHold[i]) window._pazMaxHold[i] = curVal;
      else window._pazMaxHold[i] = Math.max(-80, window._pazMaxHold[i] - dt * 11);
    }

    const px = plotL + tNorm * plotW;
    curPts.push([px, dbToY(curVal)]);
    maxPts.push([px, dbToY(window._pazMaxHold[i])]);
  }

  ctx.strokeStyle = "#3b82f6"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(plotL, plotB); ctx.lineTo(plotR, plotB); ctx.stroke();

  if (window._pazShowMax) {
    ctx.beginPath();
    maxPts.forEach(([x, y], idx) => idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
    ctx.strokeStyle = "#f97316"; ctx.lineWidth = 1.4; ctx.stroke();
  }

  ctx.beginPath();
  curPts.forEach(([x, y], idx) => idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.strokeStyle = "#facc15"; ctx.lineWidth = 1.65; ctx.stroke();

  ctx.font = "bold 8.5px monospace"; ctx.textAlign = "left";
  ctx.fillStyle = "#facc15"; ctx.fillText("● L+R", plotL + 6, plotT + 9);
  if (window._pazShowMax) { ctx.fillStyle = "#f97316"; ctx.fillText("● Max L+R", plotL + 6, plotT + 19); }

  const spdTop = splitH + 2;
  const spdBot = cssH - 3;
  const spdH = Math.max(28, spdBot - spdTop);
  ctx.strokeStyle = "rgba(147, 197, 253, 0.25)";
  ctx.strokeRect(plotL, spdTop, plotW, spdH);

  const cx = plotL + plotW * 0.5;
  const cy = spdBot - 3;
  const rad = Math.min(plotW * 0.45, spdH - 6);

  ctx.strokeStyle = "rgba(147, 197, 253, 0.2)";
  [0.33, 0.66, 1].forEach((rFrac) => {
    ctx.beginPath(); ctx.arc(cx, cy, rad * rFrac, Math.PI, 0, false); ctx.stroke();
  });
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - rad * 0.72, cy - rad * 0.69); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + rad * 0.72, cy - rad * 0.69); ctx.stroke();

  ctx.font = "8px monospace";
  ctx.fillStyle = "rgba(219, 234, 254, 0.75)";
  ctx.textAlign = "left"; ctx.fillText("Left", plotL + 4, spdTop + 9);
  ctx.textAlign = "right"; ctx.fillText("Right", plotR - 4, spdTop + 9);
  ctx.fillStyle = "#f87171";
  ctx.textAlign = "left"; ctx.fillText("Anti Phase", plotL + 4, spdBot - 2);
  ctx.textAlign = "right"; ctx.fillText("Anti Phase", plotR - 4, spdBot - 2);

  if (isRun && !window._pazFreeze && dsp.analyserL && dsp.analyserR) {
    const len = 128;
    if (!window._pazL || window._pazL.length !== len) window._pazL = new Float32Array(len);
    if (!window._pazR || window._pazR.length !== len) window._pazR = new Float32Array(len);
    dsp.analyserL.getFloatTimeDomainData(window._pazL);
    dsp.analyserR.getFloatTimeDomainData(window._pazR);
    const sectors = 36;
    if (!window._pazBins) window._pazBins = new Float32Array(sectors);
    for (let s = 0; s < sectors; s++) window._pazBins[s] = Math.max(0, window._pazBins[s] - dt * 2.4);

    for (let i = 0; i < len; i += 2) {
      const l = window._pazL[i], r = window._pazR[i];
      const mid = (l + r) * 0.5;
      const side = (l - r) * 0.5;
      const mag = Math.min(1, Math.hypot(mid, side) * 2.4);
      const panNorm = Math.max(-1, Math.min(1, side / Math.max(0.02, Math.abs(mid) + Math.abs(side))));
      const bIdx = Math.min(sectors - 1, Math.max(0, Math.floor(((panNorm + 1) * 0.5) * sectors)));
      if (mag > window._pazBins[bIdx]) window._pazBins[bIdx] = mag;
    }

    ctx.beginPath();
    for (let s = 0; s < sectors; s++) {
      const frac = (s + 0.5) / sectors;
      const ang = -Math.PI * (1 - frac * 0.85) - Math.PI * 0.075;
      const rVal = rad * Math.min(1, window._pazBins[s]);
      const px = cx + Math.cos(ang) * rVal;
      const py = cy + Math.sin(ang) * rVal;
      if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
}
    function switchTab(tab) {
      state.activeTab = tab;
      ['mixer', 'rack', 'rear'].forEach(t => {
        document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tab);
        const btn = document.getElementById(`tab-btn-${t}`);
        if (t === tab) {
          btn.className = 'tab-btn px-3 py-1.5 rounded-lg text-xs font-bold transition bg-amber-500 text-black shadow';
        } else {
          btn.className = 'tab-btn px-3 py-1.5 rounded-lg text-xs font-bold text-zinc-300 hover:text-white transition';
        }
      });

      if (tab === 'rear') {
        requestAnimationFrame(() => renderPatchCables());
      }
    }

    let toastTimeout = null;
    function showToast(msg) {
      const box = document.getElementById('toast-box');
      const txt = document.getElementById('toast-msg');
      txt.textContent = msg;
      box.classList.remove('opacity-0', 'translate-y-2');
      clearTimeout(toastTimeout);
      toastTimeout = setTimeout(() => {
        box.classList.add('opacity-0', 'translate-y-2');
      }, 2600);
    }

    window.addEventListener('resize', () => {
      if (state.activeTab === 'rear') renderPatchCables();
    });

    window.onload = () => {
      initUI();
      startVisualLoop();
    };
