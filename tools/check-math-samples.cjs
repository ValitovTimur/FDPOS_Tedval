// Run from the repository root after tools/build-math.py. This test feeds
// known capture words to the shipped ARM program and records its plot calls.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const bin = path.join(root, "build", "math");
const nm = path.join(root, "local/tools/arm-gnu-15.2.rel1/bin/arm-none-eabi-nm.exe");
const table = execFileSync(nm, ["-n", path.join(bin, "math.elf")], { encoding: "utf8" });
function symbol(name) {
    const line = table.split(/\r?\n/).find(row => row.endsWith(" " + name));
    assert.ok(line, "Missing linked symbol " + name);
    return parseInt(line, 16);
}

const html = fs.readFileSync(path.join(root, "local/simulator/DPOS350P-JS-0.7.23-R21.html"), "utf8");
const decoder = vm.createContext({});
for (const name of ["ArmCore", "DisplayCPU"]) {
    const start = html.indexOf("class " + name + " ");
    const exportLine = "globalThis." + name + "=" + name + ";";
    const end = html.indexOf(exportLine, start);
    assert.ok(start !== -1 && end !== -1, "Missing R21 CPU class " + name);
    vm.runInContext(html.slice(start, end + exportLine.length), decoder);
}

const ram = new ArrayBuffer(0x4000000);
const bytes = new Uint8Array(ram);
bytes.set(fs.readFileSync(path.join(bin, "app.bin")));
const memory = new DataView(ram);
const sys = 0x40544e68;
const context = 0x43210000;
let columns = [];
const cpu = new decoder.DisplayCPU(memory, new Map([[symbol("math_plot_column"), guest => {
    assert.equal(guest.r[3], context);
    columns.push([guest.r[0], guest.r[1] | 0, guest.r[2] | 0]);
}]]));
const init = symbol("math_init_scale");
const scale = symbol("math_scale_uv");
const render = symbol("math_samples_render");
const operation = symbol("math_operation");
const write = (offset, value, width = 4) => cpu.write(sys + offset, value, width);
const wide = (offset, value) => memory.setBigInt64(sys - 0x40000000 + offset, BigInt(value), true);

function gains(ch1, ch2) {
    for (const offset of [0x50, 0x58]) write(offset, ch1);
    for (const offset of [0x110, 0x118]) write(offset, ch2);
}
function enabled(mask) {
    write(0x3e, mask & 1, 1);
    write(0x102, mask >>> 1, 1);
}
function fill(a, b) {
    for (let i = 0; i < 84; ++i) {
        cpu.write(0x42ac7cf4 + 2 * i, 64 * 212 + a(i), 2);
        cpu.write(0x42b29f44 + 2 * i, 64 * 301 + b(i), 2);
    }
}
function draw(op) {
    cpu.write(operation, op, 1);
    columns = [];
    cpu.run(render, [context]);
    return columns;
}
function flat(op, expected) {
    const output = draw(op);
    assert.equal(output.length, 20);
    output.forEach((column, i) => assert.deepEqual(column, [i + 5, expected, expected]));
}

write(4, 4, 2);
write(8, 21, 2);
write(0x0c, 10, 2);
write(0x1c, 10, 2);
write(0x1c0, 64);
for (const offset of [0x60, 0x64]) write(offset, 212);
for (const offset of [0x120, 0x124]) write(offset, 301);
write(0x2c4, 0);
write(0x454, 84);
write(0x38c, 40);
wide(0x530, 400000000000);
wide(0x590, 100000);
write(0x3c, 0, 1);

gains(100000, 200000);
for (const [mask, expected] of [[0, 100000], [1, 100000], [2, 200000], [3, 200000]]) {
    enabled(mask);
    cpu.write(scale, 0);
    cpu.run(init);
    assert.equal(cpu.read(scale), expected);
}
enabled(1);
cpu.run(init);
assert.equal(cpu.read(scale), 200000, "M scale must stay latched");
fill(() => 1280, () => -320);
for (let mask = 0; mask < 4; ++mask) {
    enabled(mask);
    const a = mask & 1 ? 10 : 0, b = mask & 2 ? -5 : 0;
    [a + b, a - b, b - a].forEach((value, op) => flat(op, value));
}

