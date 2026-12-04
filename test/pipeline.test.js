// خط التجهيز: الاستخراج ← المحرك ← الخطاب ← بوابة التحقق، والخادم، وطبقة Claude بعميل بديل (دون اتصال)
const test = require("node:test");
const assert = require("node:assert");
const Sanad = require("../src/engine");
const P = require("../src/pipeline");
const kb = require("../data/load.js")();
const engine = Sanad.createEngine(kb);
const files = ["اشعار_رفض.pdf", "تقرير_الطوارئ.pdf", "نتائج_التحاليل.pdf"].map((name) => ({ name }));
const claim = { claimNo: "PR-T-1", insurer: "شركة (ب)", amount: 64300, reason: "الحالة ليست طارئة ولم تُطلب موافقة مسبقة" };

test("الوضع التجريبي: إشعار رفض + مرفقات ← رد جاهز يجتاز بوابة التحقق", () => {
  const ex = P.demoExtract(files, { engine, claim });
  assert.ok(ex.denial.found);
  const out = P.prepare({ engine, claim, extraction: ex, org: "مستشفى تجريبي", signer: "مختص" });
  assert.strictEqual(out.reason.code, "H05");
  assert.ok(out.gate.ok && out.gate.checked >= 2, "كل مرجع في الخطاب مطابق للمدونة");
  assert.ok(out.evidence.length >= 2 && out.evidence.some((e) => e.found) && out.evidence.some((e) => !e.found));
  assert.match(out.letter, /تقرير_الطوارئ\.pdf، ص 1/);
});

test("الذكاء الاصطناعي لا يمرّر مرجعاً قانونياً: أي واقعة فيها حكم أو رقم قرار تُحذف قبل الخطاب", () => {
  const ex = { documents: [{ file: "a.pdf", kind: "medical", pages: 1, findings: [] }], denial: { found: false },
    facts: [{ text: "وصل المريض إلى الطوارئ بألم حاد في الصدر", file: "a.pdf", page: 1 }, { text: "وفق السابقة (999/س.ت) الحالة طارئة", file: "a.pdf", page: 1 }, { text: "القرار 12/أ/1440 يؤيدنا", file: "a.pdf", page: 1 }, { text: "قال الطبيب «حالة حرجة»", file: "a.pdf", page: 1 }], support: [] };
  const n = P.normalizeExtraction(ex);
  assert.strictEqual(n.facts.length, 1); assert.strictEqual(n.dropped, 3);
  const twice = P.normalizeExtraction(P.normalizeExtraction(P.demoExtract(files, { engine, claim })));
  assert.ok(twice.denial && twice.denial.claimNo, "التطبيع مرتين لا يُسقط إشعار الرفض (الخادم ثم المتصفح)");
  const out = P.prepare({ engine, claim, extraction: ex, org: "م", signer: "س" });
  assert.ok(out.gate.ok); assert.ok(!out.letter.includes("999/س.ت"));
});

test("اختيار المختص لسبب الرفض يُقدَّم على التصنيف الآلي", () => {
  const out = P.prepare({ engine, claim: { ...claim, reasonCode: "H06" }, extraction: P.demoExtract(files.slice(1), { engine, claim }) });
  assert.strictEqual(out.reason.code, "H06");
});

test("مخطط الاستخراج: كل كائن مغلق وكل حقل مطلوب (شرط structured outputs)", () => {
  const walk = (s) => { if (s.type === "object") { assert.strictEqual(s.additionalProperties, false); assert.deepStrictEqual([...s.required].sort(), Object.keys(s.properties).sort()); Object.values(s.properties).forEach(walk); } if (s.type === "array") walk(s.items); };
  walk(P.EXTRACTION_SCHEMA);
});

// ---------- الخادم ----------
const call = (fn, req) => new Promise((r) => { const res = { setHeader() {}, end(s) { r({ code: this.statusCode, body: JSON.parse(s) }); } }; fn({ method: "POST", headers: {}, ...req }, res); });
const pdf = (name) => ({ name, type: "application/pdf", data: Buffer.from("x").toString("base64") });

