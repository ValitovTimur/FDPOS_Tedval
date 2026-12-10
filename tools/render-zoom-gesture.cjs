// Make a lossless animation from the virtual LCD frames saved by test-zoom-gesture.
"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const {crc32, deflateSync, inflateSync} = require("node:zlib");
const root = path.resolve(__dirname, "..");
const runtime = path.join(root, "local/tools/simulator");
const {chromium} = require(path.join(runtime, "playwright-core"));
const input = path.resolve(process.argv[2] || path.join(root, "build/checks/zoom-gesture"));
const output = path.resolve(process.argv[3] || path.join(root, "docs/evidence/zoom-axis-gesture.png"));

function chunk(type, data) {
  const part = Buffer.alloc(data.length + 12);
  part.writeUInt32BE(data.length);
  part.write(type, 4, "ascii");
  data.copy(part, 8);
  part.writeUInt32BE(crc32(part.subarray(4, -4)), part.length - 4);
  return part;
}

const captions = {
  en: {
    idle: "Zoom   ·   The frame selects the interval shown in the lower pane",
    x: "Right   ·   The window moves. CH1, CH2 and M keep their vertical positions",
    y: "Up   ·   The M trace moves. The window stays in place",
    press: "Touch", hold: "Finger down", release: "Released"
  },
  ru: {
    idle: "Zoom   ·   Рамка выделяет участок, показанный в нижней панели",
    x: "Вправо   ·   Движется окно. Высота CH1, CH2 и M сохраняется",
    y: "Вверх   ·   Движется трасса M. Окно остаётся на месте",
    press: "Касание", hold: "Палец на экране", release: "Палец отпущен"
  }
};

async function run() {
  const {frames} = JSON.parse(await fs.readFile(path.join(input, "frames.json"), "utf8"));
  const browser = await chromium.launch({executablePath: path.join(runtime, "edge/msedge.exe"), headless: true,
    args: ["--disable-background-networking", "--no-first-run"]});
  try {
    const page = await browser.newPage();
    await page.goto(require("node:url").pathToFileURL(__filename).href);
    const russian = path.join(path.dirname(output), path.parse(output).name + "-ru" + path.extname(output));
    await render(page, frames, captions.en, output);
    await render(page, frames, captions.ru, russian);
  } finally { await browser.close(); }
}
async function render(page, frames, labels, destination) {
  const parts = [];
  let sequence = 0, lastAxis, trail = [];
  for (const [i, frame] of frames.entries()) {
    if (frame.axis !== lastAxis || !frame.touch) trail = [];
    if (frame.touch) trail.push(frame.touch);
    lastAxis = frame.axis;
    const image = await fs.readFile(path.join(input, frame.file));
    const b64 = await page.evaluate(async ({image, frame, trail, labels}) => {
      const bitmap = await createImageBitmap(await (await fetch("data:image/png;base64," + image)).blob());
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height + 48;
      const g = canvas.getContext("2d");
      g.drawImage(bitmap, 0, 0);
      const y = bitmap.height;
      g.fillStyle = "#14191f"; g.fillRect(0, y, canvas.width, 48);
      g.fillStyle = "#f4f6f7"; g.font = "21px Segoe UI";
      g.fillText(labels[frame.axis], 16, y + 31);
      g.fillStyle = "#a9bccb"; g.font = "17px Segoe UI"; g.textAlign = "right";
      if (frame.axis !== "idle")
        g.fillText(frame.touch ? (trail.length === 1 ? labels.press : labels.hold) : labels.release, canvas.width-16, y+30);
      if (frame.touch) {
        const [x, y] = frame.touch;
        g.beginPath(); trail.forEach(([px,py], j) => j ? g.lineTo(px,py) : g.moveTo(px,py));
        g.setLineDash([3,5]); g.lineWidth = 2; g.strokeStyle = "#d7dce2"; g.stroke();
        g.setLineDash([]); g.beginPath(); g.arc(x, y, 10, 0, 2*Math.PI);
        g.lineWidth = 4; g.strokeStyle = "#13171c"; g.stroke();
        g.lineWidth = 2; g.strokeStyle = "white"; g.stroke();
      }
      return canvas.toDataURL("image/png").split(",")[1];
    }, {image:image.toString("base64"), frame, trail, labels});
    const png = Buffer.from(b64, "base64");
    if (i === 0) {
      const animation = Buffer.alloc(8);
      animation.writeUInt32BE(frames.length);
      parts.push(png.subarray(0,33), chunk("acTL", animation)); // Original PNG header, infinite loop.
    }
    const control = Buffer.alloc(26);
    control.writeUInt32BE(sequence++);
    png.copy(control, 4, 16, 24); // Full LCD width and height.
    control.writeUInt16BE(frame.touch ? 1050 : 1600, 20);
    control.writeUInt16BE(1000, 22);
    parts.push(chunk("fcTL", control));
    const blocks = [];
    for (let p = 8; p < png.length;) {
      const n = png.readUInt32BE(p);
      if (png.toString("ascii", p+4, p+8) === "IDAT") blocks.push(png.subarray(p+8,p+8+n));
      p += n+12;
    }
    const pixels = deflateSync(inflateSync(Buffer.concat(blocks)), {level:9});
    if (i === 0) parts.push(chunk("IDAT", pixels));
    else {
      const id = Buffer.alloc(4);
      id.writeUInt32BE(sequence++);
      parts.push(chunk("fdAT", Buffer.concat([id, pixels])));
    }
  }
  parts.push(chunk("IEND", Buffer.alloc(0)));
  const png = Buffer.concat(parts);
  const count = await page.evaluate(async b64 => {
    const data = await (await fetch("data:image/png;base64,"+b64)).arrayBuffer();
    const decoder = new ImageDecoder({type:"image/png", data, preferAnimation:true});
    await decoder.tracks.ready;
    const n = decoder.tracks.selectedTrack.frameCount;
    for (let i=0; i<n; i++) (await decoder.decode({frameIndex:i})).image.close();
    decoder.close();
    return n;
  }, png.toString("base64"));
  if (count !== frames.length) throw Error("Animated PNG did not preserve all LCD frames");
  await fs.writeFile(destination, png);
  console.log(count+" LCD frames, "+png.length+" bytes: "+destination);
}

run().catch(e=>{ console.error(e); process.exitCode = 1; });
