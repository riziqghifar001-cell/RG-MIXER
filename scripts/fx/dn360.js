(function (global) {
  'use strict';

  const frequencies = Object.freeze([
    20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200,
    250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000,
    2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000
  ]);
  const bandQ = 1 / (Math.pow(2, 1 / 6) - Math.pow(2, -1 / 6));
  const overloadThreshold = 1;

  function createBandFilters(audioContext) {
    const filters = frequencies.map((frequency) => {
      const filter = audioContext.createBiquadFilter();
      filter.type = 'peaking';
      filter.frequency.value = frequency;
      filter.Q.value = bandQ;
      filter.gain.value = 0;
      return filter;
    });

    for (let index = 0; index < filters.length - 1; index++) {
      filters[index].connect(filters[index + 1]);
    }
    return filters;
  }

  function clampBandGain(gain, scale) {
    if (!Number.isFinite(gain)) throw new TypeError('DN360 band gain must be finite.');
    if (scale !== 6 && scale !== 12) throw new RangeError('DN360 scale must be 6 or 12 dB.');
    return Math.max(-scale, Math.min(scale, gain));
  }

  function setBandGain(audioContext, filter, gain, bypassed, scale) {
    if (!audioContext || !filter) return;
    const target = bypassed ? 0 : clampBandGain(gain, scale === undefined ? 12 : scale);
    filter.gain.setTargetAtTime(target, audioContext.currentTime, 0.015);
  }

  function detectOverload(analyser, samples) {
    if (!analyser || typeof analyser.getFloatTimeDomainData !== 'function' || !samples) return false;
    analyser.getFloatTimeDomainData(samples);
    for (let index = 0; index < samples.length; index++) {
      if (Math.abs(samples[index]) >= overloadThreshold) return true;
    }
    return false;
  }

  global.RGDN360 = Object.freeze({
    frequencies,
    bandQ,
    overloadThreshold,
    createBandFilters,
    clampBandGain,
    setBandGain,
    detectOverload
  });
})(window);
