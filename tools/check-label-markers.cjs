// Compare the marker rasterizer in the installable ISO with the approved
// 90 x 50 LCD crops. Run after build-math.py and build-simulator.py.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { crc32 } = require("node:zlib");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file));
const html = read("local/simulator/FDPOS_Tedval.html").toString();
const decoder = vm.createContext({});
for (const name of ["ArmCore", "DisplayCPU"]) {
    const start = html.indexOf("class " + name + " ");
    const endLine = "globalThis." + name + "=" + name + ";";
    const end = html.indexOf(endLine, start);
    assert.ok(start !== -1 && end !== -1);
    vm.runInContext(html.slice(start, end + endLine.length), decoder);
}

const map = read("build/math/math.map").toString();
function address(name) {
    const row = map.match(new RegExp("^\\s*(0x[0-9a-f]+)\\s+" + name + "\\s*$", "mi"));
    assert.ok(row, "Missing linked symbol " + name);
    return Number(row[1]);
}
const { modName } = JSON.parse(read("firmware.json"));
const image = read("build/math/" + modName + ".iso");
const buf = new ArrayBuffer(64 * 1024 * 1024);
new Uint8Array(buf).set(image.subarray(0x51020, 0xe6800));
const c = new decoder.DisplayCPU(new DataView(buf), new Map());
const ram = 0x40000000, sys = 0x40544e68, back = 0x41bfbf68, width = 1022;
const panel = new Uint16Array(buf, back - ram, width * 600);
const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const blank = 0x1283, empty = bytes(new Uint16Array(panel.length).fill(blank));
const marker = address("math_draw_marker"), strip = address("math_marker_strip") | 1;
const enabled = address("math_enabled"), op = address("math_operation");
const style = address("math_label_variant"), zero = address("math_zero_y");
const scale = address("math_scale_uv"), step = address("math_scale_step");
const levels = [2,5,10,20,50,100,200,500,1000,2000,5000,10000,20000,
    50000,100000,200000,500000,1000000,2000000].map(mV => mV * 1000);

// Golden CRC32s from the approved design, independent of the ARM renderer.
// One pair per scale: M+ then M-, both little-endian RGB565 with the marker at
// x=1, center row 25. The nonblack fill (0x1283) tests the black halo too.
const golden = [
    // A
    [0x80024d5a, 0xdb98519e, 0xcf77e13d, 0x306c15ae, 0x489d762e,
     0x8604d9af, 0xc56234ef, 0xed96ed3a, 0x382df72e, 0x47d10acf,
     0x3f163c21, 0x1f527db7, 0x32cd045d, 0x1dbce603, 0x6d1fde8b,
     0xa7c2354d, 0x06a06167, 0xaaf1dce6, 0x66d131ed],
    // B
    [0xfc274a22, 0x960bd7af, 0x5764436a, 0x4e290b4d, 0x240596c0,
     0xdabb696c, 0x90dfa4af, 0xfaf33922, 0x8d08ec96, 0xedc0ab02,
     0x87ec368f, 0xcf7ef6c2, 0x76207fd9, 0x1c0ce254, 0x3151b68b,
     0x794fe606, 0x13637b8b, 0xe3656133, 0x9f2e493e],
    // C
    [0xe81294f0, 0xad4d4556, 0xb9fe5a24, 0x5ce58924, 0x19ba5882,
     0x6a788f83, 0xad62c027, 0xe83d1181, 0x125189d3, 0x4b325ec5,
     0x0e6d8f63, 0xf4cdbe96, 0x037732e8, 0x4628e34e, 0x6810be5b,
     0xb4adf7ee, 0xf1f22648, 0x67bdbc7c, 0x6fe0a822],
    // D
    [0xf486d00a, 0x7008a9ed, 0x67a386b6, 0xe9210844, 0x262910b6,
     0x99f628a9, 0xb210aa22, 0x2d564562, 0xfa23c30b, 0x44ae4660,
     0xf676ac99, 0xf930668f, 0x67ac3ecf, 0x31e44a22, 0xf3ab75d5,
     0x0572295c, 0xe85b74e2, 0xe67b2542, 0xe67d305d],
    // E
    [0x187b020c, 0xd11a6f34, 0xcb38c327, 0x027154bd, 0x28a974a7,
     0x4e83d68d, 0x0865b565, 0xb645e34a, 0x261d4ee4, 0x8136d2a7,
     0x1a3a418f, 0xf303b2be, 0xa7444717, 0xf8ffc42f, 0x19fe6c2d,
     0xa38d1757, 0x63edde17, 0x4aebb860, 0xae563ecf],
];

c.run(0x4002ccd8); // factory font descriptors
c.write(0x40095498,back);
for (const [offset,v] of [[4,0],[6,48],[8,951],[10,504]]) c.write(sys+offset,v,2);
c.write(enabled,1,1);
c.write(zero,300);
c.write(address("math_trace_hidden_mask"),0,1);

