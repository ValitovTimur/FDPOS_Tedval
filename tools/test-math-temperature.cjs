// Exercise the real Function controls and inspect final LCD pixels with the two
// physical inputs driven by the same phase-locked source.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");
const { modName } = require("../firmware.json");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const output = path.resolve(process.argv[2] || path.join(project, "build/checks"));
const brown = 0xbbca;
const roi = { x: 340, width: 285, height: 515 };
// Keep the sampled columns inside the clear part of the Zoom selection.
function changes(on, off, pane) {
  const view = on.views[pane], colors = new Map(), points = [];
  for (let x = 0; x < roi.width; x++) {
    for (let y = view.min; y <= view.max; y++) {
      const i = 2 * (y * roi.width + x), color = on.pixels.readUInt16LE(i);
      if (color === off.pixels.readUInt16LE(i)) continue;
      colors.set(color, (colors.get(color) || 0) + 1);
      points.push([roi.x + x, y]);
    }
  }
  return { colors, points };
}
function equalCapture(a, b) {
  assert.deepEqual(a.capture, b.capture, "STOP must retain both Q6 input buffers");
}
async function run() {
  const map = await fs.readFile(path.join(project, "build/math/math.map"), "utf8");
  const symbols = Object.fromEntries(["math_zero_y", "math_operation", "math_enabled"].map(name => {
    const m = map.match(new RegExp("^\\s*(0x[\\da-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(m, name); return [name, Number(m[1])];
  }));
  const iso = path.resolve(process.argv[3] || path.join(project, "build/math", modName + ".iso"));
  const crc = crc32(await fs.readFile(iso)).toString(16).padStart(8, "0").toUpperCase();
  const browser = await chromium.launch({executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]});
  try {
    await fs.mkdir(output, {recursive: true});
    const page = await browser.newPage({viewport: {width: 1450, height: 950}, locale: "en-US"});
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(project, "local/simulator/FDPOS_Tedval.html")).href);
    const idle = async () => {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      const error = await page.evaluate(() => notice.error && byId("status").textContent);
      assert.ok(!error, String(error));
    };
    await idle();
    assert.equal(await page.evaluate(() => lastFrame.isoCRC), crc, "Embedded ISO must match the release image");
    const worker = page.workers()[0], lcd = page.locator("#lcd");
    const box = await lcd.boundingBox();
    const at = (x, y) => [box.x + (x + .5)*box.width/1022, box.y + (y + .5)*box.height/600];
    async function tap(x, y) { await page.mouse.click(...at(x, y)); await idle(); }
    async function drag(x, y, dy) {
      await page.mouse.move(...at(x, y)); await page.mouse.down(); await idle();
      await page.mouse.move(...at(x, y + dy)); await idle(); await page.mouse.up(); await idle();
    }
    const close = () => tap(875, 92);
    async function menuToggle(x, y) { await tap(157, 24); await tap(x, y); await close(); }
    const math = () => menuToggle(440, 260), heat = () => menuToggle(505, 200);
    async function operation(i) {
      await tap(157, 24); await tap(505, 260);
      await tap(...[[775, 265], [720, 294], [860, 294]][i]); await close();
    }
    async function save(name) {
      const data = await lcd.evaluate(c => c.toDataURL("image/png").split(",")[1]);
      await fs.writeFile(path.join(output, name + ".png"), Buffer.from(data, "base64"));
    }
    async function frame() {
      const s = await worker.evaluate(({symbols, roi}) => {
        const c = panel.cpu, w = off => c.read(SYS + off), b = off => c.read(SYS + off, 1);
        const t = c.read(SYS+6,2), h = c.read(SYS+10,2), zoom = b(0x2aa);
        const zero = c.read(symbols.math_zero_y), d = zero + 1 - t, split = t + Math.floor(h/3);
        const centres = zoom ? [t + Math.floor(d/3), split+1 + Math.floor(2*d/3)] : [zero];
        const views = centres.map((cy, i) => {
          const radius = zoom ? (i ? 63 : 28) : 88;
          return { min: Math.max(55, cy-radius), max: Math.min(roi.height-1, cy+radius), cy,
            tag: panel.frame[(cy-5)*W+2] };
        });
        const pixels = new Uint16Array(roi.width * roi.height);
        for (let y = 0; y < roi.height; y++)
          pixels.set(panel.frame.subarray(y*W + roi.x, y*W + roi.x + roi.width), y*roi.width);
        return { zoom, zero, views, light: b(0x654), heat: b(0x653), stop: b(0x3c), scale: [w(0x50), w(0x110)],
          origins: [w(0x60), w(0x120)], op: c.read(symbols.math_operation,1), on: c.read(symbols.math_enabled,1),
          capture: [0x42ac7cf4, 0x42b29f44].map(base => crc32(new Uint8Array(c.m.buffer, base-RAM, 2*w(0x454)))),
          pixels: new Uint8Array(pixels.buffer).toBase64(), layers: panel.menu() };
      }, {symbols, roi});
      s.pixels = Buffer.from(s.pixels, "base64");
      assert.deepEqual(s.layers, [1,2,3,4,5]);
      return s;
    }
    // Move the physical traces to different rows. Their electrical signals
    // are identical even though their display offsets and gains differ.
    await drag(10, 300, -120); await tap(985, 407);
    await worker.evaluate(async () => {
      const sine = {route: "ext", wave: 0, hz: 75000, vpp: .55, offset: 0, phase: 0, duty: 50};
      await handle({type: "settings", settings: {channels: [sine, {...sine}], cutoff: 100000, filterType: "rc", q: 1}});
    });
    await math();
    const initial = await frame();
    assert.equal(initial.heat, 0);
    assert.deepEqual(initial.scale, [500000, 200000]);
    await drag(10, initial.zero + 3, 425 - initial.zero);
    await operation(0);
    await tap(987, 34);
    const cold = await frame();
    assert.equal(cold.stop, 1); assert.equal(cold.op, 0);
    await save("math-temperature-off");
    await math();
    const plainBackground = await frame();
    const plain = changes(cold, plainBackground, 0);
    assert.deepEqual([...plain.colors.keys()], [brown], "OFF uses precisely the marker RGB565");
    assert.ok(plain.points.length >= roi.width);
    await heat(); const hotBackground = await frame();
    assert.equal(hotBackground.heat, 1); assert.equal(hotBackground.on, 0);
    await math(); const hot = await frame();
    assert.equal(hot.views[0].tag, brown, "M marker retains its color");
    assert.equal(hot.op, 0); equalCapture(cold, hot);
    const sum = changes(hot, hotBackground, 0);
    console.log("Thermal sum", sum.points.length, "pixels,", sum.colors.size, "colors; ISO", crc);
    assert.ok(sum.points.length >= roi.width && !sum.colors.has(brown), "Thermal M must replace the brown body");
    const heightOf = points => Math.max(...points.map(p => p[1])) - Math.min(...points.map(p => p[1]));
    assert.ok(heightOf(sum.points) > 85, "Sum of equal sines must cover the expected vertical span");
    await save("math-temperature-on");
    // Use the stock Waveform light slider. Hold the ADC data constant for
    // both settings, then return its knob to the checkpoint's 50%.
    async function slideLight(from, to) {
      await tap(157, 24);
      await page.mouse.move(...at(from,137)); await page.mouse.down(); await idle();
      await page.mouse.move(...at(to,137)); await idle(); await page.mouse.up(); await idle(); await close();
    }
    await slideLight(331,490);
    const brighter = await frame(); equalCapture(hot, brighter);
    assert.ok(brighter.light > hot.light+25);
    assert.ok(sum.points.some(([x,y]) => {
      const i = 2*(y*roi.width+x-roi.x);
      return brighter.pixels.readUInt16LE(i) !== hot.pixels.readUInt16LE(i);
    }), "Waveform light must affect the temperature palette");
    assert.equal(brighter.views[0].tag, brown);
    await slideLight(490,331);
    const defaultLight = await frame(); assert.equal(defaultLight.light, hot.light);

    await operation(1);
    const cancel = await frame(), diff = changes(cancel, hotBackground, 0);
    assert.equal(cancel.op, 1); equalCapture(cold, cancel);
    assert.ok(diff.points.length >= roi.width - 4, "Missing difference trace");
    assert.ok(diff.points.every(([,y]) => Math.abs(y-cancel.zero)<=2), "Common-mode cancellation must produce zero across the screen");
    assert.ok(!diff.colors.has(brown));
    assert.ok(sum.colors.size >= 2 && !sum.colors.has(brown), "Sum must contain multiple intensity levels");
    await heat();
    const restored = await frame();
    assert.deepEqual([...changes(restored, plainBackground,0).colors.keys()], [brown]);
    await heat();

    // A real drag started on the heat-colored difference must select M. The
    // two source offsets are observables independent of the M baseline.
    await drag(375, cancel.zero, -14);
    const moved = await frame();
    assert.equal(moved.zero, cancel.zero-14, "Thermal body drag selects M");
    assert.deepEqual(moved.origins, cancel.origins);
    await drag(375, moved.zero, 14);
    const home = await frame();
    assert.equal(home.zero, cancel.zero);
    // Put M six pixels from a visible CH1 curve. An exact CH1 touch
    // must keep its own owner even when M is within the picking radius.
    const ch1Y = await worker.evaluate(() => {
      const col = 375 - panel.cpu.read(SYS+4,2), r = panel.inputs.drawnTraces[0];
      return Math.floor((r[2*col] + r[2*col+1]) / 2);
    });
    assert.ok(ch1Y > 100 && ch1Y < cancel.zero-20);
    const adjacent = ch1Y+6;
    await drag(7, home.zero, adjacent-home.zero);
    const nearby = await frame(); assert.equal(nearby.zero, adjacent);
    await drag(375, ch1Y, -12);
    const movedCH = await frame();
    assert.equal(movedCH.zero, adjacent, "A nearby thermal curve stole the CH1 touch");
    assert.equal(movedCH.origins[0], nearby.origins[0]+12, "CH1 should own its own visible curve");
    assert.equal(movedCH.origins[1], nearby.origins[1]);
    await drag(375, ch1Y-12, 12);
    const returnedCH = await frame();
    assert.deepEqual(returnedCH.origins, home.origins);
    await drag(7, adjacent, home.zero-adjacent);
    await operation(0);
    await tap(900, 24);
    const zoom = await frame(); equalCapture(cold, zoom);
    assert.equal(zoom.zoom, 1);
    await save("math-temperature-zoom");
    await math(); const zoomBackground = await frame();
    for (let pane=0; pane<2; pane++) {
      const a = changes(zoom, zoomBackground, pane);
      assert.ok(a.points.length >= roi.width-8 && !a.colors.has(brown), "Missing thermal body in pane " + pane);
      assert.ok([brown, 0xccaf].includes(zoom.views[pane].tag),
        "Missing recognizable M tag in pane " + pane);
    }
    await math(); await heat(); await tap(900,24);
    const back = await frame();
    assert.ok(back.zoom===0 && back.heat===0 && back.op===0 && back.on===1);
    equalCapture(cold, back);
    assert.deepEqual(back.pixels, cold.pixels, "Leaving Zoom and heat must restore the original frozen display");
    // Exercise a rare event at the ADC boundary. Only the CH2 samples
    // of the last virtual acquisition get a calibrated 0.20 V offset.
    // The test does not write Math state, intensity counts or pixels.
    await operation(1);
    await heat(); await math();
    await worker.evaluate(() => {
      const a = panel.inputs, original = a.captureADC;
      // Change both external sources while stopped. Previously acquired records
      // retain the old 0.55 Vpp, and so cannot masquerade as fresh input.
      const vpp = 0.32;
      for (const source of a.ext) source.vpp = vpp;
      a.captureADC = function () {
        const updated = original.call(this);
        if (!updated) return updated;
        const c = panel.cpu, segments = c.read(SYS+0x550,2); // active acquisition bank count
        if (segments < 2 || segments > 50) return updated;
        const q = c.read(SYS+0x1c0), gains = [c.read(SYS+0x50),c.read(SYS+0x110)];
        const zeros = [c.read(SYS+0x60),c.read(SYS+0x120)], report = [];
        for (let k=0; k<segments; k++) {
          const start = c.read(SYS+0x2c4+4*k), n = c.read(SYS+0x454+4*k);
          if (!n || start+n>201000) continue;
          const [ch1,ch2] = [0x42ac7cf4,0x42b29f44].map(base =>
            new Uint16Array(c.m.buffer, base-RAM+2*start, n));
          let min=65535,max=0,error=0;
          for (let i=0; i<n; i+=31) {
            min=Math.min(min,ch1[i]); max=Math.max(max,ch1[i]);
            const v1=(ch1[i]-q*zeros[0])*gains[0], v2=(ch2[i]-q*zeros[1])*gains[1];
            error=Math.max(error,Math.abs(v1-v2));
          }
          report.push({span:max-min,error,at:start});
          if (k===segments-1) {
            const offset=Math.round(.20*63000000*q/gains[1]);
            for (let i=0; i<n; i++) ch2[i]+=offset;
          }
        }
        this.heatTestSamples={report,tolerance:(gains[0]+gains[1])/2,expectedSpan:vpp*63000000*q/gains[0]};
        return updated;
      };
    });
    await tap(987,34);     // RUN
    const base = await frame();
    const qc = await worker.evaluate(() => panel.inputs.heatTestSamples);
    assert.ok(qc && qc.report.length >= 2 && qc.report.every(s => s.span>64 && s.error<=qc.tolerance),
      "Every active segment needs newly captured synchronous inputs: "+JSON.stringify(qc));
    assert.ok(qc.report.every(s => Math.abs(s.span-qc.expectedSpan) < qc.expectedSpan*0.05),
      "The first frame after RUN must contain the new source amplitude in every segment: "+JSON.stringify(qc));
    assert.equal(qc.report.length, await worker.evaluate(() => panel.cpu.read(SYS+0x5f4,2)),
      "The first frame must publish exactly the records acquired by the ADC");
    await math();
    const rare = await frame(), hits = changes(rare,base,0);
    const palette = await worker.evaluate(() =>
      Array.from({length:192},(_,i) => panel.cpu.read(0x42e47b8c+2*i,2)));
    const rank = new Map(palette.map((c,i) => [c,i]));
    for (const c of hits.colors.keys()) assert.ok(rank.has(c), "M pixel is outside the native RGB565 palette: "+c.toString(16));
    function peakNear(y) {
      let peak=-1;
      for (const [x,row] of hits.points) if (Math.abs(row-y)<=2) {
        const color=rare.pixels.readUInt16LE(2*(row*roi.width+x-roi.x));
        peak=Math.max(peak,rank.get(color));
      }
      return peak;
    }
    const frequent=peakNear(rare.zero), occasional=peakNear(rare.zero+25);
    console.log("Segment display", qc.report.length, "synchronous records,", hits.colors.size, "colors; palette indices", frequent, occasional);
    assert.ok(occasional>=0 && frequent>occasional, "Frequent and rare M values must have different temperatures");
    await save("math-temperature-density");
    console.log("PASS", crc, "flat cancellation, sum, body drag, unchanged sources and STOP, Zoom and cold restoration");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
