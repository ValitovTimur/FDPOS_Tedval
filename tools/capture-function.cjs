// Run from the project root using local/tools/simulator/node/node.exe.
"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { crc32 } = require("node:zlib");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local", "tools", "simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const player = path.join(project, "local", "simulator", "DPOS350P-JS-0.7.23-R21.html");

async function touch(page, x, y) {
  const box = await page.locator("#lcd").boundingBox();
  assert.ok(box, "LCD is not visible");
  await page.mouse.click(box.x + (x + 0.5) * box.width / 1022,
                         box.y + (y + 0.5) * box.height / 600, { delay: 100 });
  // The R21 player queues pointer-down and pointer-up as separate firmware events.
  await page.waitForFunction(() => ready && !busy && !operation && !queue.length && held === null);
}

async function saveFrame(page, output) {
  const url = await page.locator("#lcd").evaluate(canvas => canvas.toDataURL("image/png"));
  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.writeFile(output, Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
  console.log(output, await page.locator("#diag").textContent());
}

// Read the actual LCD. The sample points sit inside the controls, away from
// their captions. The second digest covers the entire area the flyout can paint.
async function menuState(page) {
  return page.locator("#lcd").evaluate(async canvas => {
    const ctx = canvas.getContext("2d");
    function blueAt(x, y) {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return r < 40 && g > 80 && b > 180;
    }
    async function digest(x, y, w, h) {
      const bytes = ctx.getImageData(x, y, w, h).data;
      return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).join(",");
    }
    return {
      mathOn: blueAt(458, 250),
      xyOn: blueAt(528, 310),
      active: [blueAt(670, 257), blueAt(670, 286), blueAt(810, 286)],
      main: await digest(106, 49, 450, 551),
      flyoutArea: await digest(556, 228, 398, 152)
    };
  });
}

async function expectSelection(page, activeIndex, mathOn) {
  const state = await menuState(page);
  assert.deepEqual(state.active, [0, 1, 2].map(i => i === activeIndex),
    "Exactly the selected operation must be blue");
  assert.equal(state.mathOn, mathOn, "Selecting an operation changed the Math switch");
  assert.equal(state.xyOn, false, "Selecting an operation changed X-Y");
  return state;
}

