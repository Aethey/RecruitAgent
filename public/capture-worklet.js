// Hands the sound of a Codex voice to the page in blocks of 2048 samples. Kept apart because a worklet needs its own file.
registerProcessor("capture", class extends AudioWorkletProcessor {
  block = new Float32Array(2048);
  filled = 0;
  process([[channel]]) {
    if (!channel) return true;
    this.block.set(channel, this.filled);
    this.filled += channel.length;
    if (this.filled === this.block.length) { this.port.postMessage(this.block); this.filled = 0; }
    return true;
  }
});