function checkOutside(message) {
    const actual = bytes(panel);
    if (!actual.equals(empty)) {
        const p = panel.findIndex(v => v !== blank);
        assert.fail(message + " stray pixel at " + p%width + "," + Math.floor(p/width));
    }
}
function crop(y) {
    const pixels = new Uint16Array(90 * 50);
    for (let j=0; j<50; ++j) {
        const offset = (y-25+j)*width;
        pixels.set(panel.subarray(offset,offset+90),j*90);
        panel.fill(blank,offset,offset+90);
    }
    return bytes(pixels);
}
function atZero(zoom,operation,label) {
    c.write(op,operation,1);
    panel.fill(blank);
    c.run(marker);
    const a = crop(zoom ? 132 : 300);
    if (zoom) assert.ok(a.equals(crop(385)),label + " unequal Zoom markers");
    checkOutside(label);
    return a;
}
for (let variant=0; variant<5; ++variant) {
    c.write(style,variant,1);
    c.write(scale,levels[0]);
    const seen = new Set();
    for (const zoom of [0,1]) {
        c.write(sys+0x2aa,zoom,1);
        // Sweep up with minus, then back down with plus in Zoom.
        for (let n=0; n<levels.length; ++n) {
            const i = zoom ? levels.length-1-n : n;
            const label = "ABCDE"[variant]+" "+levels[i]/1000+" mV/div Zoom="+zoom;
            assert.equal(c.read(scale),levels[i],label + " V/div step");
            const plus = atZero(zoom,0,label), minus = atZero(zoom,1,label);
            assert.ok(!plus.equals(minus),label + " identical operation signs");
            assert.ok(atZero(zoom,2,label).equals(minus),label + " reverse difference");
            const crc = crc32(minus,crc32(plus));
            assert.equal(crc,golden[variant][i],label + " differs from the accepted marker");
            seen.add(crc);
            c.run(step,[zoom ? 1 : 0]);
        }
    }
    assert.equal(seen.size,levels.length);
    assert.equal(c.read(scale),levels[0],"Return to the lower limit");
}
console.log("PASS 5 marker styles × 19 scales × 3 operations on the main grid and both Zoom panes, including the return sweep.");

// Reconstruct a complete 500 mV marker at each clipped zero. D must move
// its caption above the tip at the lower edge instead of losing pixels.
const reference = new Uint16Array(panel.length);
function compare(label) {
    if (!bytes(panel).equals(bytes(reference))) {
        const p = panel.findIndex((v,i) => v !== reference[i]);
        assert.fail(label + " differs at " + p%width + "," + Math.floor(p/width));
    }
}
const eyes = address("draw_hidden_eyes") | 1, hidden = address("math_trace_hidden_mask");
for (let variant=0; variant<5; ++variant) {
    c.write(style,variant,1);
    c.write(scale,500000);
    c.write(zero,300);
    c.write(sys+0x2aa,0,1);
    const art = atZero(0,1,"reference");
    for (const zoom of [0,1]) for (const bottom of [false,true]) {
        c.write(sys+0x2aa,zoom,1);
        c.write(zero,bottom ? 599 : 0);
        const centers = zoom ? (bottom ? [209,544] : [56,225]) : [bottom ? 544 : 56];
        reference.fill(blank);
        for (const center of centers) for (let i=0; i<90*50; ++i) {
            const color = art.readUInt16LE(i*2);
            if (color===blank) continue;
            const y = Math.floor(i/90)-25;
            const flip = variant===3 && bottom && y>7;
            reference[(center+y-(flip ? 27 : 0))*width+i%90] = color;
        }
        panel.fill(blank);
        c.run(marker);
        compare("Clamped "+"ABCDE"[variant]+" Zoom="+zoom+" bottom="+bottom);
    }

    // Repaint alternate one- and two-column Roll strips. At each step even
    // black outline pixels must be confined to the completed columns.
    c.write(sys+0x2aa,0,1);
    c.write(zero,300);
    panel.fill(blank);
    reference.fill(blank);
    for (let x=1; x<90; ) {
        const last = Math.min(89,x%3===1 ? x : x+1);
        c.run(strip,[x,last]);
        for (let col=x; col<=last; ++col) for (let j=0; j<50; ++j)
            reference[(275+j)*width+col] = art.readUInt16LE((90*j+col)*2);
        compare("Roll "+"ABCDE"[variant]+" x="+x+".."+last);
        x = last+1;
    }

    // With both origins at M, preserve every pixel of both 15 x 9 eyes.
    for (const o of [0x3e,0x102]) c.write(sys+o,1,1);
    for (const o of [0x60,0x120]) c.write(sys+o,251);
    c.write(hidden,3,1);
    for (const zoom of [0,1]) {
        c.write(sys+0x2aa,zoom,1);
        panel.fill(blank);
        c.run(eyes,[0,width-1]);
        const eyePixels = [];
        for (let y=48; y<552; ++y) for (let x=20; x<128; ++x)
            if (panel[y*width+x]===0x8802) eyePixels.push(y*width+x);
        assert.equal(eyePixels.length,110*(zoom+1),"Hidden eyes must stay separate");
        c.run(marker);
        for (const p of eyePixels) assert.equal(panel[p],0x8802,"Label covered an eye");
    }
    c.write(hidden,0,1);
    for (const o of [0x3e,0x102]) c.write(sys+o,0,1);
}
for (const [on,xy,freeze] of [[0,0,0],[1,1,0],[1,0,1]]) {
    c.write(enabled,on,1);
    c.write(sys+0x652,xy,1);
    c.write(0x42e68bc7,freeze,1);
    panel.fill(blank);
    c.run(marker);
    checkOutside("Suppressed Math");
}
console.log("PASS clipped markers, D above the lower limit, partial Roll updates, coincident hidden inputs and suppressed Math.");
