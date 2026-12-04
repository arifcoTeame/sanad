// اختبارات محرك سَنَد: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { createEngine } = require("../src/engine.js");
const kb = require("../data/load.js")();
const demo = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/demo.json"), "utf8"));
const e = createEngine(kb);
const byId = Object.fromEntries(demo.cases.map((c) => [c.id, c]));
const run = (id) => { const c = byId[id]; return e.check({ facts: c.facts, reason: c.reason, track: c.track }); };

test("المحرك يحمّل المسارين", () => {
  assert.deepEqual([...e.tracks].sort(), ["health", "motor"]);
  assert.equal(e.reasons.filter((r) => (r.track || "motor") === "motor").length, 14);
  assert.equal(e.reasons.filter((r) => r.track === "health").length, 8);
});

test("التصنيف يبقى داخل المسار", () => {
  const h = e.classify("مريض سكري رفضت الشركة علاجه لأنه حالة سابقة", "health");
  assert.ok(h.every((x) => x.code.startsWith("H")));
  assert.equal(h[0].code, "H01");
  const m = e.classify("بضاعة متضررة في الحادث والفاتورة صادرة بعد الحادث", "motor");
  assert.ok(m.every((x) => x.code.startsWith("R")));
});

test("مركبات: بضاعة بفاتورة لاحقة ← R02 وأحكام اللجان لصالح الشركة (سَنَد يصارح العميل بضعف موقفه)", () => {
  const r = e.check({ track: "motor", facts: "تعرضت شاحنة الطرف الثالث المحمّلة ببضاعة (مواد غذائية) لحادث مروري، وأُدين قائد المركبة المؤمن عليها لدينا بكامل المسؤولية بحسب تقرير نجم. قدّم الطرف الثالث فاتورة شراء البضاعة بقيمة 86,000 ريال، والفاتورة مؤرخة بعد الحادث بأسبوعين، ولا يظهر فيها ما يربطها بالشحنة.", reason: "رفض التعويض عن البضاعة لعدم إثبات ماهيتها وملكيتها وصلة تلفها بالحادث، لأن الفاتورة لاحقة للحادث." });
  assert.equal(r.reason.code, "R02"); assert.equal(r.verdict, "S");
  assert.equal(r.precedents[0].code, "99/س.ت");
});

test("مركبات: تخفيض بتقرير معاين الشركة ← R05 والقضاء يُضعف التخفيض", () => {
  const r = e.check({ track: "motor", facts: "وقع حادث لمركبة الطرف الثالث، وقدّر تقرير تقدير الأضرار المعتمد التلفيات بمبلغ 31,000 ريال.", reason: "تخفيض التعويض إلى 19,000 ريال بناءً على تقرير معاين الشركة، لأن التقدير مبالغ فيه." }); assert.equal(r.reason.code, "R05"); assert.equal(r.verdict, "W");
});

test("صحي: حالة سابقة شُخّصت بعد بدء الوثيقة ← H01 والقضاء يُضعف الرفض", () => {
  const r = run("D-2026-0161"); assert.equal(r.track, "health"); assert.equal(r.reason.code, "H01"); assert.equal(r.verdict, "W");
});

test("صحي: حالة طارئة رُفضت بحجة أنها غير طارئة ← H05 والقضاء لصالح المؤمن له", () => {
  const r = run("D-2026-0170"); assert.equal(r.reason.code, "H05"); assert.equal(r.verdict, "W");
});

test("صحي: خدمة علاجية رُفضت بحجة الاستثناء ← H04", () => {
  const r = run("D-2026-0098"); assert.equal(r.reason.code, "H04"); assert.equal(r.verdict, "W");
});

test("صحي: طارئ خارج الشبكة ← H02", () => {
  const r = run("D-2026-0164"); assert.equal(r.reason.code, "H02");
});

test("كل رد يصوغه سَنَد يجتاز بوابة التحقق", () => {
  for (const c of demo.cases) { const r = run(c.id); assert.ok(r.draft.length > 50); assert.equal(r.gate.ok, true, c.id); }
});