async function checkMath(page, output) {
  const diag = page.locator("#diag");
  const off = await menuState(page);
  assert.equal(off.mathOn, false, "Math must start OFF");
  assert.equal(off.xyOn, false, "X-Y must start OFF");

  // Program a complete selection cycle with the trace disabled.
  await touch(page, 505, 260);
  const initial = await expectSelection(page, 1, false);
  await touch(page, 610, 245);
  assert.deepEqual(await menuState(page), initial, "Touching the empty panel margin changed the selection");
  await touch(page, 789, 294);
  assert.deepEqual(await menuState(page), initial, "Touching the tile separator changed the selection");
  assert.notEqual(initial.flyoutArea, off.flyoutArea, "The options panel never appeared");
  const stem = output.slice(0, -4);
  await saveFrame(page, stem + "-options.png");
  await touch(page, 775, 265);
  const sum = await expectSelection(page, 0, false);
  await touch(page, 775, 265);
  assert.deepEqual(await menuState(page), sum, "A second tap deselected the active tile");
  // Probe the painted edges as well as the centers. y=280 and x=930 are
  // outside the lower buttons; (788,281) and (790,309) belong to them.
  await touch(page, 775, 280);
  assert.deepEqual(await menuState(page), sum, "The horizontal separator accepted a tile tap");
  await touch(page, 930, 309);
  assert.deepEqual(await menuState(page), sum, "A tap beyond the visible right edge selected the tile");
  await touch(page, 788, 281);
  await expectSelection(page, 1, false);
  await touch(page, 790, 309);
  await expectSelection(page, 2, false);
  await touch(page, 648, 252);
  await expectSelection(page, 0, false);
  await touch(page, 720, 294);
  assert.deepEqual(await expectSelection(page, 1, false), initial, "First difference did not repaint");
  await touch(page, 860, 294);
  await expectSelection(page, 2, false);

  // Closing the child must restore the exact trace and grid behind it.
  await touch(page, 505, 260);
  assert.deepEqual(await menuState(page), off, "Closing the flyout left stale pixels");
  await touch(page, 505, 260);
  await expectSelection(page, 2, false);
  await touch(page, 440, 260);
  await expectSelection(page, 2, true);
  await touch(page, 775, 265);
  await expectSelection(page, 0, true);
  await touch(page, 860, 294);
  await expectSelection(page, 2, true);
  await saveFrame(page, stem + "-options-ch2-minus-ch1.png");

  // At Math ON the restored background includes the Math trace.
  await touch(page, 505, 260);
  const onWithoutFlyout = await menuState(page);
  await touch(page, 505, 260);
  await expectSelection(page, 2, true);

  // Close the parent while the child is visible and verify both lifetimes.
  await touch(page, 875, 92);
  assert.match(await diag.textContent(), /1, 2, 3, 4, 5 ·/, "Tapping outside did not close Function");
  await touch(page, 157, 24);
  const on = await menuState(page);
  assert.equal(on.mathOn, true, "Reopening Function lost the Math ON state");
  assert.equal(on.flyoutArea, onWithoutFlyout.flyoutArea, "Reopening Function also reopened the flyout");
  await touch(page, 505, 260);
  await expectSelection(page, 2, true);
  await touch(page, 440, 260);
  await expectSelection(page, 2, false);

  // A native neighbor still receives its tap while the child is visible.
  await touch(page, 505, 320);
  const xy = await menuState(page);
  assert.equal(xy.xyOn, true, "Relocated X-Y switch did not become blue");
  assert.equal(xy.mathOn, false, "X-Y touch changed Math");
  await touch(page, 505, 320);
  assert.deepEqual(await menuState(page), off, "X-Y OFF did not restore the original menu and plot");
  await touch(page, 505, 560);
  assert.match(await diag.textContent(), /Display layers 38, 39, 40 ·/, "Spectrum analyzer did not open");
  console.log("PASS All three operations at Math OFF, single selection, OFF/ON independence, " +
              "arrow/outside close, reopen memory, plot restoration, X-Y and Spectrum");
}

async function checkRestore(page, output) {
  const worker = page.workers()[0];
  const top = 552, width = 1022;
  const strip = () => worker.evaluate(y => Array.from(panel.frame.subarray(W * y)), top);
  async function layers(expected) {
    assert.deepEqual(await worker.evaluate(() => panel.menu()), expected);
  }
  const main = [1, 2, 3, 4, 5];
  await layers(main);
  // Freeze the acquisition through the instrument's Run/Stop control. Its
  // bottom control strip starts immediately below the graticule border.
  await touch(page, 987, 34);
  assert.equal(await worker.evaluate(() => panel.cpu.read(SYS + 0x3c, 1)), 1);
  let reference = await strip();
  async function openFunction() {
    await touch(page, 157, 24);
    await layers([...main, 10]);
    assert.ok((await strip()).some((pixel, i) => pixel !== reference[i]), "Function must overlap the bottom strip");
  }
  async function closed(label) {
    await layers(main);
    const current = await strip();
    let errors = 0, left = width, right = -1, firstY = 600, lastY = -1;
    const samples = [];
    for (let i = 0; i < reference.length; i++) {
      if (current[i] === reference[i]) continue;
      const x = i % width, y = top + Math.floor(i / width);
      if (samples.length < 4) samples.push(`(${x},${y}) 0x${reference[i].toString(16)}→0x${current[i].toString(16)}`);
      errors++;
      left = Math.min(left, x); right = Math.max(right, x);
      firstY = Math.min(firstY, y); lastY = Math.max(lastY, y);
    }
    if (errors) {
      await saveFrame(page, output);
      assert.fail(`${label}: ${errors} changed LCD pixels within x=${left}..${right}, y=${firstY}..${lastY}: ${samples.join(", ")}`);
    }
    console.log(`PASS ${label}: all ${reference.length} RGB565 pixels restored`);
  }
  await openFunction();
  await touch(page, 875, 92);
  await closed("Close Function with Math OFF");
  await openFunction();
  await touch(page, 505, 260); // Open the additional Math panel.
  await touch(page, 860, 294); // Select CH2-CH1.
  await touch(page, 440, 260); // Turn Math on.
  await touch(page, 875, 92); // Dismiss both windows with the flyout open.
  await closed("Close Function and Math flyout with Math ON");
  await openFunction();
  await touch(page, 875, 92);
  await closed("Reopen and close Function with Math ON");
  // Check restoration against the live readouts after changing CH1 gain.
  await touch(page, 987, 407);
  const updated = await strip();
  assert.ok(updated.some((pixel, i) => pixel !== reference[i]), "Expected a new CH1 V/div readout");
  reference = updated;
  await openFunction();
  await touch(page, 875, 92);
  await closed("Close Function with a new CH1 scale");
  await saveFrame(page, output);
}

