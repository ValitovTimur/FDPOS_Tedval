// Exercise the DPOS350P's stock startup scanner with a directory in simulated RAM.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const { modName } = require("../firmware.json");
const build = path.join(root, "build/math");
const canonical = modName + ".iso";
const onDevice = modName.replaceAll(".", "_") + ".iso";

const html = fs.readFileSync(path.join(root, "local/simulator/DPOS350P-JS-0.7.23-R21.html"), "utf8");
const decoder = vm.createContext({});
for (const name of ["ArmCore", "DisplayCPU"]) {
    const start = html.indexOf("class " + name + " ");
    const endMarker = "globalThis." + name + "=" + name + ";";
    const end = html.indexOf(endMarker, start);
    assert.ok(start >= 0 && end > start, "Missing firmware CPU " + name);
    vm.runInContext(html.slice(start, end + endMarker.length), decoder);
}

const ram = Buffer.alloc(64 * 1024 * 1024);
fs.readFileSync(path.join(root, "build/stock/app.bin")).copy(ram);
function openedByScanner(filename) {
    const opened = [];
    let first = true;
    const hooks = new Map([
        [0x4005aa2c, cpu => { cpu.r[0] = 0; }], // f_opendir
        [0x4005ab20, cpu => { cpu.r[0] = 0; }], // f_closedir
        [0x4005ab48, cpu => { // f_readdir returns one FILINFO followed by end of directory
            const info = cpu.r[1] - 0x40000000;
            ram.write("ALIAS~1.ISO\0", info + 13, "ascii");
            ram.write((first ? filename : "") + "\0", info + 26, "ascii");
            first = false;
            cpu.r[0] = 0;
        }],
        [0x40059b8c, cpu => { // f_open: record the path, stop before reading an image
            const offset = cpu.r[1] - 0x40000000;
            opened.push(ram.toString("ascii", offset, ram.indexOf(0, offset)));
            cpu.r[0] = 4;
        }]
    ]);
    const cpu = new decoder.DisplayCPU(new DataView(ram.buffer, ram.byteOffset, ram.byteLength), hooks);
    cpu.run(0x4004f134);
    return opened;
}
for (const name of [canonical, "a.b.iso", "image.ISO"]) {
    assert.deepEqual(openedByScanner(name), [], "Expected the scanner to skip " + name);
}
for (const name of [onDevice, "DPOS350P-FNIRSI-2025619.iso"]) {
    assert.deepEqual(openedByScanner(name), [name], "Expected the scanner to open " + name);
}
const flashImage = fs.readFileSync(path.join(build, "flash", onDevice));
assert.ok(flashImage.equals(fs.readFileSync(path.join(build, canonical))), "Flash copy differs from the simulator ISO");
console.log("PASS Stock ARM skips " + canonical + " and opens the byte-identical " + onDevice);
