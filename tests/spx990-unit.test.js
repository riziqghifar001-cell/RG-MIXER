'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const browser = { window: {}, requestAnimationFrame() {} };
vm.runInNewContext(fs.readFileSync('scripts/fx/spx990.js', 'utf8'), browser, {
  filename: 'scripts/fx/spx990.js'
});
const spx = browser.window.RGSPX990;
assert.deepEqual(
  Array.from(spx.presets, preset => preset.type),
  ['reverb', 'reverb', 'reverb', 'gate', 'delay', 'chorus', 'flanger']
);

let Processor;
const worklet = {
  sampleRate: 48000,
  AudioWorkletProcessor: class {
    constructor() {
      this.port = { onmessage: null };
    }
  },
  registerProcessor(name, processor) {
    assert.equal(name, 'spx990-fx');
    Processor = processor;
  }
};
vm.runInNewContext(spx.workletSource, worklet, { filename: 'spx990-worklet.js' });

function renderPreset(presetIndex, durationSeconds, source) {
  const processor = new Processor();
  processor.port.onmessage({ data: { presetIndex, wetMix: 1, enabled: true } });
  const frameCount = Math.round(durationSeconds * worklet.sampleRate);
  const outputLeft = new Float32Array(frameCount);
  const outputRight = new Float32Array(frameCount);
  let offset = 0;
  let maximum = 0;
  while (offset < frameCount) {
    const size = Math.min(128, frameCount - offset);
    const left = new Float32Array(size);
    const right = new Float32Array(size);
    const outLeft = new Float32Array(size);
    const outRight = new Float32Array(size);
    for (let index = 0; index < size; index++) {
      left[index] = source(offset + index);
      right[index] = source(offset + index) * 0.8;
    }
    processor.process([[left, right]], [[outLeft, outRight]], {});
    outputLeft.set(outLeft, offset);
    outputRight.set(outRight, offset);
    for (let index = 0; index < size; index++) {
      maximum = Math.max(maximum, Math.abs(outLeft[index]), Math.abs(outRight[index]));
    }
    offset += size;
  }
  return { outputLeft, outputRight, maximum };
}

for (let index = 0; index < spx.presets.length; index++) {
  const rendered = renderPreset(index, 0.55, frame => frame === 0 ? 0.8 : 0);
  assert.ok(rendered.maximum > 0, `${spx.presets[index].name} should return wet audio`);
  assert.ok(Number.isFinite(rendered.maximum) && rendered.maximum < 2,
    `${spx.presets[index].name} must remain bounded (peak ${rendered.maximum})`);
}

const delayed = renderPreset(4, 0.5, frame => frame === 0 ? 1 : 0).outputLeft;
assert.ok(delayed[Math.round(worklet.sampleRate * 0.36)] > 0.9, 'delay preset should honor its 360 ms time');

const mutedProcessor = new Processor();
mutedProcessor.port.onmessage({ data: { presetIndex: 0, wetMix: 1, enabled: false } });
const input = new Float32Array(128).fill(1);
const output = new Float32Array(128);
mutedProcessor.process([[input, input]], [[output, new Float32Array(128)]], {});
assert.ok(output.every(sample => sample === 0), 'disabled effect must fade from silence');

const noWetProcessor = new Processor();
noWetProcessor.port.onmessage({ data: { presetIndex: 0, wetMix: 0, enabled: true } });
const noWet = new Float32Array(128);
noWetProcessor.process([[input, input]], [[noWet, new Float32Array(128)]], {});
assert.ok(noWet.every(sample => sample === 0), '100% dry send return must not leak wet output');

console.log('SPX990 unit checks passed: FDN presets, gate, delay timing, modulation, wet mix, bypass, and bounded output.');
