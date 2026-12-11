// Exercise stock, v0.1.15, v0.1.16 and current ARM images against the same SPI sectors.
// Only the flash transport and unrelated calibration/hardware work are replaced.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file));
const player = read("local/simulator/DPOS350P-JS-0.7.23-R21.html").toString();
const emulator = vm.createContext({});
for (const name of ["ArmCore", "DisplayCPU"]) {
    const start = player.indexOf("class " + name + " ");
    const exportLine = "globalThis." + name + "=" + name + ";";
    const end = player.indexOf(exportLine, start);
    assert.ok(start !== -1 && end !== -1, "Missing " + name);
    vm.runInContext(player.slice(start, end + exportLine.length), emulator);
}

const vectorStart = player.indexOf("DisplayCPU.prototype.vector=function(w)");
const vectorEnd = "default:return false;}};";
assert.ok(vectorStart >= 0 && player.includes(vectorEnd, vectorStart));
vm.runInContext(player.slice(vectorStart, player.indexOf(vectorEnd, vectorStart) + vectorEnd.length), emulator);

const nm = path.join(root, "local/tools/arm-gnu-15.2.rel1/bin/arm-none-eabi-nm.exe");
const symbolTable = execFileSync(nm, ["-n", path.join(root, "build/math/math.elf")], {encoding: "utf8"});
function symbol(name) {
    const line = symbolTable.split(/\r?\n/).find(row => row.endsWith(" " + name));
    assert.ok(line, "Missing mod symbol " + name);
    return parseInt(line, 16);
}
const mathFields = [
    ["math_enabled", 1], ["math_operation", 1], ["math_trace_hidden_mask", 1],
    ["math_scale_uv", 4], ["math_zero_y", 4], ["math_label_variant", 1],
].map(([name, size]) => [symbol(name), size]);
const factoryMath = [0, 1, 0, 0, 300, 0];
const scales = [0, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000,
    2000000, 5000000, 10000000, 20000000, 50000000, 100000000, 200000000, 500000000,
    1000000000, 2000000000];
const ram = 0x40000000, sys = 0x40544e68;
const selector = sys + 0x7c0, cursor = 0x4091f38c, sectorSize = 4096;
const slotAddress = slot => 0x1fa000 - (slot - 1) * sectorSize;
const eAddress = 0x1f5000, fAddress = 0x1f3000;
const saveSlot = 0x4004435c, readSlot = 0x400443d4, loadAll = 0x40044794;
const nativeSize = 317, extensionOffset = 0xff0, labelOffset = extensionOffset - 8;
const watchdog = new Error("Hardware watchdog reset");