enabled(3);
fill(i => (i % 7) * 256, i => (i % 7) * 128);
flat(1, 0);
flat(2, 0);
fill(i => i === 39 ? 2560 : 0, () => 0);
assert.deepEqual(draw(0).filter(c => c[2] !== 0), [[14, 0, 20]]);
write(0x3c, 1, 1);
write(0x60, 99);
write(0x120, 400);
write(0x50, 500000);
wide(0x570, 100000);
assert.deepEqual(draw(0).filter(c => c[2] !== 0), [[15, 0, 20]], "Frozen acquisition and pan");

wide(0x570, 0);
wide(0x590, 50000000000000);
wide(0x530, 1000000000000);
assert.deepEqual(draw(0), [[14, 0, 20]], "50 s/div must clip before narrowing the buffer index");

wide(0x590, 5000);
wide(0x530, 19000000000000);
write(0x1c, 95, 2);
assert.deepEqual(draw(0).filter(c => c[2] !== 0), [[13, 20, 20]], "Fast 19 Gsample/s equivalent grid at 5 ns/div");
write(0x1c, 10, 2);
wide(0x590, 100000);
wide(0x530, 50000000000);
fill(i => (i - 40) * 256, () => 0);
assert.deepEqual(draw(0).slice(8, 12), [[13, -1, -1], [14, 0, 0], [15, 1, 1], [16, 2, 2]],
    "Fractional sample positions interpolate signed Math values");

gains(2000000000, 2000000000);
cpu.write(scale, 2000);
fill(() => 2560, () => -2560);
flat(1, 80000000);
flat(2, -80000000);

// A ramp in both channels makes every sample index identifiable. The upper
// pane bins two samples per column, the lower one resolves each sample.
gains(200000, 200000);
cpu.write(scale, 200000);
for (const offset of [0x60, 0x64]) write(offset, 212);
for (const offset of [0x120, 0x124]) write(offset, 301);
wide(0x530, 200000000000);
wide(0x590, 100000);
wide(0x5a0, 50000);
wide(0x570, 0);
wide(0x578, 0);
wide(0x5e0, 0);
fill(i => 64 * 6 * (i - 40), i => -64 * 3 * (i - 40));
const contextView = context + 9 * 4;
for (const stopped of [0, 1]) {
    write(0x3c, stopped, 1);
    for (const [view, scale] of [[1, 1], [2, 2]]) {
        cpu.write(contextView, view);
        for (const [op, pixels] of [[0, 1], [1, 3], [2, -3]]) {
            const result = draw(op);
            for (const x of [11, 14, 17]) {
                const displacement = (x - 14) * (view === 1 ? 2 : 1);
                const second = (displacement * pixels * scale) | 0;
                const first = view === 1 ? second - pixels : second;
                assert.deepEqual(result.find(col => col[0] === x),
                    [x, Math.min(first, second), Math.max(first, second)],
                    "Split ramp: pane " + view + ", stop " + stopped + ", operation " + op);
            }
        }
    }
}
for (const [stopped, capture, mainDelay, detailDelay, expected] of [
    [0, 0, 50000, 0, 2], [0, 0, 0, 50000, -2],
    [1, 50000, 0, 0, 2], [1, 0, 50000, 50000, -2]
]) {
    write(0x3c, stopped, 1);
    wide(0x5e0, capture);
    wide(0x570, mainDelay);
    wide(0x578, detailDelay);
    assert.deepEqual(draw(0).find(col => col[0] === 14), [14, expected, expected],
        "Selected interval must track the capture during RUN and STOP");
}
enabled(0);
for (const view of [1, 2]) {
    cpu.write(contextView, view);
    for (const op of [0, 1, 2]) flat(op, 0);
}
enabled(3);
cpu.write(contextView, 0);
console.log("Passed ARM Zoom sample checks for both panes, three operations, signed pan in RUN/STOP and both channels disabled.");

