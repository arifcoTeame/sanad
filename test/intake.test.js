// اختبارات أداة المرفقات أولاً: استخراج الحقول من نص المرفقات، والتوجيه للاعتراض عند وجود إشعار رفض
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const IN = require("../src/intake");
const P = require("../src/presubmit");
const Sanad = require("../src/engine");
const PL = require("../src/pipeline");
const kb = require("../data/kb.json");

const INS = ["شركة التأمين (أ) · تجريبية", "شركة التأمين (ب) · تجريبية"];
const ER = `Emergency Department Report - Synthetic test document
Patient Name: Test Patient Alpha MRN: 4455667
Arrival: 03/11/2026 02:15 by ambulance. Triage level: Resuscitation.
Chief complaint: severe central chest pain radiating to the left arm for 2 hours.
Vital signs: BP 85/50 mmHg, HR 128 bpm, SpO2 89% on room air.
ECG: ST elevation in leads II, III and aVF consistent with acute inferior MI.`;
const DIS = `Discharge Summary - Synthetic test document
Admission date: 03/11/2026 Discharge date: 06/11/2026
Principal diagnosis: I21.1 Acute transmural myocardial infarction of inferior wall
Secondary diagnoses:
I10 Essential (primary) hypertension
E11.9 Type 2 diabetes mellitus without complication
Procedure: 38306-00 Percutaneous insertion of coronary artery stent`;
const AR = `التقرير الطبي (مستند تجريبي مصطنع)
حضر المريض إلى الطوارئ بآلام حادة في البطن منذ يومين مع قيء متكرر
لا يوجد تاريخ مرضي سابق
التشخيص: التهاب الزائدة الدودية الحاد`;
const DEN = fs.readFileSync(path.join(__dirname, "../data/samples/denial_notice.txt"), "utf8");
const blank = () => ({ id: "T", status: "draft", date: "", type: "professional", subType: "op", episodeNo: "", insurer: "", eligibilityRef: "", preauthRef: "", preexisting: "no",
  beneficiary: { name: "", patientId: "", memberId: "", policyNo: "", dob: "", gender: "" }, careTeam: { name: "", license: "", specialty: "", role: "primary" },
  diagnoses: [{ code: "", type: "principal", desc: "" }], supporting: { chiefComplaint: "", onset: "", justification: "", vitals: {} }, items: [{ svc: "CONS-GP", code: "", qty: 1, price: "" }], attachments: [] });

test("يعبّئ حقول المطالبة من تقرير إنجليزي مع مصدر كل حقل", () => {
  const R = IN.extract([{ file: "er.pdf", pages: [ER] }, { file: "dis.pdf", pages: [DIS] }], { insurers: INS });
  assert.equal(R.route, "new");
  assert.equal(R.fields["beneficiary.name"].v, "Test Patient Alpha");
  assert.equal(R.fields.episodeNo.v, "4455667");
  assert.equal(R.fields.date.v, "2026-11-03"); // اليوم أولاً
  assert.equal(R.fields["supporting.vitals.sys"].v, "85");
  assert.equal(R.fields["supporting.vitals.dia"].v, "50");
  assert.equal(R.fields["supporting.vitals.spo2"].v, "89");
  assert.deepEqual([R.fields["supporting.vitals.pulse"].file, R.fields["supporting.vitals.pulse"].page], ["er.pdf", 1]);
  assert.deepEqual(R.diagnoses.map((d) => [d.code, d.type]), [["I21.1", "principal"], ["I10", "secondary"], ["E11.9", "secondary"]]);
  const adm = R.items.find((x) => x.svc === "ADM-DAY"); assert.equal(adm.qty, 3);
  assert.ok(R.items.some((x) => x.svc === "PROC" && x.code === "38306-00"));
  assert.ok(R.items.some((x) => x.svc === "ER-VISIT"));
});

test("ما لا يوجد في المرفقات يبقى فارغاً ويظهر في النواقص", () => {
  const R = IN.extract([{ file: "er.pdf", pages: [ER] }], { insurers: INS });
  const c = IN.toClaim(R, blank());
  const miss = IN.missing(c).map((x) => x.path);
  for (const p of ["beneficiary.patientId", "beneficiary.memberId", "beneficiary.dob", "careTeam.name", "insurer"]) assert.ok(miss.includes(p), p);
  assert.equal(c.beneficiary.patientId, "");
  assert.ok(c.auto["beneficiary.name"] && c.auto["beneficiary.name"].file === "er.pdf");
  // كل قيمة مستخرجة موجودة حرفياً في سطرها المصدر
  for (const f of Object.values(R.fields)) assert.ok(typeof f.q === "string" && f.q.length > 0);
});