function newBoard(iso, flash = new Map()) {
    assert.equal(iso.toString("ascii", 0x51004, 0x5100c), "eGON.EXE");
    const buffer = new ArrayBuffer(64 * 1024 * 1024);
    const memory = Buffer.from(buffer);
    iso.copy(memory, 0, 0x51020, 0xe6800);
    const reads = [], writes = [];
    const board = {flash, memory, reads, writes, failRead: false};
    const hooks = new Map();
    hooks.set(0x40043620, cpu => {
        const [device, address, dest, length] = cpu.r;
        assert.equal(device, 0);
        reads.push(address);
        const data = flash.get(address) || Buffer.alloc(length, 0xff);
        if (board.failRead) {
            // A transport failure can leave part of the shared scratch page stale.
            data.copy(memory, dest - ram, 0, 2);
            cpu.r[0] = 0xffffffff;
        } else {
            assert.equal(data.length, length);
            data.copy(memory, dest - ram);
            cpu.r[0] = 0;
        }
    });
    hooks.set(0x40043874, cpu => {
        const [device, address, src, length] = cpu.r;
        assert.equal(device, 0);
        assert.equal(length, sectorSize);
        assert.equal(address % sectorSize, 0);
        writes.push(address);
        flash.set(address, Buffer.from(memory.subarray(src - ram, src - ram + length)));
    });
    // Avoid millions of interpreted stores on each complete cold boot.
    hooks.set(0x400356e4, cpu => {
        const [dest, value, length] = cpu.r;
        memory.fill(value & 255, dest - ram, dest - ram + length);
    });
    // Calibration, language record B and generator/FFT records have separate sectors.
    // Keep the entire native E -> F -> user slot chain live in settings_load_all.
    for (const pc of [0x40043ab4, 0x400446b4, 0x40043a0c, 0x40044760, 0x40043d88, 0x40043c9c])
        hooks.set(pc, () => {});
    hooks.set(0x40067574, () => { throw watchdog; });
    const cpu = new emulator.DisplayCPU(new DataView(buffer), hooks);
    cpu.run(0x4003efac); // real factory_defaults, also initialises the slot address table
    return Object.assign(board, {cpu});
}
function setMath(cpu, state) {
    mathFields.forEach(([address, width], i) => cpu.write(address, state[i], width));
}
function getMath(cpu) {
    return mathFields.map(([address, width]) => cpu.read(address, width));
}
function setNative(cpu, i) {
    cpu.write(sys + 0x3e, i % 2, 1);
    cpu.write(sys + 0x102, (i + 1) % 2, 1);
    cpu.write(sys + 0x60, 210 + 5 * i);
    cpu.write(sys + 0x120, 310 + 7 * i);
    cpu.write(sys + 0x653, i % 2, 1);
}
function getNative(cpu) {
    return [cpu.read(sys + 0x3e, 1), cpu.read(sys + 0x102, 1),
        cpu.read(sys + 0x60), cpu.read(sys + 0x120), cpu.read(sys + 0x653, 1)];
}
function useSlot(cpu, operation, slot) {
    cpu.write(selector, slot, 1);
    cpu.run(operation);
}
function resign(record) {
    let hash = 0x811c9dc5;
    for (const octet of record.subarray(0, 12)) hash = Math.imul(hash ^ octet, 0x01000193);
    record.writeUInt32LE(hash >>> 0, 12);
}
function fieldRecord(slot, [enabled, op, hidden, scale, zero]) {
    const record = Buffer.alloc(16);
    record.write("FDMC", "ascii");
    record[4] = 1;
    record[5] = slot;
    record[6] = enabled | (op << 1) | (hidden << 3);
    assert.ok(scales.includes(scale));
    record[7] = scales.indexOf(scale);
    record.writeUInt16LE(zero, 8);
    resign(record);
    return record;
}

function extensions(slot, state) {
    const math = fieldRecord(slot, state), label = Buffer.from([0x4d, 0x4c, 1, state[5], 0, 0, 0, 0]);
    label.writeUInt32LE((label.readUInt32LE(0) ^ math.readUInt32LE(12)) >>> 0, 4);
    return Buffer.concat([label, math]);
}

const orderOffset = labelOffset - 44, nativeList = sys + 0x880, orderBase = symbol("measure_order");
const sync = symbol("measure_sync") | 1, toggle = symbol("measure_toggle") | 1;
const visible = symbol("measure_visible") | 1, visibleBuffer = 0x43000000;
const defaultList = [7, 6, 3, 4, 5, 2];
const fullList = Array.from({length: 12}, (_, i) => [i+1, 13+i, -1-i]).flat();
const orders = [[-8, 24, 2, 19, -4], [6, -6, 18, 4, -4, 16], fullList, [14, 17], []];
const physical = ids => ids.filter(id => id <= 12);

