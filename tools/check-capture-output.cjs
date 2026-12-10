// Compare the packaged ARM Capture Output with an electrical reference and the stock CAP reader/DAC.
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
    assert.ok(start >= 0 && end >= 0, "Missing decoder " + first);
    vm.runInContext(html.slice(start, end + last.length), decoder);
}
for (const name of ["ArmCore", "DisplayCPU"])
    load("class " + name + " ", "globalThis." + name + "=" + name + ";");
load("DisplayCPU.prototype.vector=function(w)", "default:return false;}};");
const nm = path.join(root, "local/tools/arm-gnu-15.2.rel1/bin/arm-none-eabi-nm.exe");
const lines = execFileSync(nm, ["-n", path.join(root, "build/math/math.elf")], {encoding:"utf8"}).split(/\r?\n/);
function sym(name) {
    const line = lines.find(line => line.endsWith(" " + name));
    assert.ok(line, "Missing symbol " + name);
    return parseInt(line, 16);
}
const sys = 0x40544e68, cap = sys + 0x3da530, gen = 0x42e3f984;
const time = 10000000, xDiv = 100;
function board(image) {
    const mem = new DataView(new ArrayBuffer(64 * 1024 * 1024));
    new Uint8Array(mem.buffer).set(read(image).subarray(0x51020, 0xe6800));
    const cpu = new decoder.DisplayCPU(mem, new Map());
    cpu.wide = (offset, val) => mem.setBigInt64(sys - 0x40000000 + offset, BigInt(val), true);
    for (const [o,v] of [[4,3],[6,49],[8,200],[10,504],[12,100],[0x1c,xDiv],[0x758,30]]) cpu.write(sys+o,v,2);
    for (const [o,v] of [[0x38c,300],[0x454,500],[0x2c4,100],[0x1c0,64],[0x554,10000],[0x3da544,950]]) cpu.write(sys+o,v);
    cpu.wide(0x590,time);
    return cpu;
}
const { modName } = JSON.parse(read("firmware.json"));
const m = board("build/math/" + modName + ".iso");
const stock = board("local/stock/DPOS350P-FNIRSI-2025619.iso");
const math = sym("capture_output_math"), select = sym("capture_math_selected");
function words(cpu, address, length) {
    return Array.from({length}, (_,i) => cpu.read(address + 2*i, 2));
}
function handles(cpu, left, right) { cpu.write(cap+4,left); cpu.write(cap+8,right); }
function capture(cpu) { return words(cpu, cap+24, cpu.read(cap+12)); }
function enabled(mask) {
    m.write(sys+0x3e,mask&1,1);
    m.write(sys+0x102,mask>>1,1);
}
function input1(i) { return ((i*3)%29 - 14)*81; }
function input2(i) { return ((i*13)%31 - 15)*67 + (i%43 < 6 ? 1300 : -200); }
for (let i=0; i<650; i++) {
    m.write(0x42ac7cf4+2*i,200*64+input1(i),2);
    m.write(0x42b29f44+2*i,315*64+input2(i),2);
}
const cal = sym("math_capture_calibration");
[200000,200,500000,315].forEach((value,i) => m.write(cal+4*i,value));
// Live settings intentionally disagree with the acquisition.
for (const [o,v] of [[0x58,2000],[0x64,620],[0x118,20000000],[0x124,30]]) m.write(sys+o,v);
m.write(sym("math_scale_uv"),2000); m.write(sym("math_zero_y"),473);
function expected(mask, op, step, pan, left, right, base=100, limit=600) {
    const vals=[];
    function pair(i) {
        const a = mask&1 ? input1(i)*200 : 0, b = mask&2 ? input2(i)*500 : 0;
        return [a+b,a-b,b-a][op];
    }
    for (let x=left; x<right; x++) {
        const p=300+(x-100+pan)*step;
        if (!mask) { vals.push(0); continue; }
        if (step < 1) {
            if (p<base || p>=limit) continue;
            const i=Math.floor(p);
            vals.push(pair(i) + (i+1<limit ? Math.trunc((pair(i+1)-pair(i))*(p-i)) : 0));
        } else {
            const start=Math.max(base,Math.ceil(p-step/2)), end=Math.min(limit,Math.ceil(p+step/2));
            if (start>=end) continue;
            let sum=0;
            for (let i=start;i<end;i++) sum+=pair(i);
            vals.push(Math.trunc(sum/(end-start)));
        }
    }
    const low=Math.min(...vals), high=Math.max(...vals);
    return vals.map(v => high===low ? 32768 : Math.round((high-v)*65535/(high-low)));
}
function prepare(mask,op,step,pan,left,right) {
    enabled(mask); m.write(sym("math_operation"),op,1);
    m.wide(0x530,1e10*step);
    m.wide(0x5e0,5*time); m.wide(0x570,(5-pan)*time);
    handles(m,left,right);
    assert.equal(m.run(math),1);
    const got=capture(m);
    assert.deepEqual(got,expected(mask,op,step,pan,left,right),String([mask,op,step,pan,left,right]));
    return got;
}
for (const mask of [0,1,2,3])
    for (const op of [0,1,2])
        for (const [step,pan,l,r] of [[1,0,28,142],[2,12,93,196],[0.5,-9,24,89],[4,-42,0,150]]) {
            m.write(sym("math_trace_hidden_mask"),(op+mask)&3,1);
            prepare(mask,op,step,pan,l,r);
        }
