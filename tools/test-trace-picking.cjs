// Real LCD touches. Read the finished framebuffer and guest offsets to identify
// the visible owner of each press and every channel moved by that gesture.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const project = path.resolve(__dirname, "..");
const runtime = path.join(project, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));
const player = path.resolve(process.argv[2] || path.join(project, "local/simulator/FDPOS_Tedval.html"));
const map = path.resolve(process.argv[3] || path.join(project, "build/math/math.map"));
const names = ["CH1", "CH2", "M"];

async function run() {
  const match = (await fs.readFile(map, "utf8")).match(/^\s*(0x[\da-f]+)\s+math_zero_y\s*$/mi);
  assert.ok(match, "Build the Math image and its linker map first");
  const symbol = Number(match[1]);
  const browser = await chromium.launch({ executablePath: path.join(runtime, "edge/msedge.exe"),
    headless: true, args: ["--disable-background-networking", "--disable-sync", "--no-first-run"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1450, height: 950 } });
    page.setDefaultTimeout(90000);
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(player).href);
    async function idle() {
      await page.waitForFunction(() => notice.error || (ready && !busy && !operation && !queue.length && lastFrame));
      const error = await page.evaluate(() => notice.error && byId("status").textContent);
      assert.ok(!error, String(error));
    }
    await idle();
    console.log("ISO CRC32", await page.evaluate(() => lastFrame.isoCRC));
    let worker = page.workers()[0];
    const box = await page.locator("#lcd").boundingBox();
    const at = (x, y) => [box.x + (x + .5)*box.width/1022, box.y + (y + .5)*box.height/600];
    async function tap(x, y) { await page.mouse.click(...at(x, y)); await idle(); }
    async function state() {
      return worker.evaluate(symbol => {
        const c = panel.cpu, w = off => c.read(SYS + off) | 0;
        return { offsets: [w(0x60), w(0x120), c.read(symbol) | 0], zoom: c.read(SYS+0x2aa,1),
          top: c.read(SYS+6,2), height: c.read(SYS+10,2),
          cursorX: [w(0x808),w(0x80c)], timeDiv: [0x590,0x5a0].map(o => String(c.m.getBigInt64(SYS-RAM+o,true))),
          time: [0x570,0x578].map(o => String(c.m.getBigInt64(SYS-RAM+o,true))) };
      }, symbol);
    }
    // The marker is opaque, including its black glyph. For the arrow tests
    // use an independently observed coloured pixel near the physical tip.
    function center(s, ch, pane) {
      const z = s.offsets[ch], h = s.height, t = s.top, cut = t + Math.floor(h/3);
      if (!s.zoom) return ch === 2 ? z : t + h - z - 1;
      const d = ch === 2 ? z + 1 - t : h - z;
      return pane ? cut + 1 + Math.trunc(2*d/3) : t + Math.trunc(d/3);
    }
    async function hit(ch, pane, shape, firstX) {
      const s = await state(), y0 = center(s, ch, pane);
      const point = await worker.evaluate(({ch, y0, shape, firstX}) => {
        function owner(x, y) {
          const pixel = panel.frame[y*W+x], r = pixel >> 11, g = (pixel>>5)&63, b = pixel&31;
          if (r >= 12 && g >= 2*r - 4 && r-b >= 8) return 0;
          if (b >= 12 && g >= 2*b - 4 && b-r >= 8) return 1;
          if (r >= 16 && r-b >= 8 && g > 2*b+4 && g < 2*r-4) return 2;
          return -1;
        }
        if (["curve", "near M", "close CH1", "overlaid M"].includes(shape)) {
          const c = panel.cpu, top = c.read(SYS+6,2), height = c.read(SYS+10,2);
          const divider = top + Math.floor(height/3), split = c.read(SYS+0x2aa,1);
          const lo = split && y0 > divider ? divider+9 : top+8;
          const hi = split && y0 < divider ? divider-8 : top+height-46;
          for (let x = firstX; x < 820; x++) {
            const ys = [[],[],[]];
            for (let y = lo; y < hi; y++) {
              const k = owner(x,y);
              if (k >= 0) ys[k].push(y);
            }
            if (!ys[ch].length || ys[ch].length > 8) continue;
            const y = ys[ch][ys[ch].length >> 1];
            const distance = (rows, p) => rows.reduce((d,v) => Math.min(d,Math.abs(v-p)),Infinity);
            if (shape === "close CH1") {
              const d = distance(ys[2],y);
              if (d >= 2 && d <= 7) return [x,y];
            } else if (shape === "overlaid M") {
              if (owner(x,y) === 2) return [x,y];
            } else {
              const p = shape === "near M" ? ys[ch][0]-3 : y;
              if (shape === "near M" && owner(x,p) !== -1) continue;
              if (ys.every((rows,k) => ch === k || distance(rows,p) > 20)) return [x,p];
            }
          }
        } else if (shape === "glyph") {
          for (let x = 4; x <= 10; x++) for (let y = y0-3; y <= y0+3; y++)
            if (owner(2,y) === ch && panel.frame[y*W+x] === 0) return [x,y];
        } else if (shape === "tip") {
          for (let x = 19; x >= 12; x--)
            for (const dy of [0,-1,1,-2,2])
              if (owner(x, y0+dy) === ch) return [x, y0+dy];
        } else {
          for (const dy of [0,-1,1,-2,2,-3,3])
            if (owner(2, y0+dy) === ch) return [2, y0+dy];
        }
        return null;
      }, { ch, y0, shape, firstX });
      assert.ok(point, ["No visible", names[ch], shape, "at the predicted level", y0].join(" "));
      return point;
    }
    // The device can redraw the UI between completed captures while a finger
    // moves. Hold only the virtual ADC for these two RUN gestures. The guest
    // still receives each real pointer event and paints its own Math trace.
    async function heldFrame() {
      return worker.evaluate(() => {
        const c = panel.cpu;
        const samples = [0x42ac7cf4, 0x42b29f44].map(base =>
          crc32(new Uint8Array(c.m.buffer, base-RAM, 2*c.read(SYS+0x454))));
        const trace = Array.from({ length: 19 }, (_, i) => {
          const x = 56 + 47*i;
          const rows = [];
          for (let y = 60; y < 505; y++)
            if (panel.frame[y*W+x] === 0xbbca) rows.push(y);
          return rows;
        });
        return { samples, trace, stopped: c.read(SYS+0x3c, 1) };
      });
    }
    async function move(ch, pane, shape, dy, toX, description, { firstX = 227, holdRecord = false } = {}) {
      const before = await state(), [x,y] = await hit(ch, pane, shape, firstX);
      // Native CH body drags apply the panel delta to the full-height offset.
      // Direct marker and M drags follow the finger in the original pane.
      const nativeCurve = shape === "curve" && ch < 2;
      const gain = before.zoom && !nativeCurve ? (pane ? 1.5 : 3) : 1;
      const sign = ch === 2 ? 1 : -1;
      function verify(s, delta, phase) {
        const changed = s.offsets.map((v, i) => v - before.offsets[i]);
        const label = description+" "+phase+" at ("+x+","+y+") offsets "+changed;
        for (let other = 0; other < 3; other++) if (other !== ch) assert.equal(changed[other], 0, label);
        assert.ok(Math.abs(changed[ch] - sign*delta*gain) <= 3, label);
        assert.deepEqual(s.time, before.time, label+" changed the horizontal window");
      }
      let record;
      if (holdRecord) {
        await worker.evaluate(() => { panel.inputs.captureADC = () => false; });
        record = await heldFrame();
        assert.equal(record.stopped, 0);
        assert.ok(record.trace.filter(rows => rows.length).length >= 3, "Need visible Math before dragging CH");
      }
      async function checkHeldRecord(phase) {
        if (!holdRecord) return;
        const frame = await heldFrame();
        assert.deepEqual(frame.samples, record.samples, "The virtual ADC supplied a new record");
        frame.trace.forEach((ys, i) => assert.deepEqual(ys, record.trace[i],
          names[ch] + " moved Math at x=" + (56+47*i) + " during " + phase));
      }
      await page.mouse.move(...at(x,y)); await page.mouse.down(); await idle();
      const mid = Math.trunc(dy/2), endX = toX ?? x;
      await page.mouse.move(...at(Math.round((x+endX)/2), y+mid)); await idle();
      verify(await state(), mid, "move");
      await checkHeldRecord("the first held move");
      await page.mouse.move(...at(endX, y+dy)); await idle();
      await checkHeldRecord("the second held move");
      if (holdRecord) await worker.evaluate(() => { delete panel.inputs.captureADC; });
      await page.mouse.up(); await idle();
      verify(await state(), dy, "release");
      if (holdRecord) {
        const resumed = await heldFrame();
        assert.notEqual(resumed.samples[ch], record.samples[ch], "The moved input must acquire with its new zero");
        assert.deepEqual(resumed.trace, record.trace, "A fresh capture of the same DC inputs must leave M in place");
      }
      assert.equal(await page.evaluate(() => !!notice.error), false);
      console.log("PASS", description);
    }
    const math = async () => { await tap(157,24); await tap(440,260); await tap(875,92); };

    // Cold boot: CH2 is painted over CH1. Enabling M overlays both, then a
    // five-pixel displacement exposes the cyan arrowhead inside M's old box.
    await math();
    await move(2, 0, "body", 5, null, "outermost M on three coincident tags");
    await move(1, 0, "tip", -69, 52, "visible CH2 tip under partially overlapping M");
    await move(2, 0, "body", 77, 45, "M from the same left edge after CH2 moved");
    const originalInputs = await worker.evaluate(async () => {
      const inputs = panel.inputs;
      const current = { channels: inputs.ext.map((ch, index) => ({ ...ch, route: inputs.routes[index] })),
        cutoff: inputs.cutoff, filterType: inputs.filterType, q: inputs.filterQ };
      const channels = current.channels.map((ch, index) => ({
        ...ch, route: "ext", wave: 0, vpp: 0, offset: index ? -.04 : .06
      }));
      await handle({ type: "settings", settings: { ...current, channels } });
      return current;
    });
    await move(0, 0, "body", -86, 45, "CH1 crosses CH2 during one held gesture", { holdRecord: true });
    await move(1, 0, "body", 39, 38, "CH2 is picked at its new position", { holdRecord: true });
    await worker.evaluate(original => handle({ type: "settings", settings: original }), originalInputs);
    await math();
    await move(0, 0, "body", 27, 38, "CH1 tag with Math off");
    await move(1, 0, "body", 25, 38, "CH2 tag with Math off");
    await move(0, 0, "glyph", -6, 48, "black CH1 numeral belongs to the tag");
    for (const ch of [0,1])
      await move(ch, 0, "curve", ch ? 9 : -9, null, names[ch]+" ordinary curve after previous drags");
    await math();
    await move(2, 0, "glyph", -9, 51, "black M lettering belongs to the tag");
    await move(2, 0, "near M", 10, null, "near the M curve on the ordinary grid");
    await tap(900,24); assert.equal((await state()).zoom,1);
    for (const pane of [0,1]) {
      for (const ch of [2,1,0])
        await move(ch, pane, "body", ch===1 ? 9 : -9, 47, names[ch]+" tag in "+(pane?"detail":"overview"));
      for (const ch of [0,1,2])
        await move(ch, pane, "curve", ch ? 6 : -6, null, names[ch]+" curve in "+(pane?"detail":"overview"));
    }
    await tap(900,24); assert.equal((await state()).zoom,0);
    await move(2, 0, "body", 19, 65, "M tag after returning from Zoom");
    // A cold stopped display has overlapping baselines but distinct signals. Each
    // press is picked from fresh LCD pixels after the preceding channel move.
    await page.reload(); await idle(); worker = page.workers()[0];
    await tap(987,34);
    for (const [i,ch] of [1,0,1,0,0,1].entries())
      await move(ch, 0, "curve", ch ? 10 : -10, null, names[ch]+" on a frozen acquisition "+(i+1), { firstX: 130+17*i });
    // With CH2 disabled, M=CH1. Put the two traces six pixels apart, then align
    // them. Each press starts on the actual colour visible on the final LCD.
    await tap(153,563); await tap(528,85); await tap(875,92); await math();
    async function placeM(gap) {
      const s = await state(), dy = center(s,0,0) + gap - s.offsets[2];
      if (dy) await move(2,0,"body",dy,null,"align M and the physical trace ("+gap+" px)");
    }
    await placeM(6);
    await move(0,0,"close CH1",-10,null,"actual CH1 line inside M's pick radius");
    await placeM(0);
    await move(2,0,"overlaid M",10,null,"visible M when M=CH1 and their baselines coincide");
    // X1 owns the gesture at its intersection with M. Read the underlying M
    // pixel before turning the cursor on; the cursor overwrites that pixel.
    const cursor = await state(), x1 = cursor.cursorX[0];
    const y1 = await worker.evaluate(x => {
      for (let y=65; y<504; y++) if (panel.frame[y*W+x] === 0xbbca) return y;
      return null;
    }, x1);
    assert.ok(y1 !== null, "Need a visible M trace at the X1 cursor column "+x1);
    await tap(475,24);
    await page.mouse.move(...at(x1,y1)); await page.mouse.down(); await idle();
    await page.mouse.move(...at(x1+17,y1+12)); await idle(); await page.mouse.up(); await idle();
    const afterCursor = await state();
    assert.equal(afterCursor.cursorX[0]-x1,17, "The cursor should move across M");
    assert.deepEqual(afterCursor.offsets,cursor.offsets, "Cursor drag moved a trace");
    await tap(475,24);
    console.log("PASS X cursor at its intersection with M");
    const start = await state();
    for (const x of [227,637]) {
      const [px,py] = await hit(2,0,"overlaid M",x);
      const old = await state(); await tap(px,py);
      const now = await state();
      assert.notEqual(now.timeDiv[0],old.timeDiv[0],"Short tap on M did not step time/div at x="+px);
      assert.deepEqual(now.offsets,start.offsets,"A tap on M must not move any trace");
    }
    assert.deepEqual((await state()).timeDiv,start.timeDiv,"Left then right tap must restore the time base");
    console.log("PASS short taps on M preserve the native time/div controls");
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
