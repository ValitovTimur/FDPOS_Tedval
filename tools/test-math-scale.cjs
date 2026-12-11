// End-to-end test of the right-hand scale control on the native LCD.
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
const iso = path.join(project, `build/math/${modName}.iso`);
const player = path.join(project, "local/simulator/FDPOS_Tedval.html");
const output = path.resolve(process.argv[2] || path.join(project, "build/checks"));
const brown = 0xbbca;
const steps = [2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000,
               20000, 50000, 100000, 200000, 500000, 1000000, 2000000].map(mV => mV * 1000);
const channel = [987, 334], plus = [987, 259], minus = [987, 407];

async function run() {
  const map = await fs.readFile(path.join(project, "build/math/math.map"), "utf8");
  const names = ["math_selected", "math_scale_uv", "math_zero_y", "math_enabled"];
  const symbols = Object.fromEntries(names.map(name => {
    const match = map.match(new RegExp("^\\s*(0x[\\da-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(match, "Missing " + name + " in math.map");
    return [name, Number(match[1])];
  }));
  const crc = crc32(await fs.readFile(iso)).toString(16).padStart(8, "0").toUpperCase();
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: path.join(runtime, "edge/msedge.exe"),
    headless: true, args: ["--disable-background-networking", "--disable-sync", "--no-first-run"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1450, height: 950 }, locale: "en-US" });
    page.setDefaultTimeout(45000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(player).href);
    await page.waitForFunction(value => ready && !operation && lastFrame?.isoCRC === value, crc);
    const worker = page.workers()[0];
    const lcd = page.locator("#lcd");
    const box = await lcd.boundingBox();
    const at = (x, y) => [box.x + (x + .5) * box.width / 1022, box.y + (y + .5) * box.height / 600];
    const idle = () => page.waitForFunction(() => ready && !busy && !operation && !queue.length);
    const state = () => worker.evaluate(s => {
      const c = panel.cpu, b = offset => c.read(SYS + offset, 1), w = offset => c.read(SYS + offset);
      return { math: c.read(s.math_enabled, 1), selected: c.read(s.math_selected, 1),
        scale: c.read(s.math_scale_uv), zero: c.read(s.math_zero_y), physical: b(0x664),
        sourceScale: [w(0x50), w(0x110)], sourceZero: [w(0x60), w(0x120)], stop: b(0x3c) };
    }, symbols);
    async function tap(x, y) {
      await page.mouse.click(...at(x, y));
      await idle();
      assert.equal(await page.evaluate(() => !!notice.error), false, "Simulator reported an input error");
    }
    const selected = async (target, physical) => {
      const s = await state();
      assert.equal(s.selected, target, "Wrong Math selection");
      assert.equal(s.physical, physical, "Wrong physical channel selection");
    };
    async function drag(x, from, to) {
      await page.mouse.move(...at(x, from)); await page.mouse.down(); await idle();
      await page.mouse.move(...at(x, to)); await idle();
      await page.mouse.up(); await idle();
    }
    async function toggleMath() {
      await tap(157, 24); await tap(440, 260); await tap(875, 92);
    }
    async function hold(expected, physical, repeatMove = false, point = channel) {
      await page.mouse.move(...at(...point)); await page.mouse.down();
      // No pointer movement or release before sampling the state. The board sees
      // an ordinary stationary contact as its touch clock passes the threshold.
      await page.waitForTimeout(1150); await idle();
      await selected(expected, physical);
      if (repeatMove) {
        await page.mouse.move(...at(point[0] + 1, point[1]));
        await idle(); await selected(expected, physical);
      }
      await page.mouse.up(); await idle(); await selected(expected, physical);
    }
    // The hint and M readout share the trace's RGB565 ink. Read the label
    // and caption separately so hint pixels cannot count as a selected M.
    const brownPixels = (top, bottom) => worker.evaluate(({ top, bottom, brown }) => {
      const points = [];
      for (let y = top; y < bottom; ++y) {
        for (let x = 955; x < 1019; ++x) {
          if (panel.frame[y * W + x] === brown) points.push(y * W + x);
        }
      }
      return points;
    }, { top, bottom, brown });
    const hintPixels = () => Promise.all([brownPixels(336, 347), brownPixels(347, 365)]);
    const brownInSelector = async () => (await brownPixels(309, 336)).length;
    const scaleCaption = () => brownPixels(336, 365);
    async function waveform() {
      return worker.evaluate(col => {
        const sources = [], edges = [];
        for (let x = 39; x < 925; x += 7) {
          const physical = [[], []];
          for (let y = 70; y <= 510; y++) {
            const p = panel.frame[y * W + x], r = p >> 11, g = (p >> 5) & 63, b = p & 31;
            if (p === col) edges.push(y);
            if (!b && r > 8 && g > 15) physical[0].push(y);
            if (!r && b > 8 && g > 15) physical[1].push(y);
          }
          sources.push(physical);
        }
        return { sources, min: Math.min(...edges), max: Math.max(...edges) };
      }, brown);
    }
    async function save(name) {
      const data = await lcd.evaluate(canvas => canvas.toDataURL("image/png").split(",")[1]);
      await fs.writeFile(path.join(output, name + ".png"), Buffer.from(data, "base64"));
    }

    assert.equal((await state()).math, 0);
    assert.deepEqual(await hintPixels(), [[], []], "Hint visible with Math off");
    await selected(0, 0);
    await tap(...channel); await selected(0, 1);
    // With Math OFF, even a long press completes as the factory CH tap.
    await page.mouse.move(...at(...channel)); await page.mouse.down();
    await page.waitForTimeout(1150); await idle(); await selected(0, 1);
    await page.mouse.up(); await idle(); await selected(0, 0);
    assert.equal(await brownInSelector(), 0);

    // Separate the input and result traces, set different input gains, then
    // freeze the capture before comparing pixels and testing extremes.
    await drag(10, 300, 180);
    await tap(...minus);
    await worker.evaluate(async () => {
      const ext = (hz, vpp, phase) => ({ route: "ext", wave: 0, hz, vpp, phase, offset: 0, duty: 50 });
      await handle({ type: "settings", settings: { channels: [ext(40000, .48, 0), ext(80000, .16, 45)],
        cutoff: 100000, filterType: "rc", q: 1 } });
    });
    await toggleMath();
    assert.equal((await state()).math, 1);
    await drag(10, (await state()).zero, 410);
    await tap(987, 34);
    const hint = await hintPixels();
    for (const line of hint) {
      assert.ok(line.length > 35, "Missing a line of the Math scale hint");
      const xs = line.map(index => index % 1022);
      assert.ok(Math.min(...xs) >= 958 && Math.max(...xs) < 1016, "Hint too close to the column edge");
    }
    // The local stroke distinguishes 1 from a bar. Both columns before s are blank.
    const rows = [];
    for (let y = 338; y <= 345; ++y) {
      let row = "";
      for (let x = 983; x <= 988; ++x) row += hint[0].includes(y * 1022 + x) ? "#" : ".";
      rows.push(row);
    }
    assert.deepEqual(rows, ["..##..", ".###..", "####..", ...Array(5).fill("..##..")],
      "Expected a stepped 1 followed by two clear pixel columns");
    assert.ok(hint[0].includes(341 * 1022 + 989), "The s must start after the half-space");
    await save("math-scale-hint");
    const initial = await state();
    assert.deepEqual(initial.sourceScale, [500000, 200000]);
    assert.equal(initial.scale, 500000);
    assert.equal(initial.zero, 410);
    assert.equal(initial.stop, 1);
    await page.mouse.move(...at(...channel)); await page.mouse.down();
    await page.waitForTimeout(500); await page.mouse.up(); await idle();
    await selected(0, 1);
    assert.deepEqual(await hintPixels(), hint, "CH2 should show the same hint as CH1");
    // Leaving the selector during the undecided part of a hold cancels it.
    await page.mouse.move(...at(...channel)); await page.mouse.down();
    await page.mouse.move(...at(930, 334));
    await page.waitForTimeout(1150); await idle(); await selected(0, 1);
    await page.mouse.up(); await idle(); await selected(0, 1);
    await hold(1, 1, true, [987, 353]); // start on the second line of the hint
    // The numeric caption occupies rows 344–351. Check for both old lines outside it.
    assert.ok(await brownInSelector() >= 5, "Brown M absent from the right selector");
    const baseline = await waveform();
    const caption = await scaleCaption();
    assert.ok(caption.length >= 5, "Missing numeric scale in the selector");
    assert.ok(caption.every(index => index >= 344 * 1022 && index < 352 * 1022),
      "Hint pixels remained above or below the M readout");
    assert.ok(baseline.sources.every(ch => ch[0].length && ch[1].length), "Reference source trace missing");
    assert.ok(baseline.max > baseline.min + 25, "Reference Math trace must have measurable amplitude");
    await save("math-scale-500mV");
    await tap(...plus);
    const zoom = await state();
    assert.equal(zoom.scale, 200000);
    assert.deepEqual(zoom.sourceScale, initial.sourceScale);
    assert.equal(zoom.zero, initial.zero);
    assert.deepEqual(zoom.sourceZero, initial.sourceZero);
    const expanded = await waveform();
    assert.notDeepEqual(await scaleCaption(), caption, "Right-hand V/div did not repaint");
    assert.deepEqual(expanded.sources, baseline.sources, "Scaling M moved a physical trace on the LCD");
    for (const edge of ["min", "max"]) {
      const expected = initial.zero + (baseline[edge] - initial.zero) * initial.scale / zoom.scale;
      assert.ok(Math.abs(expanded[edge] - expected) <= 2, "Incorrect Math amplitude at " + edge);
    }
    await save("math-scale-200mV");
    await tap(...minus);
    assert.deepEqual(await scaleCaption(), caption, "Returning to 500 mV/div must restore its label");
    assert.deepEqual(await waveform(), baseline, "Returning to 500 mV/div must restore all three curves");
    await tap(...channel); await selected(0, 1);
    assert.equal(await brownInSelector(), 0, "Leaving M retained the brown selector label");
    assert.deepEqual(await hintPixels(), hint, "Tap on M should restore the hint");
    await tap(...plus);
    assert.deepEqual((await state()).sourceScale, [500000, 100000]);
    assert.equal((await state()).scale, 500000);
    await tap(...minus); await tap(...channel); await selected(0, 0);
    await hold(1, 0); await hold(0, 0, true);
    assert.deepEqual(await hintPixels(), hint, "Holding M should restore the hint");
    await tap(...channel); await selected(0, 1);
    console.log("PASS short CH cycle, entering/exiting M at 1 s before release, own colour, scaled LCD amplitude");

    await hold(1, 1);
    async function expectStep(key, uv) {
      await tap(...key);
      const s = await state();
      assert.equal(s.scale, uv, "Scale at " + key + " should be " + uv + " uV/div");
      assert.equal(s.zero, initial.zero);
      assert.deepEqual(s.sourceScale, initial.sourceScale);
      assert.deepEqual(s.sourceZero, initial.sourceZero);
    }
    for (let i = steps.indexOf(initial.scale) - 1; i >= 0; i--) await expectStep(plus, steps[i]);
    await expectStep(plus, steps[0]);
    for (const uv of steps.slice(1)) await expectStep(minus, uv);
    await expectStep(minus, steps.at(-1));
    for (const uv of steps.slice(0, -1).reverse()) await expectStep(plus, uv);
    await toggleMath(); await selected(0, 1);
    assert.equal(await brownInSelector(), 0);
    assert.deepEqual(await hintPixels(), [[], []], "Turning Math off should clear the hint");
    await save("math-scale-off");
    await toggleMath(); await selected(0, 1);
    assert.equal((await state()).scale, steps[0]);
    await tap(...minus);
    assert.deepEqual((await state()).sourceScale, [500000, 500000]);
    assert.equal((await state()).scale, steps[0]);
    await tap(900, 24); // Zoom
    assert.deepEqual(await hintPixels(), hint, "Zoom should show the hint");
    await toggleMath();
    assert.deepEqual(await hintPixels(), [[], []], "Stale hint in Zoom with Math off");
    // Hold the former lower line after disabling Math. Only the stock input
    // change on release should occur, even after M has been selected before.
    await page.mouse.move(...at(987, 353)); await page.mouse.down();
    await page.waitForTimeout(1150); await idle(); await selected(0, 1);
    await page.mouse.up(); await idle(); await selected(0, 0);
    assert.deepEqual(await hintPixels(), [[], []], "Hold restored a disabled hint");
    await toggleMath();
    assert.deepEqual(await hintPixels(), hint, "Hint missing after re-enabling Math in Zoom");
    await tap(900, 24);
    assert.deepEqual(await hintPixels(), hint, "Hint missing after leaving Zoom");
    console.log("PASS brown hint on CH1/CH2, hold on text, M scale, disabled hold in Math OFF and Zoom");
    console.log("PASS 19 scale steps both ways, both limits, OFF clears target, ON retains M scale", crc);
  } finally { await browser.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
