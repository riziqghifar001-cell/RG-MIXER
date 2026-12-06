(function (global) {
  'use strict';

  const frequencies = Object.freeze([
    20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200,
    250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000,
    2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000
  ]);

  function createBandFilters(audioContext) {
    const filters = frequencies.map((frequency) => {
      const filter = audioContext.createBiquadFilter();
      filter.type = 'peaking';
      filter.frequency.value = frequency;
      filter.Q.value = 4.5;
      filter.gain.value = 0;
      return filter;
    });

    for (let index = 0; index < filters.length - 1; index++) {
      filters[index].connect(filters[index + 1]);
    }
    return filters;
  }

  function setBandGain(audioContext, filter, gain, bypassed) {
    if (!audioContext || !filter) return;
    filter.gain.setTargetAtTime(bypassed ? 0 : gain, audioContext.currentTime, 0.015);
  }

  global.RGDN360 = Object.freeze({ frequencies, createBandFilters, setBandGain });
})(window);
