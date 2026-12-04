// ================= قبل الإرسال: حساب المستشفى (الأطباء ومختصو التأمين معاً) =================
// الطبيب يعبّئ النموذج ← سَنَد يفحصه ← يُرسل عبر الوسيط ← قُبلت (تدقيق التسديد) أو رُفضت (الاعتراض)
// ================= بعد الصرف: تدقيق التسديد مقابل العقد =================
// يعمل داخل الواجهة (يستخدم دوال app.html العامة: $، esc، fmt، stGet، stSet، toast، download، printLetter، go…).
const PS = window.SanadPre;
const CONTRACTS = DEMO.contracts || {};
const contractOf = (c) => CONTRACTS[c.insurer] || {};
const INSURERS = Object.keys(CONTRACTS).filter((k) => k !== "note");
const PRE_ST = {
  draft: ["لم تُرسل بعد", "p-new"], submitted: ["أُرسلت لنفيس", "p-sent"], accepted: ["قُبلت", "p-paid"], rejected: ["رُفضت", "p-bad"],
};
const prePill = (s) => `<span class="hx-pill ${PRE_ST[s][1]}">${PRE_ST[s][0]}</span>`;
const clone = (o) => JSON.parse(JSON.stringify(o));
function preList() { const st = stGet(); return st.__pre || clone(DEMO.preClaims || []); }
function preSave(list) { const st = stGet(); st.__pre = list; stSet(st); }
function preGet(id) { return preList().find((c) => c.id === id); }
function prePut(c) { const L = preList(); const i = L.findIndex((x) => x.id === c.id); if (i < 0) L.unshift(c); else L[i] = c; preSave(L); }
const preAudit = (c) => icdAug(c, PS.audit(c, { contract: contractOf(c), today: new Date().toISOString().slice(0, 10) }));
const isoDay = () => new Date().toISOString().slice(0, 10);
const ST_IC = { pass: ["✓", "y"], warn: ["!", "w"], fail: ["✕", "n"] };
let preOpen = null; let preF = "";

function blankPre() {
  return { id: "PRE-" + Date.now().toString(36).toUpperCase(), status: "draft", date: isoDay(), type: "professional", subType: "op", episodeNo: "", insurer: INSURERS[0] || "",
    eligibilityRef: "", preauthRef: "", preexisting: "no",
    beneficiary: { name: "", patientId: "", memberId: "", policyNo: "", dob: "", gender: "" },
    careTeam: { name: "", license: "", specialty: "", role: "primary" },
    diagnoses: [{ code: "", type: "principal", desc: "" }],
    supporting: { chiefComplaint: "", onset: "", justification: "", vitals: { temp: "", pulse: "", sys: "", dia: "", resp: "", spo2: "" } },
    items: [{ svc: "CONS-GP", code: "", qty: 1, price: "" }], attachments: [] };
}

// ---------- الصفحة الرئيسية: كل المطالبات (قبل الإرسال، والمرسلة، والمرفوضة، والمقبولة) ----------
function renderPre() {
  preOpen = null;
  const all = preList().map((c) => ({ c, a: preAudit(c) }));
  const cases = myCases().map((c) => caseState(c.id));
  const caseIds = new Set(cases.map((c) => c.id));
  // المطالبة التي رُفضت يمثّلها ملف اعتراضها في القائمة
  const pres = all.filter(({ c }) => !(c.status === "rejected" && c.caseId && caseIds.has(c.caseId)));
  const drafts = all.filter(({ c }) => c.status === "draft"), ready = drafts.filter((x) => x.a.ready);
  const risk = drafts.reduce((s, x) => s + x.a.atRisk, 0);
  const openRej = cases.filter((c) => !c.paid);
  const under = payRows().filter((x) => payStage(x) === "under" || payStage(x) === "req");
  const rows = [
    ...pres.map(({ c, a }) => ({ k: c.status === "rejected" ? "rejected" : c.status, o: { draft: 0, submitted: 2, rejected: 1, accepted: 3 }[c.status] ?? 9, html: `<div class="hx-row pre" data-pre="${esc(c.id)}"><div><b class="ltr">${esc(c.id)}</b> · ${esc(c.beneficiary.name || "مريض")}<small>${esc(c.insurer || "—")} · ${esc(c.date || "")}${c.careTeam.name ? " · " + esc(c.careTeam.name) : ""}</small></div>
        <div>${esc((c.items || []).map((it) => PS.svcOf(it).name).join("، ") || "—")}</div><b>${fmt(Math.round(a.totals.payer))}</b>
        <div>${c.status === "draft" ? chk5(a) : '<small class="hx-m">—</small>'}</div><div>${prePill(c.status)}</div></div>` })),
    ...cases.map((c) => ({ k: "rejected", o: c.paid ? 4 : 1, html: `<div class="hx-row pre" data-case="${esc(c.id)}"><div><b class="ltr">${esc(c.claimNo)}</b> · ${esc(c.patient)}<small>${esc(policyOf(c).insurer)}</small></div>
        <div>${esc(shortReason(c))}</div><b>${fmt(c.amount)}</b><div>${stPill(hosStage(c))}</div><div><span class="hx-pill p-bad">رُفضت</span></div></div>` })),
  ].sort((x, y) => x.o - y.o);
  const cnt = (k) => rows.filter((r) => r.k === k).length;
  const F = [["", "الكل", rows.length], ["draft", "لم تُرسل", cnt("draft")], ["submitted", "أُرسلت", cnt("submitted")], ["rejected", "مرفوضة", cnt("rejected")], ["accepted", "قُبلت", cnt("accepted")]].filter((f) => f[0] === "" || f[2]);
  const list = rows.filter((r) => !preF || r.k === preF);
  $("#preBox").innerHTML = `<div class="fade hx">
    <div class="hx-top"><div style="flex:1"><h1>المطالبات</h1>
      <div class="hx-sub">كل مطالبات المستشفى في مكان واحد: الجديدة قبل إرسالها، والمرسلة، والمرفوضة، والمقبولة. ابدأ مطالبة جديدة بإرفاق ملفاتها، ويعبّئ سَنَد النموذج ويفحصه قبل الإرسال.</div></div>
      <label class="btn ghost hx-imp">⇪ استيراد دفعة رفض<input type="file" id="impFile" accept=".json,.csv,application/json,text/csv" hidden></label>
      <button class="btn ghost hx-imp" id="pCsv" ${ready.length ? "" : "disabled"}>⇩ ملف الرفع للوسيط (${ready.length})</button><button class="btn hx-new" id="pNew">+ مطالبة جديدة</button></div>
    <div class="ledger l4">
      <div class="lc go" data-pf="draft"><span>لم تُرسل بعد</span><b>${drafts.length}</b><small>${ready.length} جاهزة للإرسال</small></div>
      <div class="lc"><span>معرّض للرفض فيها</span><b class="${risk ? "bad" : ""}">${fmt(Math.round(risk))}</b><small>ريال حسب الفحص</small></div>
      <div class="lc go" data-pf="rejected"><span>مرفوضة تحتاج متابعة</span><b>${openRej.length}</b><small>${fmt(openRej.reduce((s, c) => s + c.amount, 0))} ريال ←</small></div>
      <div class="lc go lcfee" data-go="pay"><span>نقص في التسديد</span><b>${fmt(Math.round(under.reduce((s, x) => s + x.au.diff, 0)))}</b><small>ريال في ${under.length} مطالبات ←</small></div></div>
    ${cases.some((c) => DEMO.nphiesBatch.cases.some((d) => d.claimNo === c.claimNo)) ? "" : '<p class="disc" style="margin:-4px 0 10px">للتجربة: <a href="#" id="impDemo">استورد دفعة رفض تجريبية</a></p>'}
    <div class="hx-filters">${F.map(([k, t, n]) => `<button data-pf="${k}" class="${preF === k ? "on" : ""}">${t} <b>${n || 0}</b></button>`).join("")}</div>
    <div class="card hx-list"><div class="tblwrap"><div class="hx-rows">
      <div class="hx-row h pre"><span>المطالبة</span><span>الخدمات أو سبب الرفض</span><span>المبلغ</span><span>الفحص أو المرحلة</span><span>الحالة</span></div>
      ${list.map((r) => r.html).join("") || '<div class="hx-empty">لا مطالبات في هذه الحالة. ابدأ بـ«+ مطالبة جديدة».</div>'}
    </div></div></div>
    <p class="disc">قائمة الخدمات والأسعار والعقود تجريبية للعرض، وتُستبدل بعقود المستشفى ورموز SBS الرسمية. الفحوص قواعد واضحة يراجعها خبير الترميز، لا قرار نهائي بالقبول.</p></div>`;
  const B = $("#preBox");
  B.onclick = (ev) => {
    const f = ev.target.closest("[data-pf]"); if (f) { preF = preF === f.dataset.pf && f.classList.contains("lc") ? "" : f.dataset.pf; renderPre(); return; }
    const g = ev.target.closest("[data-go]"); if (g) { go("pay"); renderPay(); return; }
    const k = ev.target.closest("[data-case]"); if (k) { go("cases"); openHosCase(k.dataset.case); return; }
    const r = ev.target.closest("[data-pre]"); if (r) openPre(r.dataset.pre);
  };
  $("#pNew").onclick = () => intakeModal("new");
  $("#pCsv").onclick = () => download(`sanad-claims-${isoDay()}.csv`, PS.toCsv(ready.map((x) => x.c), contractOf), "text/csv;charset=utf-8");
  if ($("#impDemo")) $("#impDemo").onclick = (ev) => { ev.preventDefault(); importCases(DEMO.nphiesBatch.cases, "دفعة تجريبية"); go("pre"); renderPre(); };
  $("#impFile").onchange = async (ev) => { const f = ev.target.files && ev.target.files[0]; if (!f) return; try { importCases(parseImport(await f.text(), f.name), f.name); go("pre"); renderPre(); } catch (e) { toast("تعذّرت قراءة الملف: " + e.message); } };
}
function chk5(a) { return `<span class="chk5">${a.checks.map((k) => `<i class="${k.status}" title="${esc(k.name)}"></i>`).join("")}</span> <small class="hx-m">${a.passed}/5${a.atRisk ? " · " + fmt(Math.round(a.atRisk)) + " معرّض" : ""}</small>`; }