function orderRecord(slot, state, ids) {
    const record = Buffer.alloc(44);
    record.set([0x4d, 0x4f, 1, slot]);
    record.set(ids, 4);
    let hash = 0x811c9dc5;
    for (const octet of record.subarray(0,40)) hash = Math.imul(hash ^ octet, 0x01000193);
    record.writeUInt32LE((hash ^ fieldRecord(slot, state).readUInt32LE(12)) >>> 0,40);
    return record;
}
function writePhysical(cpu, ids) {
    const list = physical(ids);
    for (let i=0; i<24; i++) cpu.write(nativeList+2*i, list[i] || 0, 2);
}
function checkPhysical(cpu, ids, label) {
    const list = physical(ids);
    for (let i=0; i<24; i++)
        assert.equal(cpu.read(nativeList+2*i,2)<<16>>16, list[i] || 0, label + " physical " + i);
}
function checkOrder(cpu, ids, label) {
    const show = cpu.read(mathFields[0][0],1) ? ids : physical(ids);
    assert.equal(cpu.run(visible,[0]), show.length, label + " visible count");
    cpu.write(visibleBuffer+36, 0x7f, 1);
    assert.equal(cpu.run(visible,[visibleBuffer]), show.length, label + " copied count");
    assert.equal(cpu.read(visibleBuffer+36,1), 0x7f, label + " end sentinel");
    for (let i=0; i<36; i++) {
        assert.equal(cpu.read(orderBase+i,1)<<24>>24,ids[i] || 0,label + " merged " + i);
        if (i<show.length) assert.equal(cpu.read(visibleBuffer+i,1)<<24>>24,show[i],label + " screen " + i);
    }
    checkPhysical(cpu, ids, label);
    assert.equal(cpu.read(sys+0x800,1), ids.filter(v => v>0 && v<=12).length);
    assert.equal(cpu.read(sys+0x801,1), ids.filter(v => v<0).length);
}
function selectOrder(cpu, ids) {
    cpu.run(sync);
    for (let i=0; i<36 && cpu.read(orderBase,1); i++) cpu.run(toggle,[cpu.read(orderBase,1)<<24>>24]);
    checkOrder(cpu, [], "cleared");
    for (const id of ids) cpu.run(toggle,[id]);
    checkOrder(cpu, ids, "selected");
}

const {modName} = JSON.parse(read("firmware.json"));
const originalIso = read("local/stock/DPOS350P-FNIRSI-2025619.iso");
const modifiedIso = read("build/math/" + modName + ".iso");
const stock = newBoard(originalIso), mod = newBoard(modifiedIso);
const profiles = [
    [0, 2, 1, 2000, 52, 4], [1, 1, 3, 500000, 361, 2], [1, 0, 2, 2000000000, 430, 3],
    [0, 1, 0, 0, 300, 1], [1, 2, 0, 100000000, 551, 0],
];
// Cross-check the two stock counters against real add/remove handlers.
// The original full-list removal zeros item 24 before shifting the tail.
const stockCounts = () => [0,1].map(ch => stock.cpu.read(sys + 0x800 + ch,1));
assert.deepEqual(stockCounts(),[6,0]);
stock.cpu.run(0x40030060,[1,7]);
assert.deepEqual(stockCounts(),[6,1]);
stock.cpu.run(0x400300e8,[1,7]);
assert.deepEqual(stockCounts(),[6,0]);
for (const ch of [0,1]) for (let k=1; k<=12; k++) stock.cpu.run(0x40030060,[ch,k]);
assert.deepEqual(stockCounts(),[12,12]);
stock.cpu.run(0x400300e8,[0,7]);
assert.deepEqual(stockCounts(),[11,12]);
assert.equal(stock.cpu.read(nativeList+2*22,2),0,"Expected stock loss of the last measurement");
stock.cpu.run(0x4003efac);
checkOrder(mod.cpu, defaultList, "factory");
for (const list of [physical(fullList), fullList]) {
    selectOrder(mod.cpu, list);
    let order = list.slice();
    for (const id of [1,-4,-12,6]) {
        mod.cpu.run(toggle,[id]);
        order = order.filter(v => v !== id);
        checkOrder(mod.cpu,order,"full removal " + id);
        mod.cpu.run(toggle,[id]);
        order.push(id);
        checkOrder(mod.cpu,order,"append " + id);
    }
    for (const bad of [0,-13,25,127,-128]) mod.cpu.run(toggle,[bad]);
    checkOrder(mod.cpu,order,"invalid taps");
}
selectOrder(mod.cpu, orders[1]);
mod.cpu.write(mathFields[0][0], 0, 1);
mod.cpu.run(toggle, [-6]);
mod.cpu.run(toggle, [-6]);
const whileOff = [6,18,4,-4,16,-6];
checkOrder(mod.cpu,whileOff,"Math off");
mod.cpu.write(mathFields[0][0],1,1);
checkOrder(mod.cpu,whileOff,"Math on after edits");
console.log("PASS Interleaved order, Math off/on, reselect, full 24 and 36 removals and native counts.");

