/* Browser pointer events are serialized independently of full-frame reads.
 * One contact owns each gesture from its initial press through release. */
export class ScopeTouch {
  constructor(canvas, send, onError) {
    this.canvas = canvas;
    this.send = send;
    this.onError = onError;
    this.queue = [];
    this.events = new AbortController();
    const options = { signal: this.events.signal };
    canvas.addEventListener("pointerdown", e => this.down(e), options);
    canvas.addEventListener("pointermove", e => this.move(e), options);
    canvas.addEventListener("pointerup", e => this.up(e), options);
    const cancelPointer = e => {
      if (e.pointerId === this.pointer?.id) this.cancel();
    };
    canvas.addEventListener("pointercancel", cancelPointer, options);
    canvas.addEventListener("lostpointercapture", cancelPointer, options);
    canvas.addEventListener("contextmenu", e => { if (this.live) e.preventDefault(); }, options);
    window.addEventListener("blur", () => this.cancel(), options);
    window.addEventListener("pagehide", () => this.cancel(), options);
  }

  setLive(live) {
    if (this.live === live) return;
    this.live = live;
    if (live) this.canvas.dataset.touch = "active";
    else {
      delete this.canvas.dataset.touch;
      this.cancel();
    }
  }

  point(event) {
    const box = this.canvas.getBoundingClientRect();
    const scale = (pos, start, span, pixels) =>
      Math.max(0, Math.min(pixels - 1, Math.floor((pos - start) * pixels / span)));
    return {
      x: scale(event.clientX, box.left, box.width, this.canvas.width),
      y: scale(event.clientY, box.top, box.height, this.canvas.height)
    };
  }

  down(event) {
    if (!this.live || !event.isPrimary || event.button !== 0 || this.pointer || this.queue.length >= 12) return;
    event.preventDefault();
    const point = this.point(event);
    const gesture = { id: event.pointerId, point, last: point, sent: performance.now() };
    this.canvas.setPointerCapture(event.pointerId);
    this.pointer = gesture;
    this.enqueue(gesture, 0, point);
    this.timer = setInterval(() => {
      const now = performance.now();
      const p = gesture.point;
      if (!gesture.rejected && (p.x !== gesture.last.x || p.y !== gesture.last.y || now - gesture.sent >= 240)) {
        this.enqueue(gesture, 1, p);
        gesture.last = p;
        gesture.sent = now;
      }
    }, 25);
  }

  move(event) {
    if (event.pointerId !== this.pointer?.id) return;
    if (!(event.buttons & 1)) { this.cancel(); return; }
    this.pointer.point = this.point(event);
    event.preventDefault();
  }

  up(event) {
    if (event.pointerId !== this.pointer?.id || event.button !== 0) return;
    event.preventDefault();
    this.enqueue(this.pointer, 2, this.point(event));
    this.releasePointer();
  }

  releasePointer() {
    clearInterval(this.timer);
    const id = this.pointer?.id;
    this.pointer = null;
    if (id !== undefined && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
  }

  cancel() {
    this.releasePointer();
    this.queue.length = 0;
    // DOWN may still be in the USB stack. Order CANCEL behind it even when a
    // quick UP was already queued and the browser has released pointer capture.
    if (this.deviceGesture) {
      this.deviceGesture.cancelled = true;
      this.enqueue(this.deviceGesture, 3, this.deviceGesture.point);
    }
  }

  close() {
    this.events.abort();
    this.setLive(false);
    return this.pending;
  }

  enqueue(gesture, phase, point) {
    const previous = this.queue.at(-1);
    if (phase === 1 && previous?.phase === 1 && previous.gesture === gesture) previous.point = point;
    else this.queue.push({ gesture, phase, point });
    if (!this.pending) {
      this.pending = this.drain().catch(error => {
        this.deviceGesture = null;
        this.queue.length = 0;
        this.onError(error);
      }).finally(() => { this.pending = null; });
    }
  }

  async drain() {
    while (this.queue.length) {
      const { gesture, phase, point } = this.queue.shift();
      if (gesture.rejected && phase !== 3) continue;
      if (phase === 0) this.deviceGesture = gesture;
      const until = performance.now() + 300;
      let status = await this.send(phase, point);
      while (status === 2 && phase === 0 && !gesture.cancelled && performance.now() < until) {
        await new Promise(resolve => setTimeout(resolve, 16));
        if (!gesture.cancelled) status = await this.send(phase, point);
      }
      if (status !== 1) gesture.rejected = true;
      if (phase >= 2 || gesture.rejected) this.deviceGesture = null;
    }
  }
}