test("البوابة تقبل المرجع الحقيقي وتحجب المحرّف", () => {
  const p = kb.precedents.find((x) => x.appeal_no);
  const m = String(p.appeal_no).match(/(\d{1,5})\s*\/\s*(أع|أ|ر)\s*\/?\s*(\d{4})/);
  assert.equal(e.verify(`القرار ${m[1]}/${m[2]}/${m[3]}`).ok, true);
  assert.equal(e.verify("القرار 755/أ/1444").ok, false);
  assert.equal(e.verify(`(${p.code})`).ok, true);
  assert.equal(e.verify("(999/س.ت)").ok, false);
});

test("البوابة تحجب اقتباساً غُيّرت فيه كلمة واحدة", () => {
  const p = kb.precedents.find((x) => (x.statement || "").split(" ").length > 12);
  const s = p.statement.split(/[.،]/)[0].trim();
  assert.equal(e.verify(`«${s}»`).ok, true);
  const w = s.split(" "); w[3] = "كلمة_مختلقة";
  assert.equal(e.verify(`«${w.join(" ")}»`).ok, false);
});

test("الأدلة المطلوبة موجودة لكل سبب رفض", () => {
  for (const c of demo.cases) assert.ok(run(c.id).evidence.length >= 2, c.id);
});

test("النسخة المبنية تعمل دون إنترنت: لا موارد خارجية", () => {
  const f = path.join(__dirname, "../dist/index.html");
  if (!fs.existsSync(f)) return;
  const html = fs.readFileSync(f, "utf8");
  assert.equal(/<script[^>]+src=["']https?:/i.test(html), false);
  assert.equal(/<link[^>]+href=["']https?:/i.test(html), false);
  assert.equal(/fetch\(\s*["']https?:/i.test(html), false);
});

test("نتيجة القياس المحجوب مسجلة ولا تقل عن المعلن", () => {
  const r = JSON.parse(fs.readFileSync(path.join(__dirname, "../eval/results.json"), "utf8"));
  assert.equal(r.holdout.n, 24); assert.ok(r.holdout.reason_top3 >= 16);
  assert.ok(r.holdout.reason_top3 > r.holdout.baseline_prior_reason_top3);
});

test("الفحص بالدفعة سريع: 1,000 مطالبة في أقل من 5 ثوانٍ", () => {
  const rows = []; for (let i = 0; i < 1000; i++) { const c = demo.cases[i % demo.cases.length]; rows.push({ claimNo: "C" + i, facts: c.facts, reason: c.reason, track: c.track }); }
  const t = Date.now(); const out = e.batch(rows);
  assert.equal(out.length, 1000); assert.ok(Date.now() - t < 5000);
  assert.ok(out.every((x) => x.gateOk));
});

test("دفعة الرفض التجريبية للمستشفى: كل رفض يُصنّف ضمن سببه، وكل اعتراض يجتاز فحص المراجع", () => {
  const want = { "D-2026-0201": "H05", "D-2026-0204": "H01", "D-2026-0207": "H04", "D-2026-0209": "H02", "D-2026-0212": "H07" };
  for (const c of demo.nphiesBatch.cases) {
    const r = e.check({ facts: c.facts, reason: c.reason, track: c.track });
    assert.equal(r.reason.code, want[c.id], c.id);
    assert.equal(r.gate.ok, true, c.id);
    assert.equal(c.owner, "hospital");
  }
});

test("الرسوم نسبة من المسترد فقط: لا رسوم ثابتة للرد", () => {
  assert.equal(demo.fee.rate, 0.15);
  assert.equal(demo.fee.draft, undefined);
});

test("النصوص النظامية: تُربط بسبب الرفض وتجتاز بوابة التحقق حرفياً", () => {
  const r = e.check({ track: "health", reason: "رفض لتأخر الموافقة المسبقة", facts: "لم ترد الشركة على طلب الموافقة إلا بعد ثلاث ساعات", forceReason: "H06" });
  assert.equal(r.regulations[0].code, "6/ل.ح");
  assert.ok(r.draft.includes("(6/ل.ح)"));
  assert.equal(r.gate.ok, true);
  assert.ok(r.gate.findings.some((f) => f.type === "اقتباس" && f.ok && f.source === "نص نظامي 6/ل.ح"));
  for (const g of kb.regulations.items) assert.equal(e.verify(`النص (${g.code}): «${g.text.split(" ").slice(0, 20).join(" ")}»`).ok, true, g.code);
  // كلمة واحدة محرّفة، ورمز نص غير موجود، يُحجبان
  assert.equal(e.verify("«في حال عدم استلام مقدم الخدمة الرد على طلب الموافقة العلاجية خلال تسعين (90) دقيقة من إرسالها»").ok, false);
  assert.equal(e.verify("النص (99/ل.ح)").ok, false);
  // كل رمز في الربط موجود في النصوص
  const codes = new Set(kb.regulations.items.map((g) => g.code));
  for (const [k, list] of Object.entries(kb.regulations.by_reason)) for (const c of list) assert.ok(codes.has(c), k + " " + c);
});

test("دليل SBS: البحث بالرمز بصيغه، وربط الخدمات بالنصوص النظامية، والرمز المجهول لا يُبنى عليه", () => {
  assert.equal(kb.sbs.rows.length, 9937);
  for (const c of ["83600-00-90", "836000090", "83600 00 90", "٨٣٦٠٠٠٠٩٠"]) assert.equal(e.sbs.lookup(c).code, "83600-00-90", c);
  assert.equal(e.sbs.lookup("12345"), null);
  assert.equal(e.sbs.lookup("99999-99-99"), null);
  const kinds = (c) => e.sbs.lookup(c).flags.map((f) => f.kind);
  assert.deepEqual(kinds("83600-00-30"), ["non_billable"]);
  assert.deepEqual(kinds("83600-00-90"), ["pa_exempt"]);
  assert.deepEqual(kinds("45560-00-00"), ["excluded"]);
  assert.deepEqual(kinds("97613-02-00"), ["excluded"], "تاج زركونيوم: تركيبات أسنان");
  assert.deepEqual(kinds("13212-00-00"), ["excluded"], "سحب البويضات: علاج العقم");
  assert.deepEqual(kinds("45638-00-00"), ["maybe_excluded"], "تجميل الأنف: مستثنى إن كان تجميلياً");
  assert.deepEqual(kinds("38209-00-00"), [], "دراسة كهربية القلب ليست علاجاً طبيعياً");
  assert.deepEqual(kinds("97238-00-00"), [], "تطويل التاج جراحة لثة لا تركيب");
  // كل نص نظامي في القواعد موجود، وكل رمز صريح في القواعد موجود في الدليل
  const regCodes = new Set(kb.regulations.items.map((g) => g.code));
  for (const r of kb.sbs_rules.rules) {
    for (const c of r.regs) assert.ok(regCodes.has(c), r.id + " " + c);
    for (const c of r.codes || []) assert.ok(e.sbs.lookup(c), r.id + " " + c);
  }
  // الخدمات في الفحص: تنبيه بالنص النظامي يجتاز البوابة، والمجهول يُعلَّم ولا يُستشهد به
  const r = e.check({ track: "health", reason: "رفض لعدم الحصول على موافقة مسبقة", facts: "", services: ["836000090", "45560-00-00", "11111-11-11"] });
  assert.deepEqual(r.services.map((x) => x.code), ["83600-00-90", "45560-00-00", "11111-11-11"]);
  assert.equal(r.services[2].unknown, true);
  assert.ok(r.draft.includes("83600-00-90") && r.draft.includes("(3/و.ض)") && !r.draft.includes("11111-11-11"));
  assert.equal(r.gate.ok, true);
});
