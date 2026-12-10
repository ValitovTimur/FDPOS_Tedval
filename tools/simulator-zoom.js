// Loaded inside the R21 FrontPanelInputs class by build-simulator.py.
// Both Zoom panes display the same acquisition, including when stopped.
drawZoom(base, colors) {
  const c = this.c;
  const word = offset => c.read(SYS + offset);
  const half = offset => c.read(SYS + offset, 2);
  const wide = offset => c.m.getBigInt64(SYS - RAM + offset, true);
  const x0 = half(4), y0 = half(6), width = half(8), height = half(10);
  const xDiv = half(0x1c), mid = half(0x0c), split = Math.floor(height / 3);
  const first = word(0x2c4), end = first + word(0x454), trigger = word(0x38c);
  const rate = Number(wide(0x5a8)) / 1e15; // mHz to samples per ps
  const q = word(0x1c0);
  if (!rate || !q || !xDiv || first >= end || end > 201000) return;

  for (let pane = 0; pane < 2; ++pane) {
    const time = wide(pane ? 0x5a0 : 0x590);
    const delay = wide(pane ? 0x578 : 0x570);
    const step = Number(time) * rate / xDiv;
    const center = trigger + Number(wide(0x5e0) - delay) * rate / xDiv;
    if (!(step > 0)) continue;
    const top = y0 + (pane ? split : 0);
    const bottom = y0 + (pane ? height : split);
    const vertical = pane ? 2 / 3 : 1 / 3;

    for (let ch = 0; ch < 2; ++ch) {
      if (!c.read(SYS + (ch ? 0x102 : 0x3e), 1) || this.traceHidden(ch)) continue;
      const scale = ch ? 0x110 : 0x50, origin = ch ? 0x120 : 0x60;
      const currentScale = Number(wide(scale));
      if (!currentScale) continue;
      const gain = Number(wide(scale + 8)) / currentScale
                 * (word(ch ? 0x1a0 : 0xe0) || 32) / (32 * q);
      const oldZero = (word(origin + 4) | 0) * q, zero = word(origin) | 0;
      const raw = c.u16.subarray(((ch ? 0x42b29f44 : 0x42ac7cf4) - RAM) / 2);
      const row = value => Math.max(top + 3, Math.min(bottom - 3,
        top + (pane ? 1 : 0) + Math.trunc((height - zero - (value - oldZero) * gain) * vertical)));
      const ranges = this.traceColumns(pane * 2 + ch, width);
      let previous = -1;
      for (let x = 1; x < width; ++x) {
        const pos = center + (x - mid) * step;
        let low, high, last;
        if (step < 1) {
          if (pos < first || pos >= end) { previous = -1; continue; }
          const i = Math.floor(pos), a = raw[i];
          last = row(i + 1 < end ? a + (raw[i + 1] - a) * (pos - i) : a);
          low = high = last;
        } else {
          const left = Math.max(first, Math.ceil(pos - step / 2));
          const right = Math.min(end, Math.ceil(pos + step / 2));
          if (left >= right) { previous = -1; continue; }
          let min = raw[left], max = min;
          for (let i = left + 1; i < right; ++i) {
            min = Math.min(min, raw[i]); max = Math.max(max, raw[i]);
          }
          low = row(max); high = row(min); last = row(raw[right - 1]);
        }
        if (previous >= 0) {
          low = Math.min(previous, low); high = Math.max(previous, high);
        }
        ranges[2*x] = low; ranges[2*x + 1] = high;
        for (let y = low; y <= high; ++y) c.u16[base + y*W + x0 + x] = colors[ch];
        previous = last;
      }
    }
  }
}

// Only the accelerated Y(t) painters consult the firmware visibility mask.
traceHidden(channel) {
  const maskAddress = this.panel.hiddenTraceMask;
  return !!maskAddress && (this.c.read(maskAddress, 1) & (1 << channel)) !== 0;
}

// An absent column uses -1. X is relative to the stock plot origin, Y is
// the actual LCD row. Allocate only for traces drawn in the current frame.
traceColumns(trace, width) {
  const ranges = new Int16Array(width * 2).fill(-1);
  this.drawnTraces[trace] = ranges;
  return ranges;
}

// Stock drag selection compares four distances. The accelerated display does
// not build the native intensity buffers. Supply distances to the rendered
// columns, leaving cursor priority, overlap decisions and movement to ARM.
bindTracePicking() {
  const c = this.c;
  for (let trace = 0; trace < 4; ++trace) {
    const pane = trace >> 1;
    this.panel.hooks.set(0x40069aec + 8*trace, () => {
      if (c.read(SYS + 0x652, 1)) {
        c.r[0] = trace;
        c.resumeAt = pane ? 0x40069858 : 0x400695d0; // original two-instruction veneer
        return;
      }
      const drag = 0x42e68998, radius = c.read(drag + 4);
      const x = c.read(TOUCH + 4, 2) - c.read(SYS + 4, 2), y = c.read(TOUCH + 6, 2);
      const divider = c.read(SYS + 6, 2) + Math.floor(c.read(SYS + 10, 2) / 3);
      let distance = 0x7fffffff;
      const ranges = this.drawnTraces?.[trace];
      const split = c.read(SYS + 0x2aa, 1);
      if (ranges && (!split || (pane ? y >= divider : y <= divider))) {
        const left = Math.max(1, x - radius), right = Math.min(ranges.length / 2 - 1, x + radius);
        for (let i = left; i <= right; ++i) {
          const low = ranges[2*i], high = ranges[2*i+1];
          if (low >= 0) distance = Math.min(distance, Math.floor(Math.hypot(i-x, Math.max(low-y, y-high, 0))));
        }
      }
      c.write(drag + 0x38 + 4*trace, distance);
    });
  }
}
