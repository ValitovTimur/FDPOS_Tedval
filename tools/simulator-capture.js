// Inserted into R21's FrontPanelInputs by build-simulator.py. Both inputs use
// the same trigger epochs. A segment descriptor refers to absolute Q6 indices.
captureChannelSegments(channel, signal, rate, gain, zero, offset) {
  const c = this.c;
  const capacity = 201000;
  const address = channel ? 0x42b29f44 : 0x42ac7cf4;
  const raw = new Uint16Array(c.m.buffer, address - RAM, capacity);
  const segments = Math.min(50, Math.max(1, c.read(SYS + 0x5f4, 2)));
  const triggerChannel = c.read(SYS + 0x27c, 1) === 1 ? 1 : 0;
  const triggerHz = this.freeRunning ? 0 : this.src(triggerChannel).hz;
  let epoch = (this.acqCenter || 0) - (this.acqPan || 0);
  let previousEnd = 0, afterTrigger = 0;

  for (let segment = 0; segment < segments; ++segment) {
    const field = 4 * segment;
    const first = c.read(SYS + 0x2c4 + field);
    const trigger = c.read(SYS + 0x38c + field);
    const end = first + c.read(SYS + 0x454 + field);
    if (first < previousEnd || end > capacity || trigger < first || trigger >= end) break;
    if (segment) {
      // The next complete record starts after the previous one finishes.
      // For a locked source, align its trigger to the next full signal period.
      const separation = (afterTrigger + trigger - first) / rate;
      epoch += triggerHz > 0 ? Math.ceil(separation * triggerHz) / triggerHz : separation;
    }
    let low = 503, high = 0;
    for (let i = first; i < end; ++i) {
      const phase = ((i - trigger) / rate + epoch) * signal.hz + signal.phase / 360;
      const volts = offset + signal.vpp * .5 * signalShape(signal.wave, phase, signal.duty / 100);
      const pixel = Math.max(0, Math.min(503, zero + volts * gain));
      raw[i] = Math.round(pixel * 64);
      if (segment === 0 && channel === 0) {
        low = Math.min(low, pixel);
        high = Math.max(high, pixel);
      }
    }
    if (segment === 0 && channel === 0) c.write(SYS + 0xb30, Math.round(high - low));
    previousEnd = end;
    afterTrigger = end - trigger;
  }
}
