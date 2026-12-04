// معالجة طلبات الخادم، مشتركة بين Vercel (api/*.js) والتشغيل المحلي (server/dev.js).
const Sanad = require("../src/engine");
const P = require("../src/pipeline");
const C = require("./claude");
const kb = require("../data/kb.json");
const engine = Sanad.createEngine(kb);

const MAX_FILES = 10;
const MAX_BYTES = Number(process.env.SANAD_MAX_BYTES) || 4 * 1024 * 1024; // حد Vercel للطلب ~4.5MB

function send(res, code, obj) { res.statusCode = code; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(obj)); }
function authorized(req) { const t = process.env.SANAD_ACCESS_TOKEN; return !t || req.headers["x-sanad-token"] === t; }
async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = []; let n = 0;
  for await (const ch of req) { n += ch.length; if (n > MAX_BYTES * 1.4) throw Object.assign(new Error("too_large"), { status: 413 }); chunks.push(ch); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function status(req, res) {
  send(res, 200, { ok: true, mode: C.enabled() ? "claude" : "demo", model: C.enabled() ? C.MODEL : null, auth: !!process.env.SANAD_ACCESS_TOKEN, maxBytes: MAX_BYTES, maxFiles: MAX_FILES, types: Object.keys(C.MEDIA) });
}

// POST { files:[{name,type,data(base64)}], claim:{claimNo,insurer,amount,reason,patient}, org, signer }
async function processClaim(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!authorized(req)) return send(res, 401, { error: "auth", message: "رمز الدخول غير صحيح." });
  let body;
  try { body = await readJson(req); } catch (e) { return send(res, e.status || 400, { error: "body", message: e.status === 413 ? "حجم المرفقات أكبر من المسموح." : "طلب غير صالح." }); }
  const files = Array.isArray(body.files) ? body.files : [];
  if (!files.length) return send(res, 400, { error: "files", message: "أضف مرفقاً واحداً على الأقل." });
  if (files.length > MAX_FILES) return send(res, 400, { error: "files", message: `الحد ${MAX_FILES} مرفقات في المرة الواحدة.` });
  const bytes = files.reduce((s, f) => s + Math.floor(String(f.data || "").length * 0.75), 0);
  if (bytes > MAX_BYTES) return send(res, 413, { error: "too_large", message: "حجم المرفقات أكبر من المسموح." });
  const bad = files.find((f) => !C.MEDIA[f.type] || !f.name || !f.data);
  if (bad) return send(res, 400, { error: "type", message: `نوع الملف غير مدعوم: ${bad.name || "؟"}. المدعوم: PDF وصور ونص.` });
  const claim = body.claim || {};
  const t0 = Date.now();
  try {
    const ex = C.enabled() ? await C.extract({ files, claim, engine, kb }) : P.demoExtract(files, { engine, claim });
    const ext = P.normalizeExtraction(ex);
    const merged = { ...claim };
    if (ext.denial) for (const k of ["claimNo", "insurer", "amount"]) if (!merged[k] && ext.denial[k]) merged[k] = ext.denial[k];
    if (!merged.reason && ext.denial) merged.reason = ext.denial.reasonText;
    if (!merged.reason) return send(res, 422, { error: "no_reason", message: "لم نجد إشعار الرفض في المرفقات. أضفه أو أدخل سبب الرفض يدوياً.", extraction: ext });
    if (!merged.claimNo) merged.claimNo = "—";
    const out = P.prepare({ engine, claim: merged, extraction: ex, org: body.org, signer: body.signer });
    send(res, 200, { ok: true, claim: merged, denial: ext.denial, extraction: ext, result: { ...out, ms: Date.now() - t0 }, usage: ex.usage || null });
  } catch (e) {
    const known = e instanceof C.ExtractError;
    if (!known) console.error("process failed:", e && e.status, e && e.message);
    send(res, known ? 422 : 502, { error: known ? e.code : "upstream", message: known ? e.message : "تعذّر الاتصال بخدمة القراءة الآلية. أعد المحاولة بعد قليل." });
  }
}
// POST { file:{name,type,data} } ← { pages:[نص] } · نسخ نص صورة ممسوحة بـ Claude لتعبئة النموذج
async function readFile(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!authorized(req)) return send(res, 401, { error: "auth", message: "رمز الدخول غير صحيح." });
  if (!C.enabled()) return send(res, 503, { error: "no_claude", message: "القراءة الآلية للصور تحتاج مفتاح Claude على الخادم." });
  let body; try { body = await readJson(req); } catch (e) { return send(res, e.status || 400, { error: "body", message: "طلب غير صالح." }); }
  const f = body.file || {};
  if (!C.MEDIA[f.type] || !f.name || !f.data) return send(res, 400, { error: "type", message: "نوع الملف غير مدعوم." });
  if (Math.floor(String(f.data).length * 0.75) > MAX_BYTES) return send(res, 413, { error: "too_large", message: "حجم المرفق أكبر من المسموح." });
  try { send(res, 200, { ok: true, pages: await C.transcribe(f) }); }
  catch (e) { const known = e instanceof C.ExtractError; if (!known) console.error("read failed:", e && e.status, e && e.message); send(res, known ? 422 : 502, { error: known ? e.code : "upstream", message: known ? e.message : "تعذّر الاتصال بخدمة القراءة الآلية." }); }
}
module.exports = { status, processClaim, readFile, engine };
