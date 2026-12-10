// Compare the native font initializer on both ARM images and check the atlas
// pixel payloads used by font_char_draw / font_char_tint_draw byte for byte.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const player = fs.readFileSync(path.join(root, "local/simulator/DPOS350P-JS-0.7.23-R21.html"), "utf8");

const runtime = {};
for (const name of ["ArmCore", "DisplayCPU"]) {
  const start = player.indexOf("class " + name + " ");
  const end = player.indexOf("globalThis." + name + "=" + name + ";", start);
  if (start < 0 || end < 0) throw Error("Simulator CPU definition missing: " + name);
  vm.runInNewContext(player.slice(start, end) + "\nglobalThis." + name + "=" + name, runtime);
}
function nativeFonts(file) {
  const app = fs.readFileSync(path.join(root, file));
  const memory = new ArrayBuffer(64 * 1024 * 1024);
  new Uint8Array(memory).set(app);
  const cpu = new runtime.DisplayCPU(new DataView(memory), new Map());
  cpu.run(0x4002ccd8);
  const descriptors = Buffer.from(memory, 0x2e64a98, 9 * 0x4c0);
  const pixels = Array.from({length: 9}, (_, index) => {
    const descriptor = index * 0x4c0;
    const base = descriptors.readUInt32LE(descriptor + 0x4bc) - 0x40000000;
    const width = app.readUInt16BE(base), height = app.readUInt16BE(base + 2);
    return app.subarray(base + 4 + width, base + 4 + height * width);
  });
  return {descriptors, pixels, cpu};
}
const original = nativeFonts("build/stock/app.bin");
const modified = nativeFonts("build/math/app.bin");
assert.deepEqual(modified.descriptors, original.descriptors);
for (let index = 0; index < 9; ++index) assert.deepEqual(modified.pixels[index], original.pixels[index]);
console.log("PASS All nine native font descriptors and all nine glyph pixel planes match stock byte-for-byte.");

// The 14x14 GB2312 glyphs have their own painter. Capture its pixel_put calls
// from stock and mod, including the boundary between the two storage formats.
function glyphPainter(cpu) {
  const rows = new Uint16Array(14);
  let origin;
  cpu.hooks.set(0x4002eb70, c => {
    const x = (c.r[0] - origin) & 0xffff, y = (c.r[1] - origin) & 0xffff;
    assert.ok(x < 14 && y < rows.length, "Glyph pixel outside its 14x14 cell");
    rows[y] |= 1 << x;
  });
  return function paint(index) {
    origin = index % 2 ? 18 : 65530;
    rows.fill(0);
    const code = ((0xb0 + Math.floor(index / 94)) << 8) | (0xa1 + index % 94);
    cpu.run(0x4002cdc4, [origin, origin, code]);
    return rows;
  };
}
const stockGlyph = glyphPainter(original.cpu), modGlyph = glyphPainter(modified.cpu);
for (let index = 0; index < 3755; index++) {
  assert.deepEqual(modGlyph(index), stockGlyph(index), "14x14 glyph " + index);
}
console.log("PASS All 3755 GB2312 glyphs paint the same pixels as stock.");
