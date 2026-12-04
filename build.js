// يبني ملفاً واحداً dist/index.html يعمل دون إنترنت: المحرك + قاعدة المعرفة + الخط + نتيجة القياس
const fs = require("fs");
const path = require("path");
const r = (p) => fs.readFileSync(path.join(__dirname, p), "utf8");
const fontDir = process.env.CAIRO_DIR || path.join(__dirname, "assets/fonts");
let fonts = "";
for (const w of [400, 600, 700, 800]) for (const sub of ["arabic", "latin"]) {
  const f = path.join(fontDir, `cairo-${sub}-${w}-normal.woff2`);
  if (!fs.existsSync(f)) continue;
  fonts += `@font-face{font-family:Cairo;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString("base64")}) format("woff2");${sub === "arabic" ? "unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF;" : ""}}\n`;
}
for (const w of [400, 700, 800]) for (const sub of ["arabic", "latin"]) {
  const f = path.join(fontDir, `alexandria-${sub}-${w}-normal.woff2`);
  if (!fs.existsSync(f)) continue;
  fonts += `@font-face{font-family:Alexandria;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString("base64")}) format("woff2");${sub === "arabic" ? "unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF;" : ""}}\n`;
}
const kb = JSON.parse(r("data/kb.json"));
const evalPath = path.join(__dirname, "eval/results.json");
const ev = fs.existsSync(evalPath) ? JSON.parse(fs.readFileSync(evalPath, "utf8")) : null;
if (ev) delete ev.holdout_rows;
const gatePath = path.join(__dirname, "eval/gate_results.json");
if (ev && fs.existsSync(gatePath)) ev.gate = JSON.parse(fs.readFileSync(gatePath, "utf8"));
// المرفقات التجريبية (مصطنعة) لأداة «مطالبة جديدة»
const MIME = { pdf: "application/pdf", png: "image/png", txt: "text/plain", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
const samples = {};
for (const f of fs.readdirSync(path.join(__dirname, "data/samples"))) samples[f] = { type: MIME[f.split(".").pop()] || "application/octet-stream", data: fs.readFileSync(path.join(__dirname, "data/samples", f)).toString("base64") };
// قارئ PDF (pdf.js، رخصة Apache-2.0) يُضمَّن نصاً ويُشغَّل عند أول ملف PDF
const noClose = (js) => { if (/<\/script|<!--/i.test(js)) throw new Error("pdf.js يحوي وسماً يكسر الصفحة"); return js; };
const html = r("src/app.html")
  .replace("/*__FONTS__*/", () => fonts)
  .replace("/*__ENGINE__*/", () => r("src/engine.js").replace(/<\/script/gi, "<\\/script"))
  .replace("/*__PIPELINE__*/", () => r("src/pipeline.js").replace(/<\/script/gi, "<\\/script"))
  .replace("/*__PRESUBMIT__*/", () => r("src/presubmit.js").replace(/<\/script/gi, "<\\/script"))
  .replace("/*__PREUI__*/", () => r("src/hospital-pre.js").replace(/<\/script/gi, "<\\/script"))
  .replace("/*__INTAKE__*/", () => r("src/intake.js").replace(/<\/script/gi, "<\\/script"))
  .replace("/*__INTAKEUI__*/", () => r("src/intake-ui.js").replace(/<\/script/gi, "<\\/script").replace("/*__SAMPLES__*/null", () => JSON.stringify(samples)))
  .replace("/*__PDFJSWORKER__*/", () => noClose(r("vendor/pdfjs/pdf.worker.min.js")))
  .replace("/*__PDFJSLIB__*/", () => noClose(r("vendor/pdfjs/pdf.min.js")))
  .replace("/*__TESSLIB__*/", () => noClose(r("vendor/tesseract/tesseract.min.js")))
  .replace("/*__KB__*/null", () => JSON.stringify(kb).replace(/<\//g, "<\\/"))
  .replace("/*__EVAL__*/null", () => JSON.stringify(ev))
  .replace("/*__DEMO__*/null", () => r("data/demo.json").replace(/<\//g, "<\\/"));
fs.mkdirSync(path.join(__dirname, "dist"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "dist/index.html"), html);
console.log("dist/index.html", (html.length / 1e6).toFixed(2), "MB (chars)");
