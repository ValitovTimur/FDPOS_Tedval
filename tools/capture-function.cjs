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
      flyoutArea: await digest(556, 228, 398, 106)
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

async function checkSystem(page, input, output) {
  const { stockVersion, modName } = require("../firmware.json");
  const home = [1, 2, 3, 4, 5], system = [...home, 6];
  const layers = () => page.workers()[0].evaluate(() => panel.menu());
  // Native System rectangle on 20250619. Capture the LCD pixels actually displayed.
  const rect = { x: 1, y: 49, w: 385, h: 500 };
  async function pixels(r = rect) {
    const encoded = await page.locator("#lcd").evaluate((canvas, { x,y,w,h }) =>
      new Uint8Array(canvas.getContext("2d").getImageData(x,y,w,h).data.buffer).toBase64(), r);
    return Buffer.from(encoded, "base64");
  }
  async function openSystem() {
    await touch(page, 54, 24);
    assert.deepEqual(await layers(), system);
  }

  await loadFirmware(page, path.join(project, "build/stock/DPOS350P.iso"));
  await openSystem();
  const original = await pixels();

  await loadFirmware(page, input);
  const worker = page.workers()[0];
  // Observe strings reaching the guest text painter while all native instructions still run.
  await worker.evaluate(() => {
    const c = panel.cpu;
    panel.versionText = [];
    c.hooks.get = function (address) {
      if (address === 0x4002ce7c && c.r[1] >= 529 && c.r[1] < 549) {
        let s = "";
        for (let i = 0, byte; i < 128 && (byte = c.read(c.r[2] + i, 1)); i++) s += String.fromCharCode(byte);
        panel.versionText.push(s);
      }
      return Map.prototype.get.call(this, address);
    };
  });
  await openSystem();
  const entries = await worker.evaluate(() => { delete panel.cpu.hooks.get; return panel.versionText; });
  const caption = entries.join(" ");
  assert.ok(caption.includes(String(stockVersion)) && caption.includes(modName), "Drawer received: " + caption);
  const result = await pixels();
  let left = rect.w, right = -1, top = rect.h, bottom = -1, changed = 0;
  for (let p = 0; p < rect.w * rect.h; p++) {
    if (original.readUInt32LE(p*4) === result.readUInt32LE(p*4)) continue;
    const x = p % rect.w, y = Math.floor(p / rect.w);
    assert.ok(y >= rect.h - 20 && y < rect.h - 1, "Changed a pixel outside the footer at " + [x,y]);
    assert.equal(result.readUInt32LE(p*4), 0xff000000, "Footer ink must be black");
    left = Math.min(left,x); right = Math.max(right,x); top = Math.min(top,y); bottom = Math.max(bottom,y);
    changed++;
  }
  assert.ok(changed > 60 && bottom-top < 15 && Math.abs(left+right+1-rect.w) <= 4, "Expected small centred footer");
  await saveFrame(page, output);
  for (const [x,y] of [[left,top],[(left+right)>>1,(top+bottom)>>1],[right,bottom]]) {
    await touch(page, rect.x+x, rect.y+y);
    assert.deepEqual(await layers(), system, "Tapping the caption opened a submenu");
  }
  await touch(page, 335,508);
  assert.deepEqual(await layers(), [...system, 31], "Disk formatting row should still open its dialog");
  await touch(page, 875,92); assert.deepEqual(await layers(), home);
  // Under STOP the area behind the menu must be restored exactly on dismissal.
  await touch(page, 987,34); const closed = await pixels();
  await openSystem(); assert.deepEqual(await pixels(), result);
  await touch(page, 875,92); assert.deepEqual(await layers(), home);
  assert.deepEqual(await pixels(), closed, "System left pixels on the closed screen");
  await openSystem();
  const oldFrame = await page.locator("#lcd").evaluate(c => c.toDataURL());
  await page.locator("#language").selectOption("ru");
  await page.waitForFunction(old => document.querySelector("#lcd").toDataURL() !== old, oldFrame);
  const russian = await pixels(), footer = (rect.h-20)*rect.w*4;
  assert.ok(!russian.subarray(0,footer).equals(result.subarray(0,footer)), "Menu labels did not change");
  assert.deepEqual(russian.subarray(footer),result.subarray(footer), "Language change altered the footer");
  console.log("PASS System versions:", caption, "·", changed, "black pixels within",
    [rect.x+left,rect.y+top], [rect.x+right,rect.y+bottom], "· en/ru, taps, close/reopen");
}

async function run() {
  const [input, output, ...sequence] = process.argv.slice(2);
  if (!input || !output || path.extname(output).toLowerCase() !== ".png") {
    throw Error("Usage: node tools/capture-function.cjs <firmware.iso> <function.png> [--check-math | --check-restore | --check-system | x,y ...]");
  }
  const mathCheck = sequence[0] === "--check-math";
  const restoreCheck = sequence[0] === "--check-restore";
  const systemCheck = sequence[0] === "--check-system";
  const automated = mathCheck || restoreCheck || systemCheck;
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
    const html = systemCheck ? path.join(project, "local/simulator/FDPOS_Tedval.html") : player;
    await page.goto(pathToFileURL(html).href);
    await page.waitForFunction(() => !document.querySelector("#loadIso").disabled);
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