async function loadFirmware(page, input) {
  const image = await fs.readFile(input);
  const crc = crc32(image).toString(16).toUpperCase().padStart(8, "0");
  console.log("ISO SHA-256", crypto.createHash("sha256").update(image).digest("hex"));
  await page.locator("#iso").setInputFiles(path.resolve(input));
  const expected = "ISO · " + path.basename(input) + " · CRC32 " + crc;
  await page.waitForFunction(label => document.querySelector("#activeIso").textContent === label, expected);
  assert.match(await page.locator("#diag").textContent(), /No PC BIN attached/);
  console.log(expected);
}

// Compare the native controls and cursor graphics with the stock ISO on the same board.
async function checkCaptureControls(page, input, output) {
  async function enter(toggleMath, rowY) {
    await touch(page, 157, 24);
    if (toggleMath) await touch(page, 440, 260);
    await touch(page, 505, rowY);
    assert.deepEqual(await page.workers()[0].evaluate(() => panel.menu()), [1, 3, 4, 28, 5]);
  }

  async function readControls() {
    return page.locator("#lcd").evaluate(async canvas => {
      const ctx = canvas.getContext("2d");
      async function hash(x, y, w, h) {
        const pixels = ctx.getImageData(x, y, w, h).data;
        const result = await crypto.subtle.digest("SHA-256", pixels);
        return new Uint8Array(result).toBase64();
      }
      return {
        rail: await hash(953, 0, 69, 600),
        label: await hash(445, 288, 60, 24),
        handle: await hash(308, 49, 17, 14)
      };
    });
  }

  async function sourceState() {
    return page.workers()[0].evaluate(() => {
      const c = panel.cpu;
      const base = 0x40544e68 + 0x3da530;
      return [c.read(base, 1), c.read(base + 4), c.read(base + 8)];
    });
  }

  await loadFirmware(page, path.join(project, "build/stock/DPOS350P.iso"));
  await enter(false, 380);
  const ch1 = await readControls();
  await touch(page, 987, 525);
  const ch2 = await readControls();
  assert.notEqual(ch2.label, ch1.label);
  assert.notEqual(ch2.handle, ch1.handle);
  await loadFirmware(page, input);
  await enter(false, 440);
  assert.deepEqual(await readControls(), ch1, "Math OFF: factory CH1 controls and frame");
  await touch(page, 987, 525);
  assert.deepEqual(await readControls(), ch2, "Math OFF: factory CH2 controls and frame");
  await touch(page, 987, 225);

  await enter(true, 440);
  await touch(page, 987, 350);
  let current = await readControls();
  assert.equal(current.label, ch1.label);
  assert.equal(current.handle, ch1.handle);
  await touch(page, 987, 450);
  current = await readControls();
  assert.equal(current.label, ch2.label);
  assert.equal(current.handle, ch2.handle);
  const physical = await sourceState();
  assert.equal(physical[0], 1);
  await touch(page, 987, 550);
  const math = await readControls();
  assert.deepEqual(await sourceState(), physical, "Selecting M changed a native channel index or interval");
  assert.notEqual(math.label, ch1.label);
  assert.notEqual(math.label, ch2.label);
  assert.notEqual(math.handle, ch1.handle);
  assert.notEqual(math.handle, ch2.handle);
  await saveFrame(page, output);
  await touch(page, 987, 350);
  assert.equal((await readControls()).label, ch1.label);
  await touch(page, 987, 550);
  await touch(page, 987, 225);
  // Turn Math off before re-entry. Even after leaving Capture with M selected,
  // both original controls, their hit boxes, label and handle must be restored.
  await enter(true, 440);
  assert.deepEqual(await readControls(), ch1, "Re-entering with Math OFF retained M");
  console.log("PASS factory CH1/CH2 pixels, three source buttons, cursor handles and re-entry.");
}