// Capture the label while its native stack buffer is live.
const labels = [];
const theme = 0x43210100;
cpu.write(theme + 4, 0x123456);
let colourCalls = 0;
cpu.hooks.set(symbol("stock_colour"), guest => {
    assert.equal(guest.r[0], 0x123456);
    colourCalls++;
});
cpu.hooks.set(symbol("centered_text"), guest => {
    const address = guest.r[2], characters = [];
    for (let i = 0; i < 20; ++i) {
        const c = guest.read(address + i, 1);
        if (!c) {
            labels.push(String.fromCharCode(...characters));
            return;
        }
        characters.push(c);
    }
    assert.fail("Unterminated Math scale label");
});
const scaleLabel = symbol("math_scale_label");
for (const [microvolts, expected] of [
    [0, null], [2000, "2 mV/div"], [200000, "200 mV/div"], [500000, "500 mV/div"],
    [1000000, "1 V/div"], [2000000000, "2000 V/div"]
]) {
    labels.length = 0;
    colourCalls = 0;
    cpu.write(scale, microvolts);
    cpu.run(scaleLabel, [0, 0, 0, 0, 0, 0, theme]);
    assert.deepEqual(labels, expected === null ? [] : [expected], "Label for " + microvolts + " uV/div");
    assert.equal(colourCalls, expected === null ? 0 : 1);
}

console.log("Passed ARM scale label and sample checks for DC, enable mask, scale, synchronous cancellation, impulses, STOP pan, interpolation and extreme ranges.");

/* Exercise the complete stock side-button dispatcher, including release fall-through.
 * Poll at exact ticks to distinguish 999 ms from 1000 ms even across timer rollover. */
const touch = 0x42e68bb0, button = 0x42e6207c;
const target = symbol("math_selected");
for (const [offset, bound] of [[2,955],[4,295],[6,1019],[8,365]])
    cpu.write(button + offset, bound, 2);
cpu.write(symbol("math_enabled"), 1, 1);
write(0x664, 0, 1);
function selectEvent(phase, ms, x = 985, y = 333) {
    cpu.write(0x42e68cd8, ms >>> 0);
    cpu.write(touch + 12, phase, 1);
    cpu.write(touch + 13, phase === 2 ? 0 : 1, 1);
    cpu.write(touch, phase === 2 ? 0 : x, 2);
    cpu.write(touch + 2, phase === 2 ? 0 : y, 2);
    if (phase) {
        const offset = phase === 1 ? 4 : 8;
        cpu.write(touch + offset, x, 2);
        cpu.write(touch + offset + 2, y, 2);
    }
    cpu.run(0x40052280);
}
function expectTarget(m, ch, reason) {
    assert.equal(cpu.read(target, 1), m, reason);
    assert.equal(cpu.read(sys + 0x664, 1), ch, reason);
}
const wrapStart = 0xfffffe00;
selectEvent(1, wrapStart);
selectEvent(0, wrapStart + 999);
expectTarget(0, 0, "Early hold");
selectEvent(0, wrapStart + 1000);
expectTarget(1, 0, "Hold at 1000 ms across wrap");
selectEvent(0, wrapStart + 2500);
selectEvent(2, wrapStart + 3000);
expectTarget(1, 0, "One action per hold, including release");
selectEvent(1, 4100);
selectEvent(2, 4200);
expectTarget(0, 0, "Tap to leave M");
selectEvent(1, 5000);
selectEvent(2, 5999);
expectTarget(0, 1, "999 ms remains a normal CH tap");
selectEvent(1, 6000);
selectEvent(0, 6900, 950, 333);
selectEvent(2, 7500);
expectTarget(0, 1, "Leaving the key before threshold cancels the gesture");
selectEvent(1, 8000);
selectEvent(2, 9500, 0, 0);
expectTarget(0, 1, "Cancelled pointer");
selectEvent(1, 10000);
selectEvent(2, 11000);
expectTarget(1, 1, "Hold without an intermediate poll");
selectEvent(1, 12000);
selectEvent(0, 13000);
selectEvent(0, 13500);
selectEvent(2, 14000);
expectTarget(0, 1, "Second hold returns to CH2");
console.log("Passed ARM selector checks for exact hold timing, timer wrap, single delivery, cancellation and CH restore.");

