'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const browser = { window: {} };
vm.runInNewContext(fs.readFileSync('scripts/fx/master-limiter.js', 'utf8'), browser, {
  filename: 'scripts/fx/master-limiter.js'
});
const limiter = browser.window.RGMasterLimiter;
let Processor;
const sampleRate = 48000;
const worklet = {
  sampleRate,
  AudioWorkletProcessor: class {
    constructor() {
      this.port = { messages: [], postMessage(message) { this.messages.push(message); } };
    }
  },
  registerProcessor(name, processor) {
    assert.equal(name, 'rg-master-limiter');
    Processor = processor;
  }
};
vm.runInNewContext(limiter.workletSource, worklet, { filename: 'master-limiter-worklet.js' });

const processor = new Processor();
const frameCount = sampleRate / 2;
const output = new Float32Array(frameCount);
let offset = 0;
let peak = 0;
while (offset < frameCount) {
  const size = Math.min(128, frameCount - offset);
  const left = new Float32Array(size);
  const right = new Float32Array(size);
  const outLeft = new Float32Array(size);
  const outRight = new Float32Array(size);
  for (let index = 0; index < size; index++) {
    const frame = offset + index;
    left[index] = frame === 0 || frame === 1000 ? 2 : 0;
    right[index] = frame === 0 || frame === 1000 ? -1.5 : 0;
  }
  processor.process([[left, right]], [[outLeft, outRight]], {});
  output.set(outLeft, offset);
  for (let index = 0; index < size; index++) peak = Math.max(peak, Math.abs(outLeft[index]), Math.abs(outRight[index]));
  offset += size;
}

const ceiling = Math.pow(10, limiter.ceilingDbfs / 20);
assert.ok(peak <= ceiling + 1e-6, `output peak ${peak} must stay below ceiling ${ceiling}`);
const firstPeakFrame = Math.ceil(sampleRate * 0.002);
assert.ok(Math.abs(output[firstPeakFrame] - ceiling) < 1e-5, 'lookahead should limit before the delayed transient reaches output');
assert.ok(output.some(sample => Math.abs(sample) > 0), 'limiter must preserve audible output');
assert.ok(processor.port.messages.length > 0, 'limiter must report gain reduction for its status meter');

console.log(`Master limiter checks passed: lookahead, linked stereo ceiling ${limiter.ceilingDbfs} dBFS, and gain-reduction telemetry.`);
