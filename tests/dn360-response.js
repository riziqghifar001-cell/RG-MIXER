(async function () {
  'use strict';

  const result = document.getElementById('result');
  const failures = [];
  const sampleRate = 48000;
  const toleranceDb = 0.1;
  let checks = 0;

  function record(label, measuredDb, expectedDb, tolerance) {
    if (!Number.isFinite(measuredDb) || Math.abs(measuredDb - expectedDb) > tolerance) {
      failures.push(`${label}: measured ${measuredDb.toFixed(3)} dB, expected ${expectedDb.toFixed(3)} dB`);
    }
    checks++;
  }

  function peakingResponseDb(centerHz, frequencyHz, gainDb, q) {
    const omega = 2 * Math.PI * frequencyHz / sampleRate;
    const omega0 = 2 * Math.PI * centerHz / sampleRate;
    const amplitude = Math.pow(10, gainDb / 40);
    const alpha = Math.sin(omega0) / (2 * q);
    const b0 = 1 + alpha * amplitude;
    const b1 = -2 * Math.cos(omega0);
    const b2 = 1 - alpha * amplitude;
    const a0 = 1 + alpha / amplitude;
    const a1 = -2 * Math.cos(omega0);
    const a2 = 1 - alpha / amplitude;
    const cos1 = Math.cos(omega);
    const sin1 = Math.sin(omega);
    const cos2 = Math.cos(2 * omega);
    const sin2 = Math.sin(2 * omega);
    const numeratorReal = b0 + b1 * cos1 + b2 * cos2;
    const numeratorImaginary = -b1 * sin1 - b2 * sin2;
    const denominatorReal = a0 + a1 * cos1 + a2 * cos2;
    const denominatorImaginary = -a1 * sin1 - a2 * sin2;
    const numeratorMagnitude = Math.hypot(numeratorReal, numeratorImaginary);
    const denominatorMagnitude = Math.hypot(denominatorReal, denominatorImaginary);
    return 20 * Math.log10(numeratorMagnitude / denominatorMagnitude);
  }

  function readFilterDb(filter, frequencyHz) {
    const frequency = new Float32Array([frequencyHz]);
    const magnitude = new Float32Array(1);
    const phase = new Float32Array(1);
    filter.getFrequencyResponse(frequency, magnitude, phase);
    return 20 * Math.log10(magnitude[0]);
  }

  async function renderRms(frequencyHz, gains, bypassed) {
    const frameCount = sampleRate;
    const audioContext = new OfflineAudioContext(1, frameCount, sampleRate);
    const filters = RGDN360.createBandFilters(audioContext);
    filters.forEach((filter, index) => {
      RGDN360.setBandGain(audioContext, filter, gains[index], bypassed, 12);
    });

    const oscillator = audioContext.createOscillator();
    oscillator.frequency.value = frequencyHz;
    oscillator.connect(filters[0]);
    filters[filters.length - 1].connect(audioContext.destination);
    oscillator.start();

    const rendered = await audioContext.startRendering();
    const samples = rendered.getChannelData(0);
    const firstSample = Math.floor(frameCount / 2);
    let sumSquares = 0;
    for (let index = firstSample; index < samples.length; index++) {
      sumSquares += samples[index] * samples[index];
    }
    return Math.sqrt(sumSquares / (samples.length - firstSample));
  }

  try {
    const audioContext = new OfflineAudioContext(1, 1, sampleRate);
    const filters = RGDN360.createBandFilters(audioContext);

    filters.forEach((filter, index) => {
      const centerHz = RGDN360.frequencies[index];
      [-12, -6, 6, 12].forEach((gainDb) => {
        filter.gain.value = RGDN360.clampBandGain(gainDb, Math.abs(gainDb));
        record(
          `${centerHz} Hz center at ${gainDb} dB`,
          readFilterDb(filter, centerHz),
          gainDb,
          toleranceDb
        );
      });

      filter.gain.value = 0;
      record(`${centerHz} Hz flat`, readFilterDb(filter, centerHz), 0, 0.01);

      [-1 / 6, 1 / 6, -1 / 3, 1 / 3].forEach((octaves) => {
        const testHz = centerHz * Math.pow(2, octaves);
        if (testHz >= sampleRate / 2) return;
        [-6, 6].forEach((gainDb) => {
          filter.gain.value = gainDb;
          record(
            `${centerHz} Hz band at ${testHz.toFixed(2)} Hz, ${gainDb} dB`,
            readFilterDb(filter, testHz),
            peakingResponseDb(centerHz, testHz, gainDb, RGDN360.bandQ),
            0.05
          );
        });
      });
    });

    const combinationGains = new Array(RGDN360.frequencies.length).fill(0);
    const centerIndex = RGDN360.frequencies.indexOf(500);
    combinationGains[centerIndex - 1] = 4;
    combinationGains[centerIndex] = -3;
    combinationGains[centerIndex + 1] = 2;
    const combinationHz = [400, 500, 630];
    for (const frequencyHz of combinationHz) {
      const expectedDb = combinationGains.reduce((sum, gainDb, index) => {
        return sum + peakingResponseDb(RGDN360.frequencies[index], frequencyHz, gainDb, RGDN360.bandQ);
      }, 0);
      const flatRms = await renderRms(frequencyHz, new Array(combinationGains.length).fill(0), false);
      const combinedRms = await renderRms(frequencyHz, combinationGains, false);
      record(
        `${frequencyHz} Hz combined response`,
        20 * Math.log10(combinedRms / flatRms),
        expectedDb,
        0.15
      );
    }

    const flatGains = new Array(RGDN360.frequencies.length).fill(0);
    const activeGains = flatGains.slice();
    activeGains[RGDN360.frequencies.indexOf(1000)] = 6;
    const flatRms = await renderRms(1000, flatGains, false);
    const bypassRms = await renderRms(1000, activeGains, true);
    const activeRms = await renderRms(1000, activeGains, false);
    record('Bypass A/B level match', 20 * Math.log10(bypassRms / flatRms), 0, 0.05);
    record('Audible bypass A/B at 1 kHz', 20 * Math.log10(activeRms / bypassRms), 6, toleranceDb);

    if (failures.length) throw new Error(failures.join('\n'));
    result.className = 'pass';
    result.textContent = `PASS: ${checks} browser-native checks at 48 kHz: all 31 band centers, ±6/±12 dB, flat response, off-center curves, three-band combinations, and rendered bypass A/B. These tests validate the Web Audio model, not hardware equivalence.`;
  } catch (error) {
    result.className = 'fail';
    result.textContent = `FAIL: ${error.message}`;
    throw error;
  }
})();
