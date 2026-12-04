/* سَنَد — قراءة المرفقات وتعبئة المطالبة (أداة واحدة للمطالبة الجديدة والمرفوضة)
 * المدخلات: نص المرفقات صفحةً صفحة كما قرأه المتصفح (PDF وWord ونص)، أو كما نسخه Claude من الصور الممسوحة.
 * المخرجات: حقول نموذج المطالبة، ولكل حقل مصدره (الملف والصفحة والسطر كما ورد)، والحقول التي لم نجدها،
 *   ونوع كل مرفق، وهل في المرفقات إشعار رفض (فتذهب إلى الاعتراض) أم لا (فتذهب إلى نموذج ما قبل الإرسال).
 * القواعد هنا لا تخمّن: كل قيمة منقولة من سطر موجود في المرفق، وما لا يوجد يبقى فارغاً ليعبّئه المستخدم.
 * يعمل في المتصفح (window.SanadIntake) وفي Node (module.exports).
 */
(function (root) {
  "use strict";

  // ---------- تنظيف النص ----------
  const BIDI = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff\u0640]/g;
  const clean = (s) => String(s || "").normalize("NFKC").replace(BIDI, "").replace(/\r/g, "");
  // توحيد للمطابقة فقط، يحفظ طول النص حرفاً بحرف (فمواضع المطابقة تصلح للنص الأصلي)
  const an = (s) => s.replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").toLowerCase();
  const lines = (page) => clean(page).split(/\n+/).map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim()).filter(Boolean);

  // ---------- العناوين المعروفة (مكتوبة بالصيغة الموحدة: ا بدل الهمزات، ه بدل ة، ي بدل ى) ----------
  const L = {
    name: ["patient name", "name of patient", "beneficiary name", "patient", "اسم المريض", "اسم المستفيد", "المريض", "الاسم"],
    episode: ["mrn", "medical record no", "medical record number", "file no", "episode no", "رقم الملف الطبي", "رقم الملف", "رقم الحلقه"],
    pid: ["national id", "id no", "id number", "iqama no", "iqama", "رقم الهويه", "رقم الاقامه", "الهويه"],
    member: ["member id", "membership no", "member no", "رقم العضويه"],
    policy: ["policy no", "policy number", "رقم الوثيقه"],
    dob: ["date of birth", "dob", "تاريخ الميلاد"],
    gender: ["gender", "sex", "الجنس"],
    doctor: ["attending physician", "treating physician", "attending", "physician", "treating doctor", "doctor", "consultant", "الطبيب المعالج", "اسم الطبيب", "الطبيب"],
    license: ["license no", "licence no", "license number", "scfhs no", "scfhs", "رقم الترخيص", "الترخيص"],
    specialty: ["specialty", "speciality", "department", "التخصص", "القسم"],
    insurer: ["insurance company", "payer", "insurer", "شركه التامين", "المومن"],
    preauth: ["pre-authorization no", "preauthorization no", "pre-authorization", "preauthorization", "pre-auth no", "prior authorization no", "prior authorization", "approval no", "رقم الموافقه المسبقه", "رقم الموافقه", "الموافقه المسبقه"],
    elig: ["eligibility no", "eligibility ref", "eligibility", "رقم الاهليه", "الاهليه"],
    visit: ["date of service", "service date", "visit date", "date of visit", "تاريخ الزياره", "تاريخ الخدمه"],
    arrival: ["arrival", "تاريخ الوصول", "وقت الوصول"],
    admit: ["admission date", "date of admission", "admitted on", "تاريخ الدخول", "تاريخ التنويم"],
    disch: ["discharge date", "date of discharge", "discharged on", "تاريخ الخروج"],
    cc: ["chief complaint", "presenting complaint", "complaint", "الشكوي الرئيسيه", "الشكوي"],
    onset: ["onset", "duration", "مده الاعراض", "بدايه الاعراض"],
    claimNo: ["claim no", "claim number", "claim id", "claim reference", "رقم المطالبه"],
    rejAmt: ["rejected amount", "denied amount", "المبلغ المرفوض"],
    claimAmt: ["claimed amount", "claim amount", "total amount", "المبلغ المطالب به", "المبلغ"],
    reason: ["سبب الرفض", "denial reason", "rejection reason", "remarks", "reason"],
  };
  for (const k in L) L[k] = L[k].map(an); // التسميات بنفس تطبيع النص (الرئيسية ← الرييسيه)
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s*");
  const ALL = Object.values(L).flat().sort((a, b) => b.length - a.length).map(esc).join("|");
  const NEXT = `(?=\\s+(?:${ALL})\\s*(?:no\\.?|#)?\\s*[:：#]|\\s{3,}|\\s*\\|\\s*|$)`;
  const reOf = (key) => new RegExp(`(?:^|[\\s|،,;(])(?:${L[key].map(esc).join("|")})\\s*(?:no\\.?|#)?\\s*[:：#-]\\s*(.+?)${NEXT}`, "id");

  // أول قيمة لعنوان في المستندات: {v, file, page, q}
  function labeled(docs, key, ok) {
    const re = reOf(key);
    for (const d of docs) for (const [pi, pg] of d.lines.entries()) for (const ln of pg) {
      const m = re.exec(an(ln)); if (!m) continue;
      const v = ln.slice(m.indices[1][0], m.indices[1][1]).trim().replace(/[.;،,]+$/, "");
      if (!v || (ok && !ok(v))) continue;
      return { v, file: d.file, page: pi + 1, q: ln };
    }
    return null;
  }
  // أول سطر يطابق تعبيراً: {m, file, page, q}
  function find(docs, re) {
    for (const d of docs) for (const [pi, pg] of d.lines.entries()) for (const ln of pg) { const m = re.exec(an(ln)); if (m) return { m, ln, file: d.file, page: pi + 1, q: ln }; }
    return null;
  }

  // ---------- التواريخ (اليوم أولاً، كما في التقارير السعودية) ----------
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const pad = (n) => String(n).padStart(2, "0");
  function parseDate(s) {
    s = String(s || "");
    let m = s.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/); if (m) return ok(+m[1], +m[2], +m[3]);
    m = s.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/); if (m) return +m[2] > 12 ? ok(+m[3], +m[1], +m[2]) : ok(+m[3], +m[2], +m[1]);
    m = s.match(/\b(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})\b/i); if (m && MON[m[2].toLowerCase()]) return ok(+m[3], MON[m[2].toLowerCase()], +m[1]);
    return "";
    function ok(y, mo, d) { return y > 1900 && y < 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : ""; }
  }
  const dateField = (docs, key) => { const x = labeled(docs, key, (v) => !!parseDate(v)); return x ? { ...x, v: parseDate(x.v) } : null; };

  // ---------- رموز الرفض في نفيس وما يقابلها من أسباب سَنَد ----------
  const NPHIES = {
    "CV-1-1": { ar: "مقدم الخدمة خارج شبكة التغطية", reason: "H02" },
    "CV-1-3": { ar: "التشخيص غير مغطى", reason: "H04" },
    "CV-1-4": { ar: "الخدمة/الإجراء غير مغطاة", reason: "H04" },
    "CV-1-5": { ar: "الخدمة/الإجراء لا يفي بمعايير الاستعجال", reason: "H05" },
    "CV-1-6": { ar: "لا يتم تغطية التشخيص/الحالة الموجودة مسبقاً", reason: "H01" },
    "CV-1-7": { ar: "لم يتم الكشف عن التشخيص/الحالة الموجودة مسبقاً", reason: "H01" },
    "MN-1-1": { ar: "الخدمة غير مبررة طبياً بناءً على إرشادات الممارسة الكلينيكية", reason: "H04" },
    "BE-1-2": { ar: "لم يتم تنفيذ الخدمة", reason: "H08" },
    "BE-1-4": { ar: "الخدمة تتطلب الموافقة المسبقة ولم يتم الحصول عليها", reason: "" },
    "SE-1-1": { ar: "العلامات الحيوية غير كافية أو مفقودة", reason: "" },
    "SE-1-3": { ar: "الشكوى الرئيسية غير كافية أو مفقودة", reason: "" },
    "SE-1-6": { ar: "نتيجة الفحص غير كافية أو مفقودة", reason: "" },
    "SE-1-8": { ar: "خطة العلاج غير كافية أو مفقودة", reason: "" },
  };
  const CODE_RE = /\b([A-Z]{2})\s*-\s*(\d)\s*-\s*(\d{1,2})\b/g;
  const codesIn = (s) => [...new Set([...String(s || "").toUpperCase().matchAll(CODE_RE)].map((m) => `${m[1]}-${m[2]}-${m[3]}`))];

  // ---------- نوع المرفق (بمفاتيح قائمة المرفقات في نموذج المطالبة) ----------
  const KIND_RULES = [
    ["denial", /claim response|remittance|adjudication|rejected|denial|اشعار رفض|سبب الرفض|مرفوض/],
    ["preauth", /pre-?auth|prior authori[sz]ation|approval letter|خطاب الموافقه|الموافقه المسبقه/],
    ["discharge", /discharge summary|ملخص الخروج|تقرير الخروج/],
    ["admission", /admission (?:note|summary)|ملخص الدخول/],
    ["triage", /emergency department|triage|\ber report|تقرير الطواري|الطواري|طواري/],
    ["imaging", /radiology|imaging report|\bmri\b|\bct scan|ultrasound report|تقرير الاشعه/],
    ["lab", /laboratory|lab results|تحاليل|المختبر/],
    ["rx", /prescription|وصفه طبيه/],
    ["plan", /treatment plan|plan of care|خطه العلاج/],
  ];
  function kindOfDoc(d) {
    const t = an(d.lines.flat().slice(0, 40).join("\n") + "\n" + d.file);
    const k = KIND_RULES.find(([, re]) => re.test(t));
    return k ? k[0] : d.scanned ? "" : "note";
  }

  // ---------- الخدمات المستنتجة من نص التقارير ----------
  const SVC_RULES = [
    ["RAD-MRI", /\bmri\b|رنين مغناطيسي/], ["RAD-CT", /\bct\b(?! ?scan report)|\bct scan|اشعه مقطعيه|الاشعه المقطعيه/],
    ["RAD-US", /ultrasound|sonograph|اشعه صوتيه|الموجات فوق الصوتيه|سونار/], ["RAD-XR", /x-?ray|اشعه سينيه/],
    ["LAB-CBC", /\bcbc\b|\bwbc\b|صوره دم كامله/], ["LAB-HBA1C", /hba1c|السكر التراكمي/], ["LAB-LIPID", /lipid|cholesterol|دهون الدم/],
    ["LAB-VITD", /vitamin d|فيتامين د/], ["ENDO-UGI", /upper endoscopy|gastroscopy|\begd\b|منظار علوي/], ["PHY-SES", /physiotherapy|physical therapy|علاج طبيعي/],
  ];
  const ICD = /\b([A-TV-Z]\d{2}(?:\.\d{1,4})?)\b/;
  const ACHI = /\b(\d{5}-\d{2})\b/;
  const EMERG = /emergency|triage|ambulance|resuscitation|\ber\b|طواري|اسعاف/;
  const ARRIVE = /ambulance|triage|arriv|brought|حضر[^.]{0,30}طواري|وصل[^.]{0,30}طواري|اسعاف/;
  const CHRONIC = /(?:past (?:medical )?history|pmh|known|history of|تاريخ مرضي|مزمن)[^\n]*(?:known|chronic|for \d+ years?|since|مزمن|منذ \S+ سن)/;
  const NO_HISTORY = /no (?:significant |known )?(?:past )?medical history|لا يوجد تاريخ مرضي/;

  // ---------- الاستخراج الرئيسي ----------
  // docs: [{file, size, pages:[نص الصفحة], scanned}] · opts.insurers: أسماء شركات التأمين المعروفة لمطابقة الاسم
  function extract(inDocs, opts = {}) {
    const docs = (inDocs || []).map((d) => ({ ...d, lines: (d.pages || []).map(lines) }));
    docs.forEach((d) => { d.kind = kindOfDoc(d); });
    const den = docs.filter((d) => d.kind === "denial"), med = docs.filter((d) => d.kind !== "denial");
    const all = [...med, ...den]; // البيانات الطبية من التقارير أولاً، وإشعار الرفض يكمّل بيانات المريض والوثيقة
    const F = {}; const put = (path, x, v) => { if (x && (v ?? x.v) !== "" && F[path] == null) F[path] = { v: v ?? x.v, file: x.file, page: x.page, q: x.q }; };

    // المريض والوثيقة
    put("beneficiary.name", labeled(all, "name", (v) => /\p{L}{2}/u.test(v) && !/\d{3}/.test(v)));
    put("episodeNo", labeled(all, "episode", (v) => /\w{3}/.test(v)), null);
    { const x = labeled(all, "pid", (v) => /^\d{10}$/.test(v.replace(/\s/g, ""))); if (x) put("beneficiary.patientId", x, x.v.replace(/\s/g, "")); }
    put("beneficiary.memberId", labeled(all, "member", (v) => /^[\w-]{4,}$/.test(v)));
    put("beneficiary.policyNo", labeled(all, "policy", (v) => /^[\w-]{3,}$/.test(v)));
    put("beneficiary.dob", dateField(all, "dob"));
    { const x = labeled(all, "gender", (v) => /^(m|f|male|female|ذكر|انثي|أنثى)\b/i.test(an(v)));
      if (x) put("beneficiary.gender", x, /^(f|female|انثي)/i.test(an(x.v)) ? "female" : "male");
      else { const y = find(all, /\b\d{1,3}[- ]?(?:year|yr)s?[- ]old (male|female|man|woman|boy|girl)\b|\b(male|female) patient\b/);
        if (y) put("beneficiary.gender", y, /female|woman|girl/.test(y.m[0]) ? "female" : "male"); } }

    // الطبيب
    put("careTeam.name", labeled(all, "doctor", (v) => /\p{L}{2}/u.test(v)));
    put("careTeam.license", labeled(all, "license", (v) => /^[\w-]{3,}$/.test(v)));
    put("careTeam.specialty", labeled(all, "specialty", (v) => /\p{L}{3}/u.test(v)));

    // الوثيقة والموافقة
    { const x = labeled(all, "insurer"); const names = opts.insurers || [];
      const hit = x && names.find((n) => an(n).includes(an(x.v)) || an(x.v).includes(an(n).split(" · ")[0]));
      if (hit) put("insurer", x, hit); }
    put("preauthRef", labeled(all, "preauth", (v) => /\d/.test(v) && /^[\w/-]{3,}$/.test(v)));
    put("eligibilityRef", labeled(all, "elig", (v) => /\d/.test(v) && /^[\w/-]{3,}$/.test(v)));

    // التواريخ ونوع الزيارة
    const admit = dateField(med, "admit"), disch = dateField(med, "disch");
    const visit = dateField(med, "visit") || dateField(med, "arrival") || admit || dateField(den, "visit");
    put("date", visit);
    const emer = find(med, EMERG);
    let days = 0;
    if (admit && disch) days = Math.max(1, Math.round((new Date(disch.v) - new Date(admit.v)) / 864e5));
    if (admit || /تقرر التنويم|admit(?:ted)? to (?:ward|ccu|icu)|admission/.test(an(med.map((d) => d.lines.flat().join(" ")).join(" ")))) {
      const src = admit || find(med, /تقرر التنويم|admit(?:ted)? to|admission/);
      put("subType", src, "ip"); put("type", src, "institutional");
    } else if (emer) { put("subType", emer, "emr"); }

    // الشكوى الرئيسية والمدة
    let cc = labeled(med, "cc");
    if (!cc) { const y = find(med, /(?:presented|presenting|came|حضر|راجع|جاء)[^.]{0,40}(?:with|ب)/); if (y) cc = { v: y.ln.replace(/^[^:]{0,30}:\s*/, ""), file: y.file, page: y.page, q: y.q }; }
    put("supporting.chiefComplaint", cc);
    { let o = labeled(med, "onset");
      if (!o && cc) { const m = an(cc.v).match(/\bfor (\d+|a|an|one|two|three) (hours?|days?|weeks?|months?|years?)\b|منذ (\S+)(?: (يوم|ايام|يومين|اسبوع|اسابيع|شهر|اشهر|ساعه|ساعات|سنه))?/);
        if (m) o = { v: cc.v.slice(m.index, m.index + m[0].length), file: cc.file, page: cc.page, q: cc.q }; }
      put("supporting.onset", o); }

    // العلامات الحيوية
    const V = [
      ["supporting.vitals.sys", /(?:\bbp\b|blood pressure|ضغط الدم|الضغط)\s*[:：]?\s*(\d{2,3})\s*\/\s*\d{2,3}/],
      ["supporting.vitals.dia", /(?:\bbp\b|blood pressure|ضغط الدم|الضغط)\s*[:：]?\s*\d{2,3}\s*\/\s*(\d{2,3})/],
      ["supporting.vitals.pulse", /(?:\bhr\b|heart rate|pulse|\bpr\b|النبض)\s*[:：]?\s*(\d{2,3})/],
      ["supporting.vitals.spo2", /(?:spo2|o2 sat(?:uration)?|saturation|تشبع الاكسجين|الاكسجين)\s*[:：]?\s*(\d{2,3})\s*%?/],
      ["supporting.vitals.temp", /(?:\btemp(?:erature)?\b|الحراره)\s*[:：]?\s*(\d{2}(?:\.\d)?)/],
      ["supporting.vitals.resp", /(?:\brr\b|resp(?:iratory)?(?: rate)?|التنفس)\s*[:：]?\s*(\d{1,2})\b/],
    ];
    V.forEach(([p, re]) => { const x = find(med, re); if (x) put(p, x, x.m[1]); });

    // التشخيص
    const dx = []; const dxSeen = new Set();
    for (const d of [...med, ...den]) for (const [pi, pg] of d.lines.entries()) {
      let sec = "";
      for (const ln of pg) {
        const a = an(ln); const isDx = /diagnos|icd|تشخيص|التشخيص/.test(a);
        if (isDx) sec = /secondary|other|additional|ثانوي|اخري/.test(a) ? "secondary" : "principal";
        else if (/[:：]/.test(ln)) sec = "";
        if (!isDx && !sec) continue;
        const m = ln.match(ICD);
        const type = /principal|primary|main|رئيسي/.test(a) ? "principal" : /secondary|other|additional|ثانوي/.test(a) ? "secondary" : sec || "principal";
        if (m) {
          if (dxSeen.has(m[1])) continue; dxSeen.add(m[1]);
          const desc = ln.slice(m.index + m[1].length).replace(/^[\s:：\-–—,]+/, "").trim();
          dx.push({ code: m[1], desc, type, file: d.file, page: pi + 1, q: ln });
        } else if (isDx) {
          const desc = ln.replace(/^.*?(?:diagnos[ie]s|التشخيص|تشخيص)[^:：]*[:：]\s*/i, "").trim();
          if (desc && desc !== ln && !dx.some((x) => x.desc === desc)) dx.push({ code: "", desc, type, file: d.file, page: pi + 1, q: ln });
        }
      }
    }
    // رئيسي واحد فقط: أول رئيسي، والبقية ثانوية
    let hasP = false; dx.forEach((x) => { if (x.type === "principal") { if (hasP) x.type = "secondary"; hasP = true; } });
    if (dx.length && !hasP) dx[0].type = "principal";

    // الخدمات
    const items = [];
    if (emer) items.push({ svc: "ER-VISIT", code: "", qty: 1, price: "", file: emer.file, page: emer.page, q: emer.q });
    if (days) items.push({ svc: "ADM-DAY", code: "", qty: days, price: "", file: (disch || admit).file, page: (disch || admit).page, q: (disch || admit).q });
    SVC_RULES.forEach(([svc, re]) => { const x = find(med, re); if (x) items.push({ svc, code: "", qty: 1, price: "", file: x.file, page: x.page, q: x.q }); });
    for (const d of med) for (const [pi, pg] of d.lines.entries()) for (const ln of pg) {
      const m = ln.match(ACHI);
      if (m) { const desc = ln.slice(m.index + m[1].length).replace(/^[\s:：\-–—,]+/, "").trim() || ln.replace(/^[^:]*:\s*/, "");
        if (!items.some((x) => x.code === m[1])) items.push({ svc: "PROC", code: m[1], desc, qty: 1, price: "", file: d.file, page: pi + 1, q: ln }); }
    }
    if (!items.some((x) => x.svc === "PROC")) for (const d of med) for (const [pi, pg] of d.lines.entries()) for (const ln of pg) {
      const a = an(ln);
      if (/^(?:procedure|operation|الاجراء|العمليه)\s*[:：]/.test(a) || /(?:performed|اجراء|استيصال)/.test(a) && /(?:pci|stent|ectomy|otomy|plasty|scopy|استيصال|منظار|عمليه)/.test(a)) {
        if (!items.some((x) => x.svc === "PROC")) items.push({ svc: "PROC", code: "", desc: ln.replace(/^[^:：]{0,20}[:：]\s*/, ""), qty: 1, price: "", file: d.file, page: pi + 1, q: ln });
      }
    }

    // المبرر الطبي: الأسطر السريرية كما وردت
    const J = []; const JRE = /^(?:plan|assessment|impression|indication|ecg|hpi|history of present illness|clinical (?:notes|findings)|findings|الخطه|التقييم|الانطباع|المبرر|سبب)|triage level|performed|تقرر|اجري/;
    for (const d of med) for (const [pi, pg] of d.lines.entries()) for (const ln of pg) if (JRE.test(an(ln)) && J.length < 5 && !J.some((x) => x.q === ln)) J.push({ v: ln, file: d.file, page: pi + 1, q: ln });
    if (J.length) put("supporting.justification", J[0], J.map((x) => x.v).join(" "));

    // حالة مزمنة أو سابقة
    { const x = find(med, CHRONIC); if (x) put("preexisting", x, "yes"); else { const y = find(med, NO_HISTORY); if (y) put("preexisting", y, "no"); } }

    // إشعار الرفض
    let denial = null;
    if (den.length) {
      const text = den.map((d) => d.lines.flat().join("\n")).join("\n");
      const codes = codesIn(text);
      const no = labeled(den, "claimNo", (v) => /\d/.test(v));
      const amt = labeled(den, "rejAmt", (v) => /\d/.test(v)) || labeled(den, "claimAmt", (v) => /\d/.test(v));
      const rs = labeled(den, "reason", (v) => /\p{L}{3}/u.test(v) && codesIn(v).length === 0) || labeled(den, "reason");
      const ins = labeled(den, "insurer"); const names = opts.insurers || [];
      const insurer = ins ? (names.find((n) => an(n).includes(an(ins.v)) || an(ins.v).includes(an(n).split(" · ")[0])) || ins.v) : "";
      const codeTxt = codes.filter((c) => NPHIES[c]).map((c) => `${c} ${NPHIES[c].ar}`).join("؛ ");
      const reasonText = [codeTxt, rs && rs.v].filter(Boolean).join(". ");
      const mapped = codes.map((c) => NPHIES[c] && NPHIES[c].reason).find(Boolean) || "";
      denial = { found: true, claimNo: no ? no.v : "", insurer, amount: amt ? Math.round(Number(amt.v.replace(/[^\d.]/g, ""))) || 0 : 0, reasonText, codes, reasonCode: mapped,
        file: den[0].file, src: { claimNo: no, amount: amt, reason: rs, insurer: ins } };
    }

    const scanned = docs.filter((d) => d.scanned).map((d) => d.file);
    const arr = find(med, ARRIVE);
    return { route: denial ? "denial" : "new", arrival: arr ? { file: arr.file, page: arr.page, q: arr.q, v: arr.q } : null, fields: F, diagnoses: dx, items, denial, scanned,
      docs: docs.map((d) => ({ file: d.file, size: d.size || 0, kind: d.kind, pages: d.pages.length, chars: d.pages.join("").length, scanned: !!d.scanned })) };
  }

  // ---------- الحقول الإلزامية في النموذج، وما ينقص منها ----------
  const REQUIRED = [
    ["date", "تاريخ الزيارة"], ["episodeNo", "رقم الملف أو الحلقة"], ["insurer", "شركة التأمين"],
    ["beneficiary.patientId", "رقم الهوية أو الإقامة"], ["beneficiary.memberId", "رقم العضوية"], ["beneficiary.dob", "تاريخ الميلاد"], ["beneficiary.gender", "الجنس"],
    ["careTeam.name", "اسم الطبيب"], ["careTeam.license", "رقم الترخيص"], ["careTeam.specialty", "التخصص"],
    ["supporting.chiefComplaint", "الشكوى الرئيسية"],
  ];
  const getPath = (o, p) => p.split(".").reduce((x, k) => (x == null ? x : x[k]), o);
  function missing(claim) {
    const out = REQUIRED.filter(([p]) => !String(getPath(claim, p) ?? "").trim()).map(([path, label]) => ({ path, label }));
    const dx = (claim.diagnoses || []).find((d) => d.type === "principal");
    if (!dx || !dx.code) out.push({ path: "diagnoses", label: "رمز التشخيص الرئيسي (ICD-10-AM)" });
    (claim.items || []).forEach((it, i) => {
      if (it.svc === "PROC" && !it.code) out.push({ path: "items." + i, label: "رمز الإجراء (ACHI) لـ" + (it.desc || "الإجراء").slice(0, 30) });
      if (it.svc === "PROC" && (it.price === "" || it.price == null)) out.push({ path: "items." + i, label: "سعر الإجراء: " + (it.desc || it.code || "").slice(0, 30) });
    });
    if (!(claim.items || []).length) out.push({ path: "items", label: "الخدمات" });
    return out;
  }

  // يبني مطالبة (بصيغة نموذج ما قبل الإرسال) من نتيجة الاستخراج فوق مطالبة فارغة
  function toClaim(R, blank) {
    const c = JSON.parse(JSON.stringify(blank)); const auto = {};
    const set = (p, v) => { const k = p.split("."); let x = c; k.slice(0, -1).forEach((y) => { x[y] = x[y] || {}; x = x[y]; }); x[k[k.length - 1]] = v; };
    Object.entries(R.fields).forEach(([p, f]) => { set(p, f.v); auto[p] = { file: f.file, page: f.page, q: f.q }; });
    if (R.diagnoses.length) { c.diagnoses = R.diagnoses.map((d) => ({ code: d.code, type: d.type, desc: d.desc })); R.diagnoses.forEach((d, i) => { if (d.code) auto["dx." + i] = { file: d.file, page: d.page, q: d.q }; }); }
    if (R.items.length) { c.items = R.items.map((x) => ({ svc: x.svc, code: x.code, qty: x.qty, price: x.price, ...(x.desc ? { desc: x.desc } : {}) })); R.items.forEach((x, i) => { auto["it." + i] = { file: x.file, page: x.page, q: x.q }; }); }
    c.attachments = R.docs.map((d) => ({ name: d.file, size: d.size, kind: d.kind && d.kind !== "denial" ? d.kind : d.kind === "denial" ? "other" : "" })).map((a) => ({ ...a, kind: a.kind || "other" }));
    c.auto = auto;
    c.intake = { at: new Date().toISOString(), files: R.docs.length, filled: Object.keys(auto).length, scanned: R.scanned };
    return c;
  }

  // ---------- للاعتراض: الوقائع الطبية من المرفقات بصيغة الاستخراج التي يفهمها مسار الرد ----------
  function factsOf(R) {
    const F = R.fields, out = [];
    const add = (label, x, v) => { if (x) out.push({ text: `${label}: ${(v ?? x.v).replace(/[.\s]+$/, "")}`, file: x.file, page: x.page }); };
    if (R.arrival) add("وصول المريض", R.arrival, R.arrival.q);
    add("الشكوى الرئيسية", F["supporting.chiefComplaint"]);
    const vs = [["supporting.vitals.sys", "الضغط", (v, F2) => v + "/" + ((F2["supporting.vitals.dia"] || {}).v || "")], ["supporting.vitals.pulse", "النبض"], ["supporting.vitals.spo2", "الأكسجين", (v) => v + "%"], ["supporting.vitals.temp", "الحرارة"], ["supporting.vitals.resp", "التنفس"]]
      .filter(([p]) => F[p]).map(([p, t, f]) => `${t} ${f ? f(F[p].v, F) : F[p].v}`);
    if (vs.length) { const s = F["supporting.vitals.sys"] || F["supporting.vitals.pulse"] || F["supporting.vitals.spo2"]; out.push({ text: "العلامات الحيوية: " + vs.join("، "), file: s.file, page: s.page }); }
    const p = R.diagnoses.find((d) => d.type === "principal"); if (p) add("التشخيص الرئيسي", p, `${p.code} ${p.desc}`.trim());
    (F["supporting.justification"] ? F["supporting.justification"].v.split(/(?<=\.)\s+(?=[A-Zا-ي])/) : []).slice(0, 3).forEach((s) => { const j = F["supporting.justification"]; if (s.length > 8 && !out.some((o) => o.text.includes(s.replace(/[.\s]+$/, "")))) out.push({ text: "من التقرير: " + s.replace(/[.\s]+$/, ""), file: j.file, page: j.page }); });
    const pr = R.items.find((x) => x.svc === "PROC"); if (pr && !out.some((o) => o.text.includes(pr.q))) add("الإجراء", pr, pr.code ? `${pr.code} ${pr.desc}` : pr.desc);
    if (R.items.some((x) => x.svc === "ADM-DAY")) { const a = R.items.find((x) => x.svc === "ADM-DAY"); add("مدة التنويم", a, `${a.qty} أيام (${a.q})`); }
    return out.slice(0, 8);
  }
  // متطلبات الإثبات التي تثبتها المرفقات فعلاً (بقواعد واضحة؛ ما لا يثبته مستند يبقى ناقصاً)
  function supportOf(R, reqs) {
    const medDoc = R.docs.find((d) => d.kind !== "denial" && d.chars > 25);
    const pr = R.items.find((x) => x.svc === "PROC");
    return (reqs || []).map((q) => {
      const t = q.text;
      if (/التقارير الطبيه|التقارير الطبية|التقرير الطبي|تقرير طبي/.test(t) && medDoc) return { id: q.id, file: medDoc.file, page: 1 };
      if (/هل تم الإجراء فعلاً|تم الإجراء/.test(t) && pr) return { id: q.id, file: pr.file, page: pr.page };
      if (/فواتير|إيصالات/.test(t)) { const inv = R.docs.find((d) => /invoice|فاتور/i.test(d.file)); if (inv) return { id: q.id, file: inv.file, page: 1 }; }
      return null;
    }).filter(Boolean);
  }
  function toExtraction(R, reqs) {
    const facts = factsOf(R);
    const KMAP = (k) => (k === "denial" ? "denial" : k ? "medical" : "other");
    return { source: "local", model: "", documents: R.docs.map((d) => ({ file: d.file, kind: KMAP(d.kind), pages: d.pages, findings: facts.filter((f) => f.file === d.file).map((f) => ({ text: f.text, page: f.page })) })),
      denial: R.denial ? { found: true, claimNo: R.denial.claimNo, insurer: R.denial.insurer, amount: R.denial.amount, reasonText: R.denial.reasonText } : { found: false },
      facts, support: supportOf(R, reqs) };
  }

  const api = { clean, an, parseDate, extract, missing, toClaim, toExtraction, factsOf, supportOf, codesIn, NPHIES, REQUIRED, kindOfDoc };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SanadIntake = api;
})(typeof window !== "undefined" ? window : this);