const native = [];
for (let slot = 1; slot <= 5; slot++) {
    for (const board of [stock, mod]) {
        setNative(board.cpu, slot);
        if (board === mod) {
            setMath(mod.cpu, profiles[slot - 1]);
            selectOrder(mod.cpu, orders[slot - 1]);
        } else writePhysical(stock.cpu, orders[slot - 1]);
        useSlot(board.cpu, saveSlot, slot);
        assert.equal(board.cpu.read(cursor), nativeSize, "Stock serializer cursor after slot " + slot);
    }
    const original = stock.flash.get(slotAddress(slot)), modified = mod.flash.get(slotAddress(slot));
    assert.deepEqual(modified.subarray(0, orderOffset), original.subarray(0, orderOffset));
    assert.deepEqual(modified.subarray(orderOffset,labelOffset),orderRecord(slot,profiles[slot-1],orders[slot-1]));
    assert.deepEqual(modified.subarray(labelOffset), extensions(slot, profiles[slot - 1]));
    native.push(getNative(stock.cpu));
    // Stock firmware can read the very same sector, ignoring the extension.
    stock.flash.set(slotAddress(slot), Buffer.from(modified));
    setNative(stock.cpu, slot + 1);
    useSlot(stock.cpu, readSlot, slot);
    assert.deepEqual(getNative(stock.cpu), native[slot - 1]);
    checkPhysical(stock.cpu,orders[slot-1],"stock reads modified slot");
}
assert.deepEqual(mod.writes, [1, 2, 3, 4, 5].map(slotAddress));
const popup = symbol("math_popup_open");
for (const slot of [3, 2, 5, 1, 4]) {
    mod.cpu.write(popup,2,1);
    useSlot(mod.cpu, readSlot, slot);
    assert.equal(mod.cpu.read(popup,1),0,"Read configuration must clear the flyout state");
    assert.deepEqual(getNative(mod.cpu), native[slot - 1]);
    assert.deepEqual(getMath(mod.cpu), profiles[slot - 1]);
    checkOrder(mod.cpu,orders[slot-1],"restored " + slot);
}
console.log("PASS All five sectors, 317 stock bytes, cross-firmware reads and independent Math profiles.");

const selected = 2, address = slotAddress(selected);
const saved = Buffer.from(mod.flash.get(address));
// A damaged or stale measurement extension must leave the FDMC and label intact.
const originals = orders[selected - 1];
for (const [label, ids] of [
    ["damaged guard", null], ["unknown ID",[...originals,25]], ["duplicate M",[...originals,18]],
    ["missing physical",originals.slice(1)], ["bad negative ID",[...originals,-13]],
    ["different order",[-6,6,18,4,-4,16]], ["nonzero tail",[...originals,0,20]]
]) {
    const corrupt = Buffer.from(saved);
    if (ids) orderRecord(selected,profiles[selected-1],ids).copy(corrupt,orderOffset);
    else corrupt[orderOffset+40] ^= 0x80;
    mod.flash.set(address,corrupt);
    useSlot(mod.cpu,readSlot,selected);
    checkOrder(mod.cpu,physical(originals),label);
    assert.deepEqual(getMath(mod.cpu),profiles[selected-1],label);
}
mod.flash.set(address,saved);
const previous = newBoard(read("testing/v0.1.16/FDPOS_Tedval_v0_1_16.iso"), new Map(mod.flash));
useSlot(previous.cpu, readSlot, selected);
checkPhysical(previous.cpu,originals,"v0.1.16 reads current slot");
const legacyList = [-7,6,-3,2];
writePhysical(previous.cpu,legacyList);
useSlot(previous.cpu,saveSlot,selected);
const v16Save = previous.flash.get(address);
assert.deepEqual(v16Save.subarray(labelOffset),saved.subarray(labelOffset));
assert.deepEqual(v16Save.subarray(orderOffset,labelOffset),saved.subarray(orderOffset,labelOffset),
    "Legacy writer should carry stale scratch data for this test");