m.write(sym("math_scale_uv"),20000000); m.write(sym("math_zero_y"),60);
const saved=prepare(3,2,1,-17,2,195);
console.log("Passed calibrated paired Q6, all three operations and four channel masks, hidden traces, frozen pan, clipping, averaging and interpolation.");

// The physical source paths use the exact stock columns and their stock averaging.
for (const ch of [0,1]) {
    const first=24, end=79, step=3;
    const raw = i => 64*(170+ch*78+Math.floor((i%33)/3)) + (i*11)%64;
    for (const cpu of [stock,m]) {
        cpu.write(cap,ch,1); handles(cpu,first,end); cpu.write(sys+0x5f8,step);
        for (let i=0;i<650;i++) cpu.write(0x411af3e8+ch*0x927c0+2*i,raw(i),2);
    }
    stock.run(0x40036864);
    m.write(select,0,1);
    m.run(sym("capture_build_payload"));
    const golden = Array.from({length:end-first},(_,j) => {
        const k=300+(first+j-100)*step;
        return 504-Math.floor((raw(k)+raw(k+1)+raw(k+2))/(64*3));
    });
    assert.deepEqual(capture(stock),golden,"Factory CH"+(ch+1));
    assert.deepEqual(capture(m),golden,"Modified CH"+(ch+1));
}
console.log("Passed CH1/CH2 factory ARM byte comparison.");
function nativeRecord(id, data) {
    m.write(sys+0xf9c,id,2); m.write(cap+12,data.length);
    data.forEach((v,i)=>m.write(cap+24+2*i,v,2));
    m.run(0x40036de4);
    m.write(cap+12,0);
    data.forEach((_,i)=>m.write(cap+24+2*i,0xdead,2));
    m.run(0x40036ea4,[id]);
    assert.deepEqual(capture(m),data,"CAP record round trip");
    m.run(0x4004d12c);
    assert.equal(m.read(gen+0x2ef8,2),data.length);
    assert.deepEqual(words(m,gen+0x1f56,data.length),data);
    const midpoint=8123, amplitude=1200;
    m.write(gen+0x2f48,midpoint); m.write(gen+0x2f30,amplitude);
    m.run(0x4004d618);
    const dac=words(m,gen+0xfb6,data.length), lo=Math.min(...data), hi=Math.max(...data);
    for(let i=0;i<dac.length;i++) {
        const target=hi===lo ? midpoint : midpoint-amplitude+(hi-data[i])*(amplitude*2)/(hi-lo);
        assert.ok(Math.abs(dac[i]-target)<=1,"DAC "+i+" got "+dac[i]+" expected "+target);
    }
    m.write(gen+0xfb0,244,2);
    m.run(0x4004d390); // separate GEN window preview buffer
    const genPreview=words(m,gen+0xe,data.length);
    for(let i=0;i<genPreview.length;i++) {
        const target=hi===lo ? 122 : (hi-data[i])*244/(hi-lo);
        assert.ok(Math.abs(genPreview[i]-target)<=1, "GEN preview " + i);
    }
    // Run the real GEN type dispatch, including both resamplers. Use different
    // ADC/DAC lengths and fill the shared stock interpolation scratch with an
    // impossible rail to expose any reads beyond the selected period.
    m.write(gen+0x2efa,14,1); m.write(gen+0x2efc,123456);
    m.write(gen+0x2f58,8192);
    function period(values,n,limit) {
        return Array.from({length:n},(_,i) => {
            const d=Math.max(1,n-1), pos=i*(values.length-1), j=Math.floor(pos/d);
            const rem=pos%d;
            return Math.min(limit,rem ? Math.round((values[j]*(d-rem)+values[j+1]*rem)/d) : values[j]);
        });
    }
    for (const [dacSize,previewSize] of [[2,31],[193,80],[617,193],[2000,1]]) {
        m.write(gen+0x2ef6,dacSize,2); m.write(gen+0xfae,previewSize,2); m.write(gen+0xfb4,1,2);
        for(let i=0;i<2000;i++) m.write(0x416431e8+2*i,65535,2);
        m.run(0x4004d880);
        assert.deepEqual(words(m,gen+0xfb6,dacSize),period(dac,dacSize,16384),"FPGA DAC table for "+id);
        assert.deepEqual(words(m,gen+0xe,previewSize),period(genPreview,previewSize,244),"GEN trace for "+id);
    }
    m.run(0x4003754c,[id]);
    const preview=words(m,sys+0x109688,m.read(sys+0x109684,2));
    assert.equal(preview.length,193);
    assert.deepEqual(capture(m),data,"Browser preserves the selected CAP");
    for (let x=0;x<193;x++) {
        const numer=x*(data.length-1), i=Math.floor(numer/192);
        const v=data[i]+(numer%192 ? Math.trunc((data[i+1]-data[i])*(numer%192)/192) : 0);
        const y=hi===lo ? 69 : 8+Math.floor((v-lo)*122/(hi-lo));
        assert.equal(preview[x],y,"CAP Browser column "+x);
    }
}
nativeRecord(257,saved);
nativeRecord(258,Array(193).fill(32768));
nativeRecord(259,[65535,...Array(191).fill(30000),0]);
nativeRecord(260,[0,65535]);
for(const [j,n] of [3,5,25,317,926,946].entries())
    nativeRecord(261+j,Array.from({length:n},(_,i)=>(i*61283+13)%65536));
