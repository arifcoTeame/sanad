/* سَنَد — محرك فحص سبب الرفض (يعمل دون إنترنت، بلا مكتبات خارجية)
 * المدخلات: وقائع المطالبة + سبب الرفض المقترح (نص حر)
 * المخرجات: سبب الرفض المصنَّف، المبادئ والسوابق المربوطة، حكم الاتساق، الأدلة المشترطة، مسودة رد، ونتيجة بوابة التحقق.
 * يعمل في المتصفح (window.Sanad) وفي Node (module.exports).
 */
(function (root) {
  "use strict";

  // ---------- 1. تطبيع النص العربي ----------
  const DIAC = /[ً-ٰٟۖ-ۭـ]/g;
  function normalize(s) {
    return String(s || "")
      .replace(/\s+(?=[ً-ْ])/g, "") // مسافة شاردة قبل حركة (أثر استخراج PDF)
      .replace(DIAC, "")
      .replace(/[إأآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
      .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/[^ء-ي0-9a-zA-Z/]+/g, " ")
      .replace(/\s+/g, " ").trim();
  }
  // للمطابقة الحرفية: بلا مسافات ولا علامات
  const compact = (s) => normalize(s).replace(/[\s/]/g, "");

  const STOP = new Set("في من على الى عن ان او ما لا مع هذا هذه ذلك التي الذي وقد قد كما بعد قبل حيث تم كان كانت عليه عليها له لها به بها بين اي غير ثم انه انها هو هي وهو وهي ضد".split(" "));
  function stem(w) {
    if (w.length > 4 && /^(وال|بال|كال|فال|لل)/.test(w)) w = w.slice(3);
    else if (w.length > 3 && w.startsWith("ال")) w = w.slice(2);
    else if (w.length > 3 && /^[وفب]/.test(w)) w = w.slice(1);
    if (w.length > 4 && /(ات|ون|ين|ها|هم)$/.test(w)) w = w.slice(0, -2);
    else if (w.length > 3 && /[هي]$/.test(w)) w = w.slice(0, -1);
    return w;
  }
  function tokens(s) {
    const ws = normalize(s).split(" ").filter((w) => w.length > 1 && !STOP.has(w)).map(stem).filter((w) => w.length > 1);
    const out = ws.slice();
    for (let i = 0; i + 1 < ws.length; i++) out.push(ws[i] + "_" + ws[i + 1]);
    return out;
  }

  // ---------- 2. فهرس TF-IDF ----------
  function buildIndex(docs) {
    const df = new Map();
    const tfs = docs.map((d) => {
      const tf = new Map();
      for (const t of tokens(d)) tf.set(t, (tf.get(t) || 0) + 1);
      for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
      return tf;
    });
    const N = docs.length;
    const idf = (t) => Math.log((N + 1) / ((df.get(t) || 0) + 1)) + 1;
    const vec = (tf) => {
      const v = new Map(); let n = 0;
      for (const [t, c] of tf) { const w = (1 + Math.log(c)) * idf(t); v.set(t, w); n += w * w; }
      n = Math.sqrt(n) || 1; for (const [t, w] of v) v.set(t, w / n); return v;
    };
    return { vecs: tfs.map(vec), embed: (s) => { const tf = new Map(); for (const t of tokens(s)) tf.set(t, (tf.get(t) || 0) + 1); return vec(tf); } };
  }
  function cos(a, b) { let s = 0; const [x, y] = a.size < b.size ? [a, b] : [b, a]; for (const [t, w] of x) { const u = y.get(t); if (u) s += w * u; } return s; }

  // ---------- 3. الأدلة التي اشترطتها اللجان (لأسباب نطاق النموذج الأولي) ----------
  // كل بند: [النص، نمط يُظهره (اختياري؛ بدونه يظهر دائماً)]
  const EVIDENCE = {
    R01: [["تقرير الحادث الصادر من الجهة المختصة (نجم أو المرور)"], ["تاريخ الإبلاغ مقارنةً بتاريخ الحادث، وسبب التأخر إن وجد", /بلاغ|تاخر|تاخير|متاخر/]],
    R02: [["فواتير مؤرخة تحمل بيانات المركبة محل المطالبة"], ["ما يثبت ماهية البضاعة وملكيتها وقت الحادث", /بضاع|حمول|شحن/], ["ما يربط التلف بالحادث مباشرة (التقرير وملحقاته والصور)"], ["تقرير الجهة المختصة بالإصابة أو الوفاة", /ديه|وفا|اصاب|علاج|مستشفي/], ["فواتير العلاج التي تثبت التكبد الفعلي", /علاج|مستشفي|طبي/]],
    R03: [["تقرير من الجهة المختصة يثبت عدم صحة الحادث أو بياناته"], ["لا يكفي الاشتباه أو مؤشرات الاحتيال وحدها"]],
    R04: [["نسبة الإدانة كما قررتها الجهة المختصة؛ لا يُعترض عليها أمام اللجان"], ["أي قرار رسمي بتعديل النسبة"]],
    R05: [["التقديرات الرسمية (مقومو الحكومة أو الجهات المعتمدة)"], ["تقرير الجهة مصدرة الفواتير عند الخلاف على قيمتها", /فاتور/], ["تقرير معاين الشركة وحده لا يغلب تقرير الجهة المختصة", /معاين|مقدر|خبير/]],
    R06: [["رخصة قيادة السائق: نوعها وتاريخ انتهائها"], ["مطابقة فئة الرخصة لنوع المركبة"], ["عذر تعذّر التجديد (عجز أو وفاة) خلال 50 يوماً إن وُجد", /منتهي|انتهاء|تجديد/], ["هل السائق مذكور في جدول الوثيقة؟", /عمر|سن|فيه عمري|عمريه/]],
    R07: [["تقرير الجهة المختصة بمكان الحادث: هل هو مرخص للعامة؟"], ["دليل يقيني على استعمال المركبة آلية عمل وقت الحادث"]],
    R08: [["نموذج طلب التأمين الموقّع المثبت للبيانات المقدمة"], ["ما يثبت جوهرية المعلومة وأثرها في القسط (العبء على الشركة)"]],
    R09: [["نص الشرط في الوثيقة، وهل هو من الاستثناءات العامة؟"], ["تاريخ تقديم المطالبة مقارنةً بالمدة المحددة"], ["لا يُحتج على الطرف الثالث بمخالفة الشروط إلا بالاستثناءات العامة", /طرف ثالث|الغير/]],
    R10: [["نص الوثيقة: هل البند مشمول أو مستثنى صراحة؟"], ["ظاهر استعمال الملحق مع المركبة", /ملحق|مقطور|فلم|افلام/], ["نوع المركبة والحمولة المقبولة في الوثيقة", /حمول|نقل/]],
    R11: [["المستندات الرسمية لسريان الوثيقة (رقمها وتاريخها)"], ["إثبات الإلغاء بالطرق المقررة، لا بأثر تلقائي", /الغاء|ملغا/], ["سجل دفع القسط وطلب التجديد", /تجديد|قسط/]],
    R12: [["بند آلية التعويض في الوثيقة (القيمة السوقية أو التأمينية، التحمل، الاستهلاك)"], ["تقرير جهة التقدير بالخسارة الكلية", /كلي/], ["ما يثبت امتناع المؤمن له عن الإصلاح في الورش المعتمدة دون مبرر", /ورش|اصلاح|وكال/]],
    R13: [["تاريخ اكتمال المستندات وتاريخ التسوية"], ["إثبات أضرار التأخير؛ فهي لا تُفترض"]],
    R14: [["تقرير الحادث بوصف صريح للمخالفة في خانة سبب الرجوع"], ["إثبات تعويض الطرف الثالث فعلياً (الخصم من الحساب البنكي وصلته بالواقعة)"], ["مستندات رسمية مختومة من الجهة المصدرة"]],
    H01: [["تقرير طبي من أهل الاختصاص يحدد هل الحالة سابقة أو مزمنة"], ["ما يثبت علم المؤمن له بالحالة عند طلب التأمين (العبء على الشركة)"], ["سجل التعاملات السابقة مع المؤمن له لدى الشركة", /سابق|مطالبات|تعامل|زيار/]],
    H02: [["نص الوثيقة: هل تسمح بالعلاج خارج الشبكة؟ وبأي أسعار؟"], ["ما يثبت أن العلاج تم خارج الشبكة فعلاً (العبء على الشركة)"], ["مقارنة التكلفة بالأسعار المعقولة داخل الشبكة", /تكلف|سعر|اسعار|مبلغ/], ["هل كانت الحالة طارئة؟ في الطوارئ يحق العلاج خارج الشبكة دون الرجوع لشركة التأمين", /طار|طوار|اسعاف|انعاش/]],
    H03: [["فواتير وإيصالات تثبت الصرف"], ["ما يثبت أن المطالِب نفسه دفع المصاريف"], ["هل دفعت جهة أخرى (خيرية أو صاحب عمل) التكاليف؟", /خيري|جهه|صاحب العمل/], ["هل طُلب من المستفيد دفع مبالغ غير نسبة التحمل أو توقيع تعهد بالسداد؟ كلاهما محظور على مقدم الخدمة", /نقد|تعهد|دفع|سدد|رسوم/]],
    H04: [["التقرير الطبي بالمبرر العلاجي للإجراء"], ["مطابقة وصف الحالة في التقارير لنص الوثيقة لا لتسميتها"], ["نص الاستثناء في الوثيقة، وهل يخالف الوثيقة الموحدة", /استثناء|مستثن|نقدي/], ["بند الاستثناء ورمز الرفض المحددان كتابياً في إشعار الرفض"]],
    H05: [["التقارير الطبية الصادرة عن الجهة المعالجة بوصف الحالة"], ["تعريف الحالة الطارئة في الوثيقة"], ["مستوى فرز الحالة في سجل الطوارئ (1 الإنعاش، 2 الطوارئ، 3 الحالة العاجلة)"], ["وقت إشعار شركة التأمين مقارنةً بمهلة 24 ساعة من استقبال الحالة"]],
    H06: [["تاريخ طلب الموافقة وتاريخ إصدارها مقارنةً بالمدة النظامية"], ["ما يثبت أن التأخير من مقدم الخدمة لا من الشركة"], ["وقت إرسال الطلب ووقت رد الشركة: إن لم ترد خلال 60 دقيقة يُعامل الطلب على أساس الموافقة"], ["هل الخدمة مستثناة أصلاً من الموافقة المسبقة؟ (طوارئ من مستوى 1 إلى 3، تنويم طارئ، عيادات أقل من 500 ريال، أول جلسة علاج طبيعي)"], ["رمز الرفض المعتمد وأسباب الرفض المكتوبة إن رُفض الطلب", /رفض|رمز/]],
    H07: [["تاريخ وقوع العلة مقارنةً بفترة التغطية"], ["سجل ربط المؤمن له بالوثيقة لدى الجهات المعنية", /ربط|اضاف|مضاف/], ["هل كان المستفيد منوَّماً بسبب علة جارية عند انتهاء التغطية؟ تستمر التغطية حتى خروجه بحد 365 يوماً", /تنويم|منوم|مستشفي|انتهاء|انتهت/]],
    H08: [["هل تم الإجراء فعلاً؟ المطالبة بإجراء مستقبلي سابقة لأوانها"]],
  };
  function evidenceFor(code, text, precs) {
    const t = normalize(text);
    if (!EVIDENCE[code]) return precs.map((p) => p.note);
    return EVIDENCE[code].filter((e) => !e[1] || e[1].test(t)).map((e) => e[0]);
  }
  const EFFECT = { S: "لصالح الشركة", W: "ضد الرفض", C: "حسب المستندات" };

  // ---------- 4. بناء المحرك ----------
  function createTrackEngine(kb, opts = {}) {
    const exclude = new Set(opts.exclude || []); // للتقييم: حجب حالات من قاعدة المعرفة
    const precBy = new Map(kb.precedents.map((p) => [p.code, p]));
    const princBy = new Map(kb.principles.map((p) => [p.code, p]));
    // نماذج التدريب: كل سابقة مربوطة بسبب (غير محجوبة)
    const ex = [];
    for (const r of kb.reasons) for (const l of r.precedents) {
      if (exclude.has(l.code)) continue;
      const p = precBy.get(l.code); if (!p) continue;
      ex.push({ reason: r.code, link: l, p, text: caseText(p) + " " + l.note + " " + p.statement });
    }
    const profiles = kb.reasons.map((r) => r.name + " " + r.insurer_wording + " " + ex.filter((e) => e.reason === r.code).map((e) => e.link.note).join(" "));
    const idx = buildIndex(ex.map((e) => e.text).concat(profiles));
    const exVec = idx.vecs.slice(0, ex.length), profVec = idx.vecs.slice(ex.length);

    // الحقائق المرجعية للتحقق
    const corpus = [];
    for (const p of kb.precedents) {
      corpus.push({ ref: p.code, kind: "سابقة", text: compact(p.statement), page: p.pages && p.pages[0] });
      corpus.push({ ref: p.code, kind: "سابقة", text: compact(p.full_text || ""), page: p.pages && p.pages[0] });
    }
    for (const p of kb.principles) corpus.push({ ref: p.code, kind: "مبدأ", text: compact(p.text), page: p.page });
    // النصوص النظامية (لائحة حماية المستفيدين، سياسة الموافقات المسبقة، وثيقة الضمان الأساسية)
    const regs = kb.regulations || { docs: {}, items: [], by_reason: {} };
    const regBy = new Map(regs.items.map((x) => [x.code, x]));
    for (const x of regs.items) corpus.push({ ref: x.code, kind: "نص نظامي", text: compact(x.text), page: x.page });
    const decisionNos = new Map();
    const dn = (x) => compact(x).replace(/ه$/, "");
    for (const p of kb.precedents) for (const k of ["appeal_no", "primary_no"]) if (p[k]) decisionNos.set(dn(p[k]), p.code);
    for (const p of kb.principles) for (const d of p.decisions || []) if (!decisionNos.has(dn(d))) decisionNos.set(dn(d), p.code);
    const codes = new Set([...kb.precedents.map((p) => p.code), ...kb.principles.map((p) => p.code), ...regBy.keys()]);
    const sbs = sbsIndex(kb);
    const regOut = (x) => { const d = regs.docs[x.code.split("/")[1]] || {}; return { code: x.code, doc: d.name || "", article: x.article, page: x.page, text: x.text, note: x.note }; };

    function classify(text, track) {
      track = track || "motor";
      const q = idx.embed(text);
      const sc = kb.reasons.map((r, i) => ({ r, i })).filter(({ r }) => (r.track || "motor") === track).map(({ r, i }) => {
        const sims = ex.map((e, j) => (e.reason === r.code ? cos(q, exVec[j]) : 0)).sort((a, b) => b - a);
        const knn = sims[0] || 0, knn2 = sims[1] || 0;
        return { code: r.code, name: r.name, score: 0.5 * cos(q, profVec[i]) + 0.35 * knn + 0.15 * knn2 };
      }).sort((a, b) => b.score - a.score);
      const tot = sc.slice(0, 3).reduce((s, x) => s + x.score, 0) || 1;
      sc.forEach((x) => (x.share = x.score / tot));
      return sc;
    }

    function check(input) {
      const text = (input.facts || "") + " " + (input.reason || "") + " " + (input.reason || "");
      const ranked = classify(text, input.track);
      const top = ranked[0];
      const reason = kb.reasons.find((r) => r.code === (input.forceReason || top.code));
      const q = idx.embed(text);
      const precs = ex.filter((e) => e.reason === reason.code)
        .map((e) => ({ ...e, sim: cos(q, exVec[ex.indexOf(e)]) }))
        .sort((a, b) => b.sim - a.sim).slice(0, 3)
        .map((e) => ({ code: e.p.code, appeal_no: e.p.appeal_no, primary_no: e.p.primary_no, page: e.link.page, branch: e.link.branch, effect: e.link.effect, effectLabel: EFFECT[e.link.effect], note: e.link.note, statement: clean(e.p.statement), operative: clean(e.p.appeal_text || ""), sim: e.sim, topic: e.p.topic }));
      // حكم الاتساق: ترجيح بحسب التشابه
      const w = { S: 0, W: 0, C: 0 }; precs.forEach((p, i) => (w[p.effect] += p.sim * (i === 0 ? 1.5 : 1)));
      const verdict = Object.keys(w).sort((a, b) => w[b] - w[a])[0];
      const principles = reason.principles_linked.map((c) => princBy.get(c)).filter(Boolean).map((p) => ({ code: p.code, text: clean(p.text), page: p.page, linked: true }))
        .concat(reason.principles_thematic.map((c) => princBy.get(c)).filter(Boolean).map((p) => ({ code: p.code, text: clean(p.text), page: p.page, linked: false })));
      const regulations = (regs.by_reason[reason.code] || []).map((c) => regBy.get(c)).filter(Boolean).map(regOut);
      const result = { track: reason.track || "motor", reason: { code: reason.code, name: reason.name, confidence: top.share, alternatives: ranked.slice(1, 3) }, verdict, verdictLabel: EFFECT[verdict], precedents: precs, principles: principles.slice(0, 3), regulations, services: servicesFor(sbs, input.services), evidence: evidenceFor(reason.code, text, precs), inScope: !!reason.mvp, expertReviewed: !!reason.mvp };
      result.draft = draft(input, result);
      result.gate = verify(result.draft);
      return result;
    }

    function clean(s) { return String(s || "").replace(/(^|\s)[\u064B-\u0652]+/g, "$1").replace(/\s+(?=[\u064B-\u0652])/g, "").replace(/\s+/g, " ").trim(); }

    function draft(input, r) {
      const p0 = r.precedents[0], pr = r.principles[0];
      const lines = [];
      if (r.verdict === "S") {
        lines.push(`بالإشارة إلى مطالبتكم${input.claimNo ? " رقم " + input.claimNo : ""}، نفيدكم بأن المطالبة لم تُقبل في وضعها الحالي لسبب: ${r.reason.name}.`);
      } else if (r.verdict === "W") {
        lines.push(`تنبيه داخلي قبل إصدار القرار: استقر قضاء اللجان على إضعاف هذا السبب في وقائع مماثلة. يوصى بمراجعة القرار أو استكمال ما يلي قبل الرفض.`);
      } else {
        lines.push(`بالإشارة إلى مطالبتكم${input.claimNo ? " رقم " + input.claimNo : ""}، نفيدكم بأن البت فيها متوقف على استكمال المستندات المبينة أدناه، لسبب: ${r.reason.name}.`);
      }
      if (pr) lines.push(`المستند: المبدأ (${pr.code}) من مدونة المبادئ، ص ${pr.page}: «${shortQuote(pr.text)}»`);
      if (p0) lines.push(`وفي واقعة مماثلة: السابقة (${p0.code})، القرار الاستئنافي رقم ${p0.appeal_no}، ص ${p0.page}: «${shortQuote(p0.statement)}»`);
      const g0 = r.regulations[0];
      if (g0) lines.push(`والنص النظامي (${g0.code}) من ${g0.doc}، ${g0.article}، ص ${g0.page}: «${shortQuote(g0.text)}»`);
      const fl = (r.services || []).filter((x) => x.flags.length);
      if (fl.length) {
        lines.push("ملاحظات على الخدمات محل المطالبة (دليل SBS):");
        for (const x of fl) for (const f of x.flags) lines.push(`- ${x.code} ${x.short}: ${f.note} ${f.regs.map((c) => "(" + c + ")").join(" ")}`);
      }
      lines.push("المطلوب لاستكمال المطالبة:");
      r.evidence.forEach((e) => lines.push("- " + e));
      return lines.join("\n");
    }
    function shortQuote(s) { const w = s.split(" "); return w.length > 28 ? w.slice(0, 28).join(" ") + " …" : s; }

    // ---------- 5. بوابة التحقق: لا استشهاد، لا جملة ----------
    function verify(text) {
      const findings = [];
      // (أ) كل نص بين «» يجب أن يطابق المدونة حرفياً
      const quotes = [...String(text).matchAll(/«([^»]+)»/g)].map((m) => m[1].replace(/\s*…\s*$/, ""));
      for (const qt of quotes) {
        const c = compact(qt); const hit = c.length > 10 && corpus.find((d) => d.text.includes(c));
        findings.push({ type: "اقتباس", value: qt.slice(0, 60) + (qt.length > 60 ? "…" : ""), ok: !!hit, source: hit ? `${hit.kind} ${hit.ref}` : null });
      }
      // (ب) أرقام القرارات
      const nums = [...String(text).matchAll(/(\d{1,5})\s*\/\s*(أع|أ|ر)\s*\/?\s*(\d{4})/g)];
      for (const m of nums) {
        const key = dn(`${m[1]}/${m[2]}/${m[3]}`);
        const hit = decisionNos.get(key);
        findings.push({ type: "رقم قرار", value: `${m[1]}/${m[2]}/${m[3]}`, ok: !!hit, source: hit || null });
      }
      // (ج) رموز المبادئ والسوابق
      for (const m of String(text).matchAll(/\((\d{1,3}\/(?:م\.م|م\.ش|م\.ع|س\.ت|س\.ع|س\.م|ل\.ح|و\.ض))\)/g)) findings.push({ type: "رمز", value: m[1], ok: codes.has(m[1]), source: codes.has(m[1]) ? m[1] : null });
      const blocked = findings.filter((f) => !f.ok);
      return { ok: blocked.length === 0, findings, blocked };
    }

    function batch(rows) {
      return rows.map((row) => { const r = check(row); return { claimNo: row.claimNo || "", reason: r.reason, verdict: r.verdict, verdictLabel: r.verdictLabel, top: r.precedents[0], gateOk: r.gate.ok, evidence: r.evidence, result: r }; });
    }
    return { classify, check, verify, batch, reasons: kb.reasons, size: ex.length, version: "1.0" };
  }

  // ---------- دليل الخدمات SBS V3: بحث بالرمز وربط بالنصوص النظامية ----------
  const sbsCache = new WeakMap();
  function sbsIndex(kb) {
    if (!kb.sbs) return null;
    if (sbsCache.has(kb.sbs)) return sbsCache.get(kb.sbs);
    const rules = ((kb.sbs_rules && kb.sbs_rules.rules) || []).map((r) => ({ ...r, re: r.pattern ? new RegExp(r.pattern, "i") : null, codeSet: new Set(r.codes || []) }));
    const by = new Map(kb.sbs.rows.map((x) => [x[0], x]));
    const flagsFor = (row) => rules.filter((r) => r.codeSet.has(row[0]) || (r.blocks && (r.blocks[row[2]] || []).includes(row[3])) || (r.re && r.re.test(row[1]) && (!r.chapters || r.chapters.includes(row[2]))))
      .map((r) => ({ id: r.id, kind: r.kind, label: r.label, note: r.note, regs: r.regs }));
    const norm = (c) => { const d = String(c || "").replace(/[٠-٩]/g, (x) => "٠١٢٣٤٥٦٧٨٩".indexOf(x)).replace(/\D/g, ""); return d.length === 9 ? `${d.slice(0, 5)}-${d.slice(5, 7)}-${d.slice(7)}` : null; };
    function lookup(code) {
      const k = norm(code); const row = k && by.get(k);
      if (!row) return null;
      return { code: row[0], short: row[1], chapter: row[2], chapterName: kb.sbs.chapters[row[2]] || "", block: row[3], flags: flagsFor(row) };
    }
    function search(q, limit = 20) {
      q = String(q || "").trim(); if (!q) return [];
      const k = norm(q); if (k) { const r = lookup(k); return r ? [r] : []; }
      const lq = q.toLowerCase(), out = [];
      for (const row of kb.sbs.rows) { if (row[0].startsWith(q) || row[1].toLowerCase().includes(lq) || row[3].toLowerCase().includes(lq)) { out.push(lookup(row[0])); if (out.length >= limit) break; } }
      return out;
    }
    const api = { lookup, search, norm, size: kb.sbs.rows.length };
    sbsCache.set(kb.sbs, api);
    return api;
  }
  // يحوّل قائمة رموز إلى خدمات معروفة/مجهولة؛ المجهول لا يُستشهد به ولا يُبنى عليه
  function servicesFor(sbs, list) {
    if (!sbs || !list || !list.length) return [];
    return [...new Set(list.map(String))].map((c) => sbs.lookup(c) || { code: String(c), unknown: true, flags: [] });
  }

  // محرك لكل مسار (المركبات، الصحي) بفهرس مستقل، حتى لا تؤثر سوابق مسار على تصنيف الآخر
  function createEngine(kb, opts = {}) {
    const tracks = [...new Set(kb.reasons.map((r) => r.track || "motor"))];
    const eng = {};
    for (const t of tracks) eng[t] = createTrackEngine({ ...kb, reasons: kb.reasons.filter((r) => (r.track || "motor") === t) }, opts);
    const pick = (t) => eng[t || "motor"] || eng.motor;
    return {
      classify: (text, track) => pick(track).classify(text, track),
      check: (input) => pick(input.track).check(input),
      verify: (text) => eng.motor.verify(text),
      batch: (rows) => rows.map((row) => pick(row.track).batch([row])[0]),
      evidenceList: (code) => (EVIDENCE[code] || []).map((e) => e[0]),
      sbs: sbsIndex(kb),
      reasons: kb.reasons, regulations: kb.regulations || null, tracks, version: "1.0",
    };
  }

  // نص الحالة كما يُدخل في التقييم: الملخص حتى أول إشارة لقرار اللجنة (لتجنب تسرّب النتيجة)
  function caseText(p) {
    const s = String(p.summary || "");
    const cut = s.search(/(وبتداول|وتداولت|تداولت|وبنظر|وقد تداولت|انتهت|قررت)/);
    return cut > 80 ? s.slice(0, cut) : s.slice(0, 600);
  }

  const api = { createEngine, normalize, compact, caseText, EFFECT };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.Sanad = api;
})(typeof window !== "undefined" ? window : globalThis);