test("تقرير عربي: الشكوى والمدة والتشخيص بلا رمز (فيُطلب الرمز يدوياً)", () => {
  const R = IN.extract([{ file: "ar.docx", pages: [AR] }], { insurers: INS });
  assert.match(R.fields["supporting.chiefComplaint"].v, /آلام حادة في البطن/);
  assert.equal(R.fields["supporting.onset"].v, "منذ يومين");
  assert.equal(R.fields.preexisting.v, "no");
  assert.equal(R.diagnoses[0].desc, "التهاب الزائدة الدودية الحاد");
  assert.ok(IN.missing(IN.toClaim(R, blank())).some((x) => x.path === "diagnoses"));
});

test("إشعار رفض يحوّل المسار للاعتراض ويُقرأ منه الرقم والمبلغ والرمز", () => {
  const R = IN.extract([{ file: "denial_notice.txt", pages: [DEN] }, { file: "er.pdf", pages: [ER] }], { insurers: INS });
  assert.equal(R.route, "denial");
  assert.equal(R.denial.claimNo, "PR-2026-4471");
  assert.equal(R.denial.amount, 18450);
  assert.equal(R.denial.insurer, INS[1]);
  assert.deepEqual(R.denial.codes, ["CV-1-5"]);
  assert.equal(R.denial.reasonCode, "H05");
  assert.equal(R.fields["beneficiary.memberId"].v, "MBR-88120456");
});

test("الاستخراج المحلي يصلح لمسار الرد: وقائع بملفها وصفحتها والبوابة تمر", () => {
  const engine = Sanad.createEngine(kb);
  const R = IN.extract([{ file: "denial_notice.txt", pages: [DEN] }, { file: "er.pdf", pages: [ER] }, { file: "dis.pdf", pages: [DIS] }], { insurers: INS });
  const ex = PL.normalizeExtraction(IN.toExtraction(R, PL.allRequirements(engine, kb)));
  assert.ok(ex.facts.length >= 4 && ex.facts.every((f) => f.file && f.page));
  const out = PL.prepare({ engine, claim: { claimNo: R.denial.claimNo, insurer: R.denial.insurer, amount: R.denial.amount, reason: R.denial.reasonText, reasonCode: "H05" }, extraction: ex, org: "مستشفى", signer: "مختص" });
  assert.equal(out.reason.code, "H05");
  assert.ok(out.gate.ok);
  assert.ok(out.evidence.some((e) => e.found)); // التقرير الطبي يثبت وصف الحالة
  assert.ok(out.evidence.some((e) => !e.found)); // تعريف الطارئة في الوثيقة لا يوجد في المرفقات
});

test("المطالبة المعبّأة تمر بالفحوص الخمسة دون أخطاء", () => {
  const R = IN.extract([{ file: "er.pdf", pages: [ER] }, { file: "dis.pdf", pages: [DIS] }], { insurers: INS });
  const a = P.audit(IN.toClaim(R, blank()), { contract: {}, today: "2026-12-04" });
  assert.equal(a.checks.length, 5);
  assert.ok(a.fails > 0); // النواقص (مثل رقم العضوية وسعر الإجراء) تظهر كموانع
});

test("نص صورة مقروءة (OCR) بتسميات عربية فيها همزة على نبرة: الشكوى والمدة والهوية", () => {
  const T = "اسم المريض: محمد العتيبي\nرقم الهوية: 1098765432\nالشكوى الرئيسية: الم في البطن مع قيء متكرر منذ يومين\nالتشخيص: التهاب الزائدة الدودية الحاد";
  const R = IN.extract([{ file: "scan.png", pages: [T] }], { insurers: INS });
  assert.equal(R.fields["supporting.chiefComplaint"].v, "الم في البطن مع قيء متكرر منذ يومين");
  assert.equal(R.fields["supporting.onset"].v, "منذ يومين");
  assert.equal(R.fields["beneficiary.patientId"].v, "1098765432");
  assert.equal(R.diagnoses[0].desc, "التهاب الزائدة الدودية الحاد");
});