m.write(gen+0x2ef8,0,2);
m.write(gen+0xe,0xc0de,2); m.write(gen+0xfb6,0xcafe,2);
m.run(0x4004d390); m.run(0x4004d618);
assert.equal(m.read(gen+0xe,2),0xc0de);
assert.equal(m.read(gen+0xfb6,2),0xcafe);
console.log("Passed native CAP insert/reload, Browser range/flat rendering, GEN copy and DAC amplitude/offset/polarity.");

m.write(select,1,1); m.write(sym("math_enabled"),1,1); enabled(3); m.write(sys+0x454,0);
handles(m,0,200); m.write(cap+12,0x1234);
m.write(0x42e61ff8+0x9f8,2,1);
m.hooks.set(0x4002fcd4,()=>{});
m.hooks.set(0x4002f2bc,()=>{});
m.hooks.set(0x400373e0,()=>assert.fail("Invalid M must not allocate a capture"));
m.hooks.set(0x400367d0,()=>assert.fail("Invalid M must leave handles active"));
m.run(0x40055634);
assert.equal(m.read(cap+12),0,"Failed selection clears length");
assert.equal(m.read(0x42e61ff8+0x9f8,1),0,"Save tap consumed");
// The zero Math trace remains continuous with no physical inputs and no recorded segment.
enabled(0);
assert.equal(m.run(math),1);
assert.deepEqual(capture(m),Array(200).fill(32768));
handles(m,20,20); assert.equal(m.run(math),0);
m.write(sys+8,950,2); handles(m,2,949); assert.equal(m.run(math),0,"Reserve four header words");
handles(m,2,948); assert.equal(m.run(math),1); assert.equal(m.read(cap+12),946);
console.log("Passed native invalid Save, flat no-input state and maximum CAP record bounds.");

// Exercise the native Save handler across the real allocation, append, and
// index functions. Only the two FAT reads/writes and screen invalidation are
// intercepted. Slot stride is in halfwords while file length is in bytes.
const slotCount=500, stride=950, persisted=slotCount/2;
m.write(sys+0x758,slotCount,2); m.write(cap+20,stride);
enabled(0); m.write(sys+8,950,2); handles(m,28,143);
m.hooks.delete(0x400373e0);
let loads, writes, leaves;
for (const addr of [0x40036b00,0x40036bdc]) m.hooks.set(addr,()=>{loads++;});
for (const addr of [0x40036c54,0x40036d10]) m.hooks.set(addr,()=>{writes++;});
m.hooks.set(0x400367d0,()=>{leaves++;});
for(const addr of [0x4003ce50,0x4003cdfc]) m.hooks.set(addr,()=>{});
function disk(slot,id) {
    const off=sys+0xd744+2*stride*slot;
    m.write(off,id>>8,2); m.write(off+2,id&255,2);
}
function fullTable(entries,fill) {
    m.write(sys+0xfa0,entries,2);
    for(let i=0;i<slotCount;i++) {
        m.write(sys+0xfa6+2*i,i<entries ? i+1 : 0,2);
        disk(i,i<fill ? i+1 : 0);
    }
}
function tap(full) {
    loads=writes=leaves=0;
    m.write(select,1,1); m.write(0x42e61ff8+0x9f8,2,1);
    m.run(0x40055634);
    assert.deepEqual([loads,writes,leaves],full?[2,0,0]:[2,2,1]);
}
fullTable(499,0); tap(true); assert.equal(m.read(sys+0xfa0,2),499);
fullTable(230,250); tap(true); assert.equal(m.read(sys+0xfa0,2),230,"No slot in the on-disk prefix");
fullTable(0,249); tap(false);
assert.equal(m.read(sys+0xfa0,2),1);
assert.equal(m.read(sys+0xfa6,2),250,"Skip orphan IDs");
const finalSlot=sys+0xd744+(persisted-1)*stride*2;
assert.deepEqual(words(m,finalSlot,4),[0,250,0,115]);
assert.deepEqual(words(m,finalSlot+8,115),Array(115).fill(32768));
tap(true); assert.equal(m.read(sys+0xfa0,2),1);
assert.deepEqual(words(m,finalSlot+2*stride,4),[0,0,0,0],"No write beyond the actual FAT image");
console.log("Passed last persistent CAP slot, full index, orphan IDs, full data file, no phantom index and no writes on refusal.");
