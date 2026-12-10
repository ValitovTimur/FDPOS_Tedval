// Check the oscilloscope LCD against two phase-locked test signals in both Zoom panes.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { modName } = require("../firmware.json");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const output = path.resolve(process.argv[2] || path.join(project, "build/checks"));
const profiles = process.argv[3] ? [process.argv[3]] : ["stock", "math"];
const signal = [{ hz: 40000, vpp: .4, phase: 0 }, { hz: 80000, vpp: .18, phase: 45 }];
const columns = Array.from({ length: 68 }, (_, i) => 37 + i * 13);
const mainLayers = [1, 2, 3, 4, 5];

async function check(browser, profile, symbols) {
  assert.ok(["stock", "math"].includes(profile), "Profile must be stock or math");
  const math = profile === "math";
  const iso = path.join(project, math ? `build/math/${modName}.iso` : "build/stock/DPOS350P.iso");
  const crc = crc32(await fs.readFile(iso)).toString(16).padStart(8, "0").toUpperCase();
  const page = await browser.newPage({ viewport: { width: 1450, height: 950 }, locale: "en-US" });
  page.setDefaultTimeout(90000);
  try {
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(path.join(project, "local/simulator/FDPOS_Tedval.html")).href);
    await page.waitForFunction(() => !document.querySelector("#loadIso").disabled);
    await page.locator("#iso").setInputFiles(iso);
    await page.waitForFunction(v => !operation && lastFrame?.isoCRC === v, crc);
    const worker = page.workers()[0], lcd = page.locator("#lcd");
    const box = await lcd.boundingBox();
    const at = (x, y) => [box.x + (x + .5) * box.width / 1022, box.y + (y + .5) * box.height / 600];
    const idle = () => page.waitForFunction(() => ready && !busy && !operation && !queue.length);
    async function tap(x, y) {
      await page.mouse.click(...at(x, y)); await idle();
      assert.equal(await page.evaluate(() => !!notice.error), false);
    }
    async function drag(x, y, toX, toY) {
      await page.mouse.move(...at(x, y)); await page.mouse.down(); await idle();
      await page.mouse.move(...at(toX, toY)); await idle(); await page.mouse.up(); await idle();
    }
    async function save(name) {
      const encoded = await lcd.evaluate(canvas => canvas.toDataURL("image/png").split(",")[1]);
      await fs.writeFile(path.join(output, name + ".png"), Buffer.from(encoded, "base64"));
    }
    async function state() {
      return worker.evaluate(({ symbols, columns }) => {
        const c = panel.cpu, read = (o, n = 4) => c.read(SYS + o, n);
        const wide = o => Number(c.m.getBigInt64(SYS - RAM + o, true));
        const count = read(0x454);
        const fingerprint = [0x42ac7cf4, 0x42b29f44].map(base => {
          const samples = new Uint16Array(c.m.buffer, base - RAM, count);
          return crc32(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength));
        });
        // The native selection overlay mixes white into the overview trace outside the
        // selected interval. Classify both tints of each trace, avoiding grid/marker pixels.
        function color(p) {
          const r = p >> 11, g = (p >> 5) & 63, b = p & 31;
          if (r >= 12 && g >= 2*r - 4 && r - b >= 8) return 0;
          if (b >= 12 && g >= 2*b - 4 && b - r >= 8) return 1;
          if (r >= 16 && r - b >= 8 && g > 2*b + 4 && g < 2*r - 4) return 2;
          return -1;
        }
        const curves = columns.map(x => {
          const ys = [[], [], []];
          for (let y = 55; y <= 512; y++) {
            const k = color(panel.frame[y*W + x]);
            if (k >= 0) ys[k].push(y);
          }
          return ys;
        });
        const markers = [];
        for (let y = 49; y < 550; y++) if (color(panel.frame[y*W + 2]) === 2) markers.push(y);
        const center = read(0x26, 2), span = read(0x24, 2);
        const bands = [center - (span >> 1), center + (span >> 1)].map(x => panel.frame[78*W + x]);
        return { zoom: read(0x2aa, 1), stopped: read(0x3c, 1), div: [wide(0x590), wide(0x5a0)],
          delay: [wide(0x570), wide(0x578)], xmid: read(0x0c, 2), xdiv: read(0x1c, 2),
          top: read(6, 2), height: read(10, 2), center, span, bands, fingerprint,
          enabled: [read(0x3e, 1), read(0x102, 1)], gain: [read(0x50), read(0x110)], zero: [read(0x60), read(0x120)],
          t0: panel.inputs.acqCenter || 0, curves, markers, layers: panel.menu(),
          m: symbols && { on: c.read(symbols.math_enabled, 1), op: c.read(symbols.math_operation, 1),
            zero: c.read(symbols.math_zero_y), gain: c.read(symbols.math_scale_uv) } };
      }, { columns, symbols: math ? symbols : null });
    }
    async function traces(label, expectedOperation = null) {
      const s = await state();
      assert.deepEqual(s.layers, mainLayers);
      if (s.m) assert.equal(s.m.on, Number(expectedOperation !== null));
      if (expectedOperation !== null) assert.equal(s.m.op, expectedOperation);
      for (let pane = 0; pane < (s.zoom ? 2 : 1); pane++) {
        const split = Math.floor(s.height / 3), factor = s.zoom ? (pane + 1)/3 : 1;
        const origin = s.top + (pane ? split + 1 : 0), bottom = pane || !s.zoom ? 513 : s.top + split;
        for (let k = 0; k < (expectedOperation === null ? 2 : 3); k++) {
          if (k < 2 && !s.enabled[k]) {
            assert.ok(s.curves.every(col => !col[k].length), "Disabled CH" + (k+1) + " is still drawn");
            continue;
          }
          const missed = [];
          columns.forEach((x, i) => {
            if (Math.abs(x - s.xmid) < 14 || s.zoom && !pane &&
                [s.center - (s.span >> 1), s.center + (s.span >> 1)].some(edge => Math.abs(x-edge) <= 3)) return;
            const t = s.t0 + ((x - s.xmid) * s.div[pane] - s.delay[pane]) / s.xdiv * 1e-12;
            const [a, b] = signal.map((v, ch) => s.enabled[ch] * v.vpp/2 * Math.sin(2 * Math.PI * (t * v.hz + v.phase/360)));
            const volts = k === 0 ? a : k === 1 ? b : [a+b, a-b, b-a][expectedOperation];
            const base = k < 2 ? s.height - 2 - s.zero[k] : s.m.zero - s.top;
            const target = origin + factor * (base - volts * 63000000 / (k < 2 ? s.gain[k] : s.m.gain));
            const pixels = s.curves[i][k].filter(y => y >= origin && y < bottom);
            if (!pixels.some(y => Math.abs(y - target) <= 3.6))
              missed.push({ x, expected: +target.toFixed(1), pixels });
          });
          assert.equal(missed.length, 0, [profile, label, pane ? "detail" : "overview/main",
            ["CH1", "CH2", "M"][k], missed.length + " missing or displaced columns", JSON.stringify(missed.slice(0, 3))].join(" "));
        }
      }
      if (expectedOperation === null) assert.ok(s.curves.every(col => !col[2].length), "Unexpected Math pixels");
      else if (s.zoom) {
        for (const y of [s.top + (s.m.zero - s.top)/3, s.top + Math.floor(s.height/3) + 1 + 2*(s.m.zero - s.top)/3])
          assert.ok(s.markers.some(row => Math.abs(row - y) < 2), "Missing Math tag at " + y);
      }
      console.log("PASS", profile, label, s.div, s.delay);
      return s;
    }
    async function operation(i) {
      await tap(157, 24); await tap(505, 260); await tap(...[[775, 265], [720, 294], [860, 294]][i]); await tap(875, 92);
    }
    await drag(10, 300, 10, 180);
    await tap(987, 407);
    await worker.evaluate(async channels => { await handle({ type: "settings", settings: {
      channels, cutoff: 100000, filterType: "rc", q: 1 } }); },
      signal.map(s => ({ ...s, route: "ext", wave: 0, offset: 0, duty: 50 })));
    if (math) {
      await tap(157, 24); await tap(440, 260); await tap(875, 92);
      const full = await state();
      await drag(10, full.m.zero, 10, 418);
      await tap(157, 24); await tap(440, 260); await tap(875, 92);
    }
    // Compare the native 20/10 and 20/5 us/div viewports.
    await tap(299, 565); await tap(328, 422);
    await tap(900, 24);
    const entering = await traces("enter Zoom, Math OFF");
    assert.equal(entering.zoom, 1); assert.ok(entering.div[1] < entering.div[0]);
    if (math) {
      await tap(157, 24); await tap(440, 260); await tap(875, 92);
      await traces("default CH1-CH2", 1);
    }
    const op = math ? 1 : null;
    await tap(299, 565); await tap(498, 422);
    const before = await traces("5 us/div detail", op);
    assert.equal(before.div[1], 5000000); assert.equal(before.div[0], entering.div[0]);
    assert.ok(before.span < entering.span);
    await tap(987, 34);
    const frozen = await traces("STOP", op); assert.equal(frozen.stopped, 1);
    await drag(475, 223, 565, 223);
    const pan = await traces("pan detail under STOP", op);
    assert.notEqual(pan.delay[1], frozen.delay[1]); assert.equal(pan.delay[0], frozen.delay[0]);
    assert.notEqual(pan.center, frozen.center); assert.deepEqual(pan.fingerprint, frozen.fingerprint);
    assert.deepEqual(pan.bands, [0xad55, 0xad55], "Overview selection edges must follow the selected interval");
    await tap(987, 259);
    const verticallyScaled = await traces("change CH1 V/div under STOP", op);
    assert.ok(verticallyScaled.gain[0] < pan.gain[0]); assert.equal(verticallyScaled.gain[1], pan.gain[1]);
    assert.deepEqual(verticallyScaled.fingerprint, frozen.fingerprint);
    if (math) {
      for (const i of [0, 2]) { await operation(i); await traces(["sum", "", "reverse difference"][i], i); }
      await operation(1);
      const start = await state(), mTop = Math.round(start.top + (start.m.zero-start.top)/3);
      await drag(10, mTop, 10, mTop + 8);
      const moved = await traces("drag upper M marker", 1);
      assert.ok(Math.abs((moved.m.zero - start.m.zero) - 24) <= 2);
      const mBottom = Math.round(moved.top + Math.floor(moved.height/3) + 1 + (moved.m.zero - moved.top)*2/3);
      await drag(10, mBottom, 10, mBottom - 16);
      const returned = await traces("drag lower M marker", 1);
      assert.ok(Math.abs(returned.m.zero - start.m.zero) <= 3);
    }
    await save("zoom-" + profile);
    if (math) {
      // The physical channel gains must stay untouched while the right selector targets M.
      await page.mouse.move(...at(987, 334)); await page.mouse.down();
      await page.waitForTimeout(1150); await idle(); await page.mouse.up(); await idle();
      const prior = await state();
      await tap(987, 407);
      const coarse = await traces("change M V/div under STOP", 1);
      assert.equal(coarse.m.gain, 1000000); assert.equal(prior.m.gain, 500000);
      assert.deepEqual(coarse.gain, prior.gain);
      await tap(987, 259);
      const restored = await traces("restore M V/div under STOP", 1);
      assert.deepEqual(restored.gain, prior.gain); assert.equal(restored.m.gain, prior.m.gain);
      assert.deepEqual(restored.fingerprint, prior.fingerprint);
      await tap(987, 334);

      async function toggleMath() { await tap(157, 24); await tap(440, 260); await tap(875, 92); }
      async function toggleSource(ch) { await tap(ch ? 153 : 16, 563); await tap(ch ? 528 : 395, 85); await tap(875, 92); }
      await toggleMath();
      const off = await traces("turn Math OFF in Zoom");
      assert.deepEqual(off.markers, []); assert.equal(off.zoom, 1);
      await toggleMath(); await traces("turn Math back on in Zoom", 1);
      for (const [channel, mask] of [[0, [0,1]], [1, [0,0]], [0, [1,0]], [1, [1,1]]]) {
        await toggleSource(channel);
        const changed = await traces("source enable mask " + mask.join(""), 1);
        assert.deepEqual(changed.enabled, mask);
      }
    }
    // Drag the actual source curve, away from its marker, in each viewport.
    for (const [ch, pane, dy] of [[0, 0, 4], [1, 1, -6]]) {
      const current = await state(), column = 20, x = columns[column];
      const divider = current.top + Math.floor(current.height/3);
      const points = current.curves[column][ch].filter(y => pane ? y > divider : y < divider);
      assert.ok(points.length, "Need a visible source curve to pick");
      const y = points[Math.floor(points.length/2)];
      await drag(x, y, x, y + dy);
      const changed = await traces("drag CH" + (ch+1) + (pane ? " in detail" : " in overview"), op);
      assert.ok((current.zero[ch] - changed.zero[ch]) * dy > 0, "Drag did not move the touched channel");
      assert.equal(changed.zero[1-ch], current.zero[1-ch], "Drag moved the other channel");
      assert.deepEqual(changed.fingerprint, current.fingerprint);
    }
    await tap(900, 24);
    const exit = await traces("exit to the full grid", op);
    assert.equal(exit.zoom, 0); assert.deepEqual(exit.fingerprint, frozen.fingerprint);
  } finally { await page.close(); }
}

async function run() {
  const map = await fs.readFile(path.join(project, "build/math/math.map"), "utf8");
  const names = ["math_enabled", "math_operation", "math_zero_y", "math_scale_uv"];
  const symbols = Object.fromEntries(names.map(name => {
    const match = map.match(new RegExp("^\\s*(0x[\\da-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(match, "Missing " + name + " in math.map"); return [name, Number(match[1])];
  }));
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"] });
  try { for (const profile of profiles) await check(browser, profile, symbols); }
  finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
