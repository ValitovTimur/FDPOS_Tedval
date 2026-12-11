// Run the Measure arithmetic from the packaged image against controlled Q6 data.
// All twelve signed outputs are tested before formatting or LCD clipping.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file));
const html = read("local/simulator/FDPOS_Tedval.html").toString();
const decoder = vm.createContext({});
for (const name of ["ArmCore", "DisplayCPU"]) {
    const start = html.indexOf("class " + name + " ");
    const tail = "globalThis." + name + "=" + name + ";";
    const end = html.indexOf(tail, start);
    assert.ok(start !== -1 && end !== -1);
    vm.runInContext(html.slice(start, end + tail.length), decoder);
}

const map = read("build/math/math.map").toString();
function address(name) {
    const entry = map.match(new RegExp("^\\s*(0x[0-9a-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(entry, "Missing " + name);
    return Number(entry[1]);
}
const { modName } = JSON.parse(read("firmware.json"));
const buf = new ArrayBuffer(64 * 1024 * 1024);
new Uint8Array(buf).set(read("build/math/" + modName + ".iso").subarray(0x51020, 0xe6800));
const ram = 0x40000000, sys = 0x40544e68, output = 0x43200000;
const mem = new DataView(buf), cpu = new decoder.DisplayCPU(mem, new Map());
const set = (off, value, size = 4) => cpu.write(sys + off, value, size);
const wide = (off, value) => mem.setBigInt64(sys - ram + off, BigInt(value), true);
const fn = address("math_measure_values"), op = address("math_operation");
const cal = address("math_capture_calibration"), hidden = address("math_trace_hidden_mask");
const first = new Uint16Array(buf, 0x42ac7cf4 - ram, 201000);
const second = new Uint16Array(buf, 0x42b29f44 - ram, 201000);
const empty = Array(12).fill(0);
function setup(mask, gain1 = 500000, gain2 = 200000) {
    set(0x3e, mask & 1, 1);
    set(0x102, mask >>> 1, 1);
    [gain1, 234, gain2, 315].forEach((value,i) => cpu.write(cal + 4*i, value));
}
function measure(operation = 0) {
    cpu.write(op, operation, 1);
    const data = new BigInt64Array(buf, output - ram, 13);
    data.fill(-777n);
    cpu.run(fn, [output], 100000000);
    assert.equal(data[12], -777n, "Write outside the 12 readings");
    return Array.from(data.subarray(0, 12), Number);
}
function input(index, a, b) {
    first[index] = 234*64 + a;
    second[index] = 315*64 + b;
}
function close(a, b, tol, label) {
    assert.ok(Math.abs(a-b) <= tol, label + ": got " + a + ", expected " + b + " ±" + tol);
}
function square(mask, operation, rate) {
    const m = measure(operation);
    // The high part of CH1 and CH2 lasts ten samples. Subtraction can
    // reverse the pulse polarity, so T+ is not always ten samples.
    const expected = (a,b) => [a+b, a-b, b-a][operation];
    const x = expected(mask&1 ? 60000 : 0, mask&2 ? 100000 : 0);
    const y = expected(mask&1 ? -30000 : 0, mask&2 ? -20000 : 0);
    const max = Math.max(x,y), min = Math.min(x,y), high = x > y ? 10 : 30;
    assert.deepEqual(m.slice(0,3), [max,min,(x+3*y)/4]);
    close(m[3], Math.sqrt((x*x+3*y*y)/4), 1, "RMS");
    assert.deepEqual(m.slice(4,6), [max >= -min ? max : min, max-min]);
    if (mask) {
        const period = Math.round(40e15/rate), positive = Math.round(high*1e15/rate);
        assert.deepEqual(m.slice(6), [Math.round(rate/40),period,positive,period-positive,high*250,10000-high*250]);
    } else assert.deepEqual(m, empty);
}

// One sample per column, a nonzero segment start and deliberate guard values.
set(8,201,2); set(0x0c,100,2); set(0x1c,10,2); set(0x20,50,2);
set(0x1c0,64); set(0x2c4,100); set(0x454,400); set(0x38c,199);
wide(0x530,1e9); wide(0x590,1e7);
cpu.write(address("math_scale_uv"), 2000);
first.fill(65535); second.fill(65535);
for (let i=0; i<200; i++) {
    const pos = (i+37)%40 < 10;
    input(i+100,(pos ? 6 : -3)*64,(pos ? 25 : -5)*64);
    input(i+300,26*64,0);
}
for (const mask of [0,1,2,3]) {
    setup(mask);
    for (const operation of [0,1,2]) {
        cpu.write(hidden, (operation+mask)&3, 1);
        square(mask, operation, 1e9);
    }
}
console.log("PASS twelve Measure fields, all operations, physical enable masks and hidden inputs.");

set(0x3c,1,1); set(0x2aa,1,1);
set(0x60,11); set(0x120,455); set(0x50,2000); set(0x110,20000000);
cpu.write(address("math_scale_uv"), 2000000000);
cpu.write(address("math_zero_y"), 72);
wide(0x578,-2000000000); wide(0x5a0,5000000);
square(3,1,1e9);
wide(0x570,-2000000000);
assert.deepEqual(measure(), [260000,260000,260000,260000,260000,0,...empty.slice(6)]);
wide(0x570,5000000000);
assert.deepEqual(measure(), empty);
wide(0x570,0); set(0x3c,0,1); set(0x2aa,0,1);
set(0x1c,95,2);
for (const [rate,time] of [[19000000000000,5000],[1900,50000000000000]]) {
    wide(0x530,rate); wide(0x590,time);
    square(3,0,rate);
}
set(0x1c,10,2); wide(0x530,1e9); wide(0x590,1e7);
set(0x28,1,1); set(0x6fc,3);
assert.deepEqual(measure(), [-50000,-50000,-50000,50000,-50000,0,...empty.slice(6)]);
set(0x6fc,0); assert.deepEqual(measure(),empty);
set(0x28,0,1);
assert.deepEqual(measure(1).slice(0,2),[-10000,-40000]);
console.log("PASS STOP pan, calibration, Zoom, Roll prefix, no data, DC, 19 Gsample/s and 50 s/div.");

setup(3,200000,500000);
for (let i=0; i<200; i++) {
    const a = Math.round(640*Math.sin(2*Math.PI*i/40));
    input(i+100,5*a,2*a);
}
assert.deepEqual(measure(1),empty);
assert.deepEqual(measure(2),empty);
const sine = measure();
assert.deepEqual(sine.slice(0,3),[400000,-400000,0]);
close(sine[3],400000/Math.SQRT2,200,"sine RMS");
assert.deepEqual(sine.slice(4),[400000,800000,25000000,40000000,20000000,20000000,5000,5000]);

// A single transition is not evidence of a period. Continue reporting
// electrical measurements over the available samples in this case.
setup(1);
for (let i=0; i<200; i++) input(100+i, i<100 ? -128 : 128, 0);
assert.deepEqual(measure(),[20000,-20000,0,20000,20000,40000,...empty.slice(6)]);

// The very slow end of the range can exceed 10^14 ps for both period
// and pulse width. Keep the unformatted values intact for the display code.
set(0x2c4,0); set(0x454,950); set(8,951,2); set(0x0c,475,2);
set(0x38c,474); set(0x1c,95,2); wide(0x530,1900); wide(0x590,50000000000000);
for (let i=0; i<950; i++) input(i, (i+360)%380 < 95 ? 192 : -64, 0);
assert.deepEqual(measure().slice(6),[5,200000000000000,50000000000000,150000000000000,2500,7500]);
console.log("PASS single transition, positive Vp tie, 200-second period and 150-second low time.");
set(8,201,2); set(0x0c,100,2); set(0x1c,10,2); wide(0x530,1e9);

const scale = address("measure_scale_safe");
function scaled(kind,value,expected) {
    const n = BigInt(value);
    const args = [kind,0,Number(n & 0xffffffffn),Number(n >> 32n),output,output+8,output+12];
    new Uint8Array(buf,output-ram,16).fill(0xcc);
    // The guest runner initializes registers only. Pass pointers on the
    // stack exactly like the real caller of the stock formatter.
    const trampoline = 0x40000000;
    cpu.hooks.set(trampoline, c => {
        for(let i=4; i<7; ++i) c.write(c.r[13]+4*(i-4),args[i]);
        c.resumeAt=scale;
    });
    cpu.run(trampoline,args.slice(0,4));
    cpu.hooks.delete(trampoline);
    assert.deepEqual([Number(mem.getBigInt64(output-ram,true)),cpu.read(output+8),cpu.read(output+12)],expected);
}
scaled(8,100000000000000,[100,0,4]);
scaled(9,123456000000000,[1235,1,4]);
scaled(10,150000000000000,[150,0,4]);
scaled(8,25000000,[25,0,2]);
scaled(7,40000000,[40,0,2]);
scaled(6,640000,[640,0,1]);
console.log("PASS stock SI delegation and M-only formatting at and above 100 seconds.");

// The first and last samples must straddle only the actual on-screen extent.
// Fractional steps and subpixel delays must be clipped before integer rounding.
set(0x2c4,100); set(0x454,200); set(0x38c,199);
set(0x3c,1,1); wide(0x530,5e8); wide(0x590,1e7);
for (let i=100;i<300;i++) input(i,(i-200)*64,0);
assert.deepEqual(measure().slice(0,3),[490000,-500000,-5000]);
wide(0x570,7500000);
assert.deepEqual(measure().slice(0,3),[480000,-510000,-15000]);
// With no sample boundary in the visible interval, the frozen display is
// the interpolated line. A 1/512 step and -255.5 columns of main delay
// give endpoints at 199+156.5/512 and 199+355.5/512 on the ramp.
wide(0x530,1953125);wide(0x570,-2555000000);
const ramp = measure();
assert.deepEqual(ramp.slice(0,3),[-3057,-6943,-5000]);
close(ramp[3],Math.sqrt(5000**2+(10000*199/512)**2/12),1,"sub-sample RMS");
assert.deepEqual(ramp.slice(6),empty.slice(6));
wide(0x570,0);set(0x3c,0,1);wide(0x530,1e9);

// A 201000-word record with both probes at maximum gain would overflow
// any direct sum of unscaled squares. Exercise both ends of each buffer.
setup(3,2000000000,2000000000);
set(0x2c4,0); set(0x454,201000); set(0x38c,99*1005+502);
wide(0x590,10050000000);
for (let i=0; i<201000; i++) {
    const v = ((i+1)%100 < 50 ? 200 : -200)*64;
    input(i,v,v);
}
const extreme = measure();
assert.deepEqual(extreme.slice(0,3), [16000000000,-16000000000,0]);
close(extreme[3],16000000000,5000,"maximum record RMS");
assert.deepEqual(extreme.slice(4),[16000000000,32000000000,10000000,100000000,50000000,50000000,5000,5000]);
// 19 Gsample/s at a 1 us/div main timebase with a 10-div grid spans
// 190000 samples. Padding on both sides must not contribute to extrema.
set(8,951,2); set(0x0c,475,2); set(0x1c,95,2);
set(0x38c,100400); wide(0x530,19000000000000); wide(0x590,1000000);
input(5499,300*64,300*64); input(195500,300*64,300*64);
const fast = measure();
assert.deepEqual(fast.slice(0,6),extreme.slice(0,6));
assert.deepEqual(fast.slice(6),[190000000000,5263,2632,2631,5000,5000]);
console.log("PASS cancellation, coherent sine, RMS, both 2000 V/div probes and 201000 sample pairs.");

// Collect the rectangles painted by both ARM entry points. The menu and
// glyph paths are covered by test-measure.cjs. Here only the drawing calls
// are intercepted, so every channel mask and every list length can run.
function checkZoomSpacing() {
    const order=address("measure_order"), draw=address("measure_panel_draw");
    const cursor=address("cursor_background");
    cpu.write(address("math_enabled"),1,1);
    set(6,48,2); set(0x2aa,1,1); set(0x803,1,1); set(0x29,0,1);
    for(const pc of [fn,0x4002ea38,0x40030af8,0x4002ce7c,0x4002eba8,0x40031710])
        cpu.hooks.set(pc,()=>{});
    let rects=[];
    cpu.hooks.set(0x4002ecc4,g=>rects.push(Array.from(g.r.slice(0,4))));
    // Always include an M reading. Other selections follow the native order.
    const physical=[...Array.from({length:12},(_,i)=>i+1),...Array.from({length:12},(_,i)=>-1-i)];
    const ids=[13,...physical,...Array.from({length:11},(_,i)=>14+i)];
    for(let n=1;n<=36;n++)for(const x of [0,1])for(let mask=0;mask<4;mask++){
        for(let i=0;i<36;i++) cpu.write(order+i,i<n?ids[i]:0,1);
        for(let i=0;i<24;i++) set(0x880+2*i,i<n-1?physical[i]:0,2);
        set(0x802,x,1);set(0x3e,mask&1,1);set(0x102,mask>>1,1);
        const context="count="+n+" X="+x+" mask="+mask;
        rects=[];cpu.run(draw);
        const cells=rects;
        assert.equal(cells.length,n,context);
        rects=[];cpu.run(cursor,[1,217,25,output]);
        const end=rects.at(-1)[1]+rects.at(-1)[3];
        const wide=cells.slice(0,24), top=wide.at(-1)[1];
        assert.ok(top-end>=6,context+" cursor gap "+(top-end));
        assert.ok(551-cells[0][1]-cells[0][3]>=6,context+" frame clearance");
        if(mask===3 && (n>6||!x)){
            assert.equal(top-end,6,context+" below cursors");
            assert.equal(551-cells[0][1]-cells[0][3],6,context+" above grid border");
        }
        for(const [i,[left,y,,height]] of cells.entries()){
            assert.equal(left,i<24?11+155*(i%6):152+130*(i%6),context);
            assert.ok(height>=22&&height<=24,context);
            if(i>=6)assert.equal(y+height,cells[i-6][1],context+" row seam");
        }
    }
}
checkZoomSpacing();
console.log("PASS 288 ARM Zoom layouts: 1..36 readings, Y and X+Y, all four physical input masks.");
