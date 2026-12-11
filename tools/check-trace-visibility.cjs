// Exercise the native painters and trace picker, bypassing R21's accelerated scope renderer.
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
function load(first, last) {
    const start = html.indexOf(first), end = html.indexOf(last, start);
    assert.ok(start !== -1 && end !== -1, "Missing simulator decoder " + first);
    vm.runInContext(html.slice(start, end + last.length), decoder);
}
for (const name of ["ArmCore", "DisplayCPU"])
    load("class " + name + " ", "globalThis." + name + "=" + name + ";");
load("DisplayCPU.prototype.vector=function(w)", "default:return false;}};");

const nm = path.join(root, "local/tools/arm-gnu-15.2.rel1/bin/arm-none-eabi-nm.exe");
const symbols = execFileSync(nm, ["-n", path.join(root, "build/math/math.elf")], {encoding:"utf8"});
function address(name) {
    const row = symbols.split(/\r?\n/).find(line => line.endsWith(" " + name));
    assert.ok(row, "Missing " + name + ". Build the current firmware first.");
    return parseInt(row, 16);
}
const maskAddress = address("math_trace_hidden_mask");
const ram = 0x40000000, sys = 0x40544e68, back = 0x41bfbf68, front = 0x41fb8fe8;
const x0 = 5, y0 = 7, width = 8, height = 12, sweepStart = 2, sweepStep = 2;
const background = 0x24f7, untouched = 0x126b;
function board(image) {
    const buf = new ArrayBuffer(64 * 1024 * 1024);
    new Uint8Array(buf).set(image.subarray(0x51020, 0xe6800));
    const hooks = new Map([
        [0x400632f8, () => {}], [0x4003e6f4, () => {}], // ARM data cache maintenance
        [0x4003df74, c => { c.vd[0] = Math.sqrt(c.vd[0]); }], // library sqrt
    ]);
    const c = new decoder.DisplayCPU(new DataView(buf), hooks);
    for (const [o,v] of [[4,x0],[6,y0],[8,width],[10,height],[0x6f8,sweepStep]])
        c.write(sys+o,v,2);
    for (const [o,v] of [[0x6fc,12],[0x708,3],[0x700,sweepStart]]) c.write(sys+o,v);
    c.write(sys+0x3e,1,1); c.write(sys+0x102,1,1);
    c.write(sys+0x654,48,1);
    c.write(0x40095498,back);
    c.run(0x4005db9c); // stock palettes
    return c;
}
const {modName} = JSON.parse(read("firmware.json"));
const stock = board(read("local/stock/DPOS350P-FNIRSI-2025619.iso"));
const mod = board(read("build/math/" + modName + ".iso"));
assert.equal(mod.read(maskAddress,1),0,"Both traces visible on boot");

// The stock reference for hiding a time trace is an empty intensity plane.
// Feed the modified painter the same nonzero samples for every single mask.
function paint(c, pc, trace, thermal, xy, seed) {
    const hits = 0x400954a4 + trace*0x12be70;
    const density = new Uint16Array(c.m.buffer, hits-ram, width*height);
    density.fill(0);
    for (let x=0; x<width; ++x) density[x*height+trace+2] = seed;
    c.write(sys+0x7b0,30);
    c.write(sys+0x652,xy,1); c.write(sys+0x653,thermal,1);
    const pixels = (address) => new Uint16Array(c.m.buffer,address-ram,1022*(y0+height+2));
    const panel = pixels(back), lcd = pixels(front);
    panel.fill(background); lcd.fill(untouched);
    c.run(pc,[trace]);
    assert.equal(density[2*height+trace+2], seed, "Painter overwrote its intensity plane");
    assert.equal(c.read(sys+0x3e,1),1); assert.equal(c.read(sys+0x102,1),1);
    function region(plane) {
        const out = [];
        for (let y=y0-1; y<=y0+height; ++y)
            out.push(...plane.subarray(1022*y+x0-1,1022*y+x0+width+3));
        return out;
    }
    return {panel:region(panel), lcd:region(lcd), normalization:c.read(sys+0x7b0)};
}
for (const pc of [0x4005ddd4,0x4005df5c]) { // full update and Roll's limited scanout
    for (const thermal of [0,1]) for (const xy of [0,1]) {
        for (const trace of xy ? [0] : [0,1,2,3]) { // XY, normal/overview, detail
            const shown = paint(stock,pc,trace,thermal,xy,210);
            const blank = paint(stock,pc,trace,thermal,xy,0);
            assert.notDeepEqual(shown.panel,blank.panel,"Fixture failed to draw a physical trace");
            if (pc === 0x4005df5c) assert.ok(blank.lcd.includes(background),"Roll did not flush the stripe");
            for (const mask of [0,1,3,2,0]) {
                mod.write(maskAddress,mask,1);
                const hidden = !xy && Boolean(mask & (1 << (trace & 1)));
                const view = paint(mod,pc,trace,thermal,xy,210);
                assert.deepEqual(view,hidden ? blank : shown,`Painter ${pc.toString(16)} trace=${trace} mask=${mask} temp=${thermal} xy=${xy}`);
            }
        }
    }
}