// ---------- فتح مطالبة: الطبيب يعبّئ، والمختص يراجع ----------
function openPre(id) {
  preOpen = id; const c = preGet(id); if (!c) return renderPre();
  const editable = c.status === "draft";
  $("#preBox").innerHTML = `<div class="fade hx"><button class="back" id="pBack">→ المطالبات</button>
    <div class="hx-top"><div style="flex:1"><h1><span class="ltr">${esc(c.id)}</span> · ${esc(c.beneficiary.name || "مطالبة جديدة")}</h1>
      <div class="hx-sub">${editable ? "الحقول بنفس ترتيب نموذج نفيس في منصة الوسيط، والفحص يتحدث مع كل حرف." : "أُرسلت، فالنموذج للقراءة فقط. المتابعة من الأزرار أسفل الصفحة."}</div></div>${prePill(c.status)}</div>
    ${c.rebuild && editable ? '<div class="pf-banner" style="background:#FFF3D6">أضفت مرفقاً جديداً. <a href="#pfAtt">أعد بناء النموذج من كل المرفقات ↓</a></div>' : ""}
    ${c.intake && editable ? `<div class="pf-banner">عبّأ سَنَد <b>${c.intake.filled}</b> حقلاً من ${c.intake.files} ${c.intake.files === 1 ? "مرفق" : "مرفقات"}، وعليها <span class="pf-src">✓ المصدر</span>. الحقول المعلّمة «ناقص» لم نجدها في المرفقات: عبّئها يدوياً.${(c.intake.scanned || []).length ? ` <br><small class="hx-m">لم نقرأ نص ${c.intake.scanned.map(esc).join("، ")} (صورة ممسوحة)، فراجعها بنفسك.</small>` : ""}</div>` : ""}
    <div class="pf-grid"><div id="pfForm">${preForm(c, editable)}</div><div class="pf-side" id="pfSide"></div></div>
    <div class="hx-act" id="pfAct"></div></div>`;
  $("#pBack").onclick = () => { renderPre(); window.scrollTo({ top: 0 }); };
  bindPreForm(id, editable);
  icdCheck(id);
  drawSide(id);
}
const opt = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}" ${k === v ? "selected" : ""}>${esc(t)}</option>`).join("");
// مصدر كل حقل عبّأه سَنَد من المرفقات، وتظليل الإلزامي الفارغ (للمطالبات التي بدأت بالمرفقات)
let PF_C = null;
const REQ_SET = new Set(window.SanadIntake ? window.SanadIntake.REQUIRED.map((x) => x[0]) : []);
function mark(path, v) {
  const a = PF_C && PF_C.auto && PF_C.auto[path];
  if (a && String(v ?? "") !== "") return [" class=\"af\"", ` <em class="pf-src" title="${esc(a.q || "")}">✓ ${esc(a.file)} ص${a.page}</em>`];
  if (PF_C && PF_C.intake && REQ_SET.has(path)) return [String(v ?? "").trim() ? " class=\"req\"" : " class=\"req need\"", ""];
  return ["", ""];
}
const fld = (label, path, v, ed, extra) => { const [cl, bd] = mark(path, v); return `<label${cl}><small>${label}${bd}</small><input data-f="${path}" value="${esc(v ?? "")}" ${ed ? "" : "disabled"} ${extra || ""}></label>`; };
const sel = (label, path, v, inner, dis) => { const [cl, bd] = mark(path, v); return `<label${cl}><small>${label}${bd}</small><select data-f="${path}" ${dis}>${inner}</select></label>`; };
function preForm(c, ed) {
  PF_C = c; const b = c.beneficiary, ct = c.careTeam, s = c.supporting, v = s.vitals || {};
  const dis = ed ? "" : "disabled";
  const svcOpts = (k) => (k && !PS.SERVICES[k] ? `<option value="${esc(k)}" selected>${esc(k)}</option>` : "") + Object.entries(PS.SERVICES).map(([code, x]) => `<option value="${code}" ${code === k ? "selected" : ""}>${esc(x.name)}${x.preauth ? " · موافقة مسبقة" : ""}</option>`).join("");
  return `
  <div class="card pf-sec"><h2>① معلومات المطالبة <small>Claim Information</small></h2><div class="hx-fields f4">
    ${fld("تاريخ الزيارة *", "date", c.date, ed, 'type="date"')}
    ${sel("نوع المطالبة *", "type", c.type, opt(PS.TYPES, c.type), dis)}
    ${sel("نوع الزيارة *", "subType", c.subType, opt(PS.SUBTYPES, c.subType), dis)}
    ${fld("رقم الملف أو الحلقة (Episode No) *", "episodeNo", c.episodeNo, ed, 'class="ltr"')}
    ${sel("شركة التأمين *", "insurer", c.insurer, (c.insurer ? "" : '<option value="" selected>— اختر —</option>') + INSURERS.map((x) => `<option ${x === c.insurer ? "selected" : ""}>${esc(x)}</option>`).join(""), dis)}
    ${fld("رقم تحقق الأهلية", "eligibilityRef", c.eligibilityRef, ed, 'class="ltr"')}
    ${fld("رقم الموافقة المسبقة", "preauthRef", c.preauthRef, ed, 'class="ltr"')}
    ${sel("حالة مزمنة أو سابقة للتأمين؟", "preexisting", c.preexisting, opt({ no: "لا", yes: "نعم" }, c.preexisting), dis)}</div></div>
  <div class="card pf-sec"><h2>② المريض <small>Beneficiary</small></h2><div class="hx-fields f4">
    ${fld("الاسم", "beneficiary.name", b.name, ed)}${fld("رقم الهوية أو الإقامة *", "beneficiary.patientId", b.patientId, ed, 'class="ltr" inputmode="numeric"')}
    ${fld("رقم العضوية (Member ID) *", "beneficiary.memberId", b.memberId, ed, 'class="ltr"')}${fld("رقم الوثيقة", "beneficiary.policyNo", b.policyNo, ed, 'class="ltr"')}
    ${fld("تاريخ الميلاد *", "beneficiary.dob", b.dob, ed, 'type="date"')}
    ${sel("الجنس *", "beneficiary.gender", b.gender, opt({ "": "—", male: "ذكر", female: "أنثى" }, b.gender), dis)}</div></div>
  <div class="card pf-sec"><h2>③ الطبيب <small>Care Team</small></h2><div class="hx-fields f4">
    ${fld("اسم الطبيب *", "careTeam.name", ct.name, ed)}${fld("رقم الترخيص (هيئة التخصصات) *", "careTeam.license", ct.license, ed, 'class="ltr"')}
    ${fld("التخصص *", "careTeam.specialty", ct.specialty, ed)}
    <label><small>الدور</small><select data-f="careTeam.role" ${dis}>${opt({ primary: "الطبيب المعالج (Primary)", assisting: "مساعد", consulting: "استشاري" }, ct.role)}</select></label></div></div>
  <div class="card pf-sec"><h2>④ التشخيص <small>Diagnosis · ICD-10-AM</small></h2>
    ${c.diagnoses.map((d, i) => `<div class="pf-row dx${c.auto && c.auto["dx." + i] && d.code ? " af" : c.intake && d.type === "principal" && !d.code ? " need" : ""}"${c.auto && c.auto["dx." + i] ? ` title="من ${esc(c.auto["dx." + i].file)} ص${c.auto["dx." + i].page}"` : ""}><input data-dx="${i}" data-k="code" class="ltr" placeholder="E11.9" value="${esc(d.code)}" ${dis}><input data-dx="${i}" data-k="desc" placeholder="الوصف" value="${esc(d.desc || "")}" ${dis}>
      <select data-dx="${i}" data-k="type" ${dis}>${opt({ principal: "رئيسي", secondary: "ثانوي" }, d.type)}</select>${ed && c.diagnoses.length > 1 ? `<button class="pf-x" data-dxdel="${i}" aria-label="حذف">✕</button>` : ""}<div class="pf-icd" data-icd="${i}"></div></div>`).join("")}
    ${ed ? '<button class="btn ghost pf-add" id="dxAdd">+ تشخيص</button>' : ""}</div>
  <div class="card pf-sec"><h2>⑤ المعلومات الداعمة <small>Supporting Info</small></h2><div class="hx-fields">
    ${fld("الشكوى الرئيسية (Chief Complaint) *", "supporting.chiefComplaint", s.chiefComplaint, ed)}${fld("بداية الأعراض أو مدتها (Onset)", "supporting.onset", s.onset, ed, 'placeholder="منذ أسبوعين"')}</div>
    <label${mark("supporting.justification", s.justification)[0]}><small>المبرر الطبي: لماذا هذه الخدمة الآن؟ ما نتيجة الفحص؟ ما الذي جُرّب قبلها؟${mark("supporting.justification", s.justification)[1]}</small><textarea data-f="supporting.justification" rows="3" ${dis}>${esc(s.justification)}</textarea></label>
    <div class="hx-fields f6">${[["temp", "الحرارة"], ["pulse", "النبض"], ["sys", "الضغط الانقباضي"], ["dia", "الضغط الانبساطي"], ["resp", "التنفس"], ["spo2", "الأكسجين %"]].map(([k, t]) => fld(t, "supporting.vitals." + k, v[k], ed, 'class="ltr" inputmode="decimal"')).join("")}</div></div>
  <div class="card pf-sec"><h2>⑥ الخدمات <small>Items · SBS</small></h2>
    <div class="pf-row it h"><span>الخدمة</span><span>رمز الخدمة</span><span>الكمية</span><span>السعر</span><span></span></div>
    ${c.items.map((it, i) => `<div class="pf-row it${it.svc === "PROC" && (!it.code || it.price === "") ? " need" : c.auto && c.auto["it." + i] ? " af" : ""}"><select data-it="${i}" data-k="svc" ${dis}>${svcOpts(it.svc)}</select><input data-it="${i}" data-k="code" class="ltr" placeholder="SBS" value="${esc(it.code || "")}" ${dis}>
      <input data-it="${i}" data-k="qty" class="ltr" inputmode="numeric" value="${esc(it.qty)}" ${dis}><input data-it="${i}" data-k="price" class="ltr" inputmode="decimal" placeholder="${PS.contractPrice(it, contractOf(c))}" value="${esc(it.price)}" ${dis}>
      ${ed && c.items.length > 1 ? `<button class="pf-x" data-itdel="${i}" aria-label="حذف">✕</button>` : "<span></span>"}${it.desc || (c.auto && c.auto["it." + i]) ? `<div class="pf-desc">${it.desc ? esc(it.desc) : ""}${c.auto && c.auto["it." + i] ? ` <em class="pf-src" title="${esc(c.auto["it." + i].q || "")}">✓ ${esc(c.auto["it." + i].file)} ص${c.auto["it." + i].page}</em>` : ""}</div>` : ""}</div>`).join("")}
    ${ed ? '<button class="btn ghost pf-add" id="itAdd">+ خدمة</button>' : ""}<p class="disc">السعر فارغ = سعر العقد.</p></div>
  <div class="card pf-sec" id="pfAtt"><h2>⑦ المرفقات <small>Attachments · الحد 10MB</small></h2>
    ${ed && c.docs && c.docs.length ? `<div class="pf-rebuild ${c.rebuild ? "on" : ""}">${c.rebuild ? `<b>أضفت مرفقاً جديداً.</b> أعد بناء النموذج ليعبّئه سَنَد من كل المرفقات (${c.docs.length}) من جديد.` : `النموذج مبني من ${c.docs.length} ${c.docs.length === 1 ? "مرفق" : "مرفقات"}.`}<button id="pfRebuild">↻ أعد بناء النموذج من المرفقات</button></div>` : ""}
    <div id="pfReq"></div>
    ${c.attachments.map((a, i) => `<div class="hx-file"><div class="hx-ic">${esc((a.name.split(".").pop() || "").toUpperCase().slice(0, 4))}</div><div style="flex:1"><b>${esc(a.name)}</b> <small class="hx-m">${(a.size / 1048576).toFixed(2)}MB</small></div>
      <select data-at="${i}" ${dis}>${opt(PS.DOCS, a.kind)}</select>${ed ? `<button class="pf-x" data-atdel="${i}" aria-label="حذف">✕</button>` : ""}</div>`).join("")}
    ${ed ? '<div class="hx-drop" id="atDrop" tabindex="0"><b>⇩ اسحب المرفقات هنا</b> أو <u>اختر من جهازك</u><br><small>ثم اختر نوع كل مرفق</small></div>' : ""}</div>`;
}
const setPath = (o, p, v) => { const k = p.split("."); let x = o; k.slice(0, -1).forEach((y) => { x[y] = x[y] || {}; x = x[y]; }); x[k[k.length - 1]] = v; };
function guessKind(n) { n = n.toLowerCase(); return /auth|موافق/.test(n) ? "preauth" : /lab|تحليل/.test(n) ? "lab" : /mri|ct|xray|x-ray|اشع|أشع|rad/.test(n) ? "imaging" : /rx|وصف/.test(n) ? "rx" : /triage|فرز/.test(n) ? "triage" : /discharge|خروج/.test(n) ? "discharge" : /admi|دخول/.test(n) ? "admission" : /plan|خطة/.test(n) ? "plan" : "note"; }
function bindPreForm(id, ed) {
  const F = $("#pfForm"); if (!ed) return;
  const read = () => {
    const c = preGet(id);
    F.querySelectorAll("[data-f]").forEach((el) => setPath(c, el.dataset.f, el.value));
    F.querySelectorAll("[data-dx]").forEach((el) => { c.diagnoses[+el.dataset.dx][el.dataset.k] = el.dataset.k === "code" ? el.value.toUpperCase().trim() : el.value; });
    F.querySelectorAll("[data-it]").forEach((el) => { const k = el.dataset.k; c.items[+el.dataset.it][k] = k === "qty" ? Math.max(1, parseInt(el.value, 10) || 1) : k === "price" ? (el.value === "" ? "" : Number(el.value) || 0) : el.value; });
    F.querySelectorAll("[data-at]").forEach((el) => { c.attachments[+el.dataset.at].kind = el.value; });
    prePut(c); return c;
  };
  F.oninput = (ev) => { read(); const lb = ev.target.closest("label.req"); if (lb) lb.classList.toggle("need", !String(ev.target.value).trim()); drawSide(id); if (ev.target.dataset.dx) { clearTimeout(icdT); icdT = setTimeout(() => icdCheck(id), 600); } };
  F.onchange = (ev) => { read(); if (ev.target.dataset.f === "insurer" || ev.target.dataset.k === "svc") { openPre(id); return; } drawSide(id); };
  const re = (fn) => { const c = read(); fn(c); prePut(c); openPre(id); };
  F.onclick = (ev) => {
    const t = ev.target;
    if (t.id === "pfRebuild") { read(); rebuildPre(id); return; }
    if (t.id === "dxAdd") re((c) => c.diagnoses.push({ code: "", type: c.diagnoses.some((d) => d.type === "principal") ? "secondary" : "principal", desc: "" }));
    else if (t.id === "itAdd") re((c) => c.items.push({ svc: "CONS-GP", code: "", qty: 1, price: "" }));
    else if (t.dataset.dxdel) re((c) => c.diagnoses.splice(+t.dataset.dxdel, 1));
    else if (t.dataset.itdel) re((c) => c.items.splice(+t.dataset.itdel, 1));
    else if (t.closest("[data-pick]")) { const b = t.closest("[data-pick]"); re((c) => { const d = c.diagnoses[+b.dataset.pick]; d.code = b.dataset.code; if (!d.desc || b.dataset.fill) d.desc = b.dataset.name; }); }
    else if (t.dataset.atdel) re((c) => c.attachments.splice(+t.dataset.atdel, 1));
  };
  const drop = $("#atDrop");
  if (drop) {
    // المرفق الجديد يُقرأ نصه ويُحفظ مع المطالبة، ثم يُعرض خيار إعادة بناء النموذج من كل المرفقات
    const take = async (fs) => { fs = goodFiles(fs); if (!fs.length) return; toast("نقرأ المرفقات…"); let got = []; try { got = await readAll(fs); } catch (e) { got = []; }
      re((c) => { fs.forEach((f) => { if (!c.attachments.some((a) => a.name === f.name)) c.attachments.push({ name: f.name, size: f.size, kind: guessKind(f.name) }); });
        c.docs = (c.docs || []).filter((d) => !got.some((g) => g.file === d.file)).concat(got.map((d) => ({ file: d.file, size: d.size, pages: d.pages, scanned: d.scanned })));
        c.rebuild = got.some((d) => !d.scanned); });
      const el = $("#pfAtt"); if (el) el.scrollIntoView({ block: "start" }); };
    drop.onclick = () => pickFiles(take); drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickFiles(take); } };
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("on"); }; drop.ondragleave = () => drop.classList.remove("on");
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("on"); take([...e.dataTransfer.files]); };
  }
}
function drawSide(id) {
  const c = preGet(id); const a = preAudit(c); const T = a.totals;
  const miss = c.intake && c.status === "draft" && window.SanadIntake ? window.SanadIntake.missing(c) : [];
  $("#pfSide").innerHTML = `${miss.length ? `<div class="card pf-banner pf-miss" style="background:#FFF6DD"><b>باقي ${miss.length} ${miss.length > 10 ? "حقلاً" : "حقول"} تعبّئها يدوياً</b><div>${miss.map((x) => `<span>${esc(x.label)}</span>`).join("")}</div></div>` : c.intake && c.status === "draft" ? '<div class="card pf-banner">✓ اكتملت الحقول الإلزامية. راجع الفحوص.</div>' : ""}<div class="card pf-sum"><div class="pf-k"><div><span>قيمة المطالبة</span><b>${sar(T.payer)}</b><small>على شركة التأمين</small></div><div><span>معرّض للرفض</span><b class="${a.atRisk ? "bad" : ""}">${sar(a.atRisk)}</b><small>ريال</small></div><div><span>الفحوص</span><b>${a.passed}/5</b><small>${a.fails ? a.fails + " يمنع" : "لا موانع"}${a.warns ? " · " + a.warns + " تنبيه" : ""}</small></div></div>
    <div class="pf-money"><span>الإجمالي ${sar(T.gross)}</span><span>خصم العقد ${sar(T.discount)}</span><span>حصة المريض ${sar(T.patient)}</span></div></div>
    ${a.checks.map((k) => `<div class="card pf-chk ${k.status}"><div class="hd"><span class="m ${ST_IC[k.status][1]}">${ST_IC[k.status][0]}</span><div><b>${esc(k.name)}</b><small>${esc(k.q)}</small></div></div>
      ${k.findings.length ? `<ul>${k.findings.map((f) => `<li class="${f.sev}"><b>${esc(f.text)}</b><small>الإجراء: ${esc(f.action)}</small></li>`).join("")}</ul>` : '<p class="ok">لا ملاحظات.</p>'}</div>`).join("")}`;
  const R = $("#pfReq"); if (R) R.innerHTML = a.required.length ? `<ul class="hx-chk">${a.required.map((d) => `<li><span class="m ${d.have ? "y" : "n"}">${d.have ? "✓" : "!"}</span><div>${esc(d.name)}<small>مطلوب لـ${esc(d.why)}${d.kind === "preauth" ? " · يكفي رقم الموافقة" : ""}</small></div></li>`).join("")}</ul>` : '<p class="hx-m">لا مرفقات إلزامية لهذه الخدمات. أرفق ما يدعم المبرر الطبي.</p>';
  drawAct(c, a);
}
function drawAct(c, a) {
  const A = $("#pfAct"); let h = "";
  if (c.status === "draft") h = `<div class="t"><b>${a.ready ? "جاهزة: لا توجد ملاحظة تمنع القبول" : `${a.fails} ملاحظة حمراء ستؤدي غالباً إلى الرفض`}</b><br>${a.ready ? "أرسلها عبر الوسيط، ثم سجّل الإرسال هنا." : "أصلحها أولاً، أو أرسلها على مسؤوليتك."} النموذج يُحفظ تلقائياً.</div>
    <button class="btn hx-b ghostd" id="pfJson">⇩ JSON</button><button class="btn hx-b ghostd" id="pfDel">حذف</button><button class="btn hx-b lime big" id="pfSub">✓ أُرسلت عبر الوسيط</button>`;
  else if (c.status === "submitted") h = `<div class="t"><b>أُرسلت لنفيس في ${esc(c.submittedAt)}${c.submittedBy ? " · " + esc(c.submittedBy) : ""}</b><br>سجّل نتيجة شركة التأمين عند وصولها.</div>
    <button class="btn hx-b ghostd" id="pfRej">رُفضت: افتح الاعتراض</button><button class="btn hx-b lime big" id="pfAcc">✓ قُبلت وصُرفت</button>`;
  else if (c.status === "accepted") h = `<div class="t"><b>قُبلت وصُرف ${sar(c.paid)} ريال</b><br>تجدها في «تدقيق التسديد» مقارنةً بالعقد.</div><button class="btn hx-b lime" id="pfGoPay">تدقيق التسديد ←</button>`;
  else if (c.status === "rejected") h = `<div class="t"><b>رُفضت</b><br>نُقلت إلى «المطالبات المرفوضة» ليجهّز سَنَد الاعتراض.</div><button class="btn hx-b lime" id="pfGoRej">افتح الاعتراض ←</button>`;
  else h = `<div class="t"><b>${PRE_ST[c.status][0]}</b></div>`;
  // لا نعيد الرسم إن لم يتغير شيء: وإلا ضاعت ضغطة الزر حين يفقد حقلٌ التركيز
  if (A.dataset.h === h) return; A.dataset.h = h; A.innerHTML = h;
  const cur = () => preAudit(preGet(c.id)); // الفحص لحظة الضغط لا لحظة الرسم
  const on = (s, f) => { const el = A.querySelector(s); if (el) el.onclick = f; };
  const upd = (p, msg) => { const x = preGet(c.id); Object.assign(x, p); prePut(x); if (msg) toast(msg); openPre(c.id); };
  on("#pfDel", () => { if (!confirm("حذف هذه المطالبة؟")) return; preSave(preList().filter((x) => x.id !== c.id)); toast("حُذفت."); renderPre(); });
  on("#pfJson", () => download(`sanad-claim-${c.id}.json`, JSON.stringify({ note: "ملخص المطالبة من سَنَد لنقلها إلى منصة الوسيط. ليس FHIR Bundle معتمداً.", claim: PS.toRow(c, contractOf(c)), audit: cur().checks.map((k) => ({ check: k.name, status: k.status, findings: k.findings })) }, null, 2), "application/json"));
  on("#pfSub", () => {
    if (!cur().ready && !confirm(`في المطالبة ${cur().fails} ملاحظة حمراء ستؤدي غالباً إلى الرفض. سجّل الإرسال رغم ذلك؟`)) return;
    upd({ status: "submitted", submittedAt: today(), submittedBy: signerLine() }, "سُجّل الإرسال. تابع نتيجتها هنا (الربط المباشر بالوسيط قريباً).");
  });
  on("#pfAcc", () => { const num = (x) => Number(String(x).replace(/[^\d.]/g, ""));
    const a = prompt("كم المبلغ الموافق عليه في رد شركة التأمين؟ (ريال)", String(cur().totals.payer)); if (a === null) return; const ap = num(a); if (!(ap >= 0)) return;
    const v = prompt("كم دُفع فعلاً؟ (ريال)", String(ap)); if (v === null) return; const n = num(v); if (!(n >= 0)) return;
    upd({ status: "accepted", approvedAmt: ap, paid: n, paidAt: today() }, "سُجّل المبلغان. قارنّاهما بالعقد في «التسديد»."); });
  on("#pfRej", () => {
    const reasons = KB.reasons.filter((r) => r.track === "health");
    const t = prompt("سبب الرفض كما ورد في إشعار نفيس:\n" + reasons.map((r, i) => `${i + 1}. ${r.name}`).join("\n") + "\nاكتب الرقم أو انسخ النص:"); if (!t) return;
    const rr = reasons[parseInt(t, 10) - 1]; const reason = rr ? (rr.insurer_wording || rr.name) : t.trim();
    const cid = "N-" + c.id; const st = stGet(); const T = cur().totals;
    if (!(st.__imp || []).some((x) => x.id === cid)) {
      st.__imp = (st.__imp || []).concat([{ id: cid, owner: "hospital", track: "health", claimNo: c.id, reason, reasonCode: rr ? rr.code : undefined, amount: Math.round(T.payer), claimed: Math.round(T.payer),
        patient: c.beneficiary.name || "مريض", mrn: c.episodeNo, opened: today(), status: "", facts: [c.supporting.chiefComplaint, c.supporting.justification].filter(Boolean).join(". "),
        denial: { code: rr ? rr.code : "—", text: rr ? rr.name : qt(reason, 9) }, lines: [], recordFacts: [c.supporting.justification].filter(Boolean), preId: c.id,
        policy: { type: "وثيقة تأمين صحي للمريض", insurer: c.insurer, no: c.beneficiary.policyNo || "—", period: "—", limit: "—", notes: [] } }]);
      stSet(st);
    }
    upd({ status: "rejected", rejectedAt: today(), caseId: cid }, "نُقلت إلى المطالبات المرفوضة.");
  });
  on("#pfGoPay", () => { go("pay"); renderPay(); });
  on("#pfGoRej", () => { go("cases"); openHosCase(c.caseId); });
}

