// Print the Russian field guide with the project-local browser used by the simulator.
"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");
const { pathToFileURL } = require("node:url");

const root = path.resolve(__dirname, "..");
const runtime = path.join(root, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));

async function main() {
  const { modName } = require("../firmware.json");
  const source = path.join(__dirname, "guide-ru.html");
  const output = path.join(root, "docs", modName + "_RU.pdf");
  const browser = await chromium.launch({
    executablePath: path.join(runtime, "edge/msedge.exe"),
    headless: true,
    args: ["--disable-background-networking", "--no-first-run"]
  });
  try {
    const page = await browser.newPage();
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(pathToFileURL(source).href);
    if (!(await page.title()).includes(modName.slice(modName.lastIndexOf("_") + 1))) {
      throw new Error("Update the guide to the release version in firmware.json before printing.");
    }
    const assetNames = await page.locator("svg image").evaluateAll(images =>
      [...new Set(images.map(image => image.getAttribute("href")))]
    );
    // Embed the LCD images so they also print under a restricted file origin.
    const images = {};
    for (const asset of assetNames) {
      const file = path.resolve(path.dirname(source), asset);
      images[asset] = "data:image/png;base64," + (await fs.readFile(file)).toString("base64");
    }
    await page.evaluate(async images => {
      for (const image of document.querySelectorAll("svg image")) {
        image.setAttribute("href", images[image.getAttribute("href")]);
      }
      await Promise.all(Object.values(images).map(data => {
        const test = new Image();
        test.src = data;
        return test.decode();
      }));
      await document.fonts.ready;
    }, images);
    await page.emulateMedia({media:"print"});
    const errors = await page.evaluate(() => Array.from(document.querySelectorAll(".sheet")).flatMap((sheet, i) => {
      const bounds = sheet.getBoundingClientRect();
      const limit = sheet.querySelector("footer").getBoundingClientRect().top - 4;
      const out = [];
      for (const el of sheet.querySelectorAll("h1,h2,h3,p,figcaption,figure,li,aside,nav,.file")) {
        const r = el.getBoundingClientRect();
        if (r.bottom > limit || r.right > bounds.right || r.left < bounds.left) {
          out.push("page "+(i+1)+" "+el.tagName+" "+el.textContent.slice(0,40)+" bottom="+r.bottom.toFixed(1)+" limit="+limit.toFixed(1));
        }
      }
      return out;
    }));
    if (errors.length) throw Error(errors.join("\n"));
    await page.pdf({path:output, printBackground:true, preferCSSPageSize:true, tagged:true, outline:true});
    console.log(output);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
