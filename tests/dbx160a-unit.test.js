'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('scripts/fx/dbx160a.js', 'utf8');
let Processor;
const browser = { window: {} };
vm.runInNewContext(source, browser, { filename: 'scripts/fx/dbx160a.js' });

const dbx = browser.window.RGDbx160A;
const worklet = {
  sampleRate: 48000,
  AudioWorkletProcessor: class {
    constructor() {
      this.port = { messages: [], postMessage(message) { this.messages.push(message); } };
    }
  },
  registerProcessor(name, processor) {
    assert.equal(name, 'dbx160a');
    Processor = processor;
  }
};
vm.runInNewContext(dbx.workletSource, worklet, { filename: 'dbx160a-worklet.js' });

assert.equal(dbx.thresholdToDbfs(-18), -40);
assert.equal(dbx.thresholdToDbfs(22), 0);
assert.throws(() => dbx.thresholdToDbfs(Number.NaN), /must be finite/);
assert.equal(dbx.nativeFallbackRatio(1), 1);
assert.equal(dbx.nativeFallbackRatio(100), 20);
assert.throws(() => dbx.nativeFallbackRatio(Number.NaN), /must be finite/);
assert.ok(Math.abs(dbx.measureLevelDbu(new Float32Array([1, -1, 1, -1])) - 22) < 1e-6);
assert.equal(dbx.measureLevelDbu(new Float32Array(4)), -90);
assert.throws(() => dbx.measureLevelDbu(new Float32Array(0)), /requires audio samples/);

function assertRatio(position, expectedRatio, expectedLabel) {
  const actual = dbx.ratioFromPosition(position);
  assert.equal(actual.R, expectedRatio);
  assert.equal(actual.label, expectedLabel);
}
assertRatio(0, 1, '1.0 : 1');
assertRatio(3 / 7, 4, '4.0 : 1');
assertRatio(1, 100, '\u221E : 1');
assert.throws(() => dbx.ratioFromPosition(Number.NaN), /must be finite/);
for (let index = 0; index <= 100; index++) {
  assert.ok(dbx.ratioFromPosition(index / 100).R >= 1);
}

const thresholdDbu = -18;
const thresholdDbfs = dbx.thresholdToDbfs(thresholdDbu);
const expectedHardCurve = [
  [-50, 1, 0],
  [-40, 1, 0],
  [-30, 2, 5],
  [-30, 4, 7.5],
  [-30, 10, 9],
  [-30, 100, 10]
];
expectedHardCurve.forEach(([inputDbfs, ratio, expectedGr]) => {
  const actual = dbx.computeGainReduction(inputDbfs + dbx.DBU_AT_FS, thresholdDbu, ratio, 0);
  assert.ok(Math.abs(actual - expectedGr) < 1e-10, `${ratio}:1 at ${inputDbfs} dBFS`);
});

assert.equal(dbx.computeGainReduction(thresholdDbu - 11, thresholdDbu, 4, 20), 0);
assert.equal(dbx.computeGainReduction(thresholdDbu - 10, thresholdDbu, 4, 20), 0);
assert.ok(Math.abs(dbx.computeGainReduction(thresholdDbu - 5, thresholdDbu, 4, 20) - 0.46875) < 1e-10);
assert.ok(Math.abs(dbx.computeGainReduction(thresholdDbu, thresholdDbu, 4, 20) - 1.875) < 1e-10);
assert.ok(Math.abs(dbx.computeGainReduction(thresholdDbu + 5, thresholdDbu, 4, 20) - 4.21875) < 1e-10);
assert.ok(Math.abs(dbx.computeGainReduction(thresholdDbu + 10, thresholdDbu, 4, 20) - 7.5) < 1e-10);

const parameterValues = {
  threshold: thresholdDbu,
  ratio: 4,
  knee: 20,
  attack: 0.005,
  release: 0.125
};

function createProcessor(parameters) {
  const processor = new Processor();
  processor.testParams = {};
  Object.keys(parameterValues).forEach((name) => {
    processor.testParams[name] = new Float32Array([parameters[name]]);
  });
  return processor;
}

