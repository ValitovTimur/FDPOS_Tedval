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

async function run() {
  const [input, output, ...sequence] = process.argv.slice(2);
  if (!input || !output || path.extname(output).toLowerCase() !== ".png") {
    throw Error("Usage: node tools/capture-function.cjs <firmware.iso> <function.png> [--check-math | x,y ...]");
  }
  const mathCheck = sequence[0] === "--check-math";
  if (mathCheck && sequence.length !== 1) throw Error("--check-math runs its own touch sequence");
  const points = (mathCheck ? [] : sequence).map(pair => {
    if (!/^\d{1,4},\d{1,3}$/.test(pair)) throw Error("Invalid LCD coordinate: " + pair);
    const [x, y] = pair.split(",").map(Number);
    assert.ok(x < 1022 && y < 600, "Touch coordinate is outside the LCD");
    return [x, y];
  });
  const image = await fs.readFile(input);
  const crc = crc32(image).toString(16).toUpperCase().padStart(8, "0");
  console.log("ISO SHA-256", crypto.createHash("sha256").update(image).digest("hex"));
  const browser = await chromium.launch({
    executablePath: path.join(runtime, "edge", "msedge.exe"),
    headless: true,
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1450, height: 950 }, locale: "en-US" });
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(player).href);
    await page.waitForFunction(() => !document.querySelector("#loadIso").disabled);
    await page.locator("#iso").setInputFiles(path.resolve(input));
    const expected = "ISO · " + path.basename(input) + " · CRC32 " + crc;
    await page.waitForFunction(label => document.querySelector("#activeIso").textContent === label, expected);
    assert.match(await page.locator("#diag").textContent(), /No PC BIN attached/);
    console.log(expected, "Browser", browser.version());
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