// ================= تدقيق التسديد =================
const PAY_KEY = "__pay";
function payRows() {
  const fromPre = preList().filter((c) => c.status === "accepted").map((c) => ({ id: c.id, claimNo: c.id, patient: c.beneficiary.name || "مريض", insurer: c.insurer, date: c.paidAt, items: c.items, approved: c.approvedAmt, paid: c.paid, deductions: [] }));
  const st = stGet()[PAY_KEY] || {};
  return fromPre.concat((DEMO.remittances && DEMO.remittances.rows) || []).map((r) => {
    const au = PS.auditPayment({ claim: r, contract: CONTRACTS[r.insurer] || {}, paid: r.paid, deductions: r.deductions });
    // ثلاثة مبالغ: المستحق حسب العقد، والموافق عليه في رد الشركة، والمدفوع. الفرق المطالب به = الموافق عليه − المدفوع
    const approved = r.approved != null && r.approved !== "" ? Number(r.approved) : au.due;
    const d = Math.round((approved - au.paid) * 100) / 100;
    Object.assign(au, { approved, cut: Math.max(0, Math.round((au.due - approved) * 100) / 100), diff: Math.max(0, d), over: Math.max(0, -d), status: d > 0.5 ? "under" : d < -0.5 ? "over" : "ok" });
    return { r, au, s: st[r.id] || {} };
  });
}
const payStage = (x) => (x.s.recovered ? "rec" : x.au.status !== "under" ? x.au.status : x.s.requested ? "req" : "under");
const PAY_ST = { under: ["نقص في التسديد", "p-bad"], req: ["طُلبت التسوية", "p-ready"], rec: ["استُرد", "p-paid"], ok: ["مدفوع بالكامل", "p-sent"], over: ["أعلى من المتوقع", "p-new"] };
function paySet(id, p) { const st = stGet(); st[PAY_KEY] = st[PAY_KEY] || {}; st[PAY_KEY][id] = { ...(st[PAY_KEY][id] || {}), ...p }; stSet(st); }
function renderPay(openId) {
  const rows = payRows();
  const sum = (f) => rows.reduce((s, x) => s + f(x), 0);
  const under = sum((x) => (x.au.status === "under" ? x.au.diff : 0)), rec = sum((x) => (x.s.recovered ? x.s.recovered.amount : 0));
  $("#payBox").innerHTML = `<div class="fade hx">
    <div class="hx-top"><div style="flex:1"><h1>تدقيق التسديد</h1><div class="hx-sub">لكل مطالبة مقبولة ثلاثة مبالغ: المستحق حسب العقد، والموافق عليه في رد شركة التأمين، والمدفوع فعلاً. الفرق بين الموافق عليه والمدفوع يُطلب بطلب تسوية.</div></div></div>
    <div class="ledger"><div class="lc"><span>المستحق حسب العقد</span><b>${fmt(Math.round(sum((x) => x.au.due)))}</b><small>ريال</small><i aria-hidden="true">←</i></div><div class="lc"><span>الموافق عليه</span><b>${fmt(Math.round(sum((x) => x.au.approved)))}</b><small>ريال</small><i aria-hidden="true">←</i></div>
      <div class="lc"><span>المدفوع</span><b>${fmt(Math.round(sum((x) => x.au.paid)))}</b><small>ريال</small><i aria-hidden="true">←</i></div><div class="lc"><span>الفرق: الموافق عليه − المدفوع</span><b class="${under ? "bad" : ""}">${fmt(Math.round(under))}</b><small>ريال · استُرد ${fmt(Math.round(rec))}</small><i aria-hidden="true">←</i></div>
      <div class="lc lcfee"><span>رسوم سَنَد ${pct()}%</span><b>${fmt(feeOf(rec))}</b><small>من المسترد فقط</small></div></div>
    <div class="card hx-list"><div class="tblwrap"><div class="hx-rows">
      <div class="hx-row h pay"><span>المطالبة</span><span>المستحق</span><span>الموافق عليه</span><span>المدفوع</span><span>الفرق</span><span>الحالة</span></div>
      ${rows.map((x) => `<div class="hx-row pay" data-pay="${esc(x.r.id)}"><div><b class="ltr">${esc(x.r.claimNo)}</b> · ${esc(x.r.patient)}<small>${esc(x.r.insurer)} · ${esc(x.r.date || "")}</small></div>
        <span>${sar(x.au.due)}</span><b>${sar(x.au.approved)}</b><span>${sar(x.au.paid)}</span><b class="${x.au.diff ? "bad" : ""}">${x.au.diff ? "−" + sar(x.au.diff) : x.au.over ? "+" + sar(x.au.over) : "0.00"}</b><div><span class="hx-pill ${PAY_ST[payStage(x)][1]}">${PAY_ST[payStage(x)][0]}</span></div></div>
        ${openId === x.r.id ? payDetail(x) : ""}`).join("")}
    </div></div></div>
    <p class="disc">العقود وإشعارات التسوية تجريبية. الحساب: (سعر العقد × الكمية) − الخصم المتفق عليه − حصة المريض حسب الوثيقة − الخصومات الموثقة. الرسوم ${pct()}% مما يُسترد فعلاً فقط.</p></div>`;
  const B = $("#payBox");
  B.onclick = (ev) => {
    const t = ev.target;
    if (t.dataset.req) { const x = rows.find((y) => y.r.id === t.dataset.req); printLetter("طلب تسوية فرق تسديد للمطالبة " + x.r.claimNo, payLetter(x)); paySet(x.r.id, { requested: today() }); renderPay(x.r.id); return; }
    if (t.dataset.rec) { const x = rows.find((y) => y.r.id === t.dataset.rec); const v = prompt("كم استُرد؟ (ريال)", String(x.au.diff)); if (v === null) return; const n = Math.min(x.au.diff, Number(String(v).replace(/[^\d.]/g, "")) || 0); if (!n) return; paySet(x.r.id, { recovered: { amount: n, date: today() } }); toast(`سُجّل الاسترداد. رسوم سَنَد ${fmt(feeOf(n))} ريال.`); renderPay(x.r.id); return; }
    if (t.closest(".pay-d")) return;
    const r = t.closest("[data-pay]"); if (r) renderPay(openId === r.dataset.pay ? null : r.dataset.pay);
  };
}
function payDetail(x) {
  const k = CONTRACTS[x.r.insurer] || {}; const T = PS.totals(x.r, k);
  return `<div class="pay-d"><table class="tbl"><tr><th>الخدمة</th><th>الكمية</th><th>المفوتر</th><th>سعر العقد</th><th>بعد خصم ${Math.round((k.discount || 0) * 100)}%</th></tr>
    ${x.r.items.map((it, i) => { const m = T.lines[i]; return `<tr><td>${esc(PS.svcOf(it).name)}</td><td>${m.qty}</td><td>${sar(m.gross)}</td><td>${sar(m.allowedGross)}</td><td>${sar(m.net)}</td></tr>`; }).join("")}
    <tr><td colspan="4">حصة المريض حسب الوثيقة (${Math.round((k.copay || 0) * 100)}%${k.copayCap ? "، بحد " + k.copayCap + " ريال" : ""})</td><td>−${sar(T.patient)}</td></tr>
    ${(x.r.deductions || []).map((d) => `<tr><td colspan="4">خصم الشركة: ${esc(d.reason)} ${d.valid ? '<span class="hx-pill p-paid">موثق</span>' : '<span class="hx-pill p-bad">غير موثق</span>'}</td><td>${d.valid ? "−" + sar(d.amount) : sar(d.amount)}</td></tr>`).join("")}
    <tr><th colspan="4">المستحق حسب العقد</th><th>${sar(x.au.due)}</th></tr><tr><th colspan="4">الموافق عليه في رد الشركة</th><th>${sar(x.au.approved)}</th></tr><tr><th colspan="4">المدفوع</th><th>${sar(x.au.paid)}</th></tr>
    <tr><th colspan="4">الفرق: الموافق عليه − المدفوع</th><th class="${x.au.diff ? "bad" : ""}">${x.au.diff ? "−" + sar(x.au.diff) : x.au.over ? "+" + sar(x.au.over) : "0.00"}</th></tr></table>
    ${x.au.cut ? `<div class="banner warn">الموافق عليه أقل من المستحق حسب العقد بـ${sar(x.au.cut)} ريال: راجع سبب الخفض في رد الشركة، وإن لم يكن موثقاً فاعترض عليه.</div>` : ""}
    ${x.au.status === "under" ? `<div class="banner bad">دُفع أقل من الموافق عليه بـ${sar(x.au.diff)} ريال.</div>
      <div class="attrow">${x.s.recovered ? `<span class="hx-pill p-paid">استُرد ${sar(x.s.recovered.amount)} في ${esc(x.s.recovered.date)}</span>` : `<button class="btn ghost" data-req="${esc(x.r.id)}">${x.s.requested ? "طباعة طلب التسوية مجدداً" : "جهّز طلب التسوية"}</button><button class="btn" data-rec="${esc(x.r.id)}" style="width:auto">✓ سُجّل الاسترداد</button>`}</div>`
      : x.au.status === "over" ? '<div class="banner warn">المصروف أعلى من المتوقع: راجع العقد قبل الإقفال.</div>' : '<div class="banner ok">المدفوع مطابق للموافق عليه.</div>'}</div>`;
}
function payLetter(x) {
  const k = CONTRACTS[x.r.insurer] || {}; const T = PS.totals(x.r, k);
  const L = [`إلى: ${x.r.insurer}`, `الموضوع: طلب تسوية فرق تسديد للمطالبة ${x.r.claimNo}`, "",
    `نحن ${ME.org}، مقدم الخدمة في المطالبة رقم ${x.r.claimNo} عن ${x.r.patient}. وافقتم على المطالبة بمبلغ ${sar(x.au.approved)} ريال، وصُرف لها ${sar(x.au.paid)} ريال بتاريخ ${x.r.date || "—"}، والمستحق حسب العقد المبرم بيننا ${sar(x.au.due)} ريال.`, "",
    "تفصيل المستحق:"];
  x.r.items.forEach((it, i) => { const m = T.lines[i]; L.push(`- ${PS.svcOf(it).name}: ${m.qty} × ${sar(m.cp)} = ${sar(m.allowedGross)}، وبعد الخصم المتفق عليه ${sar(m.net)} ريال`); });
  L.push(`- حصة المريض حسب الوثيقة: ${sar(T.patient)} ريال`);
  (x.r.deductions || []).filter((d) => !d.valid).forEach((d) => L.push(`- خصم أجرته الشركة دون سند في العقد: «${d.reason}» بمبلغ ${sar(d.amount)} ريال`));
  L.push("", `الطلب: صرف الفرق وقدره ${sar(x.au.diff)} ريال، أو بيان السند التعاقدي للخصم خلال المدة المتفق عليها.`, "", `مقدّمه: ${signerLine()} · ${today()}`);
  return L.join("\n");
}

