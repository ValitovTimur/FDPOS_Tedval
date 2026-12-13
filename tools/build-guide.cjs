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
  let layout = legacy ? "guide-" : version === "v0.1.11" ? "guide-full-v0.1.11-" : "guide-current-";
  if (version === "v0.1.17") layout = "guide-full-v0.1.17-";
  if (version === "v0.2.7") layout = "guide-full-v0.2.7-";
  let basename = "FDPOS_Tedval_" + version;
  if (kind === "changes") {
    layout = "guide-changes-" + version + "-";
    // Earlier public releases retain their original asset names.
    const previousRelease = {"v0.1.17": "v0.1.11", "v0.1.18": "v0.1.11", "v0.2.7":"v0.1.18"}[version];
    basename = previousRelease
      ? "FDPOS_Tedval_Whats_New_in_" + version + "_since_" + previousRelease
      : basename + "_changes";
  }
  return {
    source: path.join(__dirname, layout + lang + ".html"),
    features: version === "v0.2.7" && kind === "full"
      ? path.join(__dirname, "guide-features-v0.1.18-" + lang + ".html")
      : ["v0.1.17", "v0.1.18"].includes(version) ? path.join(__dirname, "guide-features-" + version + "-" + lang + ".html") : null,
    usb: version === "v0.2.7" ? path.join(__dirname, "guide-usb-v0.2.7-" + lang + ".html") : null,
    output: path.join(root, "docs", basename + "_" + lang.toUpperCase() + ".pdf"),
  };
}

async function printGuide(browser, version, {source, output, features, usb}) {
  const url = pathToFileURL(source);
  url.searchParams.set("version", version);
  const page = await browser.newPage();
  const scriptErrors = [];
  page.on("pageerror", error => scriptErrors.push(error.message));
  try {
    await page.route(/^https?:\/\//i, route => route.abort());
    if (features) {
      // The owner guide and release notes share the same illustrated walkthrough.
      await page.addInitScript(html => { window.guideFeatures = html; }, await fs.readFile(features, "utf8"));
    }
    if (usb) await page.addInitScript(html => { window.usbPages = html; }, await fs.readFile(usb, "utf8"));
    await page.goto(url.href);
    if (scriptErrors.length) throw Error(scriptErrors.join("\n"));
    if (!(await page.title()).includes(version)) {
      throw new Error("Missing edition in " + source);
    }
    if (usb) {
      const actual = await page.locator("section.sheet").evaluateAll(items => items.map(item => item.id));
      const shared = ["usb","viewer","control","waiting","performance"];
      const expected = features ? ["start","math","move","eyes","fft","shortcut","styles","measure","crowded",
        "zoom","readings","light","capture","profiles","system",...shared,"install"] : ["start",...shared];
      if (actual.join() !== expected.join()) throw Error("Unexpected guide order: " + actual.join());
      const toc = await page.locator('nav.toc a[href^="#"]').evaluateAll(links => links.map(a => a.hash.slice(1)));
      if (toc.join() !== expected.slice(1).join()) throw Error("Missing guide links: " + toc.join());
    } else if (features) {
      const expected = ["eyes", "shortcut", "styles", "measure", "crowded"];
      const pages = await page.locator("section.sheet").evaluateAll(items => items.map(item => item.id));
      const light = version === "v0.1.18" ? ["light"] : [];
      const order = pages.includes("math")
        ? ["start", "math", "move", ...expected, "zoom", "readings", ...light, "capture", "profiles", "system", "install"]
        : ["start", ...expected, ...light];
      if (pages.join() !== order.join()) throw Error("Unexpected guide order: " + pages.join());
      if (await page.locator("#shortcut figure[data-view='0 0 1022 600']").count() !== 1)
        throw Error("The scale tutorial needs a full instrument view.");
      if (light.length && await page.locator("#light figure[data-view='0 0 1022 600']").count() !== 1)
        throw Error("The brightness tutorial needs a full instrument view.");
      for (const id of expected) {
        if (await page.locator("section#" + id).count() !== 1) throw Error("Missing or repeated section " + id);
      }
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
      const nav = sheet.querySelector(".from-stock") || sheet.querySelector("nav.toc");
      const summary = sheet.querySelector(".cover-footline");
      if (nav && summary && nav.getBoundingClientRect().bottom + 4 > summary.getBoundingClientRect().top) {
        out.push("Contents overlap the cover credits on page " + (i + 1));
      }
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

// The README uses exact, integer magnifications. Do not smooth LCD lettering.
async function renderDetails(browser, version) {
  const page = await browser.newPage();
  const base = path.join(root, "docs/evidence");
  try {
    const shots = version === "v0.1.18" ? [
      ["v0.1.18/zoom-cursors-v0.1.17", "v0.1.18/zoom-before-detail", 0, 398, 290, 156, 3],
      ["v0.1.18/zoom-cursors", "v0.1.18/zoom-detail", 0, 398, 290, 156, 3],
    ] : [
      ["hardware/v0.1.17/53", "guide-v017-overlap", 0, 272, 152, 65, 6],
      ["hardware/v0.1.17/71", "guide-v017-zoom", 0, 301, 290, 244, 3],
    ];
    for (const [file, name, x, y, w, h, scale] of shots) {
      const src = await fs.readFile(path.join(base, file + ".png"));
      const data = await page.evaluate(async ({payload, x, y, w, h, scale}) => {
        const image = new Image();
        image.src = "data:image/png;base64," + payload;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = w * scale;
        canvas.height = h * scale;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png").split(",")[1];
      }, {payload:src.toString("base64"), x, y, w, h, scale});
      await fs.writeFile(path.join(base, name + ".png"), Buffer.from(data, "base64"));
    }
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
    if (["v0.1.17", "v0.1.18"].includes(version)) await renderDetails(browser, version);
    for (const job of jobs) await printGuide(browser, version, job);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