function feedSine(processor, inputDbfs, durationSeconds, frequencyHz) {
  const frames = Math.round(durationSeconds * worklet.sampleRate);
  const amplitude = Math.SQRT2 * Math.pow(10, inputDbfs / 20);
  const output = new Float32Array(frames);
  let offset = 0;
  while (offset < frames) {
    const blockSize = Math.min(128, frames - offset);
    const left = new Float32Array(blockSize);
    const right = new Float32Array(blockSize);
    const outLeft = new Float32Array(blockSize);
    const outRight = new Float32Array(blockSize);
    for (let index = 0; index < blockSize; index++) {
      const sample = amplitude * Math.sin(2 * Math.PI * frequencyHz * (offset + index) / worklet.sampleRate);
      left[index] = sample;
      right[index] = sample;
    }
    processor.process(
      [[left, right]],
      [[outLeft, outRight]],
      processor.testParams
    );
    output.set(outLeft, offset);
    offset += blockSize;
  }

  const start = Math.floor(frames * 0.75);
  let sumSquares = 0;
  for (let index = start; index < frames; index++) sumSquares += output[index] * output[index];
  return {
    rmsDbfs: 20 * Math.log10(Math.sqrt(sumSquares / (frames - start))),
    levelDbu: processor.lvl
  };
}

const transferCases = [
  { inputDbfs: -50, ratio: 4, knee: 20 },
  { inputDbfs: -45, ratio: 4, knee: 20 },
  { inputDbfs: -40, ratio: 4, knee: 20 },
  { inputDbfs: -35, ratio: 4, knee: 20 },
  { inputDbfs: -30, ratio: 4, knee: 20 },
  { inputDbfs: -30, ratio: 1, knee: 0 },
  { inputDbfs: -30, ratio: 2, knee: 0 },
  { inputDbfs: -30, ratio: 10, knee: 0 },
  { inputDbfs: -30, ratio: 100, knee: 0 }
];
let maximumTransferErrorDb = 0;

transferCases.forEach(({ inputDbfs, ratio, knee }) => {
  const parameters = { ...parameterValues, ratio, knee };
  const processor = createProcessor(parameters);
  const measured = feedSine(processor, inputDbfs, 1, 1000);
  const gainReduction = dbx.computeGainReduction(inputDbfs + dbx.DBU_AT_FS, thresholdDbu, ratio, knee);
  const expectedOutputDbfs = inputDbfs - gainReduction;
  const errorDb = Math.abs(measured.rmsDbfs - expectedOutputDbfs);
  maximumTransferErrorDb = Math.max(maximumTransferErrorDb, errorDb);
  assert.ok(errorDb < 0.2, `${ratio}:1 knee ${knee} dB, input ${inputDbfs} dBFS, error ${errorDb.toFixed(3)} dB`);
  assert.ok(Math.abs(measured.levelDbu - (inputDbfs + dbx.DBU_AT_FS)) < 0.15);
});

const bypassProcessor = createProcessor({ ...parameterValues, ratio: 1, knee: 20 });
const bypass = feedSine(bypassProcessor, -20, 0.25, 1000);
assert.ok(Math.abs(bypass.rmsDbfs + 20) < 0.05, '1:1 must remain unity');
assert.equal(bypassProcessor.g, 0, '1:1 bypass clears gain reduction');
assert.ok(bypassProcessor.port.messages.length > 0, 'worklet should publish level and G/R meter values');
assert.ok(Math.abs(bypassProcessor.port.messages.at(-1).lvl - 2) < 0.15);
assert.equal(bypassProcessor.port.messages.at(-1).gr, 0);

const envelopeProcessor = createProcessor(parameterValues);
feedSine(envelopeProcessor, -20, 0.25, 1000);
assert.ok(envelopeProcessor.g > 10, 'attack should reach compression for sustained signal');
assert.ok(envelopeProcessor.port.messages.at(-1).gr > 10, 'G/R meter data should reflect sustained compression');
assert.ok(Math.abs(envelopeProcessor.port.messages.at(-1).lvl - 2) < 0.15);
const gainReductionBeforeRelease = envelopeProcessor.g;
feedSine(envelopeProcessor, -120, 0.75, 1000);
assert.ok(envelopeProcessor.g < gainReductionBeforeRelease);
assert.ok(envelopeProcessor.g < 0.1, 'release should return the envelope to unity');

console.log(`dbx 160A checks passed; maximum rendered transfer error ${maximumTransferErrorDb.toFixed(3)} dB.`);