// The fast JS renderer uses sqrt(light/100) and skips zero. Run both ARM
// painters instead. At 210 hits and divisor 30, the solid ramp adds 6 and
// temperature adds 19 (divisor 10). Live Roll always uses index 16 + 5.
mod.write(maskAddress,0,1);
for (const [light, base] of [[0,2],[50,9],[100,24]]) {
    stock.write(sys+0x654,light,1); mod.write(sys+0x654,light,1);
    for (const roll of [false,true]) for (const thermal of [0,1]) for (const trace of [0,1]) {
        const pc = roll ? 0x4005df5c : 0x4005ddd4;
        const label = `Light ${light}% CH${trace+1} temperature=${thermal} Roll=${roll}`;
        const original = paint(stock,pc,trace,thermal,0,210);
        const patched = paint(mod,pc,trace,thermal,0,210);
        assert.deepEqual(patched,original,label);
        const i = roll ? 21 : base + (thermal ? 19 : 6);
        const rgb565 = (i << 5) | (thermal ? 31 : (i >> 1) << (trace ? 0 : 11));
        const pixel = 2*((y0+trace+2)*1022+x0+1+sweepStart);
        assert.equal(stock.read(back+pixel,2),rgb565,label + " palette");
        if (roll) assert.equal(stock.read(front+pixel,2),rgb565,label + " LCD");
    }
}

// The brightness-dependent hit test must see exactly the pixel produced by
// the original Zoom veil, even when one RGB565 component rounds up.
const traceInk=address("math_trace_ink"), veiledInk=address("math_veiled_ink");
stock.run(0x4002ea38,[0xccffffff]);
for (let light=0;light<=100;light++) {
    mod.write(sys+0x654,light,1);
    mod.run(traceInk);
    const ink=mod.r[0], pixel=back+2*(10*1022+8);
    stock.write(pixel,ink,2);
    stock.run(0x4002ea88,[8,10]);
    mod.run(veiledInk,[ink]);
    assert.equal(mod.r[0],stock.read(pixel,2),"Zoom veil at "+light+"%");
}
console.log("PASS M picking colour matches the stock Zoom blend at every slider position.");

// Inspect the real RGB565 pen at the numeric glyph call. Only skip the
// font rasterizers, leaving the factory formatter and pen conversion intact.
for (const c of [stock,mod]) {
    const digits = [];
    c.hooks.set(0x4002ce7c,() => {}); // text
    c.hooks.set(0x4002d6f8,cpu => digits.push(cpu.read(0x42e68660,2))); // number
    const expected = c === stock ? [0xffe0,0x07ff] : [0xffe0,0x07ff,0xbbca];
    for (const light of [0,50,100]) {
        c.write(sys+0x654,light,1);
        digits.length = 0;
        for (let trace=0; trace<expected.length; ++trace) c.run(0x40030af8,[5,6,trace,1]);
        assert.deepEqual(digits,expected,`Measure digit colours at ${light}%`);
    }
    c.hooks.delete(0x4002ce7c); c.hooks.delete(0x4002d6f8);
}
console.log("PASS native Waveform light at 0/50/100%: CH1/CH2 RGB565 and thermal palettes, constant Roll and Measure inks.");

// Inject distances at the four stock probing veneers. The picker itself,
// including both channel enable decisions and cursor priority, runs in ARM.
const drag = 0x42e68998, touch = 0x42e68bb0;
mod.write(touch+4,200,2); mod.write(touch+6,200,2);
mod.write(sys+0x652,0,1);
let calls = [], preferred = 0;
for (let trace=0; trace<4; ++trace) mod.hooks.set(0x40069aec+8*trace,c => {
    calls.push(trace);
    c.write(drag+0x38+4*trace,trace === preferred ? 1 : 50+trace);
});
for (const zoom of [0,1]) for (const enabled of [0,1,2,3]) for (const mask of [0,1,2,3]) {
    mod.write(sys+0x2aa,zoom,1);
    mod.write(sys+0x3e,enabled&1,1); mod.write(sys+0x102,enabled>>1,1);
    mod.write(maskAddress,mask,1);
    const visible = (zoom ? [0,1,2,3] : [0,1]).filter(tr => enabled & ~mask & (1 << (tr&1)));
    for (preferred=0; preferred<4; ++preferred) {
        calls = []; mod.run(0x40069b0c);
        assert.deepEqual(calls.sort(),visible);
        const target = visible.includes(preferred) ? preferred : visible[0];
        assert.equal(mod.read(drag,1),target === undefined ? 0 : 3+target);
    }
}
mod.write(sys+0x652,1,1); mod.run(0x40069b0c);
assert.equal(mod.read(drag,1),13,"XY drag must remain active with both sources hidden");
console.log("PASS native visibility: factory pixels and normalization for ordinary/Zoom/temperature/Roll, XY composite, Roll LCD flush, sample density, and hidden-body picking.");

