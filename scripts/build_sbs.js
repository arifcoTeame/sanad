// يبني data/sbs.json (نسخة مختصرة من قائمة رموز SBS الإصدار 3) من الملف الرسمي.
// الاستخدام: node scripts/build_sbs.js /path/to/SBS_V3_Codes.json
const fs = require("fs");
const path = require("path");
const src = process.argv[2];
if (!src) { console.error("الاستخدام: node scripts/build_sbs.js SBS_V3_Codes.json"); process.exit(1); }
const rows = JSON.parse(fs.readFileSync(src, "utf8"));
const chapters = {};
for (const r of rows) { const n = Number(r["Chapter number"]); if (!chapters[n] || chapters[n] !== chapters[n].toUpperCase()) chapters[n] = r["Chapter Name"].trim(); }
for (const n of Object.keys(chapters)) chapters[n] = chapters[n].toUpperCase();
const out = {
  source: "Saudi Billing System (SBS) V3 — قائمة رموز الإجراءات والخدمات",
  fields: ["code", "short", "chapter", "block"],
  chapters,
  rows: rows.map((r) => [r["SBS Code Hyphenated"].trim(), r["Short Description"].trim(), Number(r["Chapter number"]), r["Block Name"].trim()]),
};
fs.writeFileSync(path.join(__dirname, "../data/sbs.json"), JSON.stringify(out));
console.log("data/sbs.json", out.rows.length, "رمزاً،", Object.keys(chapters).length, "فصلاً");
