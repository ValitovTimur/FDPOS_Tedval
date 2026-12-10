// Run from the repository root after tools/build-math.py. This test feeds
// known capture words to the shipped ARM program and records its plot calls.
// An optional directory containing app.bin and math.elf can select an earlier build.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const bin = path.resolve(root, process.argv[2] || "build/math");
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
    [0, 50000, 50000, 0, 2], [0, 0, 0, 50000, -2],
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
    const directory = patched ? bin : path.join(root, "build", image);
    new Uint8Array(view.buffer).set(fs.readFileSync(path.join(directory, "app.bin")));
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

// Model a completed capture and subsequent frames for which the ADC has no
// new words. The real touch handler moves the CH origin, the native dispatcher
// decides whether to commit it and the Math renderer consumes the same RAM.
function checkCaptureWhileDragging() {
    const gesture = symbol("math_marker_gesture") | 1;
    const marker = symbol("math_draw_marker"), zero = symbol("math_zero_y");
    const framebuffer = 0x43400000;
    const screen = new Uint16Array(ram, framebuffer - 0x40000000, 1022 * 600);
    const origins = [0x60, 0x120];
    const scratch = [0x43220000, 0x43221000];
    write(0x7b4, scratch[0]); write(0x7b8, scratch[1]);
    const dispatch = () => cpu.run(0x400419cc);
    // A regular acquisition interrupted before the ADC is ready.
    cpu.hooks.set(0x40041918, () => write(0x38, 0, 1));
    // For slow sweep, bypass only hardware reads, timebase programming and
    // unpacking. The guest still copies the Q6 chunks into the display arrays.
    const fpga = [0x4003f8b8, 0x4004003c, 0x400405e0, 0x400406fc, 0x40040d74, 0x4004071c, 0x40040e44];
    for (const address of fpga) cpu.hooks.set(address, () => {});
    write(0x6ee, 1, 1);
    function acquire(signalStep, roll) {
        for (let ch = 0; ch < 2; ch++) {
            const origin = cpu.read(sys + origins[ch]);
            for (let i = 0; i < 84; i++) {
                const signal = ch ? 2 * (i % 5) : 6 * (i % 7) + signalStep;
                cpu.write(scratch[ch] + 2 * i, 64 * (origin + signal), 2);
            }
        }
        if (roll) {
            write(0x6f6, 42, 2);
            for (const offset of [0, 42]) {
                write(0x6fc, offset); write(0x704, offset);
                cpu.run(0x400417e4);
            }
            write(0x6fc, 84);
        } else {
            for (const ch of [0, 1]) cpu.run(0x40041094, [ch, 0]);
        }
        write(0x38, 1, 1); cpu.run(0x4003beb4);
    }

    write(4, 4, 2); write(6, 50, 2); write(8, 21, 2); write(10, 450, 2);
    write(0x0c, 10, 2); write(0x1c, 10, 2); write(0x1c0, 64);
    write(0x2c4, 0); write(0x454, 84); write(0x38c, 40);
    wide(0x530, 200000000000); wide(0x590, 100000); wide(0x5a0, 50000);
    wide(0x570, 0); wide(0x578, 0); wide(0x5e0, 0);
    cpu.write(zero, 120); cpu.write(scale, 200000);
    cpu.write(symbol("math_enabled"), 1, 1);
    cpu.write(0x40095498, framebuffer);
    enabled(3);
    write(0x50, 100000); write(0x110, 200000);

    function markerRows() {
        screen.fill(0);
        cpu.run(marker);
        const rows = [];
        for (let y = 0; y < 600; y++) if (screen[y * 1022 + 5] === 0xbbca) rows.push(y);
        assert.equal(rows.length, cpu.read(sys + 0x2aa, 1) ? 30 : 15);
        return rows;
    }
    function traces(zoom) {
        const result = [];
        for (const view of zoom ? [1, 2] : [0]) {
            cpu.write(contextView, view);
            for (const op of [0, 1, 2]) {
                const points = draw(op);
                assert.equal(points.length, 20, "Every visible column should receive Math samples");
                result.push(points);
            }
        }
        return result;
    }
    const cases = [[0, 0, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1], [1, 0, 0], [1, 1, 1], [0, 0, 0, true], [0, 0, 1, true]];
    for (const [stop, zoom, channel, roll = false] of cases) {
        write(0x3c, 0, 1); write(0x2aa, zoom, 1); write(0x28, Number(roll), 1);
        cpu.write(touch + 0x18, 1, 1); // active scope window
        write(0x60, 212); write(0x120, 301);
        acquire(0, roll);
        write(0x3c, stop, 1);
        const original = traces(zoom), originalMarker = markerRows();
        const origin = cpu.read(sys + origins[channel]);
        const y = 50 + (zoom ? Math.floor((450 - origin) / 3) : 449 - origin);
        cpu.write(touch + 4, 8, 2); cpu.write(touch + 6, y, 2);
        cpu.write(touch + 12, 1, 1); cpu.write(touch + 13, 1, 1);
        assert.equal(cpu.run(gesture), 1, "Press the CH tag");
        for (const [phase, delta] of [[0, 8], [0, -4], [2, -4]]) {
            const point = phase === 2 ? 8 : 0;
            cpu.write(touch + point, 8, 2); cpu.write(touch + point + 2, y + delta, 2);
            cpu.write(touch + 12, phase, 1); cpu.write(touch + 13, Number(phase !== 2), 1);
            cpu.run(gesture);
            // The real roll path returns on a pending touch without clearing +0x38.
            // Its caller can thus re-commit the moved zero over unchanged samples.
            cpu.write(touch + 0x15, Number(roll), 1);
            dispatch();
            cpu.write(touch + 0x15, 0, 1);
            const live = cpu.read(sys + origins[channel]);
            assert.equal(live, origin - delta * (zoom ? 3 : 1), "Physical CH moved");
            assert.equal(cpu.read(sys + origins[channel] + 4), roll ? live : origin, "Stock capture metadata after drag");
            const state = (roll ? "ROLL" : stop ? "STOP" : "RUN") + " CH" + (channel + 1) + " at drag delta " + delta;
            assert.deepEqual(markerRows(), originalMarker, state + ": Math marker moved");
            const observed = traces(zoom);
            for (let plot = 0; plot < original.length; plot++) {
                assert.equal(observed[plot][10][1], original[plot][10][1], state + ": Math moved on unchanged Q6");
                assert.deepEqual(observed[plot], original[plot], state + ": Math columns changed");
            }
        }
        write(0x3c, 1, 1);
        assert.deepEqual(traces(zoom), original, "Stopping before the next capture must preserve Math");
        const gain = channel === 0 ? 0x50 : 0x110;
        const captureGain = cpu.read(sys + gain);
        write(gain, captureGain * 2);
        assert.deepEqual(traces(zoom), original, "Changing input V/div while stopped must retain the recorded gain");
        write(gain, captureGain);
        write(0x3c, 0, 1);
        acquire(0, roll);
        assert.equal(cpu.read(sys + origins[channel] + 4), cpu.read(sys + origins[channel]), "New capture commits its origin");
        assert.deepEqual(traces(zoom), original, "Same input at new CH position must yield the same Math");
        acquire(24, roll);
        const changed = traces(zoom);
        for (let plot = 0; plot < original.length; plot++) {
            const amplitude = zoom ? (plot < 3 ? 4 : 8) : 12;
            const sign = plot % 3 === 2 ? -1 : 1;
            assert.equal(changed[plot][10][1] - original[plot][10][1], amplitude * sign, "New electrical signal updates Math");
        }
    }

    // Exercise native wave serialization in RAM. The file's Q6 arrays and
    // recorded scales differ from the live input; SYS backup/restore covers
    // the settings but not the display arrays overwritten by record J.
    write(0x28, 0, 1); write(0x2aa, 0, 1); write(0x2b0, 84);
    write(0x60, 94); write(0x120, 143); write(0x50, 50000); write(0x110, 100000);
    acquire(24, false);
    const fileTrace = traces(false);
    cpu.run(0x40045714); // settings_image_encode (H, settings, I and J)
    const fileAddress = sys - 0x40000000 + 0x360404;
    const file = bytes.slice(fileAddress, fileAddress + cpu.read(sys + 0x774));

    write(0x60, 212); write(0x120, 301); write(0x50, 100000); write(0x110, 200000);
    acquire(0, false);
    const liveTrace = traces(false);
    assert.notDeepEqual(liveTrace, fileTrace, "Saved wave must differ from current input");
    cpu.run(0x4003f0c0); // state_backup_all
    bytes.set(file, fileAddress);
    cpu.run(0x400456f4); // settings_image_decode
    write(0x665, 1, 1); write(0x3c, 1, 1);
    assert.deepEqual(traces(false), fileTrace, "Browser must use the loaded wave's calibration");
    cpu.hooks.set(0x4003ef1c, () => {}); // skip hardware reconfiguration after restoring SYS
    cpu.run(0x4003f0e0);
    cpu.hooks.delete(0x4003ef1c);
    assert.equal(cpu.read(sys + 0x665, 1), 0);
    assert.deepEqual(traces(false), fileTrace, "Loaded Q6 persists until the next hardware capture");
    acquire(0, false);
    assert.deepEqual(traces(false), liveTrace, "The next live capture replaces the saved wave");

    // A channel switched back on has no fresh words yet. Its recorded mask
    // must keep its stale half of the previous pair out of M.
    for (const mask of [1, 2]) {
        enabled(mask); acquire(0, false);
        const oneInput = traces(false);
        enabled(3);
        assert.deepEqual(traces(false), oneInput, "Re-enabled input has no new Q6 until acquisition");
        acquire(0, false);
        assert.deepEqual(traces(false), liveTrace, "Both inputs contribute again after capture");
    }

    cpu.hooks.delete(0x40041918);
    for (const address of fpga) cpu.hooks.delete(address);
}
checkCaptureWhileDragging();
console.log("Passed ARM CH drag with frozen Q6, three Math operations, RUN/STOP, both Zoom panes, roll, saved waves and re-enabled inputs.");

