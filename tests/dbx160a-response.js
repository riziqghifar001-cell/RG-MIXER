(async function () {
  'use strict';

  const result = document.getElementById('result');
  const sampleRate = 48000;
  const inputDbfs = -20;

  async function renderFallback({ inputDbfs: levelDbfs, threshold, ratio, knee }) {
    const frameCount = sampleRate * 2;
    const audioContext = new OfflineAudioContext(1, frameCount, sampleRate);
    const oscillator = audioContext.createOscillator();
    const inputGain = audioContext.createGain();
    const compressor = audioContext.createDynamicsCompressor();
    oscillator.frequency.value = 1000;
    inputGain.gain.value = Math.SQRT2 * Math.pow(10, levelDbfs / 20);
    compressor.threshold.value = threshold;
    compressor.ratio.value = ratio;
    compressor.knee.value = knee;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;
    oscillator.connect(inputGain);
    inputGain.connect(compressor);
    compressor.connect(audioContext.destination);
    oscillator.start();

    const rendered = await audioContext.startRendering();
    const samples = rendered.getChannelData(0);
    const firstSample = Math.floor(samples.length * 0.75);
    let sumSquares = 0;
    for (let index = firstSample; index < samples.length; index++) {
      sumSquares += samples[index] * samples[index];
    }
    return 20 * Math.log10(Math.sqrt(sumSquares / (samples.length - firstSample)));
  }

  try {
    const inputAmplitude = Math.SQRT2 * Math.pow(10, inputDbfs / 20);
    const flatContext = new OfflineAudioContext(1, sampleRate * 2, sampleRate);
    const flatOscillator = flatContext.createOscillator();
    const flatGain = flatContext.createGain();
    flatGain.gain.value = inputAmplitude;
    flatOscillator.frequency.value = 1000;
    flatOscillator.connect(flatGain);
    flatGain.connect(flatContext.destination);
    flatOscillator.start();
    const flatRender = await flatContext.startRendering();
    const flatSamples = flatRender.getChannelData(0);
    let flatSquares = 0;
    for (let index = flatSamples.length * 0.75; index < flatSamples.length; index++) {
      flatSquares += flatSamples[index] * flatSamples[index];
    }
    const flatDbfs = 20 * Math.log10(Math.sqrt(flatSquares / (flatSamples.length * 0.25)));

    const bypassDbfs = await renderFallback({ inputDbfs, threshold: 0, ratio: 1, knee: 20 });
    const hardLowDbfs = await renderFallback({ inputDbfs: -30, threshold: -40, ratio: 4, knee: 0 });
    const hardHighDbfs = await renderFallback({ inputDbfs: -20, threshold: -40, ratio: 4, knee: 0 });
    const overEasyLowDbfs = await renderFallback({ inputDbfs: -30, threshold: -40, ratio: 4, knee: 20 });
    const overEasyHighDbfs = await renderFallback({ inputDbfs: -20, threshold: -40, ratio: 4, knee: 20 });
    const bypassErrorDb = Math.abs(bypassDbfs - flatDbfs);
    const hardSlopeDb = hardHighDbfs - hardLowDbfs;
    const overEasySlopeDb = overEasyHighDbfs - overEasyLowDbfs;

    if (bypassErrorDb > 0.1) throw new Error(`1:1 bypass differs from flat by ${bypassErrorDb.toFixed(3)} dB`);
    if (hardSlopeDb <= 0 || hardSlopeDb >= 10 || overEasySlopeDb <= 0 || overEasySlopeDb >= 10) {
      throw new Error(`Fallback did not compress a 10 dB input step (hard ${hardSlopeDb.toFixed(2)} dB, OverEasy ${overEasySlopeDb.toFixed(2)} dB)`);
    }
    if (Math.abs(hardSlopeDb - overEasySlopeDb) > 2) {
      throw new Error('Hard-knee and OverEasy levels diverged unexpectedly well above threshold.');
    }

    result.className = 'pass';
    result.textContent = `PASS: native fallback at 48 kHz; 1:1 bypass error ${bypassErrorDb.toFixed(3)} dB, output change for a 10 dB input step: hard knee ${hardSlopeDb.toFixed(2)} dB, OverEasy ${overEasySlopeDb.toFixed(2)} dB. Browser fallback is an approximation, not the dbx hardware transfer.`;
  } catch (error) {
    result.className = 'fail';
    result.textContent = `FAIL: ${error.message}`;
    throw error;
  }
})();
