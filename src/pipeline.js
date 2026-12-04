/*
 * سَنَد: خط تجهيز رد المستشفى على رفض المطالبة.
 * المرفقات ← استخراج البيانات الطبية (Claude أو الوضع التجريبي) ← محرك سَنَد يصنّف ويختار الأحكام
 * ← خطاب يُركَّب: الوقائع من الاستخراج والأحكام من المدونة حرفياً ← بوابة التحقق.
 * القاعدة: الذكاء الاصطناعي يقرأ ويصف الوقائع فقط. لا يكتب حكماً ولا رقم قرار ولا اقتباساً.
 * يعمل في المتصفح (window.SanadPipeline) وفي Node (module.exports). لا يتصل بالإنترنت بنفسه.
 */
(function (root) {
  "use strict";
  const KINDS = { denial: "إشعار رفض", medical: "مرفق طبي", invoice: "فاتورة", other: "مستند آخر" };

  // متطلبات الإثبات لكل سبب رفض طبي، بمعرّفات ثابتة (H05.1 …) يُربط بها ما وُجد في المرفقات
  function requirements(engineApi, code) {
    return (engineApi.evidenceList(code) || []).map((text, i) => ({ id: `${code}.${i + 1}`, text }));
  }
  function allRequirements(engineApi, kb) {
    return kb.reasons.filter((r) => r.track === "health").flatMap((r) => requirements(engineApi, r.code).map((q) => ({ ...q, reason: r.code, reasonName: r.name })));
  }

  // سطر واقعة من الاستخراج لا يحمل أي مرجع قانوني: لا «» ولا أرقام قرارات ولا رموز سوابق
  const CITE = /[«»]|\d{1,5}\s*\/\s*(أع|أ|ر)\s*\/?\s*\d{4}|\(\s*\d{1,3}\s*\/\s*(م\.م|م\.ش|م\.ع|س\.ت|س\.ع)\s*\)|السابقة|المبدأ|القرار الاستئنافي/;
  const safeFact = (t) => typeof t === "string" && t.trim().length > 3 && !CITE.test(t);
  const where = (f) => (f.file ? ` (${f.file}${f.page ? "، ص " + f.page : ""})` : "");
  const qt = (s, n) => { const w = String(s).split(" "); return w.length > n ? w.slice(0, n).join(" ") + " …" : s; };
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");

  // التحقق من شكل نتيجة الاستخراج (من أي مصدر) وتنظيفها
  function normalizeExtraction(x) {
    x = x || {};
    const docs = (x.documents || []).map((d) => ({ file: String(d.file || ""), kind: KINDS[d.kind] ? d.kind : "other", pages: Number(d.pages) || 1,
      findings: (d.findings || []).filter((f) => safeFact(f.text)).map((f) => ({ text: f.text.trim(), page: Number(f.page) || 1 })) }));
    const den = x.denial && x.denial.found ? { found: true, claimNo: String(x.denial.claimNo || "").trim(), insurer: String(x.denial.insurer || "").trim(), amount: Number(x.denial.amount) || 0, reasonText: String(x.denial.reasonText || "").trim(),
      serviceCodes: [...new Set((x.denial.serviceCodes || []).map((c) => String(c).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "")).filter((d) => d.length === 9))] } : null;
    const facts = (x.facts || []).filter((f) => safeFact(f.text)).map((f) => ({ text: f.text.trim(), file: String(f.file || ""), page: Number(f.page) || 1 }));
    const support = (x.support || []).filter((s) => s && s.id).map((s) => ({ id: String(s.id), file: String(s.file || ""), page: Number(s.page) || 1 }));
    return { source: x.source || "claude", model: x.model || "", documents: docs, denial: den, facts, support, dropped: (x.facts || []).length - facts.length };
  }

  // تحضير الرد: يُستدعى بعد الاستخراج. engineApi = Sanad.createEngine(kb) مع evidenceList
  function prepare({ engine, claim, extraction, org, signer }) {
    const ex = normalizeExtraction(extraction);
    const reasonText = claim.reason || (ex.denial && ex.denial.reasonText) || "";
    const factsText = ex.facts.map((f) => f.text).join(" ") || claim.facts || "";
    // رموز خدمات SBS: مما أدخله المستخدم ثم مما ورد في إشعار الرفض
    const services = [...(claim.services || []), ...((ex.denial && ex.denial.serviceCodes) || [])];
    const r = engine.check({ track: "health", reason: reasonText, facts: factsText, claimNo: claim.claimNo, forceReason: claim.reasonCode || undefined, services });
    const sup = new Map(ex.support.map((s) => [s.id, s]));
    const evidence = requirements(engine, r.reason.code).map((q) => { const s = sup.get(q.id); return { id: q.id, text: q.text, found: !!s, file: s ? s.file : "", page: s ? s.page : 0 }; });
    const letter = composeLetter({ claim, r, facts: ex.facts, org, signer, files: ex.documents.map((d) => d.file) });
    const gate = engine.verify(letter);
    return {
      at: new Date().toISOString(), source: ex.source, model: ex.model,
      reason: { code: r.reason.code, name: r.reason.name, confidence: r.reason.confidence },
      verdict: r.verdict, precedents: r.precedents.map((p) => ({ code: p.code, appeal_no: p.appeal_no, page: p.page, effect: p.effect })),
      documents: ex.documents, facts: ex.facts, evidence, letter,
      services: (r.services || []).map((x) => ({ code: x.code, short: x.short || "", unknown: !!x.unknown, flags: x.flags })), gate: { ok: gate.ok, blocked: gate.blocked.length, checked: gate.findings.length },
    };
  }

  // الخطاب: السرد من الوقائع المستخرجة، والأحكام من محرك سَنَد بنصها كما في المدونة
  function composeLetter({ claim, r, facts, org, signer, files }) {
    const forUs = r.precedents.filter((p) => p.effect === "W"); const cond = r.precedents.filter((p) => p.effect === "C");
    const use = forUs.length ? forUs : cond;
    const L = [`السادة/ ${claim.insurer || "شركة التأمين"} المحترمين`, `الموضوع: اعتراض على قرار رفض المطالبة رقم ${claim.claimNo}`, "",
      `نحن ${org || "المستشفى"}، مقدم الخدمة في المطالبة رقم ${claim.claimNo}${claim.patient ? " عن " + claim.patient : ""}${claim.amount ? " بمبلغ " + fmt(claim.amount) + " ريال" : ""}. نعترض على قرار الشركة برفض المطالبة لسبب: ${claim.reason || r.reason.name}`, ""];
    let n = 0; const ord = ["أولاً", "ثانياً", "ثالثاً", "رابعاً"];
    if (facts.length) { L.push(`${ord[n++]}: الوقائع الثابتة في الملف الطبي:`); facts.slice(0, 8).forEach((f) => L.push("- " + f.text.replace(/[.\s]+$/, "") + where(f) + ".")); L.push(""); }
    if (use.length) {
      L.push(`${ord[n++]}: ما استقر عليه قضاء لجان الفصل في وقائع مماثلة:`);
      use.forEach((p, i) => L.push(`${i + 1}. السابقة (${p.code})، القرار الاستئنافي رقم ${p.appeal_no}، ص ${p.page}: «${qt(p.statement, 26)}»`));
      const pr = r.principles[0]; if (pr) L.push(`ويؤيد ذلك المبدأ (${pr.code}) من مدونة المبادئ، ص ${pr.page}.`);
      L.push("");
    }
    const g = (r.regulations || [])[0];
    if (g) { L.push(`${ord[n++]}: ما تنص عليه الأنظمة:`, `النص (${g.code}) من ${g.doc}، ${g.article}، ص ${g.page}: «${qt(g.text, 30)}»`, ""); }
    // الخدمات المعفاة من الموافقة المسبقة حجة للمستشفى؛ أما المستثناة وغير المفوترة فتنبيه داخلي لا يُكتب في الخطاب
    const paEx = (r.services || []).filter((x) => x.flags.some((f) => f.kind === "pa_exempt"));
    if (paEx.length) {
      L.push(`${ord[n++]}: الخدمات محل المطالبة وفق دليل SBS:`);
      paEx.forEach((x) => x.flags.filter((f) => f.kind === "pa_exempt").forEach((f) => L.push(`- ${x.code} (${x.short}): ${f.note} ${f.regs.map((c) => "(" + c + ")").join(" ")}`)));
      L.push("");
    }
    L.push(`الطلب: إعادة النظر في القرار وصرف كامل المبلغ${claim.amount ? " (" + fmt(claim.amount) + " ريال)" : ""} خلال المدة النظامية، وفي حال عدم الاستجابة سنتقدم بدعوى أمام لجان الفصل في المنازعات التأمينية.`);
    if (files && files.length) { L.push("", "المرفقات:"); files.forEach((f) => L.push("- " + f)); }
    if (signer) L.push("", `مقدّمه: ${signer}${org ? " · " + org : ""}`);
    return L.join("\n");
  }

  // ---------- الوضع التجريبي: استخراج افتراضي دون أي اتصال ----------
  // يُستخدم حين لا يتوفر الخادم أو مفتاح Claude. نتيجته معلَّمة بوضوح بأنها تجريبية.
  const DEMO_FACTS = [
    [/رفض|denial|reject|eob|اشعار|إشعار/i, "denial", []],
    [/طوار|emerg|er\b/i, "medical", ["دخول المريض عن طريق الطوارئ بحالة حادة موثقة في تقرير الطوارئ", "التقرير الطبي يصف الحالة بالطارئة"]],
    [/تحليل|تحاليل|lab|مختبر/i, "medical", ["نتائج التحاليل وقت الدخول غير طبيعية وتؤكد خطورة الحالة"]],
    [/خروج|discharge|ملخص|summary/i, "medical", ["الإجراء العلاجي أُجري في يوم الدخول نفسه بقرار الطبيب المعالج"]],
    [/تقرير|report|طبي|medical/i, "medical", ["تقرير الطبيب المعالج يبيّن المبرر العلاجي للإجراء"]],
    [/فاتور|invoice|receipt|ايصال|إيصال/i, "invoice", ["فاتورة تفصيلية بالخدمات المقدمة ومبالغها"]],
  ];
  function demoExtract(files, opts = {}) {
    const engineApi = opts.engine, claim = opts.claim || {};
    const documents = [], facts = [], support = [];
    files.forEach((f) => {
      const hit = DEMO_FACTS.find(([re]) => re.test(f.name)) || [null, "medical", ["مستند طبي مرفق بالمطالبة"]];
      const fd = hit[2].map((t, i) => ({ text: t, page: i + 1 }));
      documents.push({ file: f.name, kind: hit[1], pages: Math.max(1, fd.length), findings: fd });
      fd.forEach((x) => facts.push({ text: x.text, file: f.name, page: x.page }));
    });
    const denialDoc = documents.find((d) => d.kind === "denial");
    let denial = { found: false };
    if (denialDoc) denial = { found: true, claimNo: claim.claimNo || "PR-2026-" + String(3600 + (files.length * 7) % 400), insurer: claim.insurer || "شركة التأمين (ب) · تجريبية", amount: claim.amount || 18450, reasonText: claim.reason || "رفض المطالبة لأن الحالة ليست طارئة ولم تُطلب موافقة مسبقة", serviceCodes: ["83600-00-90"] };
    // ربط المرفقات بمتطلبات الإثبات: كل متطلب يُعدّ موجوداً إن وُجد مرفق طبي، عدا الأخير (ليظهر ما ينقص)
    if (engineApi) {
      const reason = claim.reason || denial.reasonText || "";
      const code = engineApi.check({ track: "health", reason, facts: facts.map((f) => f.text).join(" ") }).reason.code;
      const med = documents.filter((d) => d.kind === "medical");
      const reqs = requirements(engineApi, code);
      reqs.forEach((q, i) => { const d = med[i % Math.max(1, med.length)]; if (d && (i < reqs.length - 1 || reqs.length === 1)) support.push({ id: q.id, file: d.file, page: 1 }); });
    }
    return { source: "demo", model: "", documents, denial, facts, support };
  }

  // ---------- مخطط الاستخراج المطلوب من Claude (structured outputs) ----------
  const EXTRACTION_SCHEMA = {
    type: "object", additionalProperties: false, required: ["documents", "denial", "facts", "support"],
    properties: {
      documents: { type: "array", items: { type: "object", additionalProperties: false, required: ["file", "kind", "pages", "findings"], properties: {
        file: { type: "string" }, kind: { type: "string", enum: ["denial", "medical", "invoice", "other"] }, pages: { type: "integer" },
        findings: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "page"], properties: { text: { type: "string" }, page: { type: "integer" } } } } } } },
      denial: { type: "object", additionalProperties: false, required: ["found", "claimNo", "insurer", "amount", "reasonText", "serviceCodes"], properties: {
        found: { type: "boolean" }, claimNo: { type: "string" }, insurer: { type: "string" }, amount: { type: "number" }, reasonText: { type: "string" },
        serviceCodes: { type: "array", items: { type: "string" } } } },
      facts: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "file", "page"], properties: { text: { type: "string" }, file: { type: "string" }, page: { type: "integer" } } } },
      support: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "file", "page"], properties: { id: { type: "string" }, file: { type: "string" }, page: { type: "integer" } } } },
    },
  };
  const EXTRACTION_SYSTEM = `أنت تقرأ مرفقات مطالبة تأمين صحي مرفوضة لمستشفى في المملكة العربية السعودية، لتجهيز اعتراض المستشفى.
المرفقات قد تكون عربية أو إنجليزية، مطبوعة أو ممسوحة ضوئياً أو بخط اليد.

المطلوب، بالعربية الفصحى المبسطة وجمل قصيرة:
1) documents: لكل ملف: نوعه (denial = إشعار رفض أو رد شركة التأمين، medical = تقرير أو تحليل أو ملخص طبي، invoice = فاتورة، other)، وعدد صفحاته، وأهم ما فيه طبياً مع رقم الصفحة (التشخيص، العلامات الحيوية، نتائج التحاليل، الإجراء، التوقيت، وصف الطبيب للحالة).
2) denial: إن وُجد إشعار رفض: رقم المطالبة، اسم شركة التأمين، المبلغ المرفوض بالريال (رقم فقط)، ونص سبب الرفض كما ورد، ورموز الخدمات المرفوضة بدليل SBS (تسعة أرقام مثل 83600-00-90) منقولة حرفياً كما في الإشعار أو الفاتورة. إن لم يوجد: found=false وبقية الحقول فارغة و amount=0 و serviceCodes=[].
3) facts: من 3 إلى 8 وقائع طبية ثابتة تخدم اعتراض المستشفى على سبب الرفض، كل واقعة مع الملف والصفحة التي وردت فيها.
4) support: لكل متطلب إثبات من القائمة المرفقة يثبته مستند فعلاً، أعد معرّفه (id) والملف والصفحة. لا تُدرج متطلباً لم تجد ما يثبته.

قواعد صارمة:
- انقل ما هو مكتوب في المرفقات فقط. لا تستنتج تشخيصاً أو توقيتاً أو رقماً غير مكتوب.
- لا تكتب أي حكم أو سابقة أو مبدأ أو رقم قرار أو نظام، ولا تستخدم علامات «». المراجع القانونية يضيفها نظام آخر.
- لا تذكر اسم المريض ولا رقم هويته في الوقائع؛ قل «المريض».
- استخدم أسماء الملفات كما وردت حرفياً.`;

  function extractionPrompt(reqs, claim) {
    const ctx = claim && (claim.claimNo || claim.reason) ? `\nبيانات المطالبة المعروفة: رقم ${claim.claimNo || "—"}، سبب الرفض: ${claim.reason || "—"}.` : "";
    return `متطلبات الإثبات (id: النص):\n${reqs.map((q) => `${q.id}: ${q.text} [سبب الرفض: ${q.reasonName}]`).join("\n")}${ctx}\n\nاقرأ المرفقات أعلاه وأعد النتيجة بالمخطط المطلوب.`;
  }

  const api = { KINDS, requirements, allRequirements, normalizeExtraction, prepare, composeLetter, demoExtract, EXTRACTION_SCHEMA, EXTRACTION_SYSTEM, extractionPrompt, safeFact };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SanadPipeline = api;
})(typeof window !== "undefined" ? window : globalThis);