// Check M against the factory cursor calculator with a physical channel aligned
// to the same zero and gain. Stop the factory painter after it commits Y1/Y2/Δ,
// before it reads any timebase or draws widgets.
function checkMathCursorValues() {
    const stockView = new DataView(new ArrayBuffer(0x4000000));
    const factory = fs.readFileSync(path.join(root, "build/stock/app.bin"));
    new Uint8Array(stockView.buffer).set(factory);
    const stock = new decoder.DisplayCPU(stockView, new Map([
        [0x40031998, guest => { guest.resumeAt = 0xfffffff0; }]
    ]));
    const valuesAt = (view, address) => view.getBigInt64(address - 0x40000000, true);
    const calculate = symbol("math_cursor_values");
    const zeroY = symbol("math_zero_y");
    const top = 48, height = 503;
    const cases = [
        // zero relative to top+1, cursor offsets from zero, µV/div, pixels/div
        [250, 0, 0, 500000, 63],
        [250, -63, 63, 500000, 63],
        [250, 63, -63, 500000, 63],
        [161, -2, -3, 2000, 63],
        [161, 3, 2, 2000, 63],
        [351, -225, 71, 2000000000, 63],
        [118, 260, -86, 1000000000, 61],
    ];
    for (const zoom of [0, 1]) {
        for (const [zero, a, b, gain, division] of cases) {
            for (const guest of [cpu, stock]) {
                guest.write(sys + 6, top, 2);
                guest.write(sys + 10, height, 2);
                guest.write(sys + 0x20, division, 2);
                guest.write(sys + 0x2aa, zoom, 1);
                guest.write(sys + 0x810, zero + a);
                guest.write(sys + 0x814, zero + b);
            }
            stock.write(sys + 0x803, 1, 1);
            stock.write(sys + 0x60, height - 2 - zero);
            stockView.setBigInt64(sys - 0x40000000 + 0x50, BigInt(gain), true);
            stock.run(0x40031794);
            const factoryValues = [0x838, 0x840, 0x858].map(off => valuesAt(stockView, sys + off));
            const [y1, y2] = [a, b].map(dy => -BigInt(dy) * BigInt(gain) / BigInt(division));
            assert.deepEqual(factoryValues, [y1, y2, y2-y1]);

            cpu.write(zeroY, top + 1 + zero);
            cpu.write(scale, gain);
            cpu.run(calculate, [context]);
            assert.deepEqual([0,8,16].map(off => valuesAt(memory, context+off)), factoryValues,
                "Math cursor readings vs factory: "+[zoom, zero, a, b, gain, division]);
        }
    }
}
checkMathCursorValues();
console.log("Passed ARM Y1, Y2 and delta in normal and Zoom modes against factory readings, including signed 64-bit scales.");