// Issue #1: send touch samples to the actual scope-window handler. Only the
// RGB565 pixel at first contact is synthetic; the picker, button, gesture and
// time offset updates all execute in the firmware.
function checkMathOnlyGestures() {
    const guest = board(read("build/math/" + modName + ".iso"));
    const handler = address("math_plot_touch"), zero = address("math_zero_y");
    const plotButton = 0x42e61ff8 + 0xf2;
    const setTime = (offset, t) => guest.m.setBigInt64(sys - ram + offset, t, true);
    const time = offset => guest.m.getBigInt64(sys - ram + offset, true);
    const mainStart = -6900000000n, detailStart = -4800000000n;
    const mainStep = 100000n, detailStep = 50000n;
    for (const [offset, value] of [[4,0],[6,50],[8,950],[10,450],[0x24,430],[0x26,475]])
        guest.write(sys + offset, value, 2);
    for (const [offset, value] of [[2,0],[4,50],[6,950],[8,500]])
        guest.write(plotButton + offset, value, 2);
    guest.write(sys + 0x580, 1, 1);
    guest.write(sys + 0x654, 50, 1); // synthetic 0xbbca contact below
    guest.write(maskAddress, 3, 1);
    guest.write(address("math_enabled"), 1, 1);
    guest.write(sys + 0x60, 181);
    guest.write(sys + 0x120, 313);
    setTime(0x590, mainStep); setTime(0x5a0, detailStep);
    guest.write(drag + 4, 8); // native hit radius for cursor lines
    // Observe the stock timebase commands reached on a tap. Only suppress the
    // resulting FPGA reconfiguration in this isolated gesture fixture.
    const taps = [];
    guest.hooks.set(0x4003bdb0, () => taps.push("full"));
    guest.hooks.set(0x4004245c, () => taps.push("zoom"));
    guest.hooks.set(0x4003a654, () => {});
    const x = 340;
    for (const [view, y] of [["full",273],["detail",335],["overview",121]]) {
        guest.write(sys + 0x2aa, Number(view !== "full"), 1);
        for (const onMath of [false, true]) {
            const pixel = front + 2 * (y * 1022 + x);
            guest.write(pixel, onMath ? 0xbbca : 0, 2);
            const label = view + (onMath ? " on M" : " on blank grid");
            function contact(phase, dx, dy) {
                guest.write(touch, x + dx, 2); guest.write(touch + 2, y + dy, 2);
                if (phase) {
                    const point = phase === 1 ? 4 : 8;
                    guest.write(touch + point, x + dx, 2);
                    guest.write(touch + point + 2, y + dy, 2);
                }
                guest.write(touch + 12, phase, 1);
                guest.write(touch + 13, Number(phase !== 2), 1);
                guest.run(handler);
            }
            setTime(0x570, mainStart); setTime(0x578, detailStart);
            guest.write(zero, 270);
            contact(1, 0, 0);
            // Reverse horizontally and drift vertically after the first move.
            for (const [phase, dx, dy] of [[0,27,0],[0,-16,9],[2,-16,9]]) {
                contact(phase, dx, dy);
                assert.equal(time(0x570), view === "full" ? mainStart + BigInt(dx)*mainStep : mainStart,
                    label + " main delay at dx=" + dx);
                const detailDelta = view === "detail" ? BigInt(dx)*detailStep :
                    view === "overview" ? -BigInt(dx)*mainStep : 0n;
                assert.equal(time(0x578), detailStart + detailDelta, label + " detail delay at dx=" + dx);
                assert.equal(guest.read(zero), 270, label + " changed M origin on horizontal drag");
            }
            contact(1, 0, 0); contact(0, 0, 18); contact(2, 0, 18);
            const delta = view === "full" ? 18 : view === "detail" ? 27 : 54;
            assert.equal(guest.read(zero), onMath ? 270 + delta : 270, label + " vertical drag");
            assert.equal(guest.read(sys + 0x60), 181, label + " moved hidden CH1");
            assert.equal(guest.read(sys + 0x120), 313, label + " moved hidden CH2");
            assert.equal(guest.read(sys + 0x3e, 1), 1); assert.equal(guest.read(sys + 0x102, 1), 1);

            taps.length = 0;
            guest.write(0x42e68cd8, 1000);
            contact(1, 0, 0); contact(0, 0, 0);
            guest.write(0x42e68cd8, 1100);
            contact(2, 0, 0);
            assert.deepEqual(taps, [view === "full" ? "full" : "zoom"], label + " lost a stationary tap");

            // A cursor at the first contact still owns the entire gesture.
            if (view === "overview") continue; // stock X readouts live in the detail pane
            guest.write(sys + 0x802, 1, 1);
            guest.write(sys + 0x808, x); guest.write(sys + 0x80c, x + 120);
            setTime(0x570, mainStart); setTime(0x578, detailStart);
            contact(1, 0, 0); contact(0, 19, 0); contact(2, 19, 0);
            assert.equal(guest.read(sys + 0x808), x + 19, label + " lost the X cursor");
            assert.equal(time(0x570), mainStart); assert.equal(time(0x578), detailStart);
            guest.write(sys + 0x802, 0, 1);
        }
    }
}
checkMathOnlyGestures();
console.log("PASS native Math-only panning on the full grid, Zoom detail and overview, including vertical M drags, stock taps and cursor priority.");
