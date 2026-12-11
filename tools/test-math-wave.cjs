// Execute from the repository root using local/tools/simulator/node/node.exe.
"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { modName } = require("../firmware.json");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const iso = path.resolve(process.argv[2] || path.join(project, `build/math/${modName}.iso`));
const player = path.resolve(process.argv[3] || path.join(project, "local/simulator/FDPOS_Tedval.html"));
const evidence = path.resolve(process.argv[4] || path.join(project, "build/checks"));
const tile = [[775, 265], [720, 294], [860, 294]];
const brown = 0xbbca;
// Keep all 41 waveform probes clear of the brown scale printed beside M.
// check-label-markers.cjs verifies the flag and caption independently.
const checkX = Array.from({ length: 41 }, (_, i) => 78 + i * 21);
const readSymbol = (map, name) => {
  const match = map.match(new RegExp("^\\s*(0x[\\da-f]+)\\s+" + name + "\\s*$", "mi"));
  assert.ok(match, "Missing " + name + " in math.map. Rebuild the Math ISO first.");
  return Number(match[1]);
};

async function run() {
  const map = await fs.readFile(path.join(project, "build/math/math.map"), "utf8");
  const names = ["math_enabled", "math_operation", "math_zero_y", "math_scale_uv"];
  const symbols = Object.fromEntries(names.map(name => [name, readSymbol(map, name)]));
  const image = await fs.readFile(iso);
  const crc = crc32(image).toString(16).padStart(8, "0").toUpperCase();
  console.log("ISO SHA-256", crypto.createHash("sha256").update(image).digest("hex"));
  console.log("Player", player);
  await fs.mkdir(evidence, { recursive: true });
  const browser = await chromium.launch({
    executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1450, height: 950 }, locale: "en-US" });
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(player).href);
    await page.waitForFunction(() => !document.querySelector("#loadIso").disabled);
    await page.locator("#iso").setInputFiles(iso);
    await page.waitForFunction(crc => !operation && lastFrame?.isoCRC === crc && document.querySelector("#activeIso").textContent.endsWith(crc), crc);
    // Inspect the emulator's finished LCD, guest variables, and capture. No test
    // hook implements a firmware function or writes guest data, pixels or Math state.
    const worker = page.workers()[0];
    const state = () => worker.evaluate(({ symbols, brown, checkX }) => {
      const c = panel.cpu;
      const read = offset => c.read(SYS + offset);
      const byte = offset => c.read(SYS + offset, 1);
      const zero = c.read(symbols.math_zero_y) | 0;
      // Live Roll uses the fixed factory pedestal (level 53). The ordinary
      // plot at the checkpoint's 50% is level 46, matching the marker.
      const traceInk = byte(0x28) && !byte(0x3c) ? 0xd46c : brown;
      const trace = checkX.map(x => {
        const ys = [];
        for (let y = 49; y < 550; y++) if (panel.frame[y * W + x] === traceInk) ys.push(y);
        return ys;
      });
      const pixel = (x, y) => y >= 0 && y < H ? panel.frame[y * W + x] : null;
      const samples = [0x42ac7cf4, 0x42b29f44].map(base =>
        [0, 7, 157, 2413, read(0x38c), read(0x454) - 1].map(i => c.read(base + 2 * i, 2)));
      return {
        scale: c.read(symbols.math_scale_uv), zero, on: c.read(symbols.math_enabled, 1),
        op: c.read(symbols.math_operation, 1), stopped: byte(0x3c), xy: byte(0x652),
        sources: [byte(0x3e), byte(0x102)], vdiv: [read(0x50), read(0x110)],
        offsets: [read(0x60), read(0x120)], layers: panel.menu(), samples, trace,
        sign: [pixel(2, zero - 6), pixel(12, zero), pixel(14, zero - 2)],
        center: panel.inputs.acqCenter, pan: panel.inputs.acqPan,
        secPerDiv: Number(c.m.getBigUint64(SYS - RAM + 0x590, true)) * 1e-12
      };
    }, { symbols, brown, checkX });

    // A real LCD pointer sends phase 1, optional phase 3, then phase 2 through
    // the R21 serialized event queue and the ordinary guest touch dispatcher.
    const idle = () => page.waitForFunction(() => ready && !busy && !operation && !queue.length);
    const lcd = page.locator("#lcd");
    let box = await lcd.boundingBox();
    const pos = (x, y) => [box.x + (x + .5) * box.width / 1022, box.y + (y + .5) * box.height / 600];
    async function tap(x, y) {
      await page.mouse.click(...pos(x, y));
      await idle();
      const error = await page.evaluate(() => notice.error && byId("status").textContent);
      assert.ok(!error, "Simulator error: " + error);
    }
    async function drag(x, y, toY) {
      await page.mouse.move(...pos(x, y));
      await page.mouse.down();
      await idle();
      await page.mouse.move(...pos(x, toY));
      await idle();
      await page.mouse.up();
      await idle();
    }
    const openFunction = () => tap(157, 24);
    const outside = () => tap(875, 92);
    async function operation(i) {
      await openFunction(); await tap(505, 260); await tap(...tile[i]); await outside();
      const s = await state();
      assert.equal(s.op, i, "Selected operation");
      assert.deepEqual(s.layers, [1, 2, 3, 4, 5]);
      return s;
    }
    async function channel(k) {
      await tap(k ? 153 : 16, 563); await tap(k ? 528 : 395, 85); await outside();
    }
    async function settings(a, b) {
      // The public R21 settings message supplies external sources. A zero Vpp
      // represents ideal DC; the HTML number field itself has a 1 mV minimum.
      const channel = spec => ({ route: "ext", wave: 0, hz: 40000, vpp: 0, offset: 0, phase: 0, duty: 50, ...spec });
      await worker.evaluate(async channels => {
        await handle({ type: "settings", settings: { channels, cutoff: 100000, filterType: "rc", q: 1 } });
      }, [channel(a), channel(b)]);
    }
    async function save(name) {
      const url = await page.locator("#lcd").evaluate(canvas => canvas.toDataURL("image/png"));
      const target = path.join(evidence, name + ".png");
      await fs.writeFile(target, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
      console.log("LCD", target);
    }
    function visible(s, expected, tolerance, desc) {
      assert.equal(s.on, 1, desc + " must be ON");
      for (let i = 0; i < checkX.length; i++) {
        const target = expected(checkX[i]);
        const ys = s.trace[i];
        assert.ok(ys.some(y => Math.abs(y - target) <= tolerance),
          desc + " at x=" + checkX[i] + ": expected y=" + target.toFixed(2) + ", LCD=" + ys);
        assert.ok(ys.every(y => Math.abs(y - target) <= tolerance + 3),
          desc + " left extra pixels at x=" + checkX[i] + ": " + ys);
      }
    }
    function flat(s, volts, desc) {
      visible(s, () => s.zero - volts * 63000000 / s.scale, 1.05, desc);
    }
    function hidden(s, desc) {
      assert.ok(s.trace.every(ys => ys.length === 0), desc + ": unexpected brown trace");
      assert.notEqual(s.sign[0], brown, desc + ": unexpected marker");
    }
    function marker(s, plus) {
      assert.equal(s.sign[0], brown, "Brown marker fill");
      assert.equal(s.sign[1], 0, "Horizontal stroke");
      assert.equal(s.sign[2], plus ? 0 : brown, "Vertical stroke must appear only for M+");
    }

    const off = await state();
    assert.equal(off.on, 0);
    hidden(off, "Cold boot");
    // All acquisition scales, source positions and channel enables below are
    // changed using the instrument's own controls.
    await drag(10, 300, 180);
    await tap(985, 407);
    const setup = await state();
    assert.deepEqual(setup.vdiv, [500000, 200000]);
    assert.deepEqual(setup.offsets, [251, 371]);
    await settings({ vpp: .7, hz: 40000 }, { vpp: .32, hz: 80000, phase: 45 });
    await openFunction(); await tap(440, 260); await outside();
    let s = await state();
    assert.equal(s.scale, 500000);
    assert.equal(s.op, 1);
    const initialZero = s.zero;
    await drag(10, initialZero + 4, initialZero + 124);
    s = await state();
    assert.equal(s.zero, initialZero + 120);
    assert.deepEqual(s.offsets, setup.offsets);
    const triggerTime = s.center - s.pan;
    const triggerV = [.35 * Math.sin(2 * Math.PI * 40000 * triggerTime),
      .16 * Math.sin(2 * Math.PI * (80000 * triggerTime + .125))];
    for (let k = 0; k < 2; k++) {
      const expectedQ6 = 64 * (s.offsets[k] + triggerV[k] * 63000000 / s.vdiv[k]);
      assert.ok(Math.abs(s.samples[k][4] - expectedQ6) <= 1, "Q6 voltage at the common trigger index CH" + (k + 1));
    }
    const sineY = (s, subtract, f = 40000) => x => {
      const t = s.center - s.pan + (x - 475) * s.secPerDiv / 95;
      const a = .35 * Math.sin(2 * Math.PI * f * t);
      const b = .16 * Math.sin(2 * Math.PI * (2 * f * t + .125));
      return s.zero - 63000000 / s.scale * (subtract ? a - b : a + b);
    };
    visible(s, sineY(s, true), 3, "Two-frequency difference");
    marker(s, false);
    await save("math-wave-difference");
    s = await operation(0);
    visible(s, sineY(s, false), 3, "Two-frequency sum");
    marker(s, true);
    await save("math-wave-sum");
    async function checkSources(s, f) {
      // Locate the actual native model's yellow/cyan LCD traces in the same
      // columns as M. Exclude the readout bar along the bottom of the grid.
      const native = await worker.evaluate(xs => xs.map(x => {
        const ys = [[], []];
        for (let y = 55; y < 510; y++) {
          const pixel = panel.frame[y * W + x], r = pixel >> 11, g = (pixel >> 5) & 63, b = pixel & 31;
          if (!b && r > 8 && g > 15) ys[0].push(y);
          if (!r && b > 8 && g > 15) ys[1].push(y);
        }
        return ys;
      }), checkX);
      checkX.forEach((x, i) => {
        const t = s.center - s.pan + (x - 475) * s.secPerDiv / 95;
        const volts = [.35 * Math.sin(2 * Math.PI * f * t),
          .16 * Math.sin(2 * Math.PI * (2 * f * t + .125))];
        for (let k = 0; k < 2; k++) {
          const y = 549 - s.offsets[k] - volts[k] * 63000000 / s.vdiv[k];
          assert.ok(native[i][k].some(py => Math.abs(py - y) <= 4),
            "Native CH" + (k + 1) + " at x=" + x + ": expected " + y + ", LCD=" + native[i][k]);
        }
      });
    }
    await tap(298, 565); await tap(410, 420);   // HOR > 10 us/div
    s = await state();
    assert.ok(Math.abs(s.secPerDiv - 10e-6) < 1e-12);
    visible(s, sineY(s, false), 4, "Timebase 10 us/div");
    await checkSources(s, 40000);
    await settings({ vpp: .7, hz: .4 }, { vpp: .32, hz: .8, phase: 45 });
    await tap(298, 565); await tap(755, 172);   // HOR > 500 ms/div, roll
    s = await state();
    assert.equal(s.secPerDiv, .5);
    visible(s, sineY(s, false, .4), 3, "Timebase 500 ms/div");
    await checkSources(s, .4);
    await tap(298, 565); await tap(498, 420);   // HOR > 5 us/div
    s = await state();
    await drag(10, s.zero - 4, initialZero - 4);
    s = await state();
    assert.equal(s.zero, initialZero);
    assert.deepEqual(s.offsets, setup.offsets);
    console.log("PASS two frequencies, independent scales, M sign and drag, CH1/CH2/M aligned on 5 us/div, 10 us/div and 500 ms/div");

    await settings({ offset: .8 }, { offset: -.3 });
    // The disabled channel retains the previous non-zero ADC buffer. It must
    // contribute zero for every operation, in both operand positions.
    for (const [mask, toggle] of [[3, null], [1, 1], [0, 0], [2, 1]]) {
      if (toggle !== null) await channel(toggle);
      for (const i of [0, 1, 2]) {
        s = await operation(i);
        assert.deepEqual(s.sources, [mask & 1, mask >> 1]);
        marker(s, i === 0);
        const a = mask & 1 ? .8 : 0, b = mask & 2 ? -.3 : 0;
        flat(s, [a + b, a - b, b - a][i], "DC mask " + mask + ", op " + i);
      }
    }
    await channel(0);
    console.log("PASS 12 DC cases, known voltages, both operand orders and zero substitution");

    await settings({ vpp: .4, phase: 35 }, { vpp: .4, phase: 35 });
    for (const i of [1, 2]) flat(await operation(i), 0, "Identical in-phase sine, op " + i);
    s = await operation(0);
    visible(s, x => {
      const t = s.center - s.pan + (x - 475) * s.secPerDiv / 95;
      return s.zero - .4 * Math.sin(2 * Math.PI * (40000 * t + 35 / 360)) * 63000000 / s.scale;
    }, 3, "Doubled in-phase sine");
    console.log("PASS identical sines, unequal channel scales, equal-phase cancellation and doubling");

    await settings({ offset: .8 }, { offset: -.3 });
    await tap(987, 34);
    const held = await state();
    assert.equal(held.stopped, 1);
    await settings({ offset: -.2 }, { offset: .4 });
    s = await operation(1);
    flat(s, 1.1, "STOP difference");
    await drag(10, s.zero, s.zero + 36);
    s = await state();
    assert.equal(s.zero, held.zero + 36);
    flat(s, 1.1, "STOP moved");
    assert.deepEqual(s.samples, held.samples, "STOP capture changed after new input");
    await openFunction();
    const covered = await state();
    assert.ok(covered.trace.every((ys, i) => checkX[i] <= 110 || checkX[i] >= 555 || ys.length === 0),
      "Trace appeared over Function");
    await outside();
    flat(await state(), 1.1, "Function closed without stale pixels");
    // Move a native CH2 marker under STOP; the captured DC still uses its
    // acquisition zero. The visible cyan trace and its tag move independently.
    const ch2Y = 551 - s.offsets[1] - 1;
    await drag(8, ch2Y, ch2Y + 28);
    let shifted = await state();
    assert.equal(shifted.offsets[1], s.offsets[1] - 28, "CH2 marker did not move in STOP");
    assert.equal(shifted.zero, s.zero);
    flat(shifted, 1.1, "Moved CH2 zero under STOP");
    // Clamp drag to the plot's limits. A trace beyond an edge must not leave
    // a line stuck to the top/bottom row of the framebuffer.
    await drag(10, s.zero, 52);
    shifted = await state();
    assert.ok(shifted.trace.every(ys => ys.length === 0), "Positive signal left a rail above the plot");
    s = await operation(2);
    await drag(10, s.zero, 548);
    shifted = await state();
    assert.ok(shifted.trace.every(ys => ys.length === 0), "Negative signal left a rail below the plot");
    await drag(10, shifted.zero, held.zero + 36);
    await operation(1);
    await openFunction(); await tap(505, 320); await outside();
    s = await state();
    assert.equal(s.xy, 1);
    hidden(s, "X-Y mode");
    await openFunction(); await tap(505, 320); await outside();
    s = await state();
    assert.equal(s.xy, 0);
    flat(s, 1.1, "Return from X-Y");
    await openFunction(); await tap(440, 260); await outside();
    s = await state();
    assert.equal(s.on, 0);
    hidden(s, "Switched OFF");
    await openFunction(); await tap(440, 260); await outside();
    s = await state();
    assert.equal(s.zero, held.zero + 36);
    assert.equal(s.scale, held.scale);
    flat(s, 1.1, "OFF/ON restores the moved position and scale");
    console.log("PASS STOP retained original ADC data, marker-only movement, clipping, layers, X-Y and OFF restoration");
    if (!await page.locator("#reset").isVisible()) {
      await page.locator("details").filter({ has: page.locator("#reset") }).locator("summary").click();
    }
    for (const mask of [1, 2, 0]) {
      await page.locator("#reset").click();
      await page.waitForFunction(() => ready && !operation && !busy);
      await lcd.scrollIntoViewIfNeeded();
      box = await lcd.boundingBox();
      await tap(985, 407);
      await settings({ offset: .1 }, { offset: -.15 });
      if (!(mask & 1)) await channel(0);
      if (!(mask & 2)) await channel(1);
      await openFunction(); await tap(440, 260); await outside();
      s = await state();
      assert.equal(s.scale, mask === 2 ? 200000 : 500000, "First ON must inherit the active scale");
      assert.deepEqual(s.sources, [mask & 1, mask >> 1]);
      flat(s, mask === 1 ? .1 : mask === 2 ? .15 : 0, "First ON with enable mask " + mask);
    }
    console.log("PASS first ON with CH1, CH2 or neither channel enabled");
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
