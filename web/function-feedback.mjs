// Measure a specific UI response using the RGB565 scanout returned by the scope.
const signature = [
  [117, 92, 0x2104], [540, 245, 0x2104], [545, 430, 0x2104],
  [500, 260, 0x045f], [500, 440, 0x045f], [500, 500, 0x045f],
  [135, 78, 0x8410], [127, 200, 0xdefb]
];

export function showsFunction(pixels) {
  return signature.every(([x, y, expected]) => {
    const i = 2 * (y * 1022 + x);
    return (pixels[i] | pixels[i + 1] << 8) === expected;
  });
}

export class FunctionFeedback {
  constructor(canvas, output) {
    this.canvas = canvas;
    this.output = output;
    this.setActive(false);
    canvas.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      this.pending = null;
      this.pointer = this.active && this.menuOpen === false && canvas.dataset.touch === "active" &&
        this.onButton(event) ? event.pointerId : null;
    });
    canvas.addEventListener("pointerup", event => {
      if (event.button !== 0 || this.pointer !== event.pointerId) return;
      this.pointer = null;
      if (this.active && this.menuOpen === false && this.onButton(event)) {
        this.pending = event.timeStamp;
      }
    });
    const cancel = () => { this.pointer = null; this.pending = null; };
    canvas.addEventListener("pointercancel", cancel);
    canvas.addEventListener("lostpointercapture", () => { this.pointer = null; });
    window.addEventListener("blur", cancel);
  }

  onButton(event) {
    const box = this.canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) * this.canvas.width / box.width;
    const y = (event.clientY - box.top) * this.canvas.height / box.height;
    return x >= 106 && x < 207 && y >= 0 && y < 44;
  }

  setActive(active) {
    this.active = active;
    this.pointer = null;
    this.pending = null;
    this.menuOpen = undefined;
    if (active) {
      this.samples = [];
      this.output.textContent = "Click Function on the closed scope grid to measure release to menu on canvas.";
    }
  }

  afterPaint(pixels) {
    if (!this.active) return;
    const menuOpen = showsFunction(pixels);
    if (this.pending !== null) {
      const ms = performance.now() - this.pending;
      if (ms > 3000) {
        this.pending = null;
      } else if (ms >= 0 && this.menuOpen === false && menuOpen) {
        this.samples.push(ms);
        if (this.samples.length > 30) this.samples.shift();
        const sorted = [...this.samples].sort((a,b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const median = sorted.length % 2 ? sorted[mid] : (sorted[mid-1] + sorted[mid]) / 2;
        this.output.textContent = "Function release → menu on canvas: " + Math.round(ms) + " ms · median " +
          Math.round(median) + " ms (" + sorted.length + " measured)";
        this.pending = null;
      }
    }
    this.menuOpen = menuOpen;
  }
}