// The digitizer may retain its Q6 buffers throughout a horizontal drag in RUN.
// Feed the same pulse to the factory CH shift and the two actual Math painters.
// Compare the pulse's displacement, without deriving Math's sampling equation.
function checkHorizontalDrag() {
    const capCount = 128, pixelTime = 100000n;
    const chRaw = [0x43220000, 0x43221000];
    const q6 = [0x42ac7cf4, 0x42b29f44];
    const tr = [0x411af3e8, 0x411af3e8 + 0x927c0];
    const framebuffer = 0x43400000;
    const lcd = new Uint16Array(ram, framebuffer - 0x40000000, 1022 * 130);
    const btn = 0x42e61ff8;
    const delay = off => memory.getBigInt64(sys - 0x40000000 + off, true);
    const rowZero = 85, left = 5, right = 83;
    const firstX = 44, firstY = 52;
    const capSource = ch => new Uint16Array(ram, chRaw[ch] - 0x40000000, capCount);
    const capWords = ch => new Uint16Array(ram, q6[ch] - 0x40000000, capCount);
    const paint = symbol("math_wave_in_view");
    const column = symbol("math_plot_column"), hook = cpu.hooks.get(column);
    cpu.hooks.delete(column); // Exercise the real framebuffer, including density colours.
    for (let i = 0; i <= 192; ++i) cpu.write(0x42e47b8c + 2*i, 0xffff, 2);
    enabled(3); gains(200000, 200000); cpu.write(scale, 200000);
    write(0x60, 200); write(0x120, 200); write(0x1c0, 64);
    write(4,4,2); write(6,50,2); write(8,81,2); write(10,80,2);
    write(0x0c,40,2); write(0x1c,10,2); write(0x2c4,0); write(0x454,capCount); write(0x38c,64);
    write(0x580,1,1); write(0x671,0,1); write(0x652,0,1); write(0x665,0,1);
    write(0x5f4,1,2); write(0x5f8,1); write(0x600,1); write(0x604,1);
    write(0x7b4,chRaw[0]); write(0x7b8,chRaw[1]); write(0x6fc,capCount);
    wide(0x530,100000000000n); wide(0x590,pixelTime); wide(0x5a0,pixelTime/2n);
    cpu.write(operation,1,1);
    [framebuffer,rowZero,left,right,51,127,0,0,0,0].forEach((v,i)=>cpu.write(context + i*4,v));
    function publish(index) {
        for (const [ch, height] of [[0,12],[1,-4]]) {
            const words = capSource(ch);
            words.fill(200*64);
            words.fill((200+height)*64, index, index+3);
            cpu.run(0x40041094,[ch,0]); // physical ADC source -> active Q6 pair
        }
        write(0x38,1,1); cpu.run(0x4003beb4); // native commit for a new frame
    }
    function chFeature(ch) {
        const words = new Uint16Array(ram, tr[ch]-0x40000000, capCount+1);
        words.set(capWords(ch)); // factory render starts from a fresh projection of the frozen Q6
        cpu.run(0x4003c158,[ch]);
        const x = words.subarray(12,capCount-12).findIndex(v=>v!==200*64);
        assert.ok(x>=0,"Physical pulse must be on screen");
        return x+12;
    }
    function mFeature(heat) {
        write(0x653,heat,1); cpu.write(context + 24,-2);
        lcd.fill(0); cpu.run(paint,[context]);
        for (let x=left; x<=right; ++x)
            for (let y=51; y<rowZero-4; ++y)
                if (lcd[y*1022+x]) return x;
        assert.fail("M pulse must be on screen");
    }
    function features() { return [chFeature(0), chFeature(1), mFeature(0), mFeature(1)]; }
    function event(phase, dx) {
        cpu.write(touch, firstX+dx,2); cpu.write(touch+2,firstY,2);
        if (phase==="press") {
            cpu.write(touch+4,firstX,2); cpu.write(touch+6,firstY,2);
        }
        if (phase==="release") {
            cpu.write(touch+8,firstX+dx,2); cpu.write(touch+10,firstY,2);
        }
        cpu.write(touch+12, phase==="press"?1:phase==="release"?2:0,1);
        cpu.write(touch+13, Number(phase!=="release"),1);
        cpu.write(btn+0xf2, phase==="press"?1:phase==="release"?2:0,1);
        cpu.write(btn+0xf3, Number(phase==="move"),1);
        cpu.run(0x400545f8); // factory plot handler from press through release
    }
    // A trace and H share horizontal panning in the native plot handler. Pin
    // the hit-test result to H so the case is independent of panel cosmetics.
    cpu.hooks.set(0x40069b0c,()=>cpu.write(0x42e68998,1,1));
    // Keep the FPGA not-ready. The stock acquisition loop polls for completion,
    // handles the pending touch, and skips its normal Q6 and metadata commit.
    const fpga = [0x4006338c, 0x4003fa10, 0x40041324, 0x40041a4c];
    for (const addr of fpga) cpu.hooks.set(addr, () => {});
    let polls = 0;
    cpu.hooks.set(0x4003f9d0, () => { ++polls; write(0x38,0,1); });
    cpu.hooks.set(0x40049b08, () => cpu.write(touch+0x15,1,1));
    write(0x550,1,2); write(0x27a,0,1);
    cpu.write(touch+0x17,0,1); // the regular display loop can still repaint
    for (const stopped of [0,1]) {
        write(0x28,0,1); write(0x2aa,0,1); write(0x3c,0,1);
        wide(0x570,3n*pixelTime); publish(64);
        write(0x3c,stopped,1);
        const initial = features(), frozen = capWords(0).slice();
        const label = stopped ? "STOP" : "RUN";
        function expectShift(dx,phase) {
            assert.equal(delay(0x570), BigInt(3+dx)*pixelTime, phase+" H position");
            const [ch1,ch2,brown,heat] = features().map((x,i)=>x-initial[i]);
            assert.equal(ch1,dx,phase+" native CH1"); assert.equal(ch2,dx,phase+" native CH2");
            assert.deepEqual({brown, heat}, {brown: ch1, heat: ch1},
                label + " " + phase + " Math vs physical traces for dx=" + dx);
        }
        event("press",0); expectShift(0,"press");
        for (const dx of [7,15,-9]) {
            event("move",dx); polls = 0;
            cpu.run(0x400419cc); // full ARM dispatcher and stock ready-polling loop
            assert.equal(polls, stopped ? 0 : 2500);
            assert.equal(delay(0x5e0), 3n*pixelTime, "No new Q6 frame to commit");
            assert.deepEqual(capWords(0), frozen);
            expectShift(dx,"move");
        }
        event("release",-9); cpu.write(touch+0x15,0,1);
        expectShift(-9,"release before ADC");
        write(0x3c,0,1);
        publish(64-9); expectShift(-9,"new acquisition");
    }
    for (const addr of [...fpga,0x4003f9d0,0x40049b08,0x40069b0c]) cpu.hooks.delete(addr);
    cpu.hooks.set(column,hook);
}
checkHorizontalDrag();
console.log("Passed continuous H pan against native CH1/CH2, both Math palettes, RUN/STOP, release and new capture.");
