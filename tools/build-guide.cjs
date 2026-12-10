// Print the field guides with the same project-local browser as the simulator.
"use strict";
const path = require("node:path");
const fs = require("node:fs/promises");
const { pathToFileURL } = require("node:url");
const { parseArgs } = require("node:util");

const root = path.resolve(__dirname, "..");
const runtime = path.join(root, "local/tools/simulator");
const { chromium } = require(path.join(runtime, "playwright-core"));

function guideFiles(version, lang, kind) {
  const legacy = version === "v0.1.9" || version === "v0.1.10";
  let layout = legacy ? "guide-" : "guide-current-";
  let basename = "FDPOS_Tedval_" + version;
  if (kind === "changes") {
    layout = "guide-changes-" + version + "-";
    basename += "_changes";
  }
  return {
    source: path.join(__dirname, layout + lang + ".html"),
    output: path.join(root, "docs", basename + "_" + lang.toUpperCase() + ".pdf"),
  };
}

async function printGuide(browser, version, {source, output}) {
  const url = pathToFileURL(source);
  url.searchParams.set("version", version);
  const page = await browser.newPage();
  const scriptErrors = [];
  page.on("pageerror", error => scriptErrors.push(error.message));
  try {
    await page.route(/^https?:\/\//i, route => route.abort());
    await page.goto(url.href);
    if (scriptErrors.length) throw Error(scriptErrors.join("\n"));
    if (!(await page.title()).includes(version)) {
      throw new Error("Missing edition in " + source);
    }
    const assetNames = await page.locator("svg image").evaluateAll(images =>
      [...new Set(images.map(image => image.getAttribute("href")))]
    );
    if (!assetNames.length) throw new Error("Guide has no screenshots: " + source);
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
  } finally { await page.close(); }
}

async function main() {
  const {modName} = require("../firmware.json");
  const { positionals, values: {kind} } = parseArgs({
    options: { kind: {type:"string", default:"full"} },
    allowPositionals: true,
  });
  const [version = modName.slice(modName.lastIndexOf("_") + 1), language, ...extra] = positionals;
  if (!/^v\d+\.\d+\.\d+$/.test(version) || (language && !["en", "ru"].includes(language))
      || extra.length || !["full", "changes", "all"].includes(kind)) {
    throw new Error("Usage: node tools/build-guide.cjs [vM.m.p] [en|ru] [--kind full|changes|all]");
  }
  const jobs = [];
  for (const documentKind of kind === "all" ? ["full", "changes"] : [kind]) {
    for (const lang of language ? [language] : ["en", "ru"]) {
      const job = guideFiles(version, lang, documentKind);
      await fs.access(job.source);
      jobs.push(job);
    }
  }
  const browser = await chromium.launch({
    executablePath: path.join(runtime, "edge/msedge.exe"), headless:true,
    args:["--disable-background-networking", "--no-first-run"]
  });
  try {
    for (const job of jobs) await printGuide(browser, version, job);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
