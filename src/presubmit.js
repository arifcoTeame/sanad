/* سَنَد — فحص المطالبة قبل الإرسال وتدقيق التسديد (يعمل دون إنترنت، بلا مكتبات خارجية)
 * المدخلات: نموذج المطالبة كما يعبّئه الطبيب (حقول نفيس كما تظهر في منصة الوسيط: معلومات المطالبة،
 *   المستفيد، الفريق الطبي، التشخيص، المعلومات الداعمة، الخدمات، الزيارة) + المرفقات + عقد شركة التأمين.
 * المخرجات: خمسة فحوص (الوثيقة والموافقة، التوثيق الطبي، الترميز، العقد والمبالغ، متطلبات نفيس)،
 *   ولكل ملاحظة: الخطورة والإجراء والحقل، والمبلغ المعرّض للرفض.
 * قائمة الخدمات والأسعار هنا تجريبية للعرض، وتُستبدل بقائمة العقد ورموز SBS الرسمية لكل مستشفى.
 * يعمل في المتصفح (window.SanadPre) وفي Node (module.exports).
 */
(function (root) {
  "use strict";

  // ---------- قائمة خدمات تجريبية ----------
  // cat: نوع الخدمة · preauth: تحتاج موافقة مسبقة · dx: بدايات رموز التشخيص التي تبررها (فارغة = لا قيد)
  // just: تحتاج مبرراً سريرياً مكتوباً · cons: يُتوقع ذكر علاج تحفظي سابق · docs: مرفقات مطلوبة · max: الحد المعتاد للكمية
  const SERVICES = {
    "CONS-GP": { name: "استشارة طبيب عام", cat: "consult", price: 150, max: 1 },
    "CONS-SP": { name: "استشارة أخصائي", cat: "consult", price: 300, max: 1 },
    "ER-VISIT": { name: "زيارة طوارئ", cat: "er", price: 450, max: 1, docs: ["triage"] },
    "LAB-CBC": { name: "صورة دم كاملة (CBC)", cat: "lab", price: 60, max: 1 },
    "LAB-HBA1C": { name: "السكر التراكمي (HbA1c)", cat: "lab", price: 90, max: 1, dx: ["E10", "E11", "E13", "E14", "R73", "O24"] },
    "LAB-LIPID": { name: "دهون الدم", cat: "lab", price: 120, max: 1, dx: ["E78", "E10", "E11", "I10", "I11", "I20", "I25", "Z13"] },
    "LAB-VITD": { name: "فيتامين د", cat: "lab", price: 180, max: 1, dx: ["E55", "M81", "M83", "N18"], just: true },
    "RAD-XR": { name: "أشعة سينية", cat: "imaging", price: 180, max: 2 },
    "RAD-US": { name: "أشعة صوتية (Ultrasound)", cat: "imaging", price: 350, max: 1 },
    "RAD-CT": { name: "أشعة مقطعية (CT)", cat: "imaging", price: 1200, max: 1, preauth: true, just: true, docs: ["note"] },
    "RAD-MRI": { name: "رنين مغناطيسي (MRI)", cat: "imaging", price: 1800, max: 1, preauth: true, just: true, cons: true, docs: ["note"],
      dx: ["M17", "M23", "M25", "M47", "M48", "M50", "M51", "M54", "M75", "S83", "S43", "G35", "G40", "G43", "G44", "R51", "C"] },
    "PHY-SES": { name: "جلسة علاج طبيعي", cat: "physio", price: 250, max: 12, preauth: true, just: true, docs: ["plan"], dx: ["M", "S", "G81", "G82", "I69", "Z96"] },
    "ENDO-UGI": { name: "منظار علوي", cat: "procedure", price: 2500, max: 1, preauth: true, just: true, docs: ["note"], dx: ["K21", "K25", "K26", "K29", "K30", "R10", "R12", "D50", "K92"] },
    "ADM-DAY": { name: "تنويم (يوم سرير)", cat: "inpatient", price: 1500, max: 30, preauth: true, just: true, docs: ["admission", "discharge"] },
    "MED": { name: "أدوية", cat: "pharmacy", price: 0, max: 99, docs: ["rx"] },
    "PROC": { name: "إجراء أو عملية (رمز ACHI)", cat: "procedure", price: 0, max: 1, just: true },
  };
  const DOCS = {
    note: "ملاحظة الطبيب بالمبرر السريري",
    triage: "ملاحظة الفرز في الطوارئ (Triage)",
    plan: "خطة العلاج الطبيعي وعدد الجلسات",
    admission: "ملخص الدخول وسبب التنويم",
    discharge: "ملخص الخروج",
    rx: "الوصفة الطبية",
    preauth: "خطاب الموافقة المسبقة من شركة التأمين",
    lab: "نتائج التحاليل",
    imaging: "تقرير الأشعة",
    other: "مستند آخر",
  };
  const TYPES = { professional: "Professional · عيادات", institutional: "Institutional · تنويم", oral: "Oral · أسنان", vision: "Vision · بصريات", pharmacy: "Pharmacy · صيدلية" };
  const SUBTYPES = { op: "OutPatient · خارجي", ip: "InPatient · تنويم", emr: "Emergency · طوارئ" };
  const NPHIES_MAX_BYTES = 10 * 1024 * 1024; // حد حجم رسالة نفيس كما يظهر في رسائل خطأ الرفع
  const CHECKS = [
    ["policy", "الوثيقة والموافقة المسبقة", "هل الخدمة مغطاة ومعتمدة؟"],
    ["clinical", "التوثيق الطبي", "هل في الملف مبرر طبي كافٍ؟"],
    ["coding", "الترميز", "هل رموز التشخيص والخدمات صحيحة ومتسقة؟"],
    ["financial", "العقد والمبالغ", "هل المبلغ مطابق للعقد؟"],
    ["technical", "متطلبات نفيس", "هل الحقول الإلزامية والمرفقات والمهلة سليمة؟"],
  ];

  const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;
  const r2 = (n) => Math.round(n * 100) / 100;
  const ICD = /^[A-TV-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$/;
  const MALE_ONLY = /^(C6[0-3]|N4[0-9]|N5[0-1])/;
  const FEMALE_ONLY = /^(O|C5[1-8]|N7[0-9]|N8[0-9]|N9[0-8])/;
  const CONS_RE = /تحفظ|مسكن|مسكنات|علاج طبيعي|اسبوع|أسبوع|أسابيع|اسابيع|شهر|أشهر|اشهر|weeks?|months?|physio|conservative|nsaid/i;
  const yearsBetween = (a, b) => (new Date(b) - new Date(a)) / (365.25 * 864e5);
  const daysBetween = (a, b) => Math.floor((new Date(b) - new Date(a)) / 864e5);

  function svcOf(it) { if (it.svc === "PROC" && it.desc) return { ...SERVICES.PROC, name: String(it.desc).slice(0, 60) }; return SERVICES[it.svc] || { name: it.desc || it.svc || "خدمة", cat: "other", price: Number(it.price) || 0, max: 99 }; }
  function contractPrice(it, contract) {
    const p = contract && contract.prices && contract.prices[it.svc];
    return p != null ? p : svcOf(it).price || Number(it.price) || 0;
  }
  // المستحق لكل خدمة حسب العقد: (سعر العقد × الكمية) − الخصم − حصة المريض
  function lineMoney(it, contract) {
    const qty = Math.max(1, Number(it.qty) || 1);
    const unit = Number(it.price) || contractPrice(it, contract);
    const cp = contractPrice(it, contract);
    const disc = contract && contract.discount != null ? contract.discount : 0;
    const gross = r2(unit * qty);
    const allowedGross = r2(cp * qty);
    const discount = r2(Math.min(gross, allowedGross) * disc);
    const net = r2(Math.min(gross, allowedGross) - discount);
    const copay = contract && contract.copay != null ? contract.copay : 0;
    const cap = contract && contract.copayCap != null ? contract.copayCap : Infinity;
    const patient = r2(Math.min(net * copay, cap));
    return { qty, unit, cp, gross, allowedGross, discount, net, patient, payer: r2(net - patient) };
  }
  function totals(claim, contract) {
    const L = (claim.items || []).map((it) => lineMoney(it, contract));
    const sum = (k) => r2(L.reduce((s, x) => s + x[k], 0));
    // حد تحمّل المريض يُطبَّق على المطالبة كلها لا على كل خدمة
    const copay = contract && contract.copay != null ? contract.copay : 0;
    const cap = contract && contract.copayCap != null ? contract.copayCap : Infinity;
    const net = sum("net"), patient = r2(Math.min(net * copay, cap));
    return { lines: L, gross: sum("gross"), discount: sum("discount"), net, patient, payer: r2(net - patient) };
  }

  // المرفقات المطلوبة حسب الخدمات ونوع الزيارة
  function requiredDocs(claim) {
    const need = new Map();
    const add = (k, why) => { if (!need.has(k)) need.set(k, why); };
    (claim.items || []).forEach((it) => {
      const s = svcOf(it);
      (s.docs || []).forEach((d) => add(d, s.name));
      if (s.preauth) add("preauth", s.name);
    });
    if (claim.subType === "ip") { add("admission", "التنويم"); add("discharge", "التنويم"); }
    if (claim.subType === "emr") add("triage", "الطوارئ");
    return [...need].map(([k, why]) => ({ kind: k, name: DOCS[k], why, have: (claim.attachments || []).some((a) => a.kind === k) || (k === "preauth" && !!claim.preauthRef) }));
  }

  function audit(claim, ctx) {
    ctx = ctx || {};
    const contract = ctx.contract || {};
    const now = ctx.today || new Date().toISOString().slice(0, 10);
    const window = ctx.submitDays || contract.submitDays || 30;
    const F = { policy: [], clinical: [], coding: [], financial: [], technical: [] };
    const atRiskIdx = new Set();
    const push = (k, sev, text, action, field, items) => { F[k].push({ sev, text, action, field: field || null }); if (sev === "fail") (items || []).forEach((i) => atRiskIdx.add(i)); };
    const items = claim.items || [];
    const dx = (claim.diagnoses || []).filter((d) => d && d.code);
    const codes = dx.map((d) => String(d.code).toUpperCase().trim());
    const b = claim.beneficiary || {};
    const allIdx = items.map((_, i) => i);
    const supp = claim.supporting || {};

    // 1) الوثيقة والموافقة المسبقة
    if (!claim.insurer) push("policy", "fail", "شركة التأمين غير محددة.", "اختر شركة التأمين من القائمة.", "insurer", allIdx);
    if (!b.memberId) push("policy", "fail", "رقم العضوية (Member ID) فارغ.", "انقله من بطاقة التأمين.", "memberId", allIdx);
    if (!b.policyNo) push("policy", "warn", "رقم الوثيقة فارغ.", "انقله من بطاقة التأمين أو نتيجة الأهلية.", "policyNo");
    if (!claim.eligibilityRef) push("policy", "warn", "لا يوجد رقم تحقق الأهلية لتاريخ العلاج.", "شغّل فحص الأهلية في نفيس وسجّل رقمه.", "eligibilityRef");
    items.forEach((it, i) => {
      const s = svcOf(it);
      if (s.preauth && !claim.preauthRef) push("policy", "fail", `«${s.name}» تحتاج موافقة مسبقة ولا يوجد رقمها.`, "اطلب الموافقة المسبقة وسجّل رقمها قبل الإرسال.", "preauthRef", [i]);
    });
    if (claim.preexisting === "yes") push("policy", "warn", "الحالة مزمنة أو سابقة للتأمين: الرفض بحجة «حالة سابقة» شائع.", "اذكر تاريخ أول تشخيص في الملاحظات، وما يثبت الإفصاح عند طلب التأمين.", "preexisting");

    // 2) التوثيق الطبي
    if (!String(supp.chiefComplaint || "").trim()) push("clinical", "fail", "الشكوى الرئيسية (Chief Complaint) فارغة.", "اكتب شكوى المريض كما وصفها.", "chiefComplaint", allIdx);
    if (!supp.onset) push("clinical", "warn", "مدة الأعراض أو تاريخ بدايتها غير مذكور.", "اذكر متى بدأت الأعراض.", "onset");
    const just = String(supp.justification || "");
    const needJust = items.map((it, i) => [svcOf(it), i]).filter(([s]) => s.just);
    if (needJust.length && words(just) < 12) push("clinical", "fail", `المبرر الطبي غير كافٍ لـ${needJust.map(([s]) => "«" + s.name + "»").join(" و")}.`, "اكتب في سطرين: لماذا هذه الخدمة الآن، وما نتيجة الفحص السريري، وما سيتغير في العلاج.", "justification", needJust.map(([, i]) => i));
    else if (!needJust.length && words(just) < 4) push("clinical", "warn", "لا يوجد مبرر طبي مكتوب.", "سطر واحد يكفي للخدمات البسيطة.", "justification");
    items.forEach((it, i) => { const s = svcOf(it); if (s.cons && !CONS_RE.test(just)) push("clinical", "warn", `«${s.name}»: لم يُذكر علاج تحفظي سابق أو مدته.`, "اذكر ما جُرّب قبلها (مسكنات، علاج طبيعي) ومدته.", "justification", [i]); });
    const v = supp.vitals || {};
    const hasV = ["temp", "pulse", "sys", "dia"].filter((k) => v[k] !== undefined && v[k] !== "" && v[k] !== null).length;
    if ((claim.subType === "emr" || claim.subType === "ip") && hasV < 4) push("clinical", "fail", "العلامات الحيوية ناقصة (الحرارة والنبض والضغط).", "سجّلها من ملاحظة الفرز أو التمريض.", "vitals", allIdx);
    else if (claim.subType === "op" && hasV === 0) push("clinical", "warn", "لا توجد علامات حيوية.", "أضف الحرارة والنبض والضغط إن قيست.", "vitals");
    requiredDocs(claim).filter((d) => !d.have && d.kind !== "preauth").forEach((d) => {
      const idx = items.map((it, i) => [svcOf(it), i]).filter(([s]) => (s.docs || []).includes(d.kind) || (d.kind === "preauth" && s.preauth)).map(([, i]) => i);
      push("clinical", "fail", `مرفق ناقص: ${d.name} (لـ${d.why}).`, "أرفقه في خانة المرفقات.", "attachments", idx.length ? idx : allIdx);
    });

    // 3) الترميز
    if (!codes.length) push("coding", "fail", "لا يوجد تشخيص.", "أضف التشخيص الرئيسي برمز ICD-10-AM.", "diagnoses", allIdx);
    if (codes.length && !dx.some((d) => d.type === "principal")) push("coding", "fail", "لم يُحدَّد التشخيص الرئيسي (Diagnosis Type).", "اجعل أحد التشخيصات «رئيسي».", "diagnoses", allIdx);
    codes.forEach((c) => {
      if (!ICD.test(c)) push("coding", "fail", `رمز التشخيص «${c}» بصيغة غير صحيحة.`, "الصيغة: حرف ثم رقمان ثم نقطة اختيارية (مثل E11.9).", "diagnoses", allIdx);
      else if (/\.9$/.test(c) || /\.\d9$/.test(c)) push("coding", "warn", `«${c}» رمز غير محدد (unspecified).`, "استخدم رمزاً أدق إن سمح الملف.", "diagnoses");
      if (b.gender === "female" && MALE_ONLY.test(c)) push("coding", "fail", `«${c}» تشخيص خاص بالذكور والمريض أنثى.`, "راجع الرمز أو جنس المريض.", "diagnoses", allIdx);
      if (b.gender === "male" && FEMALE_ONLY.test(c)) push("coding", "fail", `«${c}» تشخيص خاص بالإناث والمريض ذكر.`, "راجع الرمز أو جنس المريض.", "diagnoses", allIdx);
      if (/^P/.test(c) && b.dob && yearsBetween(b.dob, claim.date || now) > 1) push("coding", "fail", `«${c}» من تشخيصات حديثي الولادة والمريض أكبر من سنة.`, "راجع الرمز.", "diagnoses", allIdx);
    });
    if (new Set(codes).size < codes.length) push("coding", "warn", "رمز تشخيص مكرر.", "احذف التكرار.", "diagnoses");
    items.forEach((it, i) => {
      const s = svcOf(it);
      if (s.dx && codes.length && !codes.some((c) => s.dx.some((p) => c.startsWith(p)))) push("coding", "warn", `التشخيص لا يبرر «${s.name}» بوضوح.`, "أضف التشخيص الذي طُلبت الخدمة من أجله، أو اشرح الصلة في المبرر الطبي.", "diagnoses", [i]);
      if (!it.code) push("coding", "warn", `«${s.name}» بلا رمز خدمة (SBS).`, "أضف رمز الخدمة المعتمد في العقد.", "items");
    });
    const seen = new Set(); items.forEach((it) => { const k = it.svc + "|" + (it.code || ""); if (seen.has(k) && it.svc !== "MED") push("coding", "warn", `«${svcOf(it).name}» مكررة في سطرين.`, "اجمعها في سطر واحد بالكمية.", "items"); seen.add(k); });

    // 4) العقد والمبالغ
    const T = totals(claim, contract);
    items.forEach((it, i) => {
      const s = svcOf(it); const m = T.lines[i];
      if (m.unit > m.cp && m.cp > 0) push("financial", "warn", `سعر «${s.name}» ${m.unit} ريال أعلى من سعر العقد ${m.cp}. الفرق (${r2((m.unit - m.cp) * m.qty)} ريال) سيُخصم.`, "صحّح السعر حسب العقد.", "items");
      if (m.qty > (s.max || 99)) push("financial", "warn", `كمية «${s.name}» (${m.qty}) أعلى من المعتاد (${s.max}).`, "تأكد من الكمية أو اذكر سببها في المبرر.", "items", [i]);
      if (!(m.net > 0)) push("financial", "fail", `«${s.name}» بلا مبلغ.`, "أدخل السعر أو اختر الخدمة من قائمة العقد.", "items", [i]);
    });

    // 5) متطلبات نفيس (الحقول الإلزامية والمرفقات والمهلة)
    const reqF = [["date", "تاريخ الزيارة (Date Ordered)", claim.date], ["type", "نوع المطالبة (Type)", claim.type], ["subType", "نوع الزيارة (Sub Type)", claim.subType],
      ["episodeNo", "رقم الملف أو الحلقة (Episode No)", claim.episodeNo], ["dob", "تاريخ الميلاد (DOB)", b.dob], ["gender", "الجنس", b.gender], ["patientId", "رقم الهوية أو الإقامة", b.patientId],
      ["practitioner", "اسم الطبيب (Care Team)", (claim.careTeam || {}).name], ["license", "رقم ترخيص الطبيب (هيئة التخصصات)", (claim.careTeam || {}).license], ["specialty", "التخصص", (claim.careTeam || {}).specialty]];
    reqF.filter(([, , v]) => !v).forEach(([k, n]) => push("technical", "fail", `حقل إلزامي فارغ: ${n}.`, "عبّئه قبل الإرسال؛ نفيس يرفض الطلب تقنياً دونه.", k, allIdx));
    if (!items.length) push("technical", "fail", "لا توجد خدمات في المطالبة (Items).", "أضف خدمة واحدة على الأقل.", "items");
    const bytes = (claim.attachments || []).reduce((s, a) => s + (Number(a.size) || 0), 0);
    if (bytes > NPHIES_MAX_BYTES) push("technical", "fail", `حجم المرفقات ${(bytes / 1048576).toFixed(1)}MB أكبر من الحد (10MB).`, "اضغط الصور أو قسّم المرفقات.", "attachments", allIdx);
    if (claim.date) {
      const d = daysBetween(claim.date, now);
      if (d < 0) push("technical", "fail", "تاريخ الزيارة في المستقبل.", "صحّح التاريخ.", "date", allIdx);
      else if (d > window) push("technical", "fail", `مرّ ${d} يوماً على الزيارة، والمهلة في العقد ${window} يوماً.`, "أرسلها اليوم، وأرفق سبب التأخير إن وُجد.", "date", allIdx);
      else if (d > window - 7) push("technical", "warn", `بقي ${window - d} أيام على انتهاء مهلة التقديم.`, "أرسلها في أقرب وقت.", "date");
    }

    const checks = CHECKS.map(([key, name, q]) => {
      const f = F[key]; const st = f.some((x) => x.sev === "fail") ? "fail" : f.some((x) => x.sev === "warn") ? "warn" : "pass";
      return { key, name, q, status: st, findings: f };
    });
    const atRisk = r2([...atRiskIdx].reduce((s, i) => s + (T.lines[i] ? T.lines[i].payer : 0), 0));
    const passed = checks.filter((c) => c.status === "pass").length;
    return { checks, passed, fails: checks.reduce((s, c) => s + c.findings.filter((x) => x.sev === "fail").length, 0), warns: checks.reduce((s, c) => s + c.findings.filter((x) => x.sev === "warn").length, 0),
      atRisk, totals: T, required: requiredDocs(claim), ready: checks.every((c) => c.status !== "fail") };
  }

  // ---------- تدقيق التسديد: المتوقع حسب العقد مقابل المصروف فعلاً ----------
  // claim: { items, ... } أو { expected } · paid: المبلغ المصروف · deductions: [{reason, amount}] موثقة من شركة التأمين
  function auditPayment({ claim, contract, paid, expected, deductions }) {
    const exp = expected != null ? r2(expected) : totals(claim || {}, contract || {}).payer;
    const valid = r2((deductions || []).filter((d) => d.valid).reduce((s, d) => s + (Number(d.amount) || 0), 0));
    const due = r2(exp - valid);
    const diff = r2(due - (Number(paid) || 0));
    const status = diff > 0.5 ? "under" : diff < -0.5 ? "over" : "ok";
    return { expected: exp, validDeductions: valid, due, paid: r2(Number(paid) || 0), diff: Math.max(0, diff), over: Math.max(0, -diff), status };
  }

  // ---------- التصدير: ما يرسله مختص التأمين عبر الوسيط ----------
  function toRow(claim, contract) {
    const T = totals(claim, contract); const b = claim.beneficiary || {}; const ct = claim.careTeam || {};
    const p = (claim.diagnoses || []).find((d) => d.type === "principal") || {};
    return { providerRef: claim.id, date: claim.date, type: claim.type, subType: claim.subType, episodeNo: claim.episodeNo, insurer: claim.insurer, memberId: b.memberId, policyNo: b.policyNo,
      patientId: b.patientId, patientName: b.name, dob: b.dob, gender: b.gender, practitioner: ct.name, license: ct.license, specialty: ct.specialty,
      principalDx: p.code, otherDx: (claim.diagnoses || []).filter((d) => d !== p).map((d) => d.code).join(" "), chiefComplaint: (claim.supporting || {}).chiefComplaint,
      preauthRef: claim.preauthRef || "", eligibilityRef: claim.eligibilityRef || "", items: (claim.items || []).map((it) => `${it.code || it.svc}x${it.qty || 1}`).join(" "),
      gross: T.gross, discount: T.discount, net: T.net, patientShare: T.patient, payerShare: T.payer, attachments: (claim.attachments || []).map((a) => a.name).join(" | ") };
  }
  function toCsv(claims, contractOf) {
    const rows = claims.map((c) => toRow(c, contractOf ? contractOf(c) : {}));
    if (!rows.length) return "";
    const head = Object.keys(rows[0]);
    const cell = (v) => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return "﻿" + head.join(",") + "\r\n" + rows.map((r) => head.map((h) => cell(r[h])).join(",")).join("\r\n") + "\r\n";
  }

  const api = { SERVICES, DOCS, TYPES, SUBTYPES, CHECKS, NPHIES_MAX_BYTES, svcOf, contractPrice, lineMoney, totals, requiredDocs, audit, auditPayment, toRow, toCsv };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SanadPre = api;
})(typeof window !== "undefined" ? window : globalThis);
