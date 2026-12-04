// تشغيل محلي: يخدم dist/index.html ومسارات /api. الاستخدام: node build.js && node server/dev.js
const http = require("http");
const fs = require("fs");
const path = require("path");
process.env.SANAD_MAX_BYTES = process.env.SANAD_MAX_BYTES || String(30 * 1024 * 1024);
const h = require("./handler");
const port = Number(process.env.PORT) || 8787;
http.createServer((req, res) => {
  const u = req.url.split("?")[0];
  if (u === "/api/status") return h.status(req, res);
  if (u === "/api/process") return h.processClaim(req, res);
  if (u === "/api/read") return h.readFile(req, res);
  if (u === "/" || u === "/index.html") { res.setHeader("Content-Type", "text/html; charset=utf-8"); return fs.createReadStream(path.join(__dirname, "../dist/index.html")).pipe(res); }
  res.statusCode = 404; res.end("not found");
}).listen(port, () => console.log(`سَنَد: http://localhost:${port}  (الوضع: ${process.env.ANTHROPIC_API_KEY && process.env.SANAD_MODE !== "demo" ? "Claude" : "تجريبي"})`));