for (const clean of [false,true]) {
    const record = Buffer.from(v16Save);
    if (clean) record.fill(0,orderOffset,labelOffset);
    mod.flash.set(address,record);
    useSlot(mod.cpu,readSlot,selected);
    assert.deepEqual(getMath(mod.cpu),profiles[selected-1]);
    checkOrder(mod.cpu,legacyList, clean ? "legacy v0.1.16" : "stale v0.1.16");
}
mod.flash.set(address,saved);
console.log("PASS Legacy v0.1.16, stale order, invalid IDs, duplicates, holes, mismatched channels and guard.");

const fallback = [...profiles[selected - 1].slice(0,5), 0];
for (const [label, change] of [
    ["legacy slot", bytes => bytes.fill(0)],
    ["erased label", bytes => bytes.fill(0xff)],
    ["damaged style", bytes => { bytes[3] ^= 1; }],
    ["damaged guard", bytes => { bytes[6] ^= 1; }],
    ["different label version", bytes => { bytes[2] ^= 2; bytes[6] ^= 2; }],
    ["foreign style", bytes => extensions(1,profiles[0]).copy(bytes,0,0,8)],
    ["invalid style with intact guard", bytes => extensions(selected,[...fallback.slice(0,5),5]).copy(bytes,0,0,8)]
]) {
    const copy = Buffer.from(saved);
    change(copy.subarray(labelOffset,extensionOffset));
    mod.flash.set(address,copy);
    setMath(mod.cpu,profiles[0]);
    useSlot(mod.cpu,readSlot,selected);
    checkOrder(mod.cpu, originals, label + " retains Measure");
    assert.deepEqual(getMath(mod.cpu),fallback,label + " should reset only the style");
    assert.deepEqual(getNative(mod.cpu),native[selected - 1],label + " should keep native fields");
}
mod.flash.set(address,saved);

// v0.1.15 validates the original FDMC block and ignores the new label.
// A legacy save to another slot may carry a stale copy of the label bytes.
const old = newBoard(read("testing/v0.1.15/FDPOS_Tedval_v0_1_15.iso"), new Map(mod.flash));
useSlot(old.cpu,readSlot,selected);
useSlot(old.cpu,saveSlot,selected);
assert.deepEqual(old.flash.get(address).subarray(extensionOffset),saved.subarray(extensionOffset),
    "v0.1.15 must preserve every FDMC setting");
useSlot(old.cpu,saveSlot,4);
assert.deepEqual(old.flash.get(slotAddress(4)).subarray(labelOffset,extensionOffset),
    saved.subarray(labelOffset,extensionOffset),"The old slot writer actually carried stale label bytes");