// Invoke the stock or patched top-bar release in a bare CPU. No browser,
// accelerated capture hook or simulator display logic participates here.
function zoomToggleCases(image, patched) {
    const view = new DataView(new ArrayBuffer(64 * 1024 * 1024));
    new Uint8Array(view.buffer).set(fs.readFileSync(path.join(root, "build", image, "app.bin")));
    const guest = new decoder.DisplayCPU(view, new Map());
    const set = (offset, value, size = 4) => guest.write(sys + offset, value, size);
    const get = offset => guest.read(sys + offset, 1);
    const wideAt = offset => view.getBigInt64(sys - 0x40000000 + offset, true);
    const putWide = (offset, v) => view.setBigInt64(sys - 0x40000000 + offset, v, true);
    const period = i => wideAt(0xbd0 + i * 8);
    guest.run(0x4003a680); // firmware's 1-2-5 lookup table
    assert.equal(period(25), 100000000n);
    set(0x2a8, 12, 1); set(0x2a7, 42, 1);
    set(0x2ac, 1024, 2); set(8, 950, 2); set(0x1c, 95, 2);
    set(0x554, 1); set(0x558, 1);
    putWide(0x530, 250000000000n); // committed sample rate in mHz
    function selectMain(i) {
        guest.run(0x4003be50, [i]);
        guest.run(0x4003a8bc);
        assert.equal(get(0x588), i, "Test timebase must be selectable");
    }
    function toggle() {
        guest.write(0x42e61ff8 + 0x52, 2, 1); // ordinary Zoom button release
        guest.run(0x40052100);
        guest.run(0x4003a8bc);
        if (get(0x2aa)) guest.run(0x4004201c);
    }
    // Same live and recorded scale, then two directions of post-STOP browsing.
    for (const [capture, selected, stop] of [[25, 25, 0], [24, 24, 0], [13, 13, 0], [23, 25, 1], [25, 23, 1]]) {
        set(0x3c, 0, 1); set(0x2aa, 0, 1);
        selectMain(capture);
        const capturedDelay = 4n * period(capture);
        putWide(0x570, capturedDelay);
        set(0x38, 1, 1);
        guest.run(0x4003beb4); // the completion routine used by the stock acquisition
        assert.equal(get(0x5b0), capture);
        assert.equal(wideAt(0x5b8), period(capture));
        set(0x3c, stop, 1);
        selectMain(selected);
        const displayedDelay = stop ? -9n * period(selected) : capturedDelay;
        putWide(0x570, displayedDelay);
        const expected = patched ? selected : capture;
        toggle();
        assert.equal(get(0x2aa), 1);
        assert.equal(wideAt(0x590), period(expected), image + " overview");
        assert.equal(wideAt(0x5a0), period(expected - 1), image + " detail");
        assert.equal(wideAt(0x570), patched ? displayedDelay : capturedDelay, image + " overview offset");
        if (patched) assert.equal(wideAt(0x578), displayedDelay, "Detail starts centred on the displayed interval");
        assert.equal(guest.read(sys + 0x24, 2), Number(950n * period(expected - 1) / period(expected)));
        guest.run(0x400424b8, [Math.max(12, expected - 2)]); // a deeper detail scale when available
        putWide(0x578, displayedDelay + period(expected));
        toggle();
        assert.equal(get(0x2aa), 0);
        assert.equal(wideAt(0x590), period(expected), image + " after exit");
        assert.equal(wideAt(0x570), patched ? displayedDelay : capturedDelay, image + " overview offset after exit");
        assert.equal(wideAt(0x5e0), capturedDelay, image + " recorded trigger delay");
        assert.equal(get(0x5b0), capture, image + " capture index");
        assert.equal(wideAt(0x5b8), period(capture), image + " capture period");
    }
}
zoomToggleCases("stock", false);
zoomToggleCases("math", true);
console.log("Passed direct ARM Zoom entry and exit on live and frozen captures, including the stock STOP reset.");
