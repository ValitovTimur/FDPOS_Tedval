// Inserted into R21's FrontPanelInputs by build-simulator.py. Both inputs use
// the same trigger epochs. A segment descriptor refers to absolute Q6 indices.
prepareCaptureSegments() {
  const c = this.c;
  // The slow sweep owns its active first descriptor. In a full capture
  // 0x400413C8 builds the descriptors from the live block count and size.
  // The display count at +0x5F4 still belongs to the previous acquisition.
  if (c.read(SYS + 0x28, 1)) return 1;
  const count = c.read(SYS + 0x27a, 1) === 2 ? 1 : c.read(SYS + 0x550, 2);
  const length = c.read(SYS + 0x2b0);
  if (!length || !count || count > 50 || length * count > 201000) return 0;
  for (let k = 0; k < count; ++k) {
    const first = k * length;
    c.write(SYS + 0x2c4 + 4 * k, first);
    c.write(SYS + 0x38c + 4 * k, first + (length >>> 1));
    c.write(SYS + 0x454 + 4 * k, length);
  }
  return count;
}

captureChannelSegments(channel, signal, rate, gain, zero, offset, segments) {
  const c = this.c;
  const capacity = 201000;
  const address = channel ? 0x42b29f44 : 0x42ac7cf4;
  const raw = new Uint16Array(c.m.buffer, address - RAM, capacity);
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
      const volts = offset + signal.vpp * .5 * signalShape(signal.wave, phase, signal.duty / 100, signal.capture);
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

// Generator RAM layout from the stock Capture waveform renderer. The ordinary
// generator path supplies the absolute output amplitude and DC offset.
capturePlayback() {
  const c = this.c, generator = 0x42e3f984;
  const length = c.read(generator + 0x2ef6, 2);
  const amplitude = c.read(genBase + 0x34);
  if (!length || length > 2000 || !amplitude) return null;
  const words = new Uint16Array(c.m.buffer, generator + 0xfb6 - RAM, length);
  return {words, amplitude, midpoint: c.read(genBase + 0x4c)};
}