// ================= فحص الترميز: رموز التشخيص تُتحقق من واجهة NIH المجانية (ICD-10-CM، بلا مفتاح ولا خادم) =================
// الرمز المكتوب: هل هو موجود؟ وإن لم يوجد: ما الأقرب؟ والتشخيص بلا رمز: اقتراحات من وصفه (عربي أو إنجليزي).
// نفيس تعتمد ICD-10-AM: أغلب الرموز الشائعة متطابقة مع ICD-10-CM، وما يختلف يظهر تنبيهاً لا منعاً.
const NIH_ICD = "https://clinicaltables.nlm.nih.gov/api/icd10cm/v3/search";
const ICD_Q = new Map(); const ICDV = {}; let icdT = null;
function nih(terms, sf) {
  const k = sf + "|" + terms.toLowerCase();
  if (!ICD_Q.has(k)) ICD_Q.set(k, fetch(`${NIH_ICD}?sf=${sf}&df=code,name&maxList=6&terms=${encodeURIComponent(terms)}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)))).then((j) => (j[3] || []).map(([code, name]) => ({ code, name })))
    .catch((e) => { ICD_Q.delete(k); throw e; }));
  return ICD_Q.get(k);
}
const icdNorm = (c) => { c = String(c || "").toUpperCase().replace(/\s/g, ""); return /^[A-Z]\d{2}[0-9A-Z]/.test(c) && !c.includes(".") ? c.slice(0, 3) + "." + c.slice(3) : c; };
const DX_AR = [["الم في الصدر|الم الصدر|الم صدري", "chest pain"], ["ضيق في التنفس|ضيق تنفس", "shortness of breath"], ["ارتفاع ضغط الدم|ضغط الدم المرتفع", "hypertension"],
  ["السكري من النوع الثاني|سكري النوع الثاني", "type 2 diabetes mellitus"], ["السكري من النوع الاول", "type 1 diabetes mellitus"], ["السكري|سكري", "diabetes mellitus"],
  ["التهاب الزائده الدوديه الحاد|التهاب الزائده الحاد", "acute appendicitis"], ["التهاب الزائده", "appendicitis"], ["احتشاء عضله القلب|جلطه قلبيه|جلطه في القلب", "myocardial infarction"],
  ["ربو", "asthma"], ["التهاب رئوي|ذات الرئه", "pneumonia"], ["حمي", "fever"], ["سعال|كحه", "cough"], ["صداع نصفي|الشقيقه", "migraine"], ["صداع", "headache"], ["قيء", "vomiting"], ["غثيان", "nausea"],
  ["اسهال", "diarrhea"], ["الم في البطن|الم البطن|الام في البطن", "abdominal pain"], ["فقر الدم|انيميا", "anemia"], ["التهاب المسالك البوليه", "urinary tract infection"],
  ["مرض الكلي المزمن|فشل كلوي مزمن|قصور كلوي مزمن", "chronic kidney disease"], ["قصور القلب|فشل القلب", "heart failure"], ["سكته دماغيه|جلطه دماغيه", "cerebral infarction"],
  ["ارتجاع المريء", "gastro-esophageal reflux disease"], ["التهاب اللوزتين|التهاب اللوز", "tonsillitis"], ["التهاب الحلق", "pharyngitis"], ["الم اسفل الظهر|الم الظهر", "low back pain"],
  ["خشونه الركبه", "osteoarthritis of knee"], ["التهاب المفاصل", "arthritis"], ["حصوه الكلي|حصي الكلي", "calculus of kidney"], ["ارتفاع الكوليسترول|ارتفاع الدهون", "hyperlipidemia"],
  ["قصور الغده الدرقيه", "hypothyroidism"], ["التهاب المعده", "gastritis"], ["نقص فيتامين د", "vitamin d deficiency"], ["التهاب الجيوب الانفيه", "sinusitis"]];
const anx = (s) => String(s || "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ئ/g, "ي").toLowerCase();
function dxQuery(desc) {
  const a = anx(desc);
  if (/[؀-ۿ]/.test(a)) { const hit = DX_AR.find(([k]) => k.split("|").some((x) => a.includes(anx(x)))); return hit ? hit[1] : ""; }
  return a.replace(/[^a-z0-9\s-]/g, " ").replace(/\b(unspecified|other|of|the|with|without|and|acute|chronic)\b/g, (w) => (w === "acute" || w === "chronic" || w === "with" || w === "without" ? w : " ")).replace(/\s+/g, " ").trim();
}
function icdCheck(id) {
  const c = preGet(id); if (!c) return;
  c.diagnoses.forEach((d, i) => {
    const code = icdNorm(d.code);
    if (code) {
      if (ICDV[code]) return paintIcd(id);
      ICDV[code] = { st: "run" }; paintIcd(id);
      nih(code, "code").then(async (rows) => {
        const exact = rows.find((r) => r.code === code);
        if (exact) ICDV[code] = { st: "ok", name: exact.name };
        else { const sub = rows.filter((r) => r.code.startsWith(code)); const cat = sub.length ? sub : await nih(code.slice(0, 3), "code").catch(() => []);
          ICDV[code] = { st: cat.length ? "warn" : "bad", sugg: cat.slice(0, 6) }; }
      }).catch(() => { ICDV[code] = { st: "err" }; }).then(() => { if (preOpen === id) { paintIcd(id); drawSide(id); } });
    } else if (d.desc && d.desc.trim()) {
      const q = dxQuery(d.desc); const key = "?" + q; if (!q) { ICDV[key] = { st: "noq" }; return paintIcd(id); }
      if (ICDV[key]) return paintIcd(id);
      ICDV[key] = { st: "run" }; paintIcd(id);
      const words = q.split(" "); const tries = [q, words.slice(-2).join(" "), words.slice(-1)[0]].filter((x, k, A) => x && A.indexOf(x) === k);
      (async () => { for (const t of tries) { const r = await nih(t, "code,name"); if (r.length) return { st: "sugg", q: t, sugg: r }; } return { st: "none", q }; })()
        .catch(() => ({ st: "err" })).then((v) => { ICDV[key] = v; if (preOpen === id) paintIcd(id); });
    }
  });
}
function paintIcd(id) {
  const c = preGet(id); if (!c) return; const ed = c.status === "draft";
  document.querySelectorAll("#pfForm [data-icd]").forEach((el) => {
    const i = +el.dataset.icd, d = c.diagnoses[i]; if (!d) return;
    const code = icdNorm(d.code), v = code ? ICDV[code] : d.desc && d.desc.trim() ? ICDV["?" + dxQuery(d.desc)] : null;
    const pick = (r, fill) => (ed ? `<button data-pick="${i}" data-code="${esc(r.code)}" data-name="${esc(r.name)}" ${fill ? 'data-fill="1"' : ""} title="${esc(r.name)}"><b>${esc(r.code)}</b> ${esc(r.name.slice(0, 46))}${r.name.length > 46 ? "…" : ""}</button>` : `<span class="ltr">${esc(r.code)}</span>`);
    let h = "", cl = "";
    if (!v) h = "";
    else if (v.st === "run") h = "نتحقق من الرمز في NIH…";
    else if (v.st === "err") { cl = "warn"; h = "تعذّر الوصول إلى NIH للتحقق (يحتاج إنترنت). الفحص المحلي يعمل."; }
    else if (v.st === "ok") { cl = "ok"; h = `✓ موجود في ICD-10-CM: <span class="ltr">${esc(v.name)}</span>`; }
    else if (v.st === "warn") { cl = "warn"; h = `! «${esc(code)}» ليس رمزاً نهائياً في ICD-10-CM، وقد يحتاج خانة إضافية. الأقرب:` + v.sugg.map((r) => pick(r, true)).join(""); }
    else if (v.st === "bad") { cl = "bad"; h = `✕ «${esc(code)}» غير موجود في ICD-10-CM. تأكد من الرمز.`; }
    else if (v.st === "sugg") h = `مقترحات NIH لـ«${esc(v.q)}»:` + v.sugg.map((r) => pick(r)).join("");
    else if (v.st === "none") h = `لا مقترحات من NIH لـ«${esc(v.q)}». اكتب الوصف بالإنجليزية أو أدخل الرمز.`;
    else if (v.st === "noq") h = "اكتب الوصف بالإنجليزية لنقترح الرمز، أو أدخل الرمز مباشرة.";
    el.className = "pf-icd " + cl; el.innerHTML = h;
  });
}
// نتيجة NIH تدخل فحص «الترميز» نفسه في اللوحة الجانبية
function icdAug(c, a) {
  const ck = a.checks.find((k) => k.key === "coding"); if (!ck) return a;
  (c.diagnoses || []).forEach((d) => {
    const code = icdNorm(d.code); const v = code && ICDV[code]; if (!v) return;
    if (v.st === "bad") ck.findings.push({ sev: "fail", text: `الرمز «${code}» غير موجود في ICD-10-CM (تحقق NIH).`, action: "صحّح الرمز أو اختر من المقترحات تحت التشخيص.", field: "diagnoses" });
    else if (v.st === "warn") ck.findings.push({ sev: "warn", text: `«${code}» ليس رمزاً نهائياً في ICD-10-CM (تحقق NIH).`, action: "اختر الرمز الأدق من المقترحات، وتأكد منه في ICD-10-AM.", field: "diagnoses" });
  });
  ck.status = ck.findings.some((f) => f.sev === "fail") ? "fail" : ck.findings.some((f) => f.sev === "warn") ? "warn" : "pass";
  a.passed = a.checks.filter((k) => k.status === "pass").length; a.fails = a.checks.reduce((s, k) => s + k.findings.filter((f) => f.sev === "fail").length, 0);
  a.warns = a.checks.reduce((s, k) => s + k.findings.filter((f) => f.sev === "warn").length, 0); a.ready = a.ready && !ck.findings.some((f) => f.sev === "fail");
  return a;
}

// ---------- إعادة بناء النموذج من كل المرفقات (بعد إضافة مرفق جديد) ----------
// يُعاد الاستخراج من الصفر، وما أدخله المستخدم يدوياً ولم يوجد في المرفقات يبقى كما هو.
const getPath = (o, p) => p.split(".").reduce((x, k) => (x == null ? x : x[k]), o);
const KEEP_PATHS = ["date", "type", "subType", "episodeNo", "insurer", "eligibilityRef", "preauthRef", "preexisting", "beneficiary.name", "beneficiary.patientId", "beneficiary.memberId", "beneficiary.policyNo",
  "beneficiary.dob", "beneficiary.gender", "careTeam.name", "careTeam.license", "careTeam.specialty", "careTeam.role", "supporting.chiefComplaint", "supporting.onset", "supporting.justification",
  "supporting.vitals.temp", "supporting.vitals.pulse", "supporting.vitals.sys", "supporting.vitals.dia", "supporting.vitals.resp", "supporting.vitals.spo2"];
function rebuildPre(id) {
  const old = preGet(id); if (!old || !old.docs || !old.docs.length) return;
  const R = IN.extract(old.docs, { insurers: INSURERS });
  const n = IN.toClaim(R, blankForIntake()); const kept = [];
  KEEP_PATHS.forEach((p) => { const ov = getPath(old, p), nv = getPath(n, p); const manual = !(old.auto && old.auto[p]);
    if (String(nv ?? "").trim() === "" && String(ov ?? "").trim() !== "" && manual) { setPath(n, p, ov); kept.push(p); } });
  if (!R.diagnoses.length && old.diagnoses.some((d) => d.code || d.desc)) n.diagnoses = old.diagnoses;
  if (!R.items.length) n.items = old.items;
  const names = new Set(n.attachments.map((a) => a.name));
  n.attachments.forEach((a) => { const o = old.attachments.find((x) => x.name === a.name); if (a.kind === "other" && o) a.kind = o.kind; });
  old.attachments.filter((a) => !names.has(a.name)).forEach((a) => n.attachments.push(a));
  Object.assign(n, { id: old.id, status: old.status, docs: old.docs, rebuild: false });
  prePut(n); openPre(id); window.scrollTo({ top: 0 });
  toast(`أُعيد بناء النموذج من ${old.docs.length} ${old.docs.length === 1 ? "مرفق" : "مرفقات"}: ${n.intake.filled} حقلاً من المرفقات${kept.length ? `، وأبقينا ${kept.length === 1 ? "حقلاً واحداً أدخلته" : kept.length + (kept.length > 10 ? " حقلاً" : " حقول") + " أدخلتها"} يدوياً` : ""}.`);
}
