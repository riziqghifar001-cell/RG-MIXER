(function (global) {
  'use strict';

  const CEILING_DBFS = -1;
  const RELEASE_SECONDS = 0.08;
  const workletSource = `const CEILING = ${Math.pow(10, CEILING_DBFS / 20)};
const RELEASE_SECONDS = ${RELEASE_SECONDS};
class MasterSafetyLimiter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.lookahead = Math.max(1, Math.ceil(sampleRate * 0.002));
    this.buffers = [
      new Float32Array(this.lookahead),
      new Float32Array(this.lookahead)
    ];
    this.position = 0;
    this.gain = 1;
    this.holdFrames = 0;
    this.release = 1 - Math.exp(-1 / (RELEASE_SECONDS * sampleRate));
    this.frames = 0;
    this.reductionDb = 0;
  }
  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || !output[0]) return true;
    const leftIn = input && input[0];
    const rightIn = input && (input[1] || input[0]);
    const leftOut = output[0];
    const rightOut = output[1] || output[0];
    const length = this.buffers[0].length;
    for (let i = 0; i < leftOut.length; i++) {
      const left = leftIn ? leftIn[i] : 0;
      const right = rightIn ? rightIn[i] : 0;
      const peak = Math.max(Math.abs(left), Math.abs(right));
      const target = peak > CEILING ? CEILING / peak : 1;
      if (target < this.gain) {
        this.gain = target;
        this.holdFrames = this.lookahead;
      } else if (this.holdFrames > 0) {
        this.holdFrames--;
      } else {
        this.gain += (target - this.gain) * this.release;
      }
      const delayedLeft = this.buffers[0][this.position];
      const delayedRight = this.buffers[1][this.position];
      this.buffers[0][this.position] = left;
      this.buffers[1][this.position] = right;
      this.position = this.position + 1 === length ? 0 : this.position + 1;
      leftOut[i] = delayedLeft * this.gain;
      if (output.length > 1) rightOut[i] = delayedRight * this.gain;
      this.reductionDb = this.gain < 1 ? 20 * Math.log10(this.gain) : 0;
    }
    this.frames += leftOut.length;
    if (this.frames >= 2048) {
      this.frames = 0;
      this.port.postMessage({ reductionDb: this.reductionDb });
    }
    return true;
  }
}
registerProcessor('rg-master-limiter', MasterSafetyLimiter);`;

  async function install() {
    if (!audioCtx || !dsp.compMakeupGain || !dsp.masterBusSplitter) {
      throw new Error('Node master limiter belum tersedia.');
    }
    if (!audioCtx.audioWorklet || typeof AudioWorkletNode === 'undefined') {
      throw new Error('AudioWorklet tidak tersedia; limiter native pengaman tetap aktif.');
    }
    if (dsp.masterLimiterContext === audioCtx) return;

    try {
      await audioCtx.audioWorklet.addModule(`data:text/javascript;base64,${btoa(workletSource)}`);
    } catch (dataUrlError) {
      const moduleUrl = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }));
      try {
        await audioCtx.audioWorklet.addModule(moduleUrl);
      } finally {
        URL.revokeObjectURL(moduleUrl);
      }
    }

    const node = new AudioWorkletNode(audioCtx, 'rg-master-limiter', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 2,
      channelCountMode: 'explicit'
    });
    node.reductionDb = 0;
    node.port.onmessage = event => {
      node.reductionDb = event.data.reductionDb;
    };
    node.addEventListener('processorerror', () => {
      console.error('Master safety limiter AudioWorklet mengalami kesalahan.');
    });
    try { dsp.compMakeupGain.disconnect(dsp.limiter); } catch (error) {}
    try { dsp.limiter.disconnect(dsp.masterBusSplitter); } catch (error) {}
    dsp.compMakeupGain.connect(node);
    node.connect(dsp.masterBusSplitter);
    dsp.limiterNative = dsp.limiter;
    dsp.limiter = node;
    dsp.masterLimiterContext = audioCtx;
  }

  global.RGMasterLimiter = Object.freeze({ install, workletSource, ceilingDbfs: CEILING_DBFS });
})(window);