const savedFour = mod.flash.get(slotAddress(4));
mod.flash.set(slotAddress(4),old.flash.get(slotAddress(4)));
useSlot(mod.cpu,readSlot,4);
assert.deepEqual(getMath(mod.cpu),fallback,"Ignore a stale label after a v0.1.15 save into a different slot");
assert.deepEqual(getNative(mod.cpu),native[selected - 1]);
mod.flash.set(slotAddress(4),savedFour);
console.log("PASS All five label styles, isolated label fallback and v0.1.15 downgrade and reload.");
for (const [label, mutate] of [
    ["factory tail", record => record.fill(0xff)],
    ["old scratch data", record => record.fill(0xa6)],
    ["checksum", record => { record[15] ^= 0x80; }],
    ["signature", record => { record[0] ^= 1; resign(record); }],
    ["version", record => { record[4]++; resign(record); }],
    ["foreign slot", record => { record[5] = 3; resign(record); }],
    ["operation", record => { record[6] |= 6; resign(record); }],
    ["reserved flags", record => { record[6] |= 0x80; resign(record); }],
    ["enabled without scale", record => { record[7] = 0; resign(record); }],
    ["scale", record => { record[7] = 20; resign(record); }],
    ["zero position", record => { record.writeUInt16LE(0xffff, 8); resign(record); }],
    ["reserved word", record => { record.writeUInt16LE(1, 10); resign(record); }],
]) {
    const corrupt = Buffer.from(saved);
    mutate(corrupt.subarray(extensionOffset));
    mod.flash.set(address, corrupt);
    setMath(mod.cpu, profiles[0]); setNative(mod.cpu, 5);
    useSlot(mod.cpu, readSlot, selected);
    assert.deepEqual(getMath(mod.cpu), factoryMath, label);
    checkOrder(mod.cpu,physical(originals),label + " retains native order");
    assert.deepEqual(getNative(mod.cpu), native[selected - 1], label + " must keep stock settings");
}
mod.flash.set(address, saved);
useSlot(mod.cpu, readSlot, 1);
const writesBefore = mod.writes.length;
mod.failRead = true;
useSlot(mod.cpu, readSlot, 2);
assert.deepEqual(getNative(mod.cpu), native[0], "Failed SPI read must leave running controls intact");
assert.deepEqual(getMath(mod.cpu), profiles[0], "Failed SPI read must leave running Math intact");
checkOrder(mod.cpu, orders[0], "interrupted read");
mod.failRead = false;
const readsBefore = mod.reads.length;
for (const invalid of [0, 6, 255]) {
    useSlot(mod.cpu, saveSlot, invalid);
    useSlot(mod.cpu, readSlot, invalid);
}
assert.equal(mod.reads.length, readsBefore);
assert.equal(mod.writes.length, writesBefore);
assert.deepEqual(getNative(mod.cpu), native[0]);
assert.deepEqual(getMath(mod.cpu), profiles[0]);
console.log("PASS Legacy/corrupt extensions, invalid slot numbers and interrupted SPI read.");

const freshFlash = new Map(mod.flash);
const magic = Buffer.alloc(sectorSize);
magic.writeUInt32BE(0x5a5555a5);
freshFlash.set(eAddress, magic);
const program = newBoard(modifiedIso, freshFlash);
program.cpu.write(selector, 3, 1);
program.cpu.run(0x40043eec); // stock power-on preference F
const boot = newBoard(modifiedIso, freshFlash);
assert.deepEqual(getMath(boot.cpu), factoryMath, "Fresh RAM prior to boot-time load");
boot.cpu.run(loadAll);
assert.deepEqual(boot.reads, [eAddress, fAddress, slotAddress(3)]);
assert.deepEqual(getMath(boot.cpu), profiles[2]);
assert.deepEqual(getNative(boot.cpu), native[2]);
checkOrder(boot.cpu, orders[2], "cold boot 36");
assert.equal(boot.writes.length, 0, "A normal start must not write flash");
assert.throws(() => boot.cpu.run(0x400447c8), error => error === watchdog);
assert.equal(boot.flash.get(fAddress)[0], 1, "Factory reset selects configuration 1");
for (let i = 1; i <= 5; i++) {
    assert.deepEqual(boot.flash.get(slotAddress(i)).subarray(orderOffset,labelOffset),orderRecord(i,factoryMath,defaultList));
    assert.deepEqual(boot.flash.get(slotAddress(i)).subarray(labelOffset), extensions(i, factoryMath));
}
const erased = newBoard(modifiedIso);
setMath(erased.cpu, profiles[2]); // Detect an uncleared live value during first-run initialisation.
erased.cpu.run(loadAll);
assert.deepEqual(erased.writes.filter(a => a >= slotAddress(5) && a <= slotAddress(1)),
    [1, 2, 3, 4, 5].map(slotAddress));
for (let i = 1; i <= 5; i++) {
    assert.deepEqual(erased.flash.get(slotAddress(i)).subarray(orderOffset,labelOffset),orderRecord(i,factoryMath,defaultList));
    assert.deepEqual(erased.flash.get(slotAddress(i)).subarray(labelOffset), extensions(i, factoryMath));
}
assert.deepEqual(getMath(erased.cpu), factoryMath);
console.log("PASS Real E/F startup selection, cold-boot restore, erased flash and factory reset of every profile.");