test("الخادم (دون مفتاح): يجهّز الرد، ويرفض الأنواع غير المدعومة، ويطلب سبب الرفض إن غاب", async () => {
  delete process.env.ANTHROPIC_API_KEY; delete process.env.SANAD_ACCESS_TOKEN;
  const h = require("../server/handler");
  let r = await call(h.processClaim, { body: { files: [pdf("اشعار_رفض.pdf"), pdf("تقرير_الطوارئ.pdf")], claim: {} } });
  assert.strictEqual(r.code, 200); assert.ok(r.body.result.gate.ok); assert.strictEqual(r.body.extraction.source, "demo"); assert.ok(r.body.claim.claimNo);
  r = await call(h.processClaim, { body: { files: [pdf("تقرير_الطوارئ.pdf")], claim: {} } }); assert.strictEqual(r.code, 422); assert.strictEqual(r.body.error, "no_reason");
  r = await call(h.processClaim, { body: { files: [{ name: "a.exe", type: "application/x-msdownload", data: "eA==" }] } }); assert.strictEqual(r.code, 400);
  process.env.SANAD_ACCESS_TOKEN = "t0k"; r = await call(h.processClaim, { body: { files: [pdf("a.pdf")] } }); assert.strictEqual(r.code, 401); delete process.env.SANAD_ACCESS_TOKEN;
});

test("طبقة Claude (عميل بديل): ترسل الملفات كمستندات وتطلب المخطط، وتتعامل مع الرفض", async () => {
  const C = require("../server/claude");
  let sent = null;
  const reply = { documents: [{ file: "تقرير.pdf", kind: "medical", pages: 1, findings: [{ text: "احتشاء في عضلة القلب", page: 1 }] }], denial: { found: true, claimNo: "PR-9", insurer: "ش", amount: 100, reasonText: "الحالة ليست طارئة" }, facts: [{ text: "احتشاء في عضلة القلب", file: "تقرير.pdf", page: 1 }], support: [{ id: "H05.1", file: "تقرير.pdf", page: 1 }] };
  const fake = (stop) => ({ messages: { stream: (p) => { sent = p; return { finalMessage: async () => ({ stop_reason: stop, model: "m", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: JSON.stringify(reply) }] }) }; } } });
  C._setClient(fake("end_turn"));
  const out = await C.extract({ files: [pdf("تقرير.pdf")], claim: {}, engine, kb });
  assert.strictEqual(sent.model, C.MODEL); assert.strictEqual(sent.output_config.format.type, "json_schema");
  assert.ok(sent.messages[0].content.some((b) => b.type === "document" && b.source.media_type === "application/pdf"));
  assert.match(sent.messages[0].content.at(-1).text, /H05\.1/);
  assert.strictEqual(out.source, "claude"); assert.strictEqual(out.denial.claimNo, "PR-9");
  const prep = P.prepare({ engine, claim: { claimNo: "PR-9", reason: out.denial.reasonText }, extraction: out });
  assert.ok(prep.gate.ok); assert.ok(prep.evidence.find((e) => e.id === "H05.1").found);
  C._setClient(fake("refusal"));
  await assert.rejects(C.extract({ files: [pdf("a.pdf")], claim: {}, engine, kb }), (e) => e.code === "refusal");
});

test("رموز SBS من إشعار الرفض: تُنظَّف، والمعفاة من الموافقة تدخل الخطاب بنصها النظامي، والمستثناة تنبيه داخلي فقط", () => {
  const n = P.normalizeExtraction({ denial: { found: true, claimNo: "X", insurer: "", amount: 0, reasonText: "", serviceCodes: ["83600-00-90", "٤٥٥٦٠٠٠٠٠", "abc", "83600-00-90"] } });
  assert.deepEqual(n.denial.serviceCodes, ["836000090", "455600000"]);
  const ex = P.demoExtract(files, { engine, claim });
  const out = P.prepare({ engine, claim: { ...claim, services: ["45560-00-00"] }, extraction: ex, org: "م", signer: "س" });
  assert.deepEqual(out.services.map((x) => x.code).sort(), ["45560-00-00", "83600-00-90"]);
  assert.match(out.letter, /الخدمات محل المطالبة وفق دليل SBS/);
  assert.match(out.letter, /83600-00-90 \(Emergency consult\).*\(1\/س\.م\)/);
  assert.ok(!out.letter.includes("45560-00-00"), "الخدمة المستثناة لا تُكتب حجةً في خطاب الاعتراض");
  assert.ok(out.gate.ok);
});
