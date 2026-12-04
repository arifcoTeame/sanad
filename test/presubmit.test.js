// اختبارات فحص المطالبة قبل الإرسال وتدقيق التسديد
const test = require("node:test");
const assert = require("node:assert");
const P = require("../src/presubmit");
const demo = require("../data/demo.json");
const K = demo.contracts["شركة التأمين (أ) · تجريبية"];
const T0 = "2026-12-04";
const clean = () => JSON.parse(JSON.stringify(demo.preClaims.find((c) => c.id === "PRE-1002")));
const st = (a, k) => a.checks.find((c) => c.key === k).status;

test("مطالبة مكتملة: لا موانع في الفحوص الخمسة", () => {
  const a = P.audit(clean(), { contract: K, today: T0 });
  assert.equal(a.checks.length, 5);
  assert.equal(a.fails, 0); assert.equal(a.ready, true); assert.equal(a.atRisk, 0);
});

test("رنين دون موافقة مسبقة ومبرر قصير: يُمنع، ويُحسب المبلغ المعرّض", () => {
  const a = P.audit(demo.preClaims.find((c) => c.id === "PRE-1001"), { contract: K, today: T0 });
  assert.equal(st(a, "policy"), "fail"); assert.equal(st(a, "clinical"), "fail");
  assert.ok(a.checks.find((c) => c.key === "policy").findings.some((f) => /موافقة مسبقة/.test(f.text)));
  assert.ok(a.atRisk > 0 && a.atRisk < a.totals.payer, "المعرّض هو الرنين وحده لا الاستشارة");
  assert.ok(a.checks.find((c) => c.key === "financial").findings.some((f) => /أعلى من سعر العقد/.test(f.text)));
});

test("الترميز: صيغة خاطئة، وتشخيص لا يناسب الجنس، وغياب التشخيص الرئيسي", () => {
  const c = clean(); c.diagnoses = [{ code: "E11-9", type: "secondary" }, { code: "N40.0", type: "secondary" }];
  const a = P.audit(c, { contract: K, today: T0 });
  const t = a.checks.find((x) => x.key === "coding").findings.map((f) => f.text).join(" | ");
  assert.match(t, /صيغة غير صحيحة/); assert.match(t, /خاص بالذكور/); assert.match(t, /التشخيص الرئيسي/);
});

test("متطلبات نفيس: الحقول الإلزامية، وحد 10MB، ومهلة التقديم", () => {
  const c = clean(); c.beneficiary.dob = ""; c.careTeam.license = ""; c.attachments.push({ name: "scan.pdf", kind: "lab", size: 11 * 1024 * 1024 }); c.date = "2026-10-01";
  const a = P.audit(c, { contract: K, today: T0 });
  const t = a.checks.find((x) => x.key === "technical").findings.map((f) => f.text).join(" | ");
  assert.match(t, /DOB/); assert.match(t, /ترخيص/); assert.match(t, /10MB/); assert.match(t, /المهلة في العقد 30/);
});

test("الطوارئ تشترط العلامات الحيوية وملاحظة الفرز", () => {
  const c = clean(); c.subType = "emr"; c.supporting.vitals = {}; c.items = [{ svc: "ER-VISIT", qty: 1 }];
  const a = P.audit(c, { contract: K, today: T0 });
  const t = a.checks.find((x) => x.key === "clinical").findings.map((f) => f.text).join(" | ");
  assert.match(t, /العلامات الحيوية/); assert.match(t, /الفرز/);
});

test("المبالغ حسب العقد: الخصم وحصة المريض بحدها", () => {
  const T = P.totals({ items: [{ svc: "CONS-SP", qty: 1 }, { svc: "RAD-MRI", qty: 1 }] }, K);
  assert.equal(T.gross, 1980); assert.equal(T.discount, 297); assert.equal(T.net, 1683);
  assert.equal(T.patient, 100); assert.equal(T.payer, 1583);
});

test("تدقيق التسديد: النقص والمطابق، والخصم الموثق يُقبل", () => {
  const [r1, r2, r3] = demo.remittances.rows;
  const a = (r) => P.auditPayment({ claim: r, contract: demo.contracts[r.insurer], paid: r.paid, deductions: r.deductions });
  assert.deepEqual([a(r1).status, a(r1).diff], ["under", 270]);
  assert.deepEqual([a(r2).status, a(r2).diff], ["under", 144]);
  assert.equal(a(r3).status, "ok");
  const v = P.auditPayment({ expected: 1000, paid: 900, deductions: [{ amount: 100, valid: true }] });
  assert.equal(v.status, "ok");
});

test("ملف الرفع للوسيط: صف لكل مطالبة بالحقول الأساسية", () => {
  const csv = P.toCsv([clean()], () => K);
  const [head, row] = csv.replace(/^﻿/, "").trim().split("\r\n");
  assert.ok(head.includes("memberId") && head.includes("principalDx") && head.includes("payerShare"));
  assert.ok(row.includes("E11.65") && row.includes("A-4470551"));
});

test("الرسوم 10% من المسترد", () => assert.equal(demo.fee.rate, 0.1));
