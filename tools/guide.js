// Both guides share their screenshots, callouts, page numbers and edition selection.
const editions = ["v0.1.9", "v0.1.10", "v0.1.11", "v0.1.17", "v0.1.18", "v0.2.7"];
const version = new URLSearchParams(location.search).get("version") || document.documentElement.dataset.edition || "v0.1.10";
if (!editions.includes(version)) throw new Error("Unsupported guide edition: " + version);
function insertPages(marker, html) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
  let anchor;
  while (walker.nextNode()) {
    if (walker.currentNode.data.trim() === marker) anchor = walker.currentNode;
  }
  if (!anchor || !html) throw Error("Use tools/build-guide.cjs to assemble the shared guide pages.");
  const content = document.createElement("template");
  content.innerHTML = html;
  anchor.replaceWith(content.content);
}
if (version === "v0.2.7") insertPages("V027_USB", window.usbPages);
if (version === "v0.1.17" || version === "v0.1.18" || (version === "v0.2.7" && document.getElementById("math"))) {
  insertPages(version === "v0.1.17" ? "V017_FEATURES" : "V018_FEATURES", window.guideFeatures);
  if (version === "v0.2.7") document.getElementById("eyes").after(document.getElementById("fft"));
  // Keep the light control beside the cursor and temperature examples in
  // the full guide. It is the final walkthrough in the shorter edition.
  const light = document.getElementById("light");
  const readings = document.getElementById("readings");
  if (readings && light) readings.after(light);
}
const modName = "FDPOS_Tedval_" + version;
const fields = {version, modName, flashName:modName.replaceAll(".", "_") + ".iso"};
for (const el of document.querySelectorAll("[data-since]")) {
  if (editions.indexOf(version) < editions.indexOf(el.dataset.since)) el.remove();
}
const nodes = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
while (nodes.nextNode()) {
  const node = nodes.currentNode;
  if (node.data.includes("{{")) node.data = node.data.replace(/\{\{(\w+)\}\}/g, (_, key) => fields[key]);
}
if (version !== "v0.1.9") {
  for (const figure of document.querySelectorAll("[data-version-capture]")) {
    figure.dataset.image = "system-versions-" + version;
  }
}

const svgNS = "http://www.w3.org/2000/svg";
function element(name, attrs) {
  const node = document.createElementNS(svgNS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
for (const figure of document.querySelectorAll("figure[data-image]")) {
  const [width, height] = figure.dataset.size.split(" ").map(Number);
  const view = figure.dataset.view;
  const scale = Math.min(1, Number(view.split(" ")[2]) / 820);
  const svg = element("svg", {role:"img", "aria-label":figure.getAttribute("aria-label"), viewBox:view});
  const screen = element("image", {href:"../docs/evidence/"+figure.dataset.image+".png", width, height});
  if (figure.hasAttribute("data-pixels")) screen.style.imageRendering = "pixelated";
  svg.append(screen);
  // An outline can point out a whole panel without obscuring its data.
  for (const box of (figure.dataset.boxes || "").split(" ").filter(Boolean)) {
    const [x,y,w,h] = box.split(",").map(Number);
    svg.append(element("rect", {x,y,width:w,height:h,fill:"none",stroke:"#ffbf73","stroke-width":2.4*scale,rx:3*scale}));
  }
  const pins = figure.dataset.points || "";
  pins.split(" ").filter(Boolean).forEach((pin, index) => {
    const [x, y, tx, ty] = pin.split(",").map(Number);
    const line = {x1:x, y1:y, x2:tx, y2:ty};
    svg.append(element("line", {...line, stroke:"#271e17", "stroke-width":8*scale}));
    svg.append(element("line", {...line, stroke:"#ffbf73", "stroke-width":4*scale}));
    svg.append(element("circle", {cx:tx, cy:ty, r:4.5*scale, fill:"#ffbf73", stroke:"#382317", "stroke-width":2*scale}));
    svg.append(element("circle", {cx:x, cy:y, r:18.5*scale, fill:"#ffbf73", stroke:"#362318", "stroke-width":3*scale}));
    const number = element("text", {x, y:y+7*scale, "font-family":"Segoe UI,Arial,sans-serif", "font-weight":"700", "font-size":22*scale, "text-anchor":"middle", fill:"#362318"});
    number.textContent = String(index + Number(figure.dataset.start || 1));
    svg.append(number);
  });
  figure.prepend(svg);
}
const contentsLabel = document.documentElement.dataset.contents;
const sheets = [...document.querySelectorAll(".sheet")];
const contents = document.getElementById("contents") || document.getElementById("start");
for (const link of document.querySelectorAll('a[href^="#"]')) {
  const target = document.getElementById(link.hash.slice(1));
  if (!target) throw new Error("Missing guide destination: " + link.hash);
  for (const field of link.querySelectorAll("[data-page]")) {
    const number = sheets.indexOf(target.closest(".sheet")) + 1;
    field.textContent = String(number).padStart(2, "0");
  }
}
sheets.forEach((sheet, i) => {
  const footer = document.createElement("footer");
  footer.className = "foot";
  const link = document.createElement("a");
  link.href = "#" + contents.id;
  link.textContent = "FDPOS_Tedval " + version + " · " + contentsLabel;
  const folio = document.createElement("span");
  folio.className = "folio";
  folio.textContent = String(i + 1).padStart(2, "0") + " / " + String(sheets.length).padStart(2, "0");
  footer.append(link, folio);
  sheet.append(footer);
});
