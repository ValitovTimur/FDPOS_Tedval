// Replay archived scope LCDs through the built firmware and the viewer decoder.
// The byte counts measure payload size. Replay time does not measure hardware FPS.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PNG } = require("../local/tools/simulator/playwright-core/lib/utilsBundle.js");
const { SnapshotProbe } = require("./check-usb-snapshot.cjs");

async function main() {
    const { WIDTH, HEIGHT, FRAME_BYTES } = await import("../web/lcd.mjs");
    const { readFrameData } = await import("../web/usb-display.mjs");
    const archive = path.join(__dirname, "../docs/evidence/hardware/v0.1.17");
    const files = process.argv.length > 2 ? process.argv.slice(2) :
        fs.readdirSync(archive).filter(name => /^\d+\.png$/.test(name)).map(name => path.join(archive, name));
    assert.ok(files.length, "No scope screenshots found");
    const probe = new SnapshotProbe();
    probe.start();
    function result(bytes) {
        return { status: "ok", data: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
    }
    const device = {
        opened: true,
        controlTransferIn: (setup, length) => result(probe.transfer(setup, length)),
        transferIn: (ep, length) => result(probe.transferBulk(ep, length))
    };
    const link = { device, bulkEndpoint: 1, lossless: true };
    const lengths = [];
    let fallback = 0;
    for (const file of files) {
        const { width, height, data } = PNG.sync.read(fs.readFileSync(file));
        assert.equal(width, WIDTH);
        assert.equal(height, HEIGHT);
        const source = Buffer.alloc(FRAME_BYTES);
        for (let i = 0, j = 0; i < data.length; i += 4, j += 2) {
            const rgb = ((data[i] >>> 3) << 11) | ((data[i+1] >>> 2) << 5) | (data[i+2] >>> 3);
            source.writeUInt16LE(rgb, j);
        }
        probe.setPixels(source);
        const raw = await readFrameData(link, "bulk");
        const adaptive = await readFrameData(link, "lossless");
        assert.equal(raw.wireBytes, FRAME_BYTES);
        assert.ok(source.equals(raw.pixels) && source.equals(adaptive.pixels), file + " RGB565 mismatch");
        if (!adaptive.compressed) fallback++;
        lengths.push(adaptive.wireBytes);
        console.log(path.basename(file), raw.wireBytes, adaptive.wireBytes);
    }
    lengths.sort((a,b) => a-b);
    const mid = Math.floor(lengths.length/2);
    const median = lengths.length % 2 ? lengths[mid] : (lengths[mid-1]+lengths[mid])/2;
    console.log(JSON.stringify({ frames: lengths.length, rawBytes: FRAME_BYTES,
        minBytes: lengths[0], medianBytes: median, maxBytes: lengths.at(-1), rawFallbackFrames: fallback }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