async function checkSystem(page, input, output) {
  const { stockVersion, modName } = require("../firmware.json");
  const home = [1, 2, 3, 4, 5], system = [...home, 6];
  const layers = () => page.workers()[0].evaluate(() => panel.menu());
  const rect = { x: 1, y: 49, w: 385, h: 500 };
  const footer = (rect.h - 20) * rect.w * 4;
  async function pixels() {
    const encoded = await page.locator("#lcd").evaluate((canvas, { x,y,w,h }) =>
      new Uint8Array(canvas.getContext("2d").getImageData(x,y,w,h).data.buffer).toBase64(), rect);
    return Buffer.from(encoded, "base64");
  }
  async function openSystem() {
    await touch(page, 54, 24);
    assert.ok(!await page.evaluate(() => notice.error), await page.locator("#status").textContent());
    assert.deepEqual(await layers(), system);
  }
  async function closeSystem() {
    await touch(page, 875, 92);
    assert.deepEqual(await layers(), home);
  }

  await loadFirmware(page, path.join(project, "build/stock/DPOS350P.iso"));
  await openSystem();
  const original = await pixels();
  await loadFirmware(page, input);
  const worker = page.workers()[0];

  // Observe the text submitted to the original font renderer without replacing
  // its code or drawing into the framebuffer from the test.
  await worker.evaluate(() => {
    const c = panel.cpu;
    panel.footerRuns = [];
    c.hooks.get = function (address) {
      if (address === 0x4002ce7c && c.r[1] >= 529 && c.r[1] < 549) {
        let s = "";
        for (let i = 0, byte; i < 128 && (byte = c.read(c.r[2] + i, 1)); i++) s += String.fromCharCode(byte);
        panel.footerRuns.push({x: c.r[0], y: c.r[1], text: s});
      }
      return Map.prototype.get.call(this, address);
    };
  });

  async function checkFooter(percent, voltage) {
    const entries = await worker.evaluate(() => panel.footerRuns);
    const version = entries.find(e => e.text.includes(modName) && e.text.includes(String(stockVersion)));
    assert.ok(version, "Both firmware versions must reach the native painter");
    const readings = entries.filter(e => e.x < version.x);
    const expected = percent === null ? "--%-.--V" : percent + "%" + voltage + "V";
    assert.ok(readings.length, "Missing charge and voltage text");
    for (const run of readings) {
      assert.equal(run.text.replace(/\s+/g, ""), expected, "Incorrect battery readout");
      assert.equal(run.y, version.y, "Readings and versions must share a baseline");
    }
    const firstText = Math.min(...readings.map(e => e.x)) - rect.x;
    const frame = await pixels();
    assert.ok(frame.subarray(0, footer).equals(original.subarray(0, footer)), "Changed pixels above the footer");
    const white = 0xffffffff, black = 0xff000000, blue = 0xffff8a00; // stock #0088ff through RGB565
    let iconLeft = rect.w, iconRight = -1, whiteDigits = 0, rightEdge = -1, textRight = -1;
    let top = rect.h, bottom = -1, fill = 0, outline = 0;
    for (let p = footer / 4; p < rect.w * rect.h; p++) {
      const col = frame.readUInt32LE(p * 4);
      if (col === original.readUInt32LE(p * 4)) continue;
      const x = p % rect.w, y = Math.floor(p / rect.w);
      assert.ok(y < rect.h - 1, "Footer touches the panel border");
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x + rect.x >= version.x) {
        assert.equal(col, black, "Version ink must be black");
        rightEdge = Math.max(rightEdge, x);
      } else if (x < firstText) {
        assert.ok(col === white || col === blue || col === black, "Unexpected battery icon ink: " + col.toString(16));
        iconLeft = Math.min(iconLeft, x);
        iconRight = Math.max(iconRight, x);
        if (col === blue) fill++;
        if (col === white) outline++;
      } else {
        assert.equal(col, white, "Battery readout must be white");
        whiteDigits++;
        textRight = Math.max(textRight, x);
      }
    }
    assert.ok(outline > 12, "Missing white battery outline");
    assert.ok(iconLeft >= 0 && iconLeft <= 16 && iconRight > iconLeft && iconRight + 1 < firstText, "Missing left-aligned icon or text gap");
    assert.ok(whiteDigits > 25 && version.x - rect.x - textRight > 2, "Battery readings are missing or overlap versions");
    assert.ok(rightEdge >= rect.w - 17 && rightEdge < rect.w, "Versions must be right-aligned");
    assert.ok(bottom - top < 15 && top >= rect.h - 20, "Battery and versions must fit in the original row");
    return {frame, fill, rightEdge, iconLeft, versionX: version.x};
  }

  async function saveDetail(first, second, file) {
    // Crop both native LCD frames and enlarge their pixels three times.
    const crops = [first, second].map(f => f.subarray(footer).toString("base64"));
    const data = await page.evaluate(({crops, width}) => {
      const row = document.createElement("canvas");
      row.width = width;
      row.height = 20;
      const out = document.createElement("canvas");
      out.width = width * 3;
      out.height = (row.height * 2 + 2) * 3;
      const g = out.getContext("2d");
      g.imageSmoothingEnabled = false;
      g.fillStyle = "#000";
      g.fillRect(0, 0, out.width, out.height);
      for (const [i, crop] of crops.entries()) {
        const bytes = Uint8Array.fromBase64(crop);
        row.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer), width, row.height), 0, 0);
        g.drawImage(row, 0, i * (row.height + 2) * 3, out.width, row.height * 3);
      }
      return out.toDataURL("image/png").split(",")[1];
    }, {crops, width: rect.w});
    await fs.writeFile(file, Buffer.from(data, "base64"));
  }
  // The R21 event loop pauses when a popup is open. Supply one ADC update,
  // then run one normal composition cycle without touching the dirty flags.
  async function batterySample(code, percent, voltage) {
    await page.evaluate(() => { window.beforeBatteryPaint = lastFrame; });
    await worker.evaluate(adc => {
      panel.footerRuns = [];
      panel.setBatteryAdc(adc);
      panel.paint();
      publish(performance.now(), false);
    }, code);
    await page.waitForFunction(() => lastFrame !== window.beforeBatteryPaint);
    assert.deepEqual(await layers(), system);
    return checkFooter(percent, voltage);
  }

  await openSystem();
  const initial = await checkFooter(91, "4.09");
  await saveFrame(page, output);
  const low = await batterySample(28, 18, "3.66");
  const stem = path.basename(output) === "system-versions.png" ? "system-battery" : path.parse(output).name;
  await saveFrame(page, path.join(path.dirname(output), stem + "-low.png"));
  await saveDetail(initial.frame, low.frame, path.join(path.dirname(output), stem + "-detail.png"));
  await closeSystem();
  await openSystem();
  assert.deepEqual(await pixels(), low.frame, "Live update left stale voltage or icon pixels");
  const empty = await batterySample(20, 0, "3.39");
  const noAdc = await batterySample(0, null, null);
  const full = await batterySample(45, 100, "4.22");
  const invalidMv = await batterySample(63, null, null);
  assert.equal(noAdc.fill, 0, "ADC not ready must leave the icon empty");
  assert.deepEqual(invalidMv.frame, noAdc.frame, "Invalid cell voltage must show the unavailable readout");
  assert.ok(empty.fill === 0 && empty.fill < low.fill && low.fill < initial.fill && initial.fill < full.fill,
    "The stock-blue fill must track the displayed charge");
  for (const f of [low, empty, full]) {
    assert.equal(f.versionX, initial.versionX);
    assert.equal(f.rightEdge, initial.rightEdge);
    assert.equal(f.iconLeft, initial.iconLeft);
  }
  const restored = await batterySample(41, 91, "4.09");
  assert.deepEqual(restored.frame, initial.frame, "Returning to the initial input did not restore the footer");
  for (const x of [10, 70, 200, 375]) {
    await touch(page, x, 540);
    assert.deepEqual(await layers(), system, "Footer tap opened a submenu");
  }
  await touch(page, 335, 508);
  assert.deepEqual(await layers(), [...system, 31], "Disk formatting row should still open its dialog");
  await closeSystem();
  await touch(page, 987, 34);
  const closed = await pixels();
  await openSystem();
  assert.deepEqual(await pixels(), initial.frame);
  await closeSystem();
  assert.deepEqual(await pixels(), closed, "System left pixels on the closed screen");
  await openSystem();
  const oldFrame = await page.locator("#lcd").evaluate(c => c.toDataURL());
  await page.locator("#language").selectOption("ru");
  await page.waitForFunction(old => document.querySelector("#lcd").toDataURL() !== old, oldFrame);
  const russian = await pixels();
  assert.ok(!russian.subarray(0, footer).equals(initial.frame.subarray(0, footer)), "Language did not change");
  assert.deepEqual(russian.subarray(footer), initial.frame.subarray(footer), "Language altered the footer");
  await worker.evaluate(() => { delete panel.cpu.hooks.get; });
  console.log("PASS System battery and versions: 91% at 4.09 V, 18% at 3.66 V;",
    "icon x="+(rect.x+initial.iconLeft)+", version ends at x="+(rect.x+initial.rightEdge)+",",
    "blue pixels at 0/18/91/100%:", [empty.fill, low.fill, initial.fill, full.fill].join("/"));
  console.log("PASS Unavailable readings, open-menu updates, en/ru, touch zones and exact grid restoration");
}

