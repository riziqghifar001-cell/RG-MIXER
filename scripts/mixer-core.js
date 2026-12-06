
    const DN360_FREQS = RGDN360.frequencies;
    const SPX990_PRESETS = RGSPX990.presets;

    let savedChannelCount = 8;
    try {
      const storedCount = Number(localStorage.getItem('rg-mixer-channel-count'));
      if ([8, 12, 16, 24].includes(storedCount)) savedChannelCount = storedCount;
    } catch (error) {
      console.warn('Jumlah channel tersimpan tidak dapat dibaca:', error);
    }
    const CHANNEL_COUNT = savedChannelCount;
    const CHANNEL_IDS = Array.from({ length: CHANNEL_COUNT }, (_, index) => index + 1);
    function createDefaultCables() {
      return CHANNEL_IDS.map(ch => ({
        from: `src_ch${ch}`,
        to: `mix_line${ch}`,
        color: '#f59e0b'
      })).concat([
        { from: 'mix_ins1_send', to: 'eqx_a_in', color: '#38bdf8' },
        { from: 'eqx_a_out', to: 'mix_ins1_ret', color: '#a855f7' },
        { from: 'mix_ins2_send', to: 'eqx_b_in', color: '#38bdf8' },
        { from: 'eqx_b_out', to: 'mix_ins2_ret', color: '#a855f7' },
        { from: 'mix_aux1_out', to: 'spx_in', color: '#fb7185' },
        { from: 'spx_out_l', to: 'mix_ret_l', color: '#2dd4bf' },
        { from: 'spx_out_r', to: 'mix_ret_r', color: '#2dd4bf' },
        { from: 'mix_out_l', to: 'sys_in_l', color: '#22c55e' },
        { from: 'mix_out_r', to: 'sys_in_r', color: '#22c55e' }
      ]);
    }
    const CHANNEL_SOURCES = [
      { id: 'none', label: 'Off', icon: '⏻' },
      { id: 'internal', label: 'Synth', icon: '🎵' },
      { id: 'file', label: 'File', icon: '📁' },
      { id: 'driver', label: 'Driver', icon: '🔌' },
      { id: 'system', label: 'Capture', icon: '🖥️' }
    ];

    function createChannelState(ch) {
      return {
        gain: 0, hpfOn: false, hpfFreq: 80, high: 0,
        hiMidFreq: 3000, hiMidGain: 0, loMidFreq: 400, loMidGain: 0,
        low: 0, aux1: ch === 1 ? -10 : ch === 2 ? -12 : -60,
        aux2: -60, aux3: -60, auxPre1: false, auxPre2: false, auxPre3: false,
        pan: 0, faderDb: 0,
        mute: false, solo: false, source: ch <= 2 ? 'internal' : 'none',
        inputDeviceId: 'default',
        sourceLabel: ch === 1 ? 'Synth Loop A' : ch === 2 ? 'Bass Groove B' : 'No input'
      };
    }

    const state = {
      audioStarted: false,
      activeTab: 'mixer',
      eqxBypass: false,
      compressorOn: true,
      reverbOn: true,
      panicMuted: false,
      talkbackOn: false,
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
      patchCableMode: false,
      hardwareDevices: {
        inputs: [],
        outputs: []
      },
      unitPower: {
        'pwr-unit1': true,
        'pwr-unit2': true
      },
      dn360: {
        a: { scale: 12, hpf30: false, levelDb: 0, bands: new Array(DN360_FREQS.length).fill(0) },
        b: { scale: 12, hpf30: false, levelDb: 0, bands: new Array(DN360_FREQS.length).fill(0) }
      },
      cables: createDefaultCables(),
      channels: CHANNEL_IDS.reduce((channels, ch) => {
        channels[ch] = createChannelState(ch);
        return channels;
      }, {}),
      master: {
        faderDb: 0
      }
    };

    let audioCtx = null;
    let audioInitializationError = '';
    const dsp = {
      ch: CHANNEL_IDS.reduce((channels, ch) => {
        channels[ch] = {};
        return channels;
      }, {}),
      masterGain: null,
      outputLevelGain: null,
      compressor: null,
      compMakeupGain: null,
      outputSinkId: 'default',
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

    function renderChannelStrips() {
      const grid = document.getElementById('channel-strip-grid');
      const master = document.getElementById('master-strip');
      grid.querySelectorAll('[data-mixer-channel]').forEach(strip => strip.remove());

      CHANNEL_IDS.forEach(ch => {
        const strip = document.createElement('div');
        strip.id = `channel-strip-${ch}`;
        strip.dataset.mixerChannel = String(ch);
        strip.className = 'strip-bg channel-strip rounded-xl p-1.5 sm:p-2 flex flex-col justify-between relative transition-all cursor-pointer';
        strip.setAttribute('onpointerdown', `selectFocusTarget('ch${ch}')`);
        strip.innerHTML = `
          <div class="phillips-screw !w-2.5 !h-2.5 absolute top-1.5 left-1.5 opacity-75"></div>
          <div class="phillips-screw !w-2.5 !h-2.5 absolute top-1.5 right-1.5 opacity-75"></div>
          <div class="phillips-screw !w-2.5 !h-2.5 absolute bottom-1.5 left-1.5 opacity-75"></div>
          <div class="phillips-screw !w-2.5 !h-2.5 absolute bottom-1.5 right-1.5 opacity-75"></div>
          <div class="channel-strip-header flex items-center justify-between border-b border-zinc-700/80 pb-1.5 mb-2 px-3">
            <span class="font-black text-xs sm:text-sm tracking-wider text-zinc-100 drop-shadow">CH ${ch}</span>
            <div class="flex items-center gap-1"><span class="text-[9px] font-bold text-zinc-400">PEAK</span><span id="clip-ch${ch}" class="w-2.5 h-2.5 rounded-full bg-red-950 border border-red-900 transition-colors"></span></div>
          </div>
          <div class="channel-hpf-row flex items-center justify-between px-1">
            <span class="text-[9px] font-bold tracking-wider text-zinc-400">HPF</span>
            <button id="hpf-ch${ch}" onclick="toggleChannelHpf(${ch})" class="channel-hpf-btn" type="button" aria-pressed="false">OFF</button>
          </div>
          <div id="knobs-ch${ch}" class="channel-control-sections grid grid-cols-2 gap-y-1 my-1"></div>
            <div class="aux-mode-row flex items-center justify-center gap-1 my-1" aria-label="AUX send tap points">
              ${[1, 2, 3].map(aux => `<button id="aux-mode${aux}-ch${ch}" class="aux-mode-btn" type="button" aria-pressed="false" onclick="toggleAuxPrePost(${ch}, ${aux})">A${aux} POST</button>`).join('')}
            </div>
          <div class="channel-switches flex items-center justify-center gap-3 my-2">
            <button id="mute-ch${ch}" onclick="toggleMute(${ch})" class="channel-switch mute-switch" type="button" aria-pressed="false">MUTE</button>
            <button id="solo-ch${ch}" onclick="toggleSolo(${ch})" class="channel-switch solo-switch" type="button" aria-pressed="false">PFL</button>
          </div>
          <div id="fader-box-${ch}" class="mt-1"></div>
          <div class="channel-panel-mark">YAMAHA • MC2404 II</div>
        `;
        grid.insertBefore(strip, master);
      });
    }

    let mixerStripZoom = 1;
    function setMixerZoom(delta) {
      mixerStripZoom = Math.max(0.8, Math.min(1.4, mixerStripZoom + delta));
      const grid = document.getElementById('channel-strip-grid');
      grid.style.setProperty('--mixer-strip-width', `${180 * mixerStripZoom}px`);
      document.getElementById('mixer-zoom-value').textContent = `${Math.round(mixerStripZoom * 100)}%`;
      updateChannelMeterGeometry();
    }

    function setChannelCount(value) {
      const count = Number(value);
      if (![8, 12, 16, 24].includes(count)) {
        showToast('Jumlah channel harus 8, 12, 16, atau 24.');
        return;
      }
      try {
        localStorage.setItem('rg-mixer-channel-count', String(count));
      } catch (error) {
        console.error('Gagal menyimpan konfigurasi jumlah channel:', error);
        showToast('Konfigurasi channel tidak dapat disimpan di browser ini.');
        return;
      }
      location.reload();
    }

    function createInputRoutingUI() {
      const root = document.getElementById('input-routing-channels');
      root.innerHTML = '';
      CHANNEL_IDS.forEach(ch => {
        const card = document.createElement('div');
        card.id = `routing-box-ch${ch}`;
        card.className = 'channel-routing-card bg-zinc-950/60 border border-zinc-800 rounded-xl p-2.5 transition-all';
        card.innerHTML = `
          <div class="flex items-center justify-between mb-1.5">
            <span class="text-[10px] font-extrabold tracking-wider text-amber-400">CH ${ch} INPUT</span>
            <span id="ch${ch}-file-name" class="text-[10px] font-mono-tech text-zinc-300 truncate max-w-[165px]"></span>
          </div>
          <div class="grid grid-cols-5 gap-1 mb-2" id="source-list-${ch}"></div>
          <div class="flex items-center justify-between gap-2 mb-1">
            <button id="btn-file-play-${ch}" onclick="toggleFilePlayback(${ch})" class="hidden shrink-0 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-extrabold" type="button">PUTAR</button>
          </div>
          <div id="hw-in-box-${ch}" class="hidden space-y-1.5">
            <select id="hw-in-select-${ch}" onchange="bindHardwareInputDevice(${ch}, this.value)" class="hw-select w-full bg-zinc-900 border border-zinc-700 focus:border-amber-500 rounded-lg px-2.5 py-1.5 pr-7 text-[11px] font-mono-tech text-zinc-100 outline-none"></select>
            <div class="flex items-center justify-between text-[9px] font-mono-tech text-zinc-400 px-0.5">
              <label class="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" id="raw-audio-${ch}" checked onchange="rebindHardwareInput(${ch})" class="accent-amber-500 rounded" />
                <span>Raw Audio (No AGC/Echo)</span>
              </label><span class="text-emerald-400">Direct Stream</span>
            </div>
          </div>
          <input type="file" id="file-input-${ch}" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.aif,.aiff,.weba,.webm" class="hidden" onchange="handleFileUpload(${ch}, event)" />
        `;
        root.appendChild(card);
      });
    }

    function initUI() {
      const knobSpecs = [
        { key: 'gain', label: 'TRIM', min: -60, max: 20, defaultVal: 0, unit: ' dB', leftTag: '-60', rightTag: '+20' },
        { key: 'hpfFreq', label: 'HPF Hz', min: 20, max: 300, defaultVal: 80, unit: ' Hz', leftTag: '20', rightTag: '300' },
        { key: 'high', label: 'HIGH', min: -15, max: 15, defaultVal: 0, unit: ' dB', leftTag: '-15', rightTag: '+15' },
        { key: 'hiMidFreq', label: 'H-MID FRQ', min: 600, max: 10000, defaultVal: 3000, unit: 'Hz', leftTag: '600', rightTag: '10k' },
        { key: 'hiMidGain', label: 'H-MID GN',  min: -15, max: 15, defaultVal: 0, unit: ' dB', leftTag: '-15', rightTag: '+15' },
        { key: 'loMidFreq', label: 'L-MID FRQ', min: 80, max: 1600, defaultVal: 400, unit: 'Hz', leftTag: '80', rightTag: '1k6' },
        { key: 'loMidGain', label: 'L-MID GN',  min: -15, max: 15, defaultVal: 0, unit: ' dB', leftTag: '-15', rightTag: '+15' },
        { key: 'low',  label: 'LOW',  min: -15, max: 15, defaultVal: 0, unit: ' dB', leftTag: '-15', rightTag: '+15' },
        { key: 'aux1', label: 'AUX 1', min: -60, max: 10, defaultVal: -60, unit: ' dB', leftTag: '-60', rightTag: '+10' },
        { key: 'aux2', label: 'AUX 2', min: -60, max: 10, defaultVal: -60, unit: ' dB', leftTag: '-60', rightTag: '+10' },
        { key: 'aux3', label: 'AUX 3', min: -60, max: 10, defaultVal: -60, unit: ' dB', leftTag: '-60', rightTag: '+10' },
        { key: 'pan',  label: 'PAN',  min: -1, max: 1, defaultVal: 0, unit: '', leftTag: 'L', rightTag: 'R' }
      ];

      document.getElementById('channel-count-select').value = String(CHANNEL_COUNT);
      document.getElementById('mixer-console-model').textContent = `MC2404 II • ${CHANNEL_COUNT} CHANNEL`;
      renderChannelStrips();
      createInputRoutingUI();
      renderRearChannelJacks();
      updatePatchCableModeUI();
      renderPatchCables();

      CHANNEL_IDS.forEach(ch => {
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
        updateChannelHpf(ch);
        updateAuxModeUi(ch);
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
        const column = document.getElementById(id);
        column.innerHTML = '';
        for (let index = 0; index < 24; index++) {
          const segment = document.createElement('div');
          segment.className = 'vu-seg flex-1 rounded-[2px] bg-zinc-900 transition-colors duration-75';
          column.appendChild(segment);
        }
      });
      updateChannelMeterGeometry();
      requestAnimationFrame(updateChannelMeterGeometry);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(updateChannelMeterGeometry);
      }
      window.addEventListener('resize', updateChannelMeterGeometry);

      initOutboardRackUI();
      renderSourceLists();
      renderOutputDevices();
      updateOutputSupportUI();
      applyFocusTargetUI();
      renderDN360();
      updatePatchStatus();
      scanAudioHardware(false);
      updatePowerUI();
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
      syncCompressorUi();
      syncReverbUi();
    }

    function bindGenericKnob(...args) {
      RGKnob.bindGenericKnob(...args);
    }

    function setUnityFlatAll() {
      CHANNEL_IDS.forEach(ch => {
        Object.assign(state.channels[ch], {
          gain: 0, hpfOn: false, hpfFreq: 80, high: 0, hiMidFreq: 3000, hiMidGain: 0,
          loMidFreq: 400, loMidGain: 0,           low: 0, aux1: -60, aux2: -60, aux3: -60,
          auxPre1: false, auxPre2: false, auxPre3: false, pan: 0, faderDb: 0
        });
        ['gain', 'hpfFreq', 'high', 'hiMidFreq', 'hiMidGain', 'loMidFreq', 'loMidGain', 'low', 'aux1', 'aux2', 'aux3', 'pan'].forEach(k => {
          updateChannelDSPParam(ch, k, state.channels[ch][k]);
        });
        updateChannelHpf(ch);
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
      return createCompactRotaryKnob(ch, spec, initialVal);
    }

    function createCompactRotaryKnob(ch, spec, initialVal) {
      const wrap = document.createElement('div');
      wrap.className = ['gain', 'high', 'low', 'pan'].includes(spec.key)
        ? 'col-span-2 flex flex-col items-center w-full'
        : 'flex flex-col items-center w-full';
      const title = document.createElement('span');
      title.className = 'text-[9px] sm:text-[10px] font-bold tracking-wider text-zinc-400 mb-0.5';
      title.textContent = spec.label;
      const row = document.createElement('div');
      row.className = 'flex items-center justify-center gap-1 touch-control';
      const left = document.createElement('span');
      left.className = 'text-[8px] font-mono-tech text-zinc-500 w-4 text-right';
      left.textContent = spec.leftTag;
      const dial = document.createElement('div');
      dial.className = 'analog-knob';
      dial.setAttribute('role', 'slider');
      dial.setAttribute('tabindex', '0');
      dial.setAttribute('aria-valuemin', String(spec.min));
      dial.setAttribute('aria-valuemax', String(spec.max));
      const right = document.createElement('span');
      right.className = 'text-[8px] font-mono-tech text-zinc-500 w-4 text-left';
      right.textContent = spec.rightTag;
      const readout = document.createElement('span');
      readout.className = 'text-[9px] sm:text-[10px] font-mono-tech font-bold text-zinc-200 mt-0.5';
      row.append(left, dial, right);
      wrap.append(title, row, readout);

      function update(value) {
        const normalized = (value - spec.min) / (spec.max - spec.min);
        const angle = -135 + normalized * 270;
        dial.style.setProperty('--knob-angle', `${angle}deg`);
        dial.style.setProperty('--knob-progress', `${normalized * 270}deg`);
        let text;
        if (spec.key === 'pan') {
          text = Math.abs(value) < 0.04 ? 'C' : value < 0 ? `L${Math.round(Math.abs(value) * 100)}` : `R${Math.round(value * 100)}`;
        } else if (spec.key === 'hiMidFreq' || spec.key === 'loMidFreq') {
          text = value >= 1000 ? `${(value / 1000).toFixed(2)}kHz` : `${Math.round(value)}Hz`;
        } else if (spec.key.startsWith('aux') && value <= -59) {
          text = 'OFF';
        } else {
          text = `${value > 0 ? '+' : ''}${value.toFixed(1)}${spec.unit}`;
        }
        readout.textContent = text;
        dial.setAttribute('aria-valuenow', String(Number(value.toFixed(2))));
        dial.setAttribute('aria-valuetext', `${spec.label}: ${text}`);
        dial.setAttribute('aria-label', `${spec.label}: ${text}`);
        dial.title = `${spec.label}: ${text} • Double-click untuk reset`;
      }

      let value = initialVal;
      let startY = 0;
      let startValue = initialVal;
      const setValue = next => {
        value = Math.max(spec.min, Math.min(spec.max, next));
        state.channels[ch][spec.key] = value;
        update(value);
        updateChannelDSPParam(ch, spec.key, value);
      };
      update(value);
      dial.addEventListener('pointerdown', event => {
        event.preventDefault();
        dial.setPointerCapture(event.pointerId);
        startY = event.clientY;
        startValue = value;
      });
      dial.addEventListener('pointermove', event => {
        if (!dial.hasPointerCapture(event.pointerId)) return;
        setValue(startValue + ((startY - event.clientY) / 130) * (spec.max - spec.min));
      });
      dial.addEventListener('dblclick', () => setValue(spec.defaultVal));
      dial.addEventListener('keydown', event => {
        const step = (spec.max - spec.min) * (event.shiftKey ? 0.1 : 0.01);
        let next;
        if (event.key === 'ArrowUp' || event.key === 'ArrowRight') next = value + step;
        else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') next = value - step;
        else if (event.key === 'Home') next = spec.min;
        else if (event.key === 'End') next = spec.max;
        else return;
        event.preventDefault();
        setValue(next);
      });
      return wrap;
    }

    function createLegacyRotaryKnob(ch, spec, initialVal) {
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
      svg.setAttribute('role', 'slider');
      svg.setAttribute('tabindex', '0');
      svg.setAttribute('aria-valuemin', String(spec.min));
      svg.setAttribute('aria-valuemax', String(spec.max));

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
        svg.setAttribute('aria-valuenow', String(Number(val.toFixed(2))));
        svg.setAttribute('aria-valuetext', `${spec.label}: ${readout.textContent}`);
        svg.setAttribute('aria-label', `${spec.label}: ${readout.textContent}`);
        svg.setAttribute('title', `${spec.label}: ${readout.textContent} • Double-click untuk reset`);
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
      svg.addEventListener('keydown', (e) => {
        let next;
        const step = (spec.max - spec.min) * (e.shiftKey ? 0.1 : 0.01);
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = state.channels[ch][spec.key] + step;
        else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = state.channels[ch][spec.key] - step;
        else if (e.key === 'Home') next = spec.min;
        else if (e.key === 'End') next = spec.max;
        else return;
        e.preventDefault();
        next = Math.max(spec.min, Math.min(spec.max, next));
        state.channels[ch][spec.key] = next;
        updateVisual(next);
        updateChannelDSPParam(ch, spec.key, next);
      });

      return wrap;
    }

    function createVerticalFader(id, initialDb, isMaster, onChange) {
      const wrapper = document.createElement('div');
      wrapper.className = 'flex flex-col items-center select-none w-full';

      const trackBox = document.createElement('div');
      trackBox.className = 'm32-fader-well relative w-full max-w-[92px] h-[188px] sm:h-[208px] rounded-xl flex items-center justify-center touch-control cursor-ns-resize px-1.5';
      trackBox.setAttribute('role', 'slider');
      trackBox.setAttribute('tabindex', '0');
      trackBox.setAttribute('aria-valuemin', '-60');
      trackBox.setAttribute('aria-valuemax', '10');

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
        trackBox.setAttribute('aria-valuenow', String(Number(db.toFixed(1))));
        trackBox.setAttribute('aria-valuetext', dbLabel.textContent);
        trackBox.title = `${isMaster ? 'Master' : id} fader: ${dbLabel.textContent} • Double-click untuk unity`;
      }

      setFaderPosition(initialDb);

      function handlePointer(clientY) {
        const rect = trackBox.getBoundingClientRect();
        const travelPx = rect.height - (topPad + bottomPad + capHeight);
        const relY = clientY - rect.top - (topPad + capHeight / 2);
        const norm = 1 - Math.max(0, Math.min(1, relY / travelPx));
        const db = normToDb(norm);
        initialDb = db;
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
        initialDb = 0;
        setFaderPosition(0);
        onChange(0);
      });
      trackBox.addEventListener('keydown', (e) => {
        let next;
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = initialDb + (e.shiftKey ? 5 : 1);
        else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = initialDb - (e.shiftKey ? 5 : 1);
        else if (e.key === 'Home') next = -60;
        else if (e.key === 'End') next = 10;
        else return;
        e.preventDefault();
        next = Math.max(-60, Math.min(10, next));
        initialDb = next;
        setFaderPosition(next);
        onChange(next);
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

    function supportsAudioOutputSelection() {
      if (audioCtx) return typeof audioCtx.setSinkId === 'function';
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      return !!(AudioContextClass && AudioContextClass.prototype &&
        typeof AudioContextClass.prototype.setSinkId === 'function');
    }

    function updateOutputSupportUI() {
      const badge = document.getElementById('sink-support-badge');
      if (!badge) return;
      const supported = supportsAudioOutputSelection();
      badge.textContent = supported ? 'setSinkId READY' : 'DEFAULT OUTPUT';
      badge.title = supported
        ? 'Browser mendukung pemilihan perangkat output.'
        : 'Safari/iOS atau browser ini tidak mendukung setSinkId; output memakai perangkat default.';
      badge.className = supported
        ? 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
        : 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30';
    }

    function describeAudioDeviceError(error, purpose) {
      const name = error && error.name;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        return `Izin ${purpose} ditolak. Izinkan akses audio di pengaturan situs/browser, lalu coba lagi.`;
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return `${purpose} tidak ditemukan. Periksa perangkat input dan driver audio.`;
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        return `${purpose} tidak bisa dibuka. Tutup aplikasi lain yang memakai perangkat, lalu periksa driver.`;
      }
      if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
        return `Pengaturan ${purpose} tidak didukung perangkat ini. Pilih input lain atau ubah mode Raw.`;
      }
      if (name === 'TypeError') {
        return `Akses ${purpose} memerlukan browser modern melalui HTTPS atau localhost.`;
      }
      const detail = error && error.message ? ` ${error.message}` : '';
      return `Gagal mengakses ${purpose}.${detail}`;
    }

    async function scanAudioHardware(requestPermission = false) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
        showToast('Browser ini tidak menyediakan akses perangkat audio. Gunakan browser terbaru melalui HTTPS atau localhost.');
        return;
      }

      let permissionGranted = !requestPermission;
      if (requestPermission) {
        try {
          if (!navigator.mediaDevices.getUserMedia) {
            throw new Error('getUserMedia tidak tersedia; gunakan HTTPS atau localhost.');
          }
          const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          tempStream.getTracks().forEach(t => t.stop());
          permissionGranted = true;
        } catch (err) {
          showToast(describeAudioDeviceError(err, 'mikrofon'));
        }
      }

      let devices;
      try {
        devices = await navigator.mediaDevices.enumerateDevices();
      } catch (err) {
        showToast(describeAudioDeviceError(err, 'daftar perangkat audio'));
        return;
      }
      const inputs = devices.filter(d => d.kind === 'audioinput');
      const outputs = devices.filter(d => d.kind === 'audiooutput');

      state.hardwareDevices.inputs = inputs;
      state.hardwareDevices.outputs = outputs;

      document.getElementById('stat-devices').textContent = `${inputs.length} In / ${outputs.length} Out`;

      CHANNEL_IDS.forEach(ch => {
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
      const defaultOption = document.createElement('option');
      defaultOption.value = 'default';
      defaultOption.textContent = 'Default playback device';
      outSel.appendChild(defaultOption);

      outputs.filter(dev => dev.deviceId !== 'default').forEach((dev, idx) => {
        const opt = document.createElement('option');
        opt.value = dev.deviceId;
        const cleanName = dev.label || `Output Driver #${idx + 1}`;
        const badge = classifyDriverBadge(cleanName);
        opt.textContent = `[${badge}] ${cleanName}`;
        outSel.appendChild(opt);
      });

      if ([...outSel.options].some(o => o.value === prevSink)) {
        outSel.value = prevSink;
      } else {
        state.outputSinkId = 'default';
        state.outputDeviceLabel = 'Default playback device';
        dsp.outputSinkId = 'default';
        outSel.value = 'default';
      }

      renderOutputDevices();
      updateOutputSupportUI();
      if (requestPermission && permissionGranted) {
        showToast(`Ditemukan ${inputs.length} input dan ${outputs.length} output audio`);
      }
    }

    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {

    }

    function renderSourceLists() {
      CHANNEL_IDS.forEach(ch => {
        const container = document.getElementById(`source-list-${ch}`);
        container.innerHTML = '';
        CHANNEL_SOURCES.forEach(src => {
          const active = state.channels[ch].source === src.id;
          const btn = document.createElement('button');
          btn.onclick = () => selectChannelSource(ch, src.id);
          btn.title = src.id === 'file'
            ? 'Pilih file audio lokal, lalu tekan PUTAR untuk mendengarkan.'
            : `${src.label} sebagai input channel ${ch}`;
          btn.className = `flex flex-col items-center justify-center py-1.5 px-1 rounded-lg border text-center transition min-h-[44px] ${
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
        const filePlayButton = document.getElementById(`btn-file-play-${ch}`);
        const fileReady = !!(dsp.ch[ch].audioEl && dsp.ch[ch].audioEl.src);
        filePlayButton.classList.toggle('hidden', state.channels[ch].source !== 'file' || !fileReady);
        filePlayButton.textContent = dsp.ch[ch].audioEl && !dsp.ch[ch].audioEl.paused ? 'JEDA' : 'PUTAR';
        document.getElementById(`ch${ch}-file-name`).textContent = state.channels[ch].sourceLabel;
      });
    }

    function renderOutputDevices() {
      const container = document.getElementById('output-device-list');
      container.innerHTML = '';

      const list = [{ deviceId: 'default', label: 'Default playback device' }]
        .concat(state.hardwareDevices.outputs.filter(dev => dev.deviceId !== 'default'));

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
      const outSel = document.getElementById('hw-out-select');
      const selectedOption = [...outSel.options].find(option => option.value === sinkId);
      const label = selectedOption ? selectedOption.textContent : 'Default playback device';
      const previousSinkId = dsp.outputSinkId || 'default';
      const previousLabel = previousSinkId === 'default'
        ? 'Default playback device'
        : ((state.hardwareDevices.outputs.find(dev => dev.deviceId === previousSinkId) || {}).label || 'Selected output');

      if (sinkId !== 'default' && !supportsAudioOutputSelection()) {
        state.outputSinkId = 'default';
        state.outputDeviceLabel = 'Default playback device';
        outSel.value = 'default';
        document.getElementById('info-output-text').textContent = 'Output aktif: Default playback device';
        renderOutputDevices();
        updateOutputSupportUI();
        showToast('Browser ini tidak mendukung setSinkId (umumnya Safari/iOS). Output tetap memakai perangkat default.');
        return;
      }

      state.outputSinkId = sinkId;
      state.outputDeviceLabel = label;
      document.getElementById('info-output-text').textContent = `Output aktif: ${label}`;
      renderOutputDevices();

      if (!audioCtx) {
        updateOutputSupportUI();
        if (sinkId !== 'default') showToast(`Output ${label} akan dipakai setelah audio diaktifkan.`);
        return;
      }

      if (typeof audioCtx.setSinkId !== 'function') {
        state.outputSinkId = previousSinkId;
        state.outputDeviceLabel = previousLabel;
        outSel.value = previousSinkId;
        document.getElementById('info-output-text').textContent = `Output aktif: ${previousLabel}`;
        renderOutputDevices();
        updateOutputSupportUI();
        showToast('Pemilihan output khusus tidak didukung. Perangkat output sebelumnya tetap dipakai.');
        return;
      }

      try {
        await audioCtx.setSinkId(sinkId === 'default' ? '' : sinkId);
        dsp.outputSinkId = sinkId;
        showToast(`Output dirutekan ke: ${label}`);
      } catch (error) {
        console.error('Gagal mengubah perangkat output audio:', error);
        state.outputSinkId = previousSinkId;
        state.outputDeviceLabel = previousLabel;
        outSel.value = previousSinkId;
        document.getElementById('info-output-text').textContent = `Output aktif: ${previousLabel}`;
        renderOutputDevices();
        showToast(`Gagal pindah ke ${label}: ${error.message}. Output sebelumnya tetap dipakai.`);
      }
      updateOutputSupportUI();
    }

    async function bindHardwareInputDevice(ch, deviceId) {
      state.channels[ch].inputDeviceId = deviceId;
      if (state.channels[ch].source === 'driver') {
        await rebindHardwareInput(ch);
      }
    }

    async function rebindHardwareInput(ch) {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Input mikrofon memerlukan browser modern melalui HTTPS atau localhost.');
        }
        if (!audioCtx) initAudioEngine();

        if (dsp.ch[ch].activeStream) {
          dsp.ch[ch].activeStream.getTracks().forEach(t => t.stop());
          dsp.ch[ch].activeStream = null;
        }
        if (dsp.ch[ch].streamSourceNode) {
          try { dsp.ch[ch].streamSourceNode.disconnect(); } catch (error) {}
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
        if (devId && devId !== 'default') audioConstraints.deviceId = { exact: devId };

        const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
        dsp.ch[ch].activeStream = stream;
        const srcNode = audioCtx.createMediaStreamSource(stream);
        dsp.ch[ch].streamSourceNode = srcNode;
        srcNode.connect(dsp.ch[ch].inputBus);

        await scanAudioHardware(false);
        const sel = document.getElementById(`hw-in-select-${ch}`);
        const devLabel = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : 'Audio input device';
        state.channels[ch].sourceLabel = devLabel;
        document.getElementById(`ch${ch}-file-name`).textContent = devLabel;
        showToast(`CH ${ch} terhubung ke ${devLabel}`);
      } catch (err) {
        console.error(`Gagal menghubungkan input audio CH ${ch}:`, err);
        showToast(describeAudioDeviceError(err, `input mikrofon CH ${ch}`));
      }
    }

    async function toggleAudioEngine() {
      const creatingContext = !audioCtx;
      try {
        if (creatingContext) initAudioEngine(true);
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        } else if (audioCtx.state === 'running' && !creatingContext) {
          await audioCtx.suspend();
        } else if (audioCtx.state !== 'running') {
          throw new Error(`Status AudioContext tidak dikenal: ${audioCtx.state}`);
        }
        state.audioStarted = audioCtx.state === 'running';
        audioInitializationError = '';
      } catch (error) {
        console.error('Gagal mengaktifkan mesin audio:', error);
        if (creatingContext && audioCtx) {
          const failedContext = audioCtx;
          audioCtx = null;
          failedContext.close().catch(closeError => {
            console.error('Gagal menutup AudioContext yang tidak dapat diaktifkan:', closeError);
          });
        }
        state.audioStarted = false;
        audioInitializationError = error.name === 'NotAllowedError'
          ? 'Browser memblokir audio. Gunakan tombol ini lagi dan izinkan audio pada situs.'
          : `Audio gagal diaktifkan: ${error.message || error}`;
        showToast(audioInitializationError);
      }
      updatePowerUI();
    }

    function updatePowerUI() {
      const running = audioCtx && audioCtx.state === 'running';
      const badge = document.getElementById('audio-engine-badge');
      const dot = document.getElementById('engine-dot');
      const statusText = document.getElementById('engine-status-text');
      const btn = document.getElementById('btn-power-audio');
      const btnLabel = document.getElementById('btn-power-label');

      if (audioInitializationError) {
        dot.className = 'w-1.5 h-1.5 rounded-full bg-red-500';
        statusText.textContent = 'AUDIO ERROR';
        statusText.className = 'text-red-400';
        badge.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-950/70 text-red-300 border border-red-800';
        btn.className = 'audio-power-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-red-700 hover:bg-red-600 text-white shadow-lg transition active:scale-95';
        btnLabel.textContent = 'COBA LAGI';
        btn.title = audioInitializationError;
        btn.setAttribute('aria-label', audioInitializationError);
        btn.setAttribute('aria-pressed', 'false');
        return;
      }

      badge.className = running
        ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950/70 text-emerald-300 border border-emerald-800'
        : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-800 text-zinc-400 border border-zinc-700';
      btn.setAttribute('aria-pressed', String(!!running));
      btn.setAttribute('aria-label', running ? 'Jeda audio' : 'Aktifkan audio');
      btn.title = running ? 'Audio aktif; tekan untuk menjeda mesin audio.' : 'Aktifkan mesin audio; diperlukan sebelum mixer mengeluarkan suara.';
      if (running) {
        dot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse';
        statusText.textContent = 'DSP LIVE';
        statusText.className = 'text-emerald-400';
        btn.className = 'audio-power-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-amber-500 hover:bg-amber-400 text-black shadow-lg transition active:scale-95';
        btnLabel.textContent = 'AUDIO AKTIF';
      } else {
        dot.className = 'w-1.5 h-1.5 rounded-full bg-zinc-500';
        statusText.textContent = 'STANDBY';
        statusText.className = 'text-zinc-400';
        btn.className = 'audio-power-btn flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg transition active:scale-95';
        btnLabel.textContent = 'AKTIFKAN AUDIO';
      }
    }

    function initAudioEngine(allowAutoStart = false) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error('Web Audio API tidak didukung browser ini.');
      audioCtx = new AudioContextClass({ latencyHint: 'interactive' });
      const context = audioCtx;
      context.onstatechange = () => {
        if (audioCtx !== context) return;
        state.audioStarted = audioCtx.state === 'running';
        updatePowerUI();
      };
      if (!allowAutoStart && audioCtx.state === 'running') {
        audioCtx.suspend().catch(error => {
          console.error('Gagal menahan AudioContext hingga aktivasi pengguna:', error);
          audioInitializationError = `Audio standby gagal: ${error.message || error}`;
          updatePowerUI();
        });
      }

      document.getElementById('stat-samplerate').textContent = `${(audioCtx.sampleRate / 1000).toFixed(1)} kHz`;

      dsp.masterGain = audioCtx.createGain();
      dsp.limiter = audioCtx.createDynamicsCompressor();
      dsp.limiter.threshold.value = -1;
      dsp.limiter.knee.value = 0;
      dsp.limiter.ratio.value = 20;
      dsp.limiter.attack.value = 0.001;
      dsp.limiter.release.value = 0.08;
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
      dsp.compressor.knee.value = state.dbx.overEasy ? 20 : 0;
      dsp.compressor.threshold.value = 0; // Unity when off
      dsp.compressor.ratio.value = 1;     // 1:1 when off
      dsp.compressor.attack.value = 0.004;
      dsp.compressor.release.value = 0.14;

      dsp.compMakeupGain = audioCtx.createGain();
      dsp.compMakeupGain.gain.value = 1.0;

      // Yamaha SPX990 Multi-FX send/return
      dsp.reverbInputGain = audioCtx.createGain();
      dsp.reverbInputGain.gain.value = state.spx.inputLevel;
      dsp.reverbWet = audioCtx.createGain();
      dsp.reverbWet.gain.value = 0.0;

      dsp.splitter = audioCtx.createChannelSplitter(2);
      dsp.analyserL = audioCtx.createAnalyser();
      dsp.analyserR = audioCtx.createAnalyser();
      dsp.analyserSpectrum = audioCtx.createAnalyser();
      dsp.analyserL.fftSize = 256;
      dsp.analyserR.fftSize = 256;
      dsp.analyserSpectrum.fftSize = 2048; dsp.analyserSpectrum.smoothingTimeConstant = 0.72;

      // Master processing: modeled console color, dbx dynamics, then a safety limiter.
      dsp.masterGain.connect(mcWarm); mcWarm.connect(mcPres); mcPres.connect(mcAir); mcAir.connect(mcSat); dsp.mcSat = mcSat;

      dsp.masterBusSplitter = audioCtx.createChannelSplitter(2);
      dsp.masterOutL = audioCtx.createGain();
      dsp.masterOutR = audioCtx.createGain();
      dsp.compMakeupGain.connect(dsp.limiter);
      dsp.limiter.connect(dsp.masterBusSplitter);
      dsp.masterBusSplitter.connect(dsp.masterOutL, 0);
      dsp.masterBusSplitter.connect(dsp.masterOutR, 1);

      dsp.sysInL = audioCtx.createGain();
      dsp.sysInR = audioCtx.createGain();
      dsp.sysMerger = audioCtx.createChannelMerger(2);
      dsp.sysMerger.connect(dsp.outputLevelGain);

      dsp.aux1OutBus = audioCtx.createGain();
      dsp.aux2OutBus = audioCtx.createGain();
      dsp.aux3OutBus = audioCtx.createGain();

      dsp.retInL = audioCtx.createGain();
      dsp.retInR = audioCtx.createGain();
      dsp.retMerger = audioCtx.createChannelMerger(2);

      dsp.dbxInBus = audioCtx.createGain();
      dsp.mcSat.connect(dsp.dbxInBus);
      dsp.compressor.connect(dsp.compMakeupGain);
      dsp.dbxInputAnalyser = audioCtx.createAnalyser();
      dsp.dbxInputAnalyser.fftSize = 1024;
      dsp.dbxInputData = new Float32Array(dsp.dbxInputAnalyser.fftSize);
      dsp.dbxInputMeterMute = audioCtx.createGain();
      dsp.dbxInputMeterMute.gain.value = 0;
      dsp.dbxInBus.connect(dsp.dbxInputAnalyser);
      dsp.dbxInputAnalyser.connect(dsp.dbxInputMeterMute);
      dsp.dbxInputMeterMute.connect(audioCtx.destination);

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

      CHANNEL_IDS.forEach(ch => {
        const c = dsp.ch[ch];
        const bankKey = ch === 1 ? 'a' : 'b';
        c.inputBus = audioCtx.createGain();
        c.lineInBus = audioCtx.createGain();
        c.trimGain = audioCtx.createGain();
        c.insRetBus = audioCtx.createGain();
        if (ch <= 2) {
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

          c.eqxFilters = RGDN360.createBandFilters(audioCtx);
          c.dnLevelGain = audioCtx.createGain();
          c.dnLevelGain.gain.value = dbToGain(state.dn360[bankKey].levelDb);
          c.dnOverloadAnalyser = audioCtx.createAnalyser();
          c.dnOverloadAnalyser.fftSize = 256;
          c.dnOverloadMuteGain = audioCtx.createGain();
          c.dnOverloadMuteGain.gain.value = 0;
          c.dnLevelGain.connect(c.dnOverloadAnalyser);
          c.dnOverloadAnalyser.connect(c.dnOverloadMuteGain);
          c.dnOverloadMuteGain.connect(audioCtx.destination);

          c.eqxInBus.connect(c.hpfBypassGain);
          c.eqxInBus.connect(c.hpf30);
          c.hpf30.connect(c.hpfActiveGain);
          c.hpfBypassGain.connect(c.hpfMerge);
          c.hpfActiveGain.connect(c.hpfMerge);
          c.hpfMerge.connect(c.eqxFilters[0]);
          c.eqxFilters[c.eqxFilters.length - 1].connect(c.dnLevelGain);
          state.dn360[bankKey].bands.forEach((gain, index) => {
            RGDN360.setBandGain(audioCtx, c.eqxFilters[index], gain, state.eqxBypass, state.dn360[bankKey].scale);
          });
        }

        c.eqLow = audioCtx.createBiquadFilter();
        c.eqLow.type = 'lowshelf';
        c.eqLow.frequency.value = 100;
        c.channelHpf = audioCtx.createBiquadFilter();
        c.channelHpf.type = state.channels[ch].hpfOn ? 'highpass' : 'allpass';
        c.channelHpf.frequency.value = state.channels[ch].hpfFreq;
        c.channelHpf.Q.value = 0.707;

        c.eqHiMid = audioCtx.createBiquadFilter(); c.eqHiMid.type = 'peaking'; c.eqHiMid.frequency.value = 3000; c.eqHiMid.Q.value = 1.2;
        c.eqLoMid = audioCtx.createBiquadFilter(); c.eqLoMid.type = 'peaking'; c.eqLoMid.frequency.value = 400; c.eqLoMid.Q.value = 1.2;

        c.eqHigh = audioCtx.createBiquadFilter();
        c.eqHigh.type = 'highshelf';
        c.eqHigh.frequency.value = 8000;

        c.panner = audioCtx.createStereoPanner();
        c.faderGain = audioCtx.createGain();
        [1, 2, 3].forEach(index => {
          c[`aux${index}PreGain`] = audioCtx.createGain();
          c[`aux${index}PostGain`] = audioCtx.createGain();
          c[`aux${index}PreGain`].connect(dsp[`aux${index}OutBus`]);
          c[`aux${index}PostGain`].connect(dsp[`aux${index}OutBus`]);
        });
        c.chAnalyser = audioCtx.createAnalyser();
        c.chAnalyser.fftSize = 128;

        c.lineInBus.connect(c.trimGain);
        c.channelHpf.connect(c.eqLow);
        c.eqLow.connect(c.eqLoMid); c.eqLoMid.connect(c.eqHiMid); c.eqHiMid.connect(c.eqHigh);
        c.eqHigh.connect(c.panner);
        c.panner.connect(c.faderGain);
        c.faderOutGain = audioCtx.createGain(); c.faderOutGain.gain.value = 1; c.pflGain = audioCtx.createGain(); c.pflGain.gain.value = 0; c.faderGain.connect(c.faderOutGain); c.faderOutGain.connect(c.chAnalyser); c.panner.connect(c.pflGain); c.pflGain.connect(c.chAnalyser);
        [1, 2, 3].forEach(index => {
          c.panner.connect(c[`aux${index}PreGain`]);
          c.faderGain.connect(c[`aux${index}PostGain`]);
        });

        ['gain', 'hpfFreq', 'high', 'hiMidFreq', 'hiMidGain', 'loMidFreq', 'loMidGain', 'low', 'aux1', 'aux2', 'aux3', 'pan'].forEach(k => {
          updateChannelDSPParam(ch, k, state.channels[ch][k]);
        });
        applyChannelGain(ch);
      });

      applyDbxParameters();
      applySpxParameters();
      applyMasterGain();
      recomputeAudioRouting();
      RGSPX990.install().catch(error => {
        console.error('SPX990 DSP gagal diinisialisasi:', error);
        showToast(`SPX990 memakai fallback audio: ${error.message || error}`);
      });
      RGDbx160A.install().catch(error => {
        console.error('dbx 160A AudioWorklet gagal diinisialisasi:', error);
        showToast('dbx 160A memakai compressor Web Audio standar (AudioWorklet tidak tersedia).');
      });
      RGMasterLimiter.install().catch(error => {
        console.error('Master safety limiter AudioWorklet gagal diinisialisasi:', error);
        showToast(`Limiter master memakai fallback native: ${error.message || error}`);
      });
      if (state.outputSinkId !== 'default') selectOutputSinkDevice(state.outputSinkId);
      if (allowAutoStart || audioCtx.state === 'suspended') updatePowerUI();
      setTimeout(() => { if (typeof recomputeAudioRouting === 'function') recomputeAudioRouting(); }, 80);
      startInternalSynthLoop();
      showToast(audioCtx.state === 'running'
        ? 'Audio DSP engine aktif.'
        : 'Audio DSP siap. Tekan AKTIFKAN AUDIO untuk mendengar.');
    }

    function startInternalSynthLoop() {
      if (dsp.internalTimer) clearInterval(dsp.internalTimer);
      let step = 0;
      const ch1Notes = [261.63, 329.63, 392.00, 493.88, 392.00, 329.63, 293.66, 392.00];
      const ch2Bass  = [65.41, 65.41, 82.41, 98.00, 73.42, 73.42, 98.00, 82.41];

      dsp.internalTimer = setInterval(() => {
        if (!audioCtx || audioCtx.state !== 'running') return;
        const now = audioCtx.currentTime;

        CHANNEL_IDS.forEach(ch => {
          const bass = ch % 2 === 0;
          if (state.channels[ch].source !== 'internal' || (bass && step % 2 !== 0)) return;
          const sequence = bass ? ch2Bass : ch1Notes;
          const seqStep = bass ? Math.floor(step / 2) : step;
          const octave = Math.pow(2, Math.floor((ch - 1) / 2));
          const osc = audioCtx.createOscillator();
          const env = audioCtx.createGain();
          const duration = bass ? 0.45 : 0.25;
          osc.type = bass ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(sequence[seqStep % sequence.length] * octave, now);
          env.gain.setValueAtTime(0.001, now);
          env.gain.exponentialRampToValueAtTime(bass ? 0.22 : 0.16, now + (bass ? 0.03 : 0.02));
          env.gain.exponentialRampToValueAtTime(0.001, now + duration - 0.01);
          if (bass) {
            const filter = audioCtx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 320;
            osc.connect(filter);
            filter.connect(env);
          } else {
            osc.connect(env);
          }
          env.connect(dsp.ch[ch].inputBus);
          osc.start(now);
          osc.stop(now + duration);
        });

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

      if (sourceType === 'file') {
        state.channels[ch].sourceLabel = dsp.ch[ch].audioEl ? state.channels[ch].sourceLabel : 'Choose audio file';
        renderSourceLists();
        // Keep the file picker in the original user gesture for iOS Safari.
        document.getElementById(`file-input-${ch}`).click();
        return;
      }

      if (sourceType === 'none') {
        state.channels[ch].sourceLabel = 'No input';
        renderSourceLists();
        return;
      }

      renderSourceLists();

      if (sourceType === 'internal') {
        state.channels[ch].sourceLabel = ch === 1 ? 'Synth Loop A' : ch === 2 ? 'Bass Groove B' : 'Internal synth';
        document.getElementById(`ch${ch}-file-name`).textContent = state.channels[ch].sourceLabel;
      } else if (sourceType === 'driver') {
        await rebindHardwareInput(ch);
      } else if (sourceType === 'system') {
        try {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
            throw new Error('Audio sistem memerlukan browser modern melalui HTTPS atau localhost.');
          }
          if (!audioCtx) initAudioEngine();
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
          state.channels[ch].sourceLabel = 'System / Tab Audio';
          document.getElementById(`ch${ch}-file-name`).textContent = state.channels[ch].sourceLabel;
          showToast(`CH ${ch}: Audio Sistem terhubung (Raw)`);
        } catch (err) {
          state.channels[ch].source = 'none';
          state.channels[ch].sourceLabel = 'No input';
          renderSourceLists();
          if (err.message !== 'no-system-audio') {
            console.error(`Gagal membuka system audio CH ${ch}:`, err);
            showToast(describeAudioDeviceError(err, 'audio tab/layar'));
          }
        }
      }
    }

    function handleFileUpload(ch, event) {
      const file = event.target.files[0];
      if (!file) return;
      if (!audioCtx) {
        try {
          initAudioEngine();
        } catch (error) {
          console.error('Gagal menyiapkan file audio:', error);
          showToast(`File audio tidak dapat diputar: ${error.message || error}`);
          event.target.value = '';
          return;
        }
      }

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
      state.channels[ch].sourceLabel = file.name;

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
        audioInitializationError = '';
        updatePowerUI();
        playButton.textContent = 'JEDA';
        showToast(`CH ${ch} memutar: ${document.getElementById(`ch${ch}-file-name`).textContent}`);
      }).catch(err => {
        state.audioStarted = false;
        updatePowerUI();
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
      if (key === 'hpfFreq') c.channelHpf.frequency.setTargetAtTime(val, now, 0.015);
      if (key === 'high') c.eqHigh.gain.setTargetAtTime(val, now, 0.015);
      if (key === 'hiMidFreq') c.eqHiMid.frequency.setTargetAtTime(val, now, 0.015);
      if (key === 'hiMidGain') c.eqHiMid.gain.setTargetAtTime(val, now, 0.015);
      if (key === 'loMidFreq') c.eqLoMid.frequency.setTargetAtTime(val, now, 0.015);
      if (key === 'loMidGain') c.eqLoMid.gain.setTargetAtTime(val, now, 0.015);
      if (key === 'low')  c.eqLow.gain.setTargetAtTime(val, now, 0.015);
      if (key === 'aux1' || key === 'aux2' || key === 'aux3') {
        const index = Number(key.slice(3));
        const gain = dbToGain(val);
        const isPre = !!state.channels[ch][`auxPre${index}`];
        c[`aux${index}PreGain`].gain.setTargetAtTime(isPre ? gain : 0, now, 0.015);
        c[`aux${index}PostGain`].gain.setTargetAtTime(isPre ? 0 : gain, now, 0.015);
      }
      if (key === 'pan')  c.panner.pan.setTargetAtTime(val, now, 0.015);
    }

    function updateAuxModeUi(ch) {
      [1, 2, 3].forEach(index => {
        const pre = !!state.channels[ch][`auxPre${index}`];
        const button = document.getElementById(`aux-mode${index}-ch${ch}`);
        if (!button) return;
        button.textContent = `A${index} ${pre ? 'PRE' : 'POST'}`;
        button.setAttribute('aria-pressed', String(pre));
        button.classList.toggle('is-pre', pre);
      });
    }

    function toggleAuxPrePost(ch, index) {
      if (!state.channels[ch] || ![1, 2, 3].includes(index)) return;
      const key = `auxPre${index}`;
      state.channels[ch][key] = !state.channels[ch][key];
      updateAuxModeUi(ch);
      updateChannelDSPParam(ch, `aux${index}`, state.channels[ch][`aux${index}`]);
    }

    function updateChannelHpf(ch) {
      const filter = dsp.ch[ch].channelHpf;
      if (filter) filter.type = state.channels[ch].hpfOn ? 'highpass' : 'allpass';
      const button = document.getElementById(`hpf-ch${ch}`);
      if (button) {
        const enabled = state.channels[ch].hpfOn;
        button.textContent = enabled ? 'IN' : 'OFF';
        button.classList.toggle('is-active', enabled);
        button.setAttribute('aria-pressed', String(enabled));
      }
    }

    function toggleChannelHpf(ch) {
      state.channels[ch].hpfOn = !state.channels[ch].hpfOn;
      updateChannelHpf(ch);
    }

    function applyChannelGain(ch) {
      if (!audioCtx) return;
      const anySolo = CHANNEL_IDS.some(channel => state.channels[channel].solo);
      const chState = state.channels[ch];
      const audible = !state.panicMuted && !chState.mute && (!anySolo || chState.solo);
      const target = audible ? dbToGain(chState.faderDb) : 0;
      dsp.ch[ch].faderGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.015);
      /* ZQ_PEAK_PFL_PATCH: SOLO = PFL (pre-fader, abaikan posisi fader); tanpa SOLO = post-fader */
      const zqC = dsp.ch[ch];
      if (zqC.faderOutGain) zqC.faderOutGain.gain.setTargetAtTime(anySolo ? 0 : 1, audioCtx.currentTime, 0.015);
      if (zqC.pflGain) zqC.pflGain.gain.setTargetAtTime((anySolo && chState.solo) ? 1 : 0, audioCtx.currentTime, 0.015);
    }

    function applyMasterGain() {
      if (!audioCtx) return;
      const target = state.panicMuted ? 0 : dbToGain(state.master.faderDb);
      dsp.masterGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.005);
    }

    function togglePanicMute() {
      state.panicMuted = !state.panicMuted;
      const now = audioCtx ? audioCtx.currentTime : 0;
      if (audioCtx && dsp.outputLevelGain) {
        dsp.outputLevelGain.gain.setTargetAtTime(state.panicMuted ? 0 : state.outputLevel, now, 0.005);
      }
      if (audioCtx) applyMasterGain();
      CHANNEL_IDS.forEach(applyChannelGain);
      const button = document.getElementById('btn-panic');
      button.textContent = state.panicMuted ? 'RELEASE MUTE' : 'PANIC MUTE';
      button.setAttribute('aria-pressed', String(state.panicMuted));
      button.classList.toggle('is-muted', state.panicMuted);
      showToast(state.panicMuted ? 'PANIC MUTE aktif: seluruh output dibisukan.' : 'Panic mute dilepas.');
    }

    async function toggleTalkback() {
      if (state.talkbackOn) {
        if (dsp.talkbackStream) dsp.talkbackStream.getTracks().forEach(track => track.stop());
        if (dsp.talkbackSource) {
          try { dsp.talkbackSource.disconnect(); } catch (error) {}
          dsp.talkbackSource = null;
        }
        state.talkbackOn = false;
        document.getElementById('btn-talkback').setAttribute('aria-pressed', 'false');
        document.getElementById('btn-talkback').classList.remove('is-active');
        showToast('Talkback nonaktif.');
        return;
      }
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Talkback memerlukan HTTPS atau localhost dan dukungan mikrofon.');
        }
        if (!audioCtx) initAudioEngine();
        if (audioCtx.state !== 'running') await audioCtx.resume();
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(dsp.masterGain);
        dsp.talkbackStream = stream;
        dsp.talkbackSource = source;
        state.talkbackOn = true;
        document.getElementById('btn-talkback').setAttribute('aria-pressed', 'true');
        document.getElementById('btn-talkback').classList.add('is-active');
        updatePowerUI();
        showToast('Talkback aktif. Jaga gain mikrofon dan loudspeaker untuk mencegah feedback.');
      } catch (error) {
        console.error('Gagal mengaktifkan talkback:', error);
        showToast(describeAudioDeviceError(error, 'mikrofon talkback'));
      }
    }

    function setOutputLevel(val) {
      state.outputLevel = val / 100;
      document.getElementById('level-output-val').textContent = `${val}%`;
      if (audioCtx && dsp.outputLevelGain) {
        dsp.outputLevelGain.gain.setTargetAtTime(state.panicMuted ? 0 : state.outputLevel, audioCtx.currentTime, 0.015);
      }
    }

    function toggleMute(ch) {
      state.channels[ch].mute = !state.channels[ch].mute;
      const btn = document.getElementById(`mute-ch${ch}`);
      btn.classList.toggle('is-active', state.channels[ch].mute);
      btn.setAttribute('aria-pressed', String(state.channels[ch].mute));
      CHANNEL_IDS.forEach(channel => applyChannelGain(channel));
    }

    function toggleSolo(ch) {
      state.channels[ch].solo = !state.channels[ch].solo;
      const btn = document.getElementById(`solo-ch${ch}`);
      btn.classList.toggle('is-active', state.channels[ch].solo);
      btn.setAttribute('aria-pressed', String(state.channels[ch].solo));
      CHANNEL_IDS.forEach(channel => applyChannelGain(channel));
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
        const scaleSwitch = document.getElementById(`dn360-scale-switch-${bankKey}`);
        scaleSwitch.setAttribute('aria-pressed', String(bankState.scale === 6));
        scaleSwitch.setAttribute('aria-label', `DN360 Bank ${bankKey.toUpperCase()} range ±${bankState.scale} dB`);
        const hpfSwitch = document.getElementById(`dn360-hpf-switch-${bankKey}`);
        hpfSwitch.setAttribute('aria-pressed', String(bankState.hpf30));
        hpfSwitch.setAttribute('aria-label', `DN360 Bank ${bankKey.toUpperCase()} 30 Hz high-pass filter ${bankState.hpf30 ? 'on' : 'off'}`);

        DN360_FREQS.forEach((freq, idx) => {
          const col = document.createElement('div');
          col.className = 'w-5 flex flex-col items-center justify-center touch-control cursor-ns-resize shrink-0';
          col.setAttribute('role', 'slider');
          col.setAttribute('tabindex', '0');
          col.setAttribute('aria-label', `DN360 ${bankKey.toUpperCase()} ${formatDN360Freq(freq)} Hz`);
          col.setAttribute('aria-valuemin', String(-bankState.scale));
          col.setAttribute('aria-valuemax', String(bankState.scale));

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
            col.setAttribute('aria-valuenow', String(Number(clamped.toFixed(1))));
            col.setAttribute('aria-valuetext', `${clamped.toFixed(1)} dB`);
            col.title = `${formatDN360Freq(freq)} Hz: ${clamped.toFixed(1)} dB • Double-click untuk reset`;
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
            const nextDb = RGDN360.clampBandGain(startDb + (deltaY / 36) * maxScale, maxScale);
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
          col.addEventListener('keydown', (e) => {
            let next;
            if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = bankState.bands[idx] + 0.5;
            else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = bankState.bands[idx] - 0.5;
            else if (e.key === 'Home') next = -bankState.scale;
            else if (e.key === 'End') next = bankState.scale;
            else return;
            e.preventDefault();
            next = RGDN360.clampBandGain(next, bankState.scale);
            bankState.bands[idx] = next;
            updateCapPos(next);
            applyEqxFilter(chNum, idx, next);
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
      knobEl.setAttribute('role', 'slider');
      knobEl.setAttribute('tabindex', '0');
      knobEl.setAttribute('aria-valuemin', '-24');
      knobEl.setAttribute('aria-valuemax', '6');

      function updateKnobAngle(db) {
        const angle = (db / 12) * 130;
        knobEl.style.transform = `rotate(${angle}deg)`;
        knobEl.setAttribute('aria-valuenow', String(Number(db.toFixed(1))));
        knobEl.setAttribute('aria-valuetext', `${db.toFixed(1)} dB`);
        knobEl.title = `DN360 ${bankKey.toUpperCase()} level: ${db.toFixed(1)} dB • Double-click untuk reset`;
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
      knobEl.onkeydown = (e) => {
        let next;
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = bankState.levelDb + 0.5;
        else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = bankState.levelDb - 0.5;
        else if (e.key === 'Home') next = -24;
        else if (e.key === 'End') next = 6;
        else return;
        e.preventDefault();
        bankState.levelDb = Math.max(-24, Math.min(6, next));
        updateKnobAngle(bankState.levelDb);
        if (audioCtx && dsp.ch[chNum].dnLevelGain) {
          dsp.ch[chNum].dnLevelGain.gain.setTargetAtTime(dbToGain(bankState.levelDb), audioCtx.currentTime, 0.015);
        }
      };
    }

    function toggleDn360Scale(bankKey) {
      const b = state.dn360[bankKey];
      b.scale = b.scale === 12 ? 6 : 12;
      if (b.scale === 6) {
        b.bands = b.bands.map(value => RGDN360.clampBandGain(value, b.scale));
        b.bands.forEach((value, idx) => applyEqxFilter(bankKey === 'a' ? 1 : 2, idx, value));
      }
      document.getElementById(`dn360-scale-thumb-${bankKey}`).style.marginTop = b.scale === 12 ? '0px' : '8px';
      renderDN360();
    }

    function toggleDn360Hpf(bankKey) {
      const b = state.dn360[bankKey];
      const chNum = bankKey === 'a' ? 1 : 2;
      b.hpf30 = !b.hpf30;
      document.getElementById(`dn360-hpf-thumb-${bankKey}`).style.marginTop = b.hpf30 ? '0px' : '8px';
      const hpfSwitch = document.getElementById(`dn360-hpf-switch-${bankKey}`);
      hpfSwitch.setAttribute('aria-pressed', String(b.hpf30));
      hpfSwitch.setAttribute('aria-label', `DN360 Bank ${bankKey.toUpperCase()} 30 Hz high-pass filter ${b.hpf30 ? 'on' : 'off'}`);

      if (audioCtx && dsp.ch[chNum].hpfActiveGain) {
        const now = audioCtx.currentTime;
        dsp.ch[chNum].hpfActiveGain.gain.setTargetAtTime(b.hpf30 ? 1 : 0, now, 0.015);
        dsp.ch[chNum].hpfBypassGain.gain.setTargetAtTime(b.hpf30 ? 0 : 1, now, 0.015);
      }
      showToast(`DN360 Bank ${bankKey.toUpperCase()} 30Hz HPF: ${b.hpf30 ? 'IN' : 'OUT'}`);
    }

    function applyEqxFilter(ch, bandIdx, val) {
      if (!audioCtx || !dsp.ch[ch].eqxFilters) return;
      const bankKey = ch === 1 ? 'a' : 'b';
      RGDN360.setBandGain(audioCtx, dsp.ch[ch].eqxFilters[bandIdx], val, state.eqxBypass, state.dn360[bankKey].scale);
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
        for (let b = 0; b < DN360_FREQS.length; b++) applyEqxFilter(chNum, b, 0);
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
        dsp.compressor.threshold.setTargetAtTime(RGDbx160A.thresholdToDbfs(state.dbx.threshold), now, 0.015);
        dsp.compressor.ratio.setTargetAtTime(RGDbx160A.nativeFallbackRatio(state.dbx.ratio), now, 0.015);
        dsp.compressor.knee.setTargetAtTime(state.dbx.overEasy ? 20 : 0, now, 0.015);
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

    function syncCompressorUi() {
      const active = state.compressorOn;
      const btn = document.getElementById('btn-toggle-comp');
      const bypassLed = document.getElementById('dbx-bypass-led');
      const rearBadge = document.getElementById('rear-dbx-badge');
      if (!btn || !bypassLed) return;

      btn.textContent = active ? 'TERPASANG (ON)' : 'PASANG KE RAK (OFF)';
      btn.className = active
        ? 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-amber-500 text-black transition'
        : 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-zinc-800 text-zinc-200 border border-zinc-700 hover:border-amber-500 transition';
      bypassLed.className = active
        ? 'w-2 h-2 rounded-full bg-red-950 border border-red-900 mb-1'
        : 'w-2 h-2 rounded-full bg-red-500 shadow shadow-red-500 mb-1';

      if (rearBadge) {
        rearBadge.textContent = active ? 'ACTIVE IN RACK' : 'BYPASSED';
        rearBadge.className = active
          ? 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400'
          : 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400';
      }
    }

    function toggleCompressor() {
      state.compressorOn = !state.compressorOn;
      syncCompressorUi();
      applyDbxParameters();
      showToast(`dbx 160A Compressor ${state.compressorOn ? 'AKTIF' : 'BYPASS'}`);
    }

    function updateSpxLcd() {
      const p = SPX990_PRESETS[state.spx.presetIdx];
      document.getElementById('spx-prog-num').textContent = p.num;
      document.getElementById('spx-lcd-line1-l').textContent = p.name;
      document.getElementById('spx-lcd-line1-r').textContent = p.sub;
      document.getElementById('spx-lcd-line2').textContent = `${p.detail} • WET/DRY ${Math.round(state.spx.wetMix * 100)}%`;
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
      dsp.reverbWet.gain.setTargetAtTime(state.reverbOn ? state.spx.wetMix : 0.0, now, 0.02);
      RGSPX990.apply();
    }

    function syncReverbUi() {
      const active = state.reverbOn;
      const btn = document.getElementById('btn-toggle-reverb');
      const rearBadge = document.getElementById('rear-spx-badge');
      const frontButton = document.getElementById('spx-btn-bypass');
      if (!btn) return;

      btn.textContent = active ? 'TERPASANG (ON)' : 'PASANG KE RAK (OFF)';
      btn.className = active
        ? 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-amber-500 text-black transition'
        : 'px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-zinc-800 text-zinc-200 border border-zinc-700 hover:border-amber-500 transition';
      if (rearBadge) {
        rearBadge.textContent = active ? 'ACTIVE IN RACK' : 'BYPASSED';
        rearBadge.className = active
          ? 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400'
          : 'text-[9px] font-mono-tech px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400';
      }
      if (frontButton) {
        frontButton.textContent = active ? 'BYPASS FX' : 'FX OFF';
        frontButton.setAttribute('aria-pressed', String(!active));
      }
    }

    function toggleReverb() {
      state.reverbOn = !state.reverbOn;
      syncReverbUi();
      applySpxParameters();
      showToast(`Yamaha SPX990 FX ${state.reverbOn ? 'AKTIF (AUX 1 Send terhubung)' : 'BYPASS'}`);
    }

    function storeSpxMemory() {
      const memory = {
        presetIdx: state.spx.presetIdx,
        inputLevel: state.spx.inputLevel,
        wetMix: state.spx.wetMix
      };
      try {
        localStorage.setItem('rg-mixer-spx-memory-v1', JSON.stringify(memory));
      } catch (error) {
        console.error('Gagal menyimpan memori SPX990:', error);
        showToast('Memori SPX990 tidak dapat disimpan di browser ini.');
        return;
      }
      showToast(`SPX990 memory tersimpan: ${SPX990_PRESETS[memory.presetIdx].name}`);
    }

    function recallSpxMemory() {
      try {
        const memory = JSON.parse(localStorage.getItem('rg-mixer-spx-memory-v1') || 'null');
        if (!memory || !Number.isInteger(memory.presetIdx) ||
            memory.presetIdx < 0 || memory.presetIdx >= SPX990_PRESETS.length ||
            !Number.isFinite(memory.inputLevel) || !Number.isFinite(memory.wetMix)) {
          showToast('Belum ada memori SPX990 valid. Tekan STORE untuk menyimpan.');
          return;
        }
        state.spx.presetIdx = memory.presetIdx;
        state.spx.inputLevel = Math.max(0, Math.min(1, memory.inputLevel));
        state.spx.wetMix = Math.max(0, Math.min(1, memory.wetMix));
        updateSpxLcd();
        applySpxParameters();
        showToast(`SPX990 memory dipanggil: ${SPX990_PRESETS[memory.presetIdx].name}`);
      } catch (error) {
        console.error('Gagal membaca memori SPX990:', error);
        showToast('Memori SPX990 rusak dan tidak dapat dipanggil.');
      }
    }

    // =========================================================================
    // REAR PANEL PATCHBAY & CABLES (ZQ_REAR_PATCH_V1)
    // =========================================================================
    let activeDragPatch = null;

    const JACK_DEFS = {
      sys_in_l:      { dir: 'in',  unit: 'pwr-unit1', label: 'INPUT AUDIO SISTEM L' },
      sys_in_r:      { dir: 'in',  unit: 'pwr-unit1', label: 'INPUT AUDIO SISTEM R' },
      mix_ins1_send: { dir: 'out', unit: 'pwr-unit2', label: 'MIXER CH 1 INSERT SEND' },
      mix_ins1_ret:  { dir: 'in',  unit: 'pwr-unit2', label: 'MIXER CH 1 INSERT RETURN' },
      mix_ins2_send: { dir: 'out', unit: 'pwr-unit2', label: 'MIXER CH 2 INSERT SEND' },
      mix_ins2_ret:  { dir: 'in',  unit: 'pwr-unit2', label: 'MIXER CH 2 INSERT RETURN' },
      mix_aux1_out:  { dir: 'out', unit: 'pwr-unit2', label: 'MIXER AUX 1 OUTPUT' },
      mix_aux2_out:  { dir: 'out', unit: 'pwr-unit2', label: 'MIXER AUX 2 OUTPUT' },
      mix_aux3_out:  { dir: 'out', unit: 'pwr-unit2', label: 'MIXER AUX 3 OUTPUT' },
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

    CHANNEL_IDS.forEach(ch => {
      JACK_DEFS[`src_ch${ch}`] = { dir: 'out', unit: 'pwr-unit1', label: `AUDIO SOURCE CH ${ch}` };
      JACK_DEFS[`mix_line${ch}`] = { dir: 'in', unit: 'pwr-unit2', label: `MIXER CH ${ch} LINE IN` };
    });

    function renderRearChannelJacks() {
      const sourceContainer = document.getElementById('rear-source-channel-jacks');
      const extraLineContainer = document.getElementById('rear-extra-line-jacks');
      const extraLineHeading = document.getElementById('rear-extra-line-heading');
      if (!sourceContainer || !extraLineContainer || !extraLineHeading) return;

      sourceContainer.innerHTML = CHANNEL_IDS.map(ch => `
        <div class="flex flex-col items-center gap-1">
          <div class="hw-trs-jack" data-jack="src_ch${ch}" data-label="AUDIO SOURCE CH ${ch}" onpointerdown="handleJackPointerDown(event, 'src_ch${ch}')">
            <div class="hw-trs-washer"></div><div class="hw-trs-hex"></div><div class="hw-trs-bore"></div>
          </div>
          <span class="text-[10px] font-mono-tech font-bold text-slate-200">CH ${ch}</span>
        </div>
      `).join('');

      const additionalChannels = CHANNEL_IDS.filter(ch => ch > 2);
      extraLineHeading.textContent = `CHANNEL ${additionalChannels[0]}-${CHANNEL_COUNT} LINE INPUTS`;
      extraLineContainer.innerHTML = additionalChannels.map(ch => `
        <div class="flex flex-col items-center gap-0.5">
          <div class="hw-trs-jack" data-jack="mix_line${ch}" data-label="MIXER CH ${ch} LINE IN" onpointerdown="handleJackPointerDown(event, 'mix_line${ch}')">
            <div class="hw-trs-washer"></div><div class="hw-trs-hex"></div><div class="hw-trs-bore"></div>
          </div>
          <span class="text-[7.5px] font-mono-tech text-slate-200">LINE ${ch}</span>
        </div>
      `).join('');
    }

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
      state.patchCableMode = !state.patchCableMode;
      clearJackSelections();
      updatePatchCableModeUI();
      renderPatchCables();
      setRearBanner(state.patchCableMode
        ? 'Mode kabel aktif: tap atau tarik kabel dari satu jack ke jack tujuan.'
        : 'Routing default aktif. Mode kabel lanjutan dinonaktifkan.');
      showToast(state.patchCableMode ? 'Mode kabel lanjutan aktif' : 'Mode kabel lanjutan nonaktif');
    }

    function updatePatchCableModeUI() {
      const modeButton = document.getElementById('btn-cable-mode');
      const disconnectButton = document.getElementById('btn-disconnect-cables');
      if (!modeButton || !disconnectButton) return;

      modeButton.textContent = state.patchCableMode ? 'KABEL AKTIF' : 'MODE KABEL';
      modeButton.setAttribute('aria-pressed', String(state.patchCableMode));
      modeButton.className = state.patchCableMode
        ? 'px-3.5 py-1.5 rounded-xl bg-amber-500 text-black text-xs font-black tracking-wide shadow-md shadow-amber-500/20'
        : 'px-3.5 py-1.5 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-zinc-200 transition';
      disconnectButton.disabled = !state.patchCableMode;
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
      if (!state.patchCableMode) {
        setRearBanner('Aktifkan MODE KABEL untuk mengubah koneksi patch.');
        showToast('Mode kabel lanjutan belum aktif');
        return;
      }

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
      if (!state.patchCableMode) return;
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
      const occupiedCableIndex = state.cables.findIndex(cable =>
        cable.from === jackId || cable.to === jackId
      );
      if (occupiedCableIndex >= 0) {
        removeCableByIndex(occupiedCableIndex);
        return;
      }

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
      if (!state.patchCableMode) return;
      state.cables = [];
      clearJackSelections();
      renderPatchCables();
      recomputeAudioRouting();
      setRearBanner('Semua kabel dilepas (0 terpasang)');
      showToast('Semua kabel dilepas!');
    }

    function restoreDefaultCables() {
      state.cables = createDefaultCables();
      clearJackSelections();
      renderPatchCables();
      recomputeAudioRouting();
      setRearBanner(`Default routing studio terpasang (${state.cables.length} kabel — semua channel, Insert A/B, AUX 1, Stereo Return, Main Out)`);
      showToast('Default routing studio terpasang');
    }

    function renderPatchCables() {
      const container = document.getElementById('patchbay-container');
      const svg = document.getElementById('patch-svg');
      document.getElementById('cable-count').textContent = state.cables.length;

      if (!svg) return;
      if (!state.patchCableMode || !container || container.offsetParent === null) {
        svg.innerHTML = '';
        return;
      }
      const baseRect = container.getBoundingClientRect();
      const scaleX = baseRect.width / (container.offsetWidth || 1);
      const scaleY = baseRect.height / (container.offsetHeight || 1);
      const cableScale = state.cables.length > 20 ? 0.72 : 1;
      const shadowWidth = 9 * cableScale;
      const cableWidth = 6.5 * cableScale;
      const highlightWidth = 1.8 * cableScale;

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
          <g>
            <path d="M ${x1} ${y1 + 7} C ${x1} ${cy1 + 9}, ${x2} ${cy2 + 9}, ${x2} ${y2 + 7}"
                  fill="none" stroke="rgba(0,0,0,0.75)" stroke-width="${shadowWidth}" stroke-linecap="round" />
            <path d="M ${x1} ${y1} C ${x1} ${cy1}, ${x2} ${cy2}, ${x2} ${y2}"
                  fill="none" stroke="${cable.color}" stroke-width="${cableWidth}" stroke-linecap="round" />
            <path d="M ${x1} ${y1 - 1.4} C ${x1} ${cy1 - 1.4}, ${x2} ${cy2 - 1.4}, ${x2} ${y2 - 1.4}"
                  fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="${highlightWidth}" stroke-linecap="round" />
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
      const dynamicOutNodes = CHANNEL_IDS.flatMap(ch => [
        dsp.ch[ch].inputBus, dsp.ch[ch].trimGain,
        dsp.ch[ch].dnLevelGain, dsp.ch[ch].chAnalyser,
        dsp.ch[ch].insRetBus
      ]).concat([
        dsp.aux1OutBus, dsp.aux2OutBus, dsp.aux3OutBus,
        dsp.masterOutL, dsp.masterOutR,
        dsp.compMakeupGain,
        dsp.spxOutL, dsp.spxOutR,
        dsp.retInL, dsp.retInR, dsp.retMerger,
        dsp.sysInL, dsp.sysInR,
        dsp.spxInL, dsp.spxInR,
        dsp.dbxInBus,
        dsp.masterBusSplitter
      ]);
      dynamicOutNodes.forEach(n => { if (n) { try { n.disconnect(); } catch (e) {} } });
      if (dsp.mcSat) { try { dsp.mcSat.disconnect(); } catch (e) {} }

      // 2. Koneksi internal tetap dalam masing-masing unit
      if (dsp.mcSat && dsp.dbxInBus && dsp.compressor) {
        dsp.mcSat.connect(dsp.dbxInBus);
        dsp.dbxInBus.connect(dsp.compressor);
        dsp.compMakeupGain.connect(dsp.limiter);
        dsp.limiter.connect(dsp.masterBusSplitter);
        dsp.masterBusSplitter.connect(dsp.masterOutL, 0);
        dsp.masterBusSplitter.connect(dsp.masterOutR, 1);
      }
      if (dsp.dbxInBus && dsp.dbxInputAnalyser) {
        dsp.dbxInBus.connect(dsp.dbxInputAnalyser);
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
        CHANNEL_IDS.forEach(ch => dsp.ch[ch].chAnalyser.connect(dsp.masterGain));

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

      // DN360 inserts remain on channels 1-2; all strips receive input through their line jacks.
      CHANNEL_IDS.forEach(ch => {
        const c = dsp.ch[ch];
        if (ch <= 2) {
          const bankKey = ch === 1 ? 'a' : 'b';
          const retJack = ch === 1 ? 'mix_ins1_ret' : 'mix_ins2_ret';
          c.hpfActiveGain.gain.value = state.dn360[bankKey].hpf30 ? 1 : 0;
          c.hpfBypassGain.gain.value = state.dn360[bankKey].hpf30 ? 0 : 1;
          if (isJackOccupied(retJack)) {
            c.insRetBus.connect(c.channelHpf);
          } else {
            c.trimGain.connect(c.channelHpf);
          }
        } else {
          c.trimGain.connect(c.channelHpf);
        }
      });

      // 4. System Output L & R (aktif saat Unit 1 POWER ON)
      if (sourcePowerOn) {
        dsp.sysInL.connect(dsp.sysMerger, 0, 0);
        dsp.sysInR.connect(dsp.sysMerger, 0, 1);
      }

      // 5. Peta Node Audio untuk setiap Jack di Panel Belakang
      const outMap = {};
      CHANNEL_IDS.forEach(ch => {
        outMap[`src_ch${ch}`] = sourcePowerOn ? dsp.ch[ch].inputBus : null;
      });
      Object.assign(outMap, {
        mix_ins1_send: mixerPowerOn  ? dsp.ch[1].trimGain : null,
        mix_ins2_send: mixerPowerOn  ? dsp.ch[2].trimGain : null,
        mix_aux1_out:  mixerPowerOn  ? dsp.aux1OutBus : null,
        mix_aux2_out:  mixerPowerOn  ? dsp.aux2OutBus : null,
        mix_aux3_out:  mixerPowerOn  ? dsp.aux3OutBus : null,
        mix_out_l:     mixerPowerOn  ? dsp.masterOutL : null,
        mix_out_r:     mixerPowerOn  ? dsp.masterOutR : null,
        eqx_a_out:     dsp.ch[1].dnLevelGain,
        eqx_b_out:     dsp.ch[2].dnLevelGain,
        dbx_out:       dsp.compMakeupGain,
        spx_out_l:     dsp.spxOutL,
        spx_out_r:     dsp.spxOutR
      });

      const inMap = {};
      CHANNEL_IDS.forEach(ch => {
        inMap[`mix_line${ch}`] = dsp.ch[ch].lineInBus;
      });
      Object.assign(inMap, {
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
      });

      const connectedLineChannels = new Set();

      state.cables.forEach(cable => {
        const defFrom = JACK_DEFS[cable.from];
        const outId = (defFrom && defFrom.dir === 'out') ? cable.from : cable.to;
        const inId  = (defFrom && defFrom.dir === 'out') ? cable.to : cable.from;

        const srcNode = outMap[outId];
        const dstNode = inMap[inId];
        if (!srcNode || !dstNode) return;

        const lineChannel = inId.startsWith('mix_line') ? Number(inId.slice(8)) : 0;
        const isMixerLineInput = CHANNEL_IDS.includes(lineChannel);
        if (isMixerLineInput) connectedLineChannels.add(lineChannel);

        // Sisipkan micro-delay 1ms jika Aux Out dikirim balik ke jalur Mixer agar bebas siklus zero-delay WebAudio
        const isFeedbackPotential = ['mix_aux1_out', 'mix_aux2_out', 'mix_aux3_out'].includes(outId) &&
          (isMixerLineInput || ['mix_ins1_ret', 'mix_ins2_ret', 'mix_ret_l', 'mix_ret_r'].includes(inId));

        if (isFeedbackPotential) {
          const guardDelay = audioCtx.createDelay(0.05);
          guardDelay.delayTime.value = 0.001;
          srcNode.connect(guardDelay);
          guardDelay.connect(dstNode);
        } else {
          srcNode.connect(dstNode);
        }
      });

      CHANNEL_IDS.forEach(ch => {
        dsp.ch[ch].zqPatched = mixerPowerOn && connectedLineChannels.has(ch);
      });
    }

    function updatePatchStatus() {
      const ins1 = isJackOccupied('mix_ins1_send') || isJackOccupied('mix_ins1_ret');
      const ins2 = isJackOccupied('mix_ins2_send') || isJackOccupied('mix_ins2_ret');
      const aux1 = isJackOccupied('mix_aux1_out');
      const aux2 = isJackOccupied('mix_aux2_out');
      const aux3 = isJackOccupied('mix_aux3_out');
      const ret  = isJackOccupied('mix_ret_l') || isJackOccupied('mix_ret_r');
      const stat = document.getElementById('stat-insert');
      if (!stat) return;

      const tags = [];
      if (ins1 && ins2) tags.push('INS 1+2');
      else if (ins1) tags.push('INS 1');
      else if (ins2) tags.push('INS 2');
      if (aux1) tags.push('AUX1');
      if (aux2) tags.push('AUX2');
      if (aux3) tags.push('AUX3');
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
      const dn360OverloadData = { a: new Float32Array(256), b: new Float32Array(256) };
      const dn360OverloadHoldUntil = { a: 0, b: 0 };
      let smoothDbL = -60, smoothDbR = -60;
      let peakHoldL = 0, peakHoldR = 0, holdTimerL = 0, holdTimerR = 0, lastTs = performance.now();
      const freqData = new Uint8Array(1024); const specPeaks = new Float32Array(64);

      function updateDN360OverloadLeds(nowTs) {
        const running = audioCtx && audioCtx.state === 'running';
        ['a', 'b'].forEach((bankKey) => {
          const chNum = bankKey === 'a' ? 1 : 2;
          const analyzer = dsp.ch[chNum].dnOverloadAnalyser;
          const overloaded = running && RGDN360.detectOverload(analyzer, dn360OverloadData[bankKey]);
          if (overloaded) dn360OverloadHoldUntil[bankKey] = nowTs + 350;

          const active = !!running && nowTs < dn360OverloadHoldUntil[bankKey];
          const led = document.getElementById(`dn360-overload-${bankKey}`);
          if (led.dataset.overload === String(active)) return;
          led.dataset.overload = String(active);
          led.className = active
            ? 'w-2 h-2 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]'
            : 'w-2 h-2 rounded-full bg-zinc-600';
          led.setAttribute('aria-label', `DN360 Bank ${bankKey.toUpperCase()}: ${active ? 'digital overload at or above 0 dBFS' : 'no overload'}`);
          led.title = active ? 'Digital overload detected at or above 0 dBFS' : 'Digital overload monitor (0 dBFS)';
        });
      }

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
        dsp.masterPeakDbL = peakL > 0 ? 20 * Math.log10(peakL) : -72;
        dsp.masterPeakDbR = peakR > 0 ? 20 * Math.log10(peakR) : -72;
        dsp.masterPeakDb = Math.max(dsp.masterPeakDbL, dsp.masterPeakDbR);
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
        updateChannelMeters();
        updateDN360OverloadLeds(nowTs);
        const limiterStatus = document.getElementById('master-limiter-status');
        const limiterReduction = dsp.limiter
          ? Number.isFinite(dsp.limiter.reductionDb) ? dsp.limiter.reductionDb : dsp.limiter.reduction
          : 0;
        const limiterActive = Number.isFinite(limiterReduction) && limiterReduction < -0.5;
        const limiterWorkletReady = !!(audioCtx && dsp.limiter && dsp.masterLimiterContext === audioCtx);
        const limiterFallback = !!(audioCtx && dsp.limiter && !limiterWorkletReady);
        if (limiterStatus) {
          limiterStatus.textContent = limiterActive
            ? `LIMITING ${Math.abs(limiterReduction).toFixed(1)} dB`
            : limiterWorkletReady ? 'LIMITER READY' : limiterFallback ? 'LIMITER FALLBACK' : 'LIMITER STANDBY';
          limiterStatus.classList.toggle('is-limiting', limiterActive);
          limiterStatus.classList.toggle('is-fallback', limiterFallback);
          limiterStatus.title = limiterFallback
            ? 'Native compressor fallback active; sample-peak ceiling is not guaranteed.'
            : limiterWorkletReady ? 'AudioWorklet master limiter active; target ceiling -1 dBFS.' : 'Audio engine is not active.';
        }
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

    const channelMeterBuffer = new Float32Array(128);
    const channelMeterLevels = new Float32Array(CHANNEL_COUNT);
    let channelMeterGeometry = [];
    function updateChannelMeterGeometry() {
      const canvas = document.getElementById('mixer-meter-canvas');
      const viewport = canvas && canvas.parentElement;
      if (!canvas || !viewport) return;
      const scrollLeft = viewport.scrollLeft;
      if (canvas.style.left !== `${scrollLeft}px`) canvas.style.left = `${scrollLeft}px`;
      const canvasRect = canvas.getBoundingClientRect();
      channelMeterGeometry = CHANNEL_IDS.map(ch => {
        const fader = document.querySelector(`#fader-box-${ch} .m32-fader-well`);
        if (!fader) return null;
        const rect = fader.getBoundingClientRect();
        return {
          x: rect.left - canvasRect.left + scrollLeft - 16,
          y: rect.top - canvasRect.top,
          height: rect.height
        };
      });
    }

    function updateChannelMeters() {
      const live = audioCtx && audioCtx.state === 'running';
      CHANNEL_IDS.forEach((ch, index) => {
        const analyser = dsp.ch[ch].chAnalyser;
        let peak = 0;
        if (live && analyser) {
          analyser.getFloatTimeDomainData(channelMeterBuffer);
          for (let i = 0; i < channelMeterBuffer.length; i++) {
            peak = Math.max(peak, Math.abs(channelMeterBuffer[i]));
          }
        }
        channelMeterLevels[index] = peak > 0 ? 20 * Math.log10(peak) : -72;
      });
      drawMixerMeterCanvas();

      const riskyInput = CHANNEL_IDS.some(ch => {
        const c = state.channels[ch];
        const send = Math.max(c.aux1, c.aux2, c.aux3);
        return !!dsp.ch[ch].activeStream && send > -18 && c.faderDb > -12;
      });
      const warning = document.getElementById('feedback-warning');
      if (warning) warning.classList.toggle('hidden', !(live && riskyInput && dsp.masterPeakDb > -18));
    }

    function drawMixerMeterCanvas() {
      const canvas = document.getElementById('mixer-meter-canvas');
      const viewport = canvas && canvas.parentElement;
      const grid = document.getElementById('channel-strip-grid');
      if (!canvas || !viewport || !grid) return;
      const scrollLeft = viewport.scrollLeft;
      if (canvas.style.left !== `${scrollLeft}px`) canvas.style.left = `${scrollLeft}px`;
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, viewport.clientWidth);
      const height = Math.max(1, grid.offsetHeight);
      if (canvas.style.height !== `${height}px`) canvas.style.height = `${height}px`;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      const context = canvas.getContext('2d');
      if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      const segmentCount = 24;
      const segmentGap = 2;
      const meterWidth = 12;
      const meterInset = 2;
      CHANNEL_IDS.forEach((ch, index) => {
        const geometry = channelMeterGeometry[index];
        if (!geometry) return;
        const x = geometry.x - scrollLeft;
        if (x + meterWidth < 0 || x > width) return;
        const segmentHeight = (geometry.height - meterInset * 2 - segmentGap * (segmentCount - 1)) / segmentCount;
        const y = geometry.y;
        const db = channelMeterLevels[index];
        const activeCount = Math.round(Math.max(0, Math.min(1, (db + 40) / 40)) * segmentCount);
        context.fillStyle = '#090b0e';
        context.fillRect(x, y, meterWidth, geometry.height);
        context.strokeStyle = '#52525b';
        context.lineWidth = 1;
        context.strokeRect(x + 0.5, y + 0.5, meterWidth - 1, geometry.height - 1);
        for (let segment = 0; segment < segmentCount; segment++) {
          const color = segment >= 21
            ? activeCount > segment ? '#ef4444' : '#450a0a'
            : segment >= 17
              ? activeCount > segment ? '#fb923c' : '#431407'
              : segment >= 13
                ? activeCount > segment ? '#facc15' : '#422006'
                : activeCount > segment ? '#22c55e' : '#052e16';
          const segmentY = y + geometry.height - meterInset - (segment + 1) * segmentHeight - segment * segmentGap;
          context.fillStyle = color;
          context.fillRect(x + meterInset, segmentY, meterWidth - meterInset * 2, segmentHeight);
        }
      });
    }

    function selectFocusTarget(target) {
      state.focusedTarget = target;
      applyFocusTargetUI();
    }
    function applyFocusTargetUI() {
      const t = state.focusedTarget || 'ch1';
      const sm = document.getElementById('master-strip');
      CHANNEL_IDS.forEach(ch => {
        const strip = document.getElementById(`channel-strip-${ch}`);
        if (strip) strip.style.boxShadow = t === `ch${ch}` ? '0 0 0 2px #f59e0b, 0 0 18px rgba(245,158,11,0.35), inset 0 1px 0 rgba(255,255,255,0.18)' : '';
        const routing = document.getElementById(`routing-box-ch${ch}`);
        if (routing) routing.classList.toggle('hidden', t !== `ch${ch}`);
      });
      if (sm) sm.style.boxShadow = t === 'master' ? '0 0 0 2px #f59e0b, 0 0 18px rgba(245,158,11,0.35), inset 0 1px 0 rgba(255,255,255,0.18)' : '';
      const bm = document.getElementById('routing-box-master');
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
