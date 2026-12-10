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

async function menuState(page) {
  return page.locator("#lcd").evaluate(async canvas => {
    const ctx = canvas.getContext("2d");
    // The enabled native toggle fills its right half with the accent blue.
    function blueAt(x, y) {
      const [r, g, b] = ctx.getImageData(x, y, 1, 1).data;
      return r < 40 && g > 80 && b > 180;
    }
    const panel = ctx.getImageData(106, 49, 450, 551).data;
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", panel));
    return { mathOn: blueAt(458, 250), xyOn: blueAt(528, 310), panel: Array.from(digest).join(",") };
  });
}

async function checkMath(page) {
  const diag = page.locator("#diag");
  const off = await menuState(page);
  assert.equal(off.mathOn, false, "Math must start OFF");
  assert.equal(off.xyOn, false, "X-Y must start OFF");
  await touch(page, 440, 260);
  const on = await menuState(page);
  assert.equal(on.mathOn, true, "Math switch did not become blue");
  assert.equal(on.xyOn, false, "Math touch changed X-Y");
  await touch(page, 505, 260);
  assert.deepEqual(await menuState(page), on, "Arrow changed the Math row in the menu preview");
  assert.match(await diag.textContent(), /1, 2, 3, 4, 5, 10 ·/, "Arrow changed the layer stack");

  await touch(page, 875, 92);
  assert.match(await diag.textContent(), /1, 2, 3, 4, 5 ·/, "Tapping outside did not close Function");
  await touch(page, 157, 24);
  assert.deepEqual(await menuState(page), on, "Reopening Function lost the Math state");
  await touch(page, 440, 260);
  assert.deepEqual(await menuState(page), off, "Math OFF did not restore the original menu");

  await touch(page, 505, 320);
  const xy = await menuState(page);
  assert.equal(xy.xyOn, true, "Relocated X-Y switch did not become blue");
  assert.equal(xy.mathOn, false, "X-Y touch changed Math");
  await touch(page, 505, 320);
  assert.deepEqual(await menuState(page), off, "X-Y OFF did not restore the menu");
  await touch(page, 505, 560);
  assert.match(await diag.textContent(), /Display layers 38, 39, 40 ·/, "Spectrum analyzer did not open");
  console.log("PASS Math OFF/ON/OFF, arrow, close/reopen, X-Y ON/OFF, Spectrum");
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
    if (mathCheck) await checkMath(page);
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