async function run() {
  const [input, output, ...sequence] = process.argv.slice(2);
  if (!input || !output || path.extname(output).toLowerCase() !== ".png") {
    throw Error("Usage: node tools/capture-function.cjs <firmware.iso> <function.png> [--check-math | --check-restore | --check-system | --check-capture-controls | x,y ...]");
  }
  const mathCheck = sequence[0] === "--check-math";
  const restoreCheck = sequence[0] === "--check-restore";
  const systemCheck = sequence[0] === "--check-system";
  const captureCheck = sequence[0] === "--check-capture-controls";
  const automated = mathCheck || restoreCheck || systemCheck || captureCheck;
  if (automated && sequence.length !== 1) throw Error("Checks run their own touch sequences");
  const points = (automated ? [] : sequence).map(pair => {
    if (!/^\d{1,4},\d{1,3}$/.test(pair)) throw Error("Invalid LCD coordinate: " + pair);
    const [x, y] = pair.split(",").map(Number);
    assert.ok(x < 1022 && y < 600, "Touch coordinate is outside the LCD");
    return [x, y];
  });
  const browser = await chromium.launch({
    executablePath: path.join(runtime, "edge", "msedge.exe"),
    headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1450, height: 950 }, locale: "en-US" });
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    const html = (systemCheck || captureCheck) ? path.join(project, "local/simulator/FDPOS_Tedval.html") : player;
    await page.goto(pathToFileURL(html).href);
    await page.waitForFunction(() => !document.querySelector("#loadIso").disabled);
    if (captureCheck) {
      await checkCaptureControls(page, input, output);
      return;
    }
    if (systemCheck) {
      await checkSystem(page, input, output);
      return;
    }
    await loadFirmware(page, input);
    console.log("Browser", browser.version());
    if (restoreCheck) {
      await checkRestore(page, output);
      return;
    }
    await touch(page, 157, 24);
    assert.match(await page.locator("#diag").textContent(), /1, 2, 3, 4, 5, 10\b/,
                 "Touching Function did not open the firmware menu");
    await saveFrame(page, output);
    if (mathCheck) await checkMath(page, output);
    for (const [i, [x, y]] of points.entries()) {
      await touch(page, x, y);
      const filename = output.slice(0, -4) + "-" + (i + 1) + "-" + x + "-" + y + ".png";
      await saveFrame(page, filename);
    }
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
