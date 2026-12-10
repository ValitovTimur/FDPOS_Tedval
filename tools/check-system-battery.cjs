// Run after building the firmware and its simulator. Both ARM programs come from the update images.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file));
const html = read("local/simulator/FDPOS_Tedval.html").toString();
const decoder = vm.createContext({});
function loadDecoder(start, end) {
    const first = html.indexOf(start), last = html.indexOf(end, first);
    assert.ok(first >= 0 && last >= first, "Missing simulator decoder: " + start);
    vm.runInContext(html.slice(first, last + end.length), decoder);
}
for (const name of ["ArmCore", "DisplayCPU"])
    loadDecoder("class " + name + " ", "globalThis." + name + "=" + name + ";");
loadDecoder("DisplayCPU.prototype.vector=function(w)", "default:return false;}};");

const nm = path.join(root, "local/tools/arm-gnu-15.2.rel1/bin/arm-none-eabi-nm.exe");
const symbols = execFileSync(nm, ["-n", path.join(root, "build/math/math.elf")], {encoding: "utf8"});
const reading = parseInt(symbols.split(/\r?\n/).find(line => line.endsWith(" reading")), 16);
assert.ok(Number.isInteger(reading), "Missing linked battery reading");
const average = 0x42e68ca4, level = 0x40544e68 + 0x778;
function instrument(image) {
    assert.equal(image.toString("ascii", 0x51004, 0x5100c), "eGON.EXE");
    const buffer = new ArrayBuffer(0x4000000);
    new Uint8Array(buffer).set(image.subarray(0x51020, 0xe6800));
    // Isolate only charger status, the two power policy callbacks and repainting.
    const hooks = new Map([0x4004a278, 0x4004a3c0, 0x4004a1f4].map(pc => [pc, () => {}]));
    hooks.set(0x4003cd44, c => assert.deepEqual([c.r[0], c.r[1]], [6, 20]));
    return new decoder.DisplayCPU(new DataView(buffer), hooks);
}
const {modName} = JSON.parse(read("firmware.json"));
const stock = instrument(read("local/stock/DPOS350P-FNIRSI-2025619.iso"));
const mod = instrument(read("build/math/" + modName + ".iso"));
const knots = [3500, 3560, 3690, 3730, 3760, 3790, 3840, 3900, 3970, 4080, 4150];
function percent(mv) {
    if (mv <= knots[0]) return 0;
    const i = knots.findIndex(k => mv <= k);
    if (i === -1) return 100;
    return 10 * (i - 1) + Math.round(10 * (mv - knots[i - 1]) / (knots[i] - knots[i - 1]));
}
const packed = (pct, cv) => (pct << 16) | cv;

// Enter the stock comparison immediately after float-to-millivolt conversion.
// Every millivolt is injected here to cover knots and rounding boundaries exactly.
assert.equal(mod.read(reading), 0);
mod.write(average, 28);
const seen = new Set();
for (let mv = 2499; mv <= 4501; mv++) {
    for (const c of [stock, mod]) c.run(0x4004a308, [mv, 4150]);
    const original = stock.read(level, 1);
    seen.add(original);
    assert.equal(mod.read(level, 1), original, "Factory level at " + mv);
    const expected = mv < 2500 || mv > 4500 ? 0 : packed(percent(mv), Math.round(mv / 10));
    assert.equal(mod.read(reading), expected, "System reading at " + mv);
}
assert.deepEqual([...seen], Array.from({length: 11}, (_, i) => i));
for (const raw of [0, 64, 0xffffffff]) {
    mod.write(average, 28);
    mod.run(0x4004a308, [3658, 4150]);
    mod.write(average, raw);
    mod.run(0x4004a308, [3658, 4150]);
    assert.equal(mod.read(reading), 0, "Invalid ADC " + raw);
}

// Let the original service read the LRADC register, buffer samples, calibrate
// using the firmware defaults, then call the same classifier and footer hook.
for (const c of [stock, mod]) {
    c.run(0x4004a2a0);
    c.write(average, 0);
    function poll(ms, adc) {
        c.write(0x42e68cd8, ms);
        c.write(0x01c2280c, adc);
        c.run(0x4004a448);
    }
    for (const [t, samples, avg, expectedLevel, state] of [
        [0, [25, 28, 32], 28, 1, packed(18, 366)],
        [1101, [39, 41, 44], 41, 9, packed(91, 409)],
    ]) {
        const previous = c.read(average);
        poll(t + 100, samples[0]);
        poll(t + 400, samples[1]);
        poll(t + 1100, samples[2]);
        assert.equal(c.read(average), previous, "Wait for three complete samples");
        assert.equal(c.read(0x42e68ca8), 3);
        assert.equal(c.read(0x42e68ca0), samples.reduce((a, b) => a + b));
        poll(t + 1101, 0);
        assert.equal(c.read(average), avg);
        assert.equal(c.read(0x42e68ca0), 0);
        assert.equal(c.read(0x42e68ca8), 0);
        assert.equal(c.read(level, 1), expectedLevel);
        if (c === mod) assert.equal(c.read(reading), state);
    }
}
console.log("PASS: 2003 millivolts, 11 factory levels, invalid readings, two stock LRADC averaging cycles (18% / 3.66 V and 91% / 4.09 V).");
