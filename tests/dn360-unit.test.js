'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('scripts/fx/dn360.js', 'utf8');
const browser = { window: {} };
vm.runInNewContext(source, browser, { filename: 'scripts/fx/dn360.js' });

const dn360 = browser.window.RGDN360;
const expectedQ = 1 / (Math.pow(2, 1 / 6) - Math.pow(2, -1 / 6));
assert.equal(dn360.frequencies.length, 31);
assert.ok(Math.abs(dn360.bandQ - expectedQ) < 1e-12);

const links = [];
const filters = dn360.createBandFilters({
  createBiquadFilter() {
    return {
      type: '',
      frequency: { value: 0 },
      Q: { value: 0 },
      gain: { value: 0, setTargetAtTime(value, time, constant) { links.push({ value, time, constant }); } },
      connect(next) { links.push(next); }
    };
  }
});
assert.equal(filters.length, 31);
filters.forEach((filter, index) => {
  assert.equal(filter.type, 'peaking');
  assert.equal(filter.frequency.value, dn360.frequencies[index]);
  assert.ok(Math.abs(filter.Q.value - expectedQ) < 1e-12);
});

assert.equal(dn360.clampBandGain(9, 6), 6);
assert.equal(dn360.clampBandGain(-9, 6), -6);
assert.equal(dn360.clampBandGain(9, 12), 9);
assert.throws(() => dn360.clampBandGain(Number.NaN, 12), /must be finite/);
assert.throws(() => dn360.clampBandGain(1, 9), /must be 6 or 12 dB/);

const scheduled = [];
dn360.setBandGain({ currentTime: 3 }, {
  gain: { setTargetAtTime(value, time, constant) { scheduled.push({ value, time, constant }); } }
}, 9, false, 6);
dn360.setBandGain({ currentTime: 3 }, {
  gain: { setTargetAtTime(value, time, constant) { scheduled.push({ value, time, constant }); } }
}, 9, true, 6);
assert.deepEqual(scheduled, [
  { value: 6, time: 3, constant: 0.015 },
  { value: 0, time: 3, constant: 0.015 }
]);

const audioSamples = new Float32Array(4);
assert.equal(dn360.detectOverload({ getFloatTimeDomainData(data) { data.set([0, 0.99, -1, 0]); } }, audioSamples), true);
assert.equal(dn360.detectOverload({ getFloatTimeDomainData(data) { data.set([0, 0.99, -0.5, 0]); } }, audioSamples), false);

console.log('DN360 unit checks passed.');
