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
  const openRej = cases.filter((c) => !c.paid && !c.closedAt);
  const under = payRows().filter((x) => payStage(x) === "under" || payStage(x) === "req");
  const rows = [
    ...pres.map(({ c, a }) => ({ k: c.status === "rejected" ? "rejected" : c.status, o: { draft: 0, submitted: 2, rejected: 1, accepted: 3 }[c.status] ?? 9, html: `<div class="hx-row pre" data-pre="${esc(c.id)}"><div><b class="ltr">${esc(c.id)}</b> · ${esc(c.beneficiary.name || "مريض")}<small>${esc(c.insurer || "—")} · ${esc(c.date || "")}${c.careTeam.name ? " · " + esc(c.careTeam.name) : ""}</small></div>
        <div>${esc((c.items || []).map((it) => PS.svcOf(it).name).join("، ") || "—")}</div><b>${fmt(Math.round(a.totals.payer))}</b>
        <div>${c.status === "draft" ? chk5(a) : '<small class="hx-m">—</small>'}</div><div>${prePill(c.status)}</div></div>` })),
    ...cases.map((c) => ({ k: "rejected", o: c.paid || c.closedAt ? 4 : 1, html: `<div class="hx-row pre" data-case="${esc(c.id)}"><div><b class="ltr">${esc(c.claimNo)}</b> · ${esc(c.patient)}<small>${esc(policyOf(c).insurer)}</small></div>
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
  $("#pNew").onclick = () => { ptPreset = null; intakeModal("new"); };
  $("#pCsv").onclick = () => download(`sanad-claims-${isoDay()}.csv`, PS.toCsv(ready.map((x) => x.c), contractOf), "text/csv;charset=utf-8");
  if ($("#impDemo")) $("#impDemo").onclick = (ev) => { ev.preventDefault(); importCases(DEMO.nphiesBatch.cases, "دفعة تجريبية"); go("pre"); renderPre(); };
  $("#impFile").onchange = async (ev) => { const f = ev.target.files && ev.target.files[0]; if (!f) return; try { importCases(parseImport(await f.text(), f.name), f.name); go("pre"); renderPre(); } catch (e) { toast("تعذّرت قراءة الملف: " + e.message); } };
}
function chk5(a) { return `<span class="chk5">${a.checks.map((k) => `<i class="${k.status}" title="${esc(k.name)}"></i>`).join("")}</span> <small class="hx-m">${a.passed}/5${a.atRisk ? " · " + fmt(Math.round(a.atRisk)) + " معرّض" : ""}</small>`; }

// ---------- فتح مطالبة: الطبيب يعبّئ، والمختص يراجع ----------
function openPre(id) {
  preOpen = id; const c = preGet(id); if (!c) return renderPre();
  if (c.status === "draft" && dxPrep(c)) { if (c.dxSrc === 1) c.dxSrc = 2; prePut(c); }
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
  dxPaint(id);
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
  <div class="card pf-sec"><h2>② المريض <small>Beneficiary</small></h2>${ed ? ptPicker(c) : ""}<div class="hx-fields f4">
    ${fld("الاسم", "beneficiary.name", b.name, ed)}${fld("رقم الهوية أو الإقامة *", "beneficiary.patientId", b.patientId, ed, 'class="ltr" inputmode="numeric"')}
    ${fld("رقم العضوية (Member ID) *", "beneficiary.memberId", b.memberId, ed, 'class="ltr"')}${fld("رقم الوثيقة", "beneficiary.policyNo", b.policyNo, ed, 'class="ltr"')}
    ${fld("تاريخ الميلاد *", "beneficiary.dob", b.dob, ed, 'type="date"')}
    ${sel("الجنس *", "beneficiary.gender", b.gender, opt({ "": "—", male: "ذكر", female: "أنثى" }, b.gender), dis)}</div></div>
  <div class="card pf-sec"><h2>③ الطبيب <small>Care Team</small></h2><div class="hx-fields f4">
    ${fld("اسم الطبيب *", "careTeam.name", ct.name, ed)}${fld("رقم الترخيص (هيئة التخصصات) *", "careTeam.license", ct.license, ed, 'class="ltr"')}
    ${fld("التخصص *", "careTeam.specialty", ct.specialty, ed)}
    <label><small>الدور</small><select data-f="careTeam.role" ${dis}>${opt({ primary: "الطبيب المعالج (Primary)", assisting: "مساعد", consulting: "استشاري" }, ct.role)}</select></label></div></div>
  <div class="card pf-sec" id="pfDx"><h2>④ التشخيص <small>Diagnosis · ICD-10</small></h2>${dxSection(c, ed)}</div>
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
  F.oninput = (ev) => { read(); const lb = ev.target.closest("label.req"); if (lb) lb.classList.toggle("need", !String(ev.target.value).trim()); drawSide(id); if (ev.target.dataset.f === "supporting.chiefComplaint") { clearTimeout(icdT); icdT = setTimeout(() => dxPaint(id), 700); } };
  F.onchange = (ev) => { if (ev.target.id === "ptSel") { read(); if (ev.target.value) ptPick(id, ev.target.value); return; } read(); if (ev.target.dataset.f === "insurer" || ev.target.dataset.k === "svc") { openPre(id); return; } drawSide(id); };
  const re = (fn) => { const c = read(); fn(c); prePut(c); openPre(id); };
  F.onclick = (ev) => {
    const t = ev.target;
    if (t.id === "pfRebuild") { read(); rebuildPre(id); return; }
    if (t.id === "ptNewBtn") { read(); ptNew(id); return; }
    if (t.closest("[data-dxadd],[data-dxrm],[data-dxprim],[data-dxqdel]")) { re((c) => dxAct(c, t)); return; }
    if (t.id === "dxGo") { dxSearch(); return; }
    else if (t.id === "itAdd") re((c) => c.items.push({ svc: "CONS-GP", code: "", qty: 1, price: "" }));
    else if (t.dataset.itdel) re((c) => c.items.splice(+t.dataset.itdel, 1));
    else if (t.closest("[data-pick]")) { const b = t.closest("[data-pick]"); re((c) => { const d = c.diagnoses[+b.dataset.pick]; d.code = b.dataset.code; if (!d.desc || b.dataset.fill) d.desc = b.dataset.name; }); }
    else if (t.dataset.atdel) re((c) => c.attachments.splice(+t.dataset.atdel, 1));
  };
  const dxSearch = () => { const q = ($("#dxQ").value || "").trim(); if (!q) return; re((c) => { c.dxq = (c.dxq || []).filter((x) => x !== q).concat([q]); }); };
  const dq = $("#dxQ"); if (dq) dq.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); dxSearch(); } };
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
// خانة الحالة: عرض ثابت ونقطة لون. الأحمر يحتاج عملاً، والبرتقالي قيد المتابعة، والأخضر منتهٍ
const spill = (cls, t) => `<span class="stp s-${cls}"><i></i>${t}</span>`;
function payRows() {
  const fromPre = preList().filter((c) => c.status === "accepted").map((c) => ({ id: c.id, claimNo: c.id, patient: c.beneficiary.name || "مريض", patientId: c.beneficiary.patientId, insurer: c.insurer, date: c.paidAt, items: c.items, approved: c.approvedAmt, paid: c.paid, deductions: [] }));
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
function payStage(x) {
  const s = x.s;
  if (s.recovered) return "rec";
  if (x.au.status !== "under") return x.au.status;
  if (s.closed) return "closed";
  if (s.escalated) return "esc";
  if (s.response && s.response.kind === "rejected") return "refused";
  return s.requested ? "req" : "under";
}
function payPill(x) {
  const k = payStage(x), s = x.s;
  if (k === "under") return spill("bad", `نقص ${sar0(x.au.diff)} ريال`);
  if (k === "req") return spill("req", "بانتظار رد الشركة" + (s.requestedIso && daysSince(s.requestedIso) ? ` · ${daysSince(s.requestedIso)} يوم` : ""));
  if (k === "refused") return spill("bad", "رفضت الشركة التسوية");
  if (k === "esc") return spill("req", "صُعّد للهيئة");
  if (k === "closed") return spill("gray", "أُغلق دون استرداد");
  if (k === "rec") return spill("rec", s.recovered.amount < x.au.diff - 0.5 ? `✓ استُرد ${sar0(s.recovered.amount)} ريال` : "✓ استُرد الفرق");
  if (k === "over") return spill("lav", "أعلى من الموافق عليه");
  return spill("ok", "✓ مدفوع بالكامل");
}
const sar0 = (n) => fmt(Math.round(Number(n) * 100) / 100);
function paySet(id, p) { const st = stGet(); st[PAY_KEY] = st[PAY_KEY] || {}; st[PAY_KEY][id] = { ...(st[PAY_KEY][id] || {}), ...p }; stSet(st); }
function renderPay(openId) {
  const rows = payRows();
  const sum = (f) => rows.reduce((s, x) => s + f(x), 0);
  const under = sum((x) => (x.au.status === "under" && !x.s.recovered && !x.s.closed ? x.au.diff : 0)), rec = sum((x) => (x.s.recovered ? x.s.recovered.amount : 0));
  $("#payBox").innerHTML = `<div class="fade hx">
    <div class="hx-top"><div style="flex:1"><h1>تدقيق التسديد</h1><div class="hx-sub">لكل مطالبة مقبولة ثلاثة مبالغ: المستحق حسب العقد، والموافق عليه في رد شركة التأمين، والمدفوع فعلاً. اضغط المطالبة لترى التفصيل، وإن وُجد فرق فاطلب تسويته بخمس خطوات.</div></div></div>
    <div class="ledger"><div class="lc"><span>المستحق حسب العقد</span><b>${fmt(Math.round(sum((x) => x.au.due)))}</b><small>ريال</small><i aria-hidden="true">←</i></div><div class="lc"><span>الموافق عليه</span><b>${fmt(Math.round(sum((x) => x.au.approved)))}</b><small>ريال</small><i aria-hidden="true">←</i></div>
      <div class="lc"><span>المدفوع</span><b>${fmt(Math.round(sum((x) => x.au.paid)))}</b><small>ريال</small><i aria-hidden="true">←</i></div><div class="lc"><span>فرق لم يُسترد بعد</span><b class="${under ? "bad" : ""}">${fmt(Math.round(under))}</b><small>ريال · استُرد ${fmt(Math.round(rec))}</small><i aria-hidden="true">←</i></div>
      <div class="lc lcfee"><span>رسوم سَنَد ${pct()}%</span><b>${fmt(feeOf(rec))}</b><small>من المسترد فقط</small></div></div>
    <div class="card hx-list"><div class="tblwrap"><div class="hx-rows">
      <div class="hx-row h pay"><span>المطالبة</span><span>المستحق</span><span>الموافق عليه</span><span>المدفوع</span><span>الفرق</span><span>الحالة</span></div>
      ${rows.map((x) => `<div class="hx-row pay${openId === x.r.id ? " open" : ""}" data-pay="${esc(x.r.id)}"><div><b class="ltr">${esc(x.r.claimNo)}</b> · ${esc(x.r.patient)}<small>${esc(x.r.insurer)} · ${esc(x.r.date || "")}</small></div>
        <span>${sar(x.au.due)}</span><b>${sar(x.au.approved)}</b><span>${sar(x.au.paid)}</span><b class="${x.au.diff ? "bad" : ""}">${x.au.diff ? "−" + sar(x.au.diff) : x.au.over ? "+" + sar(x.au.over) : "0.00"}</b><div>${payPill(x)}</div></div>
        ${openId === x.r.id ? payDetail(x) : ""}`).join("")}
    </div></div></div>
    <p class="disc">العقود وإشعارات التسوية تجريبية. الحساب: (سعر العقد × الكمية) − الخصم المتفق عليه − حصة المريض حسب الوثيقة − الخصومات الموثقة. الرسوم ${pct()}% مما يُسترد فعلاً فقط.</p></div>`;
  const B = $("#payBox");
  const X = (id) => rows.find((y) => y.r.id === id);
  B.onclick = (ev) => {
    const t = ev.target.closest("button,[data-pay],input") || ev.target;
    const d = t.dataset || {};
    if (d.step) { paySet(d.id, { step: +d.step }); renderPay(d.id); return; }
    if (d.setl) return setlAct(X(d.id), d.setl);
    if (t.closest && t.closest(".pay-d")) return;
    const r = ev.target.closest("[data-pay]"); if (r) renderPay(openId === r.dataset.pay ? null : r.dataset.pay);
  };
  B.onchange = (ev) => { const t = ev.target; if (t.dataset.sel == null) return; const x = X(t.dataset.id); const sel = { ...(x.s.sel || {}) }; sel[t.dataset.sel] = t.checked; paySet(x.r.id, { sel }); renderPay(x.r.id); };
  const o = openId && B.querySelector(".hx-row.open"); if (o && payRows.scrolled !== openId) { payRows.scrolled = openId; o.scrollIntoView({ block: "nearest" }); }
}
function payDetail(x) {
  const k = CONTRACTS[x.r.insurer] || {}; const T = PS.totals(x.r, k);
  return `<div class="pay-d"><table class="tbl"><tr><th>الخدمة</th><th>الكمية</th><th>المفوتر</th><th>سعر العقد</th><th>بعد خصم ${Math.round((k.discount || 0) * 100)}%</th></tr>
    ${x.r.items.map((it, i) => { const m = T.lines[i]; return `<tr><td>${esc(PS.svcOf(it).name)}</td><td>${m.qty}</td><td>${sar(m.gross)}</td><td>${sar(m.allowedGross)}</td><td>${sar(m.net)}</td></tr>`; }).join("")}
    <tr><td colspan="4">حصة المريض حسب الوثيقة (${Math.round((k.copay || 0) * 100)}%${k.copayCap ? "، بحد " + k.copayCap + " ريال" : ""})</td><td>−${sar(T.patient)}</td></tr>
    ${(x.r.deductions || []).map((d) => `<tr><td colspan="4">خصم الشركة: ${esc(d.reason)} ${d.valid ? spill("ok", "موثق") : spill("bad", "غير موثق")}</td><td>${d.valid ? "−" + sar(d.amount) : sar(d.amount)}</td></tr>`).join("")}
    <tr><th colspan="4">المستحق حسب العقد</th><th>${sar(x.au.due)}</th></tr><tr><th colspan="4">الموافق عليه في رد الشركة</th><th>${sar(x.au.approved)}</th></tr><tr><th colspan="4">المدفوع</th><th>${sar(x.au.paid)}</th></tr>
    <tr><th colspan="4">الفرق: الموافق عليه − المدفوع</th><th class="${x.au.diff ? "bad" : ""}">${x.au.diff ? "−" + sar(x.au.diff) : x.au.over ? "+" + sar(x.au.over) : "0.00"}</th></tr></table>
    ${x.au.cut ? `<div class="banner warn">الموافق عليه أقل من المستحق حسب العقد بـ${sar(x.au.cut)} ريال: راجع سبب الخفض في رد الشركة، وإن لم يكن موثقاً فاعترض عليه.</div>` : ""}
    ${x.au.status === "under" ? setlFlow(x) : x.au.status === "over" ? '<div class="banner warn">المصروف أعلى من الموافق عليه: راجع العقد قبل الإقفال.</div>' : '<div class="banner ok">المدفوع مطابق للموافق عليه.</div>'}</div>`;
}

// ---------- طلب التسوية: خمس خطوات (الفرق، المراجعة، الطلب، رد الشركة، الإقفال) ----------
// بنود المراجعة: كل خصم غير موثق يُطالب به افتراضياً، والموثق (وحصة المريض) يُعرض ولا يُطالب به، وما بقي من الفرق بلا تفسير بند مستقل
function setlItems(x) {
  const L = [];
  (x.r.deductions || []).forEach((d, i) => L.push({ key: "d" + i, name: d.reason, amount: Number(d.amount) || 0, valid: !!d.valid, why: d.valid ? "خصم موثق في العقد أو الوثيقة: لا يُطالب به" : "لا سند له في العقد" }));
  const T = PS.totals(x.r, CONTRACTS[x.r.insurer] || {});
  if (T.patient) L.push({ key: "pt", name: "حصة المريض حسب الوثيقة", amount: T.patient, valid: true, why: "خصم صحيح حسب الوثيقة: لا يُطالب به" });
  const rest = Math.round((x.au.diff - L.filter((y) => !y.valid).reduce((s, y) => s + y.amount, 0)) * 100) / 100;
  if (rest > 0.5) L.push({ key: "rest", name: "فرق لم يُذكر سببه في إشعار التسوية", amount: rest, valid: false, why: "الموافق عليه أعلى من المدفوع دون خصم مذكور" });
  return L;
}
const setlClaim = (x) => { const sel = x.s.sel || {}; return Math.min(x.au.diff, setlItems(x).filter((y) => !y.valid && sel[y.key] !== false).reduce((s, y) => s + y.amount, 0)); };
const SETL_STEPS = [["الفرق", "اكتُشف تلقائياً"], ["المراجعة", "ما الذي نطالب به؟"], ["الطلب", "الخطاب والمرفقات"], ["رد الشركة", "قبول أو رفض"], ["الإقفال", "الاسترداد أو التصعيد"]];
function setlFlow(x) {
  const s = x.s, claim = setlClaim(x);
  const reach = s.recovered || s.response || s.closed ? 5 : s.requested ? 4 : 3; // أبعد خطوة متاحة
  const auto = s.recovered || s.response || s.closed ? 5 : s.requested ? 4 : 2;
  const cur = Math.min(s.step || auto, reach);
  const B = (n, t, cls) => `<button class="btn ${cls || "lime"}" data-step="${n}" data-id="${esc(x.r.id)}">${t}</button>`;
  const A = (k, t, cls) => `<button class="btn ${cls || ""}" data-setl="${k}" data-id="${esc(x.r.id)}">${t}</button>`;
  let body = "";
  if (cur === 1) body = `<h3>الفرق المكتشف</h3><p>دُفع ${sar(x.au.paid)} من ${sar(x.au.approved)} ريال موافق عليها، والفرق <b class="bad">${sar(x.au.diff)} ريال</b>.
    ${(x.r.deductions || []).length ? `إشعار التسوية يذكر ${(x.r.deductions || []).length === 1 ? "خصماً واحداً" : (x.r.deductions || []).length + " خصومات"}: ${(x.r.deductions || []).map((d) => `«${esc(d.reason)}» بقيمة ${sar(d.amount)} ريال`).join("، ")}.` : "إشعار التسوية لا يذكر سبباً للفرق."}</p>
    <div class="actbar">${B(2, "التالي: راجع الخصومات ←")}</div>`;
  else if (cur === 2) body = `<h3>راجع الخصومات واختر ما تطالب به</h3>
    ${setlItems(x).map((y) => `<label class="chk"><input type="checkbox" data-sel="${y.key}" data-id="${esc(x.r.id)}" ${y.valid ? "disabled" : (s.sel || {})[y.key] === false ? "" : "checked"} ${s.requested ? "disabled" : ""}><div><b>${esc(y.name)}: ${sar(y.amount)} ريال</b> ${y.valid ? spill("ok", "موثق") : spill("bad", "غير موثق")}<br><span class="hx-m">${esc(y.why)}</span></div></label>`).join("")}
    <p><b>المطالب به: ${sar(claim)} ريال</b> · رسوم سَنَد عند الاسترداد ${pct()}%: ${fmt(feeOf(claim))} ريال</p>
    <div class="actbar">${claim > 0 ? B(3, "التالي: جهّز الطلب ←") : '<span class="hx-m">اختر بنداً واحداً على الأقل.</span>'}</div>`;
  else if (cur === 3) body = `<h3>الطلب الجاهز</h3><div class="letter">${esc(payLetter(x))}</div>
    <p class="hx-m">أرفق معه: إشعار التسوية · صفحة الأسعار من العقد · رد الموافقة على المطالبة</p>
    <div class="actbar">${A("print", "طباعة / PDF")}${A("copy", "نسخ للبريد")}${s.requested ? `<span class="hx-m">أُرسل في ${esc(s.requested)}</span>${B(4, "رد الشركة ←")}` : A("sent", "✓ أُرسل الطلب اليوم ←", "lime")}</div>
    <p class="hx-m">يُسجَّل تاريخ الإرسال، وتظهر المطالبة «بانتظار رد الشركة» مع عدد الأيام.</p>`;
  else if (cur === 4) body = `<h3>بماذا ردت الشركة؟</h3><p class="hx-m">أُرسل الطلب في ${esc(s.requested || "—")}${s.requestedIso ? ` (منذ ${daysSince(s.requestedIso)} يوم)` : ""} بمبلغ ${sar(s.claimAmt || claim)} ريال.</p>
    ${s.response ? `<p>سُجّل الرد: <b>${{ full: "قبلت كاملاً", partial: "قبلت جزءاً", rejected: "رفضت" }[s.response.kind]}</b> في ${esc(s.response.date)}.</p><div class="actbar">${B(5, "الإقفال ←")}</div>`
      : `<div class="resp">${A("full", "✓ قبلت كاملاً", "lime")}${A("partial", "قبلت جزءاً")}${A("rejected", "رفضت")}</div><p class="hx-m">القبول يسجّل المبلغ المسترد وتاريخه. الرفض يفتح خيار التصعيد.</p>`}`;
  else {
    const R = s.recovered;
    body = R ? `<h3>الإقفال</h3><div class="kv3"><div><small>المسترد</small><b>${sar(R.amount)}</b></div><div><small>رسوم سَنَد ${pct()}%</small><b>${fmt(feeOf(R.amount))}</b></div><div><small>صافي المستشفى</small><b>${sar(R.amount - feeOf(R.amount))}</b></div></div>
      <p>${payPill(x)} <span class="hx-m">في ${esc(R.date)}</span></p>`
      : s.closed ? `<h3>الإقفال</h3><p>أُغلق الطلب دون استرداد في ${esc(s.closed)}.</p>`
      : `<h3>رفضت الشركة التسوية</h3><p>صعّد بشكوى إلى هيئة التأمين بنفس الوقائع والمبالغ، أو أغلق الطلب دون استرداد.</p>
        <div class="actbar">${s.escalated ? `<span class="hx-m">صُعّد في ${esc(s.escalated)}</span>${A("escprint", "طباعة الشكوى مجدداً")}${A("full", "✓ استُرد بعد التصعيد", "lime")}` : A("esc", "صعّد: جهّز الشكوى", "lime")}${A("close", "أغلق دون استرداد")}</div>`;
  }
  return `<div class="setl"><div class="setl-steps">${SETL_STEPS.map(([t, sm], i) => { const n = i + 1; return `<button data-step="${n}" data-id="${esc(x.r.id)}" class="${n === cur ? "on" : n < reach || (n === reach && n === 5) ? "done" : ""}" ${n > reach ? "disabled" : ""}><b>${"١٢٣٤٥"[i]} ${t}</b><small>${sm}</small></button>`; }).join("")}</div>
    <div class="setl-b">${body}</div></div>`;
}
function setlAct(x, k) {
  const id = x.r.id, claim = x.s.claimAmt || setlClaim(x), num = (v) => Number(String(v).replace(/[^\d.]/g, "")) || 0;
  const done = (p, msg) => { paySet(id, p); if (msg) toast(msg); renderPay(id); };
  if (k === "print") { printLetter("طلب تسوية فرق تسديد للمطالبة " + x.r.claimNo, payLetter(x)); return; }
  if (k === "copy") { (navigator.clipboard ? navigator.clipboard.writeText(payLetter(x)) : Promise.reject()).then(() => toast("نُسخ الخطاب."), () => toast("تعذّر النسخ: انسخه من الصندوق.")); return; }
  if (k === "sent") return done({ requested: today(), requestedIso: isoDay(), claimAmt: setlClaim(x), step: 4 }, "سُجّل الإرسال. المطالبة الآن «بانتظار رد الشركة».");
  if (k === "full") return done({ response: { kind: "full", date: today() }, recovered: { amount: claim, date: today() }, step: 5 }, `سُجّل الاسترداد. رسوم سَنَد ${fmt(feeOf(claim))} ريال.`);
  if (k === "partial") { const v = prompt("كم وافقت الشركة على صرفه؟ (ريال)", String(claim)); if (v === null) return; const n = Math.min(claim, num(v)); if (!n) return;
    return done({ response: { kind: "partial", date: today() }, recovered: { amount: n, date: today() }, step: 5 }, `سُجّل استرداد ${sar(n)} ريال.`); }
  if (k === "rejected") return done({ response: { kind: "rejected", date: today() }, step: 5 }, "سُجّل رفض الشركة. صعّد أو أغلق.");
  if (k === "esc" || k === "escprint") { printLetter("شكوى فرق تسديد للمطالبة " + x.r.claimNo, escLetter(x)); if (k === "esc") done({ escalated: today() }, "جُهّزت الشكوى."); return; }
  if (k === "close") { if (!confirm("إغلاق الطلب دون استرداد؟")) return; return done({ closed: today() }, "أُغلق الطلب."); }
}
function payLetter(x) {
  const k = CONTRACTS[x.r.insurer] || {}; const T = PS.totals(x.r, k); const claim = x.s.claimAmt || setlClaim(x); const sel = x.s.sel || {};
  const L = [`إلى: ${x.r.insurer}`, `الموضوع: طلب تسوية فرق تسديد للمطالبة ${x.r.claimNo}`, "",
    `نحن ${ME.org}، مقدم الخدمة في المطالبة رقم ${x.r.claimNo} عن ${x.r.patient}. وافقتم على المطالبة بمبلغ ${sar(x.au.approved)} ريال، وصُرف لها ${sar(x.au.paid)} ريال بتاريخ ${x.r.date || "—"}، والمستحق حسب العقد المبرم بيننا ${sar(x.au.due)} ريال.`, "",
    "تفصيل المستحق:"];
  x.r.items.forEach((it, i) => { const m = T.lines[i]; L.push(`- ${PS.svcOf(it).name}: ${m.qty} × ${sar(m.cp)} = ${sar(m.allowedGross)}، وبعد الخصم المتفق عليه ${sar(m.net)} ريال`); });
  L.push(`- حصة المريض حسب الوثيقة: ${sar(T.patient)} ريال`, "", "ما نطالب به:");
  setlItems(x).filter((y) => !y.valid && sel[y.key] !== false).forEach((y) => L.push(`- ${y.name}: ${sar(y.amount)} ريال (${y.why})`));
  L.push("", `الطلب: صرف الفرق وقدره ${sar(claim)} ريال، أو بيان السند التعاقدي للخصم خلال المدة المتفق عليها.`, "", `مقدّمه: ${signerLine()} · ${today()}`);
  return L.join("\n");
}
function escLetter(x) {
  const claim = x.s.claimAmt || setlClaim(x);
  return [`إلى: هيئة التأمين · إدارة حماية العملاء والشكاوى`, `الموضوع: شكوى عدم صرف فرق تسديد للمطالبة ${x.r.claimNo} لدى ${x.r.insurer}`, "",
    `وافقت الشركة على المطالبة بمبلغ ${sar(x.au.approved)} ريال وصرفت ${sar(x.au.paid)} ريال. طلبنا تسوية الفرق (${sar(claim)} ريال) في ${x.s.requested || "—"}، فرفضت الشركة في ${(x.s.response && x.s.response.date) || "—"} دون بيان سند تعاقدي.`, "",
    "نرفق: العقد (صفحة الأسعار)، ورد الموافقة، وإشعار التسوية، وطلب التسوية، ورد الشركة.", "", `الطلب: إلزام الشركة بصرف ${sar(claim)} ريال وفق العقد.`, "", `مقدّمه: ${signerLine()} · ${today()}`].join("\n");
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
  const core = a.split(/\s+(?:radiating|for \d|since|x\s?\d|lasting|associated)\b|[,;.(]/)[0].replace(/\b(severe|mild|moderate|sudden|central|recurrent|intermittent|persistent|progressive|bilateral|left|right|onset)\b/g, " ");
  return core.replace(/[^a-z0-9\s-]/g, " ").replace(/\b(unspecified|other|of|the|with|without|and|acute|chronic)\b/g, (w) => (w === "acute" || w === "chronic" || w === "with" || w === "without" ? w : " ")).replace(/\s+/g, " ").trim();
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
  const c = preGet(id); const el = document.getElementById("pfDx"); if (!c || !el || preOpen !== id) return;
  const box = document.getElementById("dxSugg"); const keep = box ? box.innerHTML : "";
  const q = document.getElementById("dxQ"); const qv = q ? q.value : "";
  el.innerHTML = `<h2>④ التشخيص <small>Diagnosis · ICD-10</small></h2>${dxSection(c, c.status === "draft")}`;
  const nb = document.getElementById("dxSugg"); if (nb) nb.innerHTML = keep; const nq = document.getElementById("dxQ"); if (nq) { nq.value = qv; nq.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); document.getElementById("dxGo").click(); } }; }
  dxPaint(id);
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

// ================= المرضى: كل مريض له مطالبة واحدة على الأقل =================
// لا يُضاف مريض من هنا: يُضاف تلقائياً حين تُفتح له مطالبة جديدة (يُختار من القائمة أو يُفتح له ملف جديد في قسم المريض).
// المريض نفسه يُعرف برقم هويته، ثم رقم ملفه، ثم اسمه.
let ptPreset = null; let ptF = ""; let ptQ = "";
const ptName = (s) => anx(s).replace(/\s+/g, " ").trim();
const AR_MON = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const dayOf = (d) => { const m = String(d || "").match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : ""; };
const dayTxt = (d) => { const x = dayOf(d); return x ? `${+x.slice(8)} ${AR_MON[+x.slice(5, 7) - 1]} ${x.slice(0, 4)}` : esc(d || "—"); };
function patients() {
  const P = [];
  const find = (k) => P.find((p) => (k.pid && p.pid === k.pid) || (k.mrn && p.mrns.includes(k.mrn)) || (k.name && p.nkey === ptName(k.name) && !(k.pid && p.pid && p.pid !== k.pid)));
  const add = (k, info, cl) => {
    let p = find(k);
    if (!p) { p = { pid: "", mrns: [], name: k.name || "مريض", nkey: ptName(k.name), info: {}, claims: [], files: [] }; P.push(p); }
    if (k.pid && !p.pid) p.pid = k.pid; if (k.mrn && !p.mrns.includes(k.mrn)) p.mrns.push(k.mrn);
    Object.entries(info).forEach(([a, b]) => { if (b && !p.info[a]) p.info[a] = b; });
    if (cl) p.claims.push(cl); return p;
  };
  const pre = preList(); const cases = isHos() ? myCases().map((c) => caseState(c.id)) : [];
  const caseIds = new Set(cases.map((c) => c.id));
  pre.forEach((c) => {
    const b = c.beneficiary || {}; if (!b.name && !b.patientId) return;
    const k = { pid: b.patientId, mrn: c.episodeNo, name: b.name };
    const info = { patientId: b.patientId, memberId: b.memberId, policyNo: b.policyNo, dob: b.dob, gender: b.gender, insurer: c.insurer };
    if (c.status === "rejected" && c.caseId && caseIds.has(c.caseId)) { add(k, info); return; } // يمثلها ملف الاعتراض
    const claimed = PS.totals(c, contractOf(c)).payer;
    const p = add(k, info, { kind: "pre", id: c.id, no: c.id, date: c.date, st: c.status, claimed, approved: c.status === "accepted" ? Number(c.approvedAmt ?? c.paid) || 0 : 0, paid: c.status === "accepted" ? Number(c.paid) || 0 : 0,
      rejected: 0, pending: c.status === "draft" || c.status === "submitted" ? claimed : 0, what: (c.items || []).map((it) => PS.svcOf(it).name).join(" + "), dx: (c.diagnoses || []).filter((d) => d.code).map((d) => d.code).join(" · ") });
    (c.attachments || []).forEach((a) => p.files.push({ name: a.name, from: c.id }));
  });
  cases.forEach((c) => {
    const src = c.preId && pre.find((x) => x.id === c.preId); const b = (src && src.beneficiary) || {};
    const paid = hosStage(c) === "paid";
    const p = add({ pid: b.patientId, mrn: c.mrn, name: c.patient }, { patientId: b.patientId, memberId: b.memberId, policyNo: (c.policy && c.policy.no !== "—" && c.policy.no) || b.policyNo, insurer: policyOf(c).insurer },
      { kind: "case", id: c.id, no: c.claimNo, date: c.opened, st: paid ? "won" : c.closedAt ? "closed" : "rejected", claimed: c.amount, approved: paid ? c.amount : 0, paid: paid ? c.amount : 0, rejected: paid ? 0 : c.amount, pending: 0, what: shortReason(c), dx: "" });
    attList(c).forEach((a) => p.files.push({ name: a.name || a, from: c.claimNo }));
  });
  payRows().forEach((x) => {
    if (x.r.id && pre.some((c) => c.id === x.r.id)) { // من مطالبة قُبلت في سَنَد: نضيف حالة التسديد لسطرها
      P.forEach((p) => p.claims.forEach((cl) => { if (cl.kind === "pre" && cl.id === x.r.id) cl.pay = x; })); return; }
    add({ name: x.r.patient, pid: x.r.patientId }, { insurer: x.r.insurer }, { kind: "pay", id: x.r.id, no: x.r.claimNo, date: x.r.date, st: "accepted", claimed: x.au.expected, approved: x.au.approved, paid: x.au.paid, rejected: 0, pending: 0,
      what: x.r.items.map((it) => PS.svcOf(it).name).join(" + "), dx: "", pay: x });
  });
  P.forEach((p) => {
    p.key = p.pid ? "id:" + p.pid : p.mrns[0] ? "mrn:" + p.mrns[0] : "n:" + p.nkey;
    p.claims.sort((a, b) => (dayOf(b.date) || "0").localeCompare(dayOf(a.date) || "0"));
    const s = (f) => p.claims.reduce((t, c) => t + (Number(c[f]) || 0), 0);
    p.sum = { claimed: s("claimed"), approved: s("approved"), paid: s("paid"), rejected: s("rejected"), pending: s("pending") };
    p.flags = { rej: p.claims.some((c) => c.st === "rejected"), under: p.claims.some((c) => c.pay && ["under", "req", "refused", "esc"].includes(payStage(c.pay))), draft: p.claims.some((c) => c.st === "draft") };
  });
  return P.filter((p) => p.claims.length).sort((a, b) => b.claims.length - a.claims.length || (dayOf(b.claims[0].date) || "").localeCompare(dayOf(a.claims[0].date) || ""));
}
function clPill(cl) {
  if (cl.pay) return payPill(cl.pay);
  return { draft: spill("lav", "لم تُرسل"), submitted: spill("req", "أُرسلت · بانتظار الرد"), accepted: spill("ok", "✓ مقبولة"), rejected: spill("bad", "مرفوضة"), won: spill("rec", "✓ صُرفت بعد الاعتراض"), closed: spill("gray", "أُغلقت: قُبل الرفض") }[cl.st] || "";
}
// آخر حالة في القائمة: ما يحتاج عملاً أولاً
function ptPill(p) {
  const pick = p.claims.find((c) => c.st === "rejected") || p.claims.find((c) => c.pay && ["under", "refused"].includes(payStage(c.pay))) || p.claims.find((c) => c.st === "draft") || p.claims[0];
  return clPill(pick);
}
const ptInitial = (n) => { const x = String(n || "م").trim(); const m = x.match(/[A-Za-z\u0621-\u064A]/); return esc((m ? m[0] : "م").toUpperCase()); };
const mrnTxt = (m) => (/^\d/.test(m) ? "MRN " : "") + `<span class="ltr">${esc(m)}</span>`;
const shortIns = (s) => esc(String(s || "—").replace(/\s*·\s*تجريبية$/, ""));
const ptMeta = (p) => [p.mrns[0] ? mrnTxt(p.mrns[0]) : "", p.pid ? `هوية <span class="ltr">${esc(p.pid)}</span>` : ""].filter(Boolean).join(" · ") || "بلا رقم ملف";
function renderPts(openKey) {
  const all = patients();
  if (openKey) { const p = all.find((x) => x.key === openKey); if (p) return ptPage(p); }
  const q = ptName(ptQ);
  const F = [["", "الكل", all.length], ["rej", "عليهم رفض", all.filter((p) => p.flags.rej).length], ["under", "نقص تسديد", all.filter((p) => p.flags.under).length], ["draft", "مطالبة لم تُرسل", all.filter((p) => p.flags.draft).length]];
  const list = all.filter((p) => (!ptF || p.flags[ptF]) && (!q || p.nkey.includes(q) || (p.pid || "").includes(ptQ.trim()) || p.mrns.some((m) => m.toLowerCase().includes(ptQ.trim().toLowerCase()))));
  $("#ptsBox").innerHTML = `<div class="fade hx">
    <div class="hx-top"><div style="flex:1"><h1>المرضى</h1><div class="hx-sub">كل مريض له مطالبة واحدة على الأقل. لا يُضاف مريض من هنا: يُضاف تلقائياً عند فتح مطالبة جديدة له.</div></div></div>
    <div class="pt-tools"><input id="ptQ" placeholder="ابحث بالاسم أو رقم الملف (MRN) أو رقم الهوية…" value="${esc(ptQ)}"><div class="hx-filters">${F.map(([k, t, n]) => `<button data-ptf="${k}" class="${ptF === k ? "on" : ""}">${t} <b>${n}</b></button>`).join("")}</div></div>
    <div class="hx-rows pt-rows"><div class="hx-row h pt"><span></span><span>المريض</span><span>شركة التأمين</span><span>المطالبات</span><span>المطالب به</span><span>المرفوض</span><span>آخر حالة</span></div>
      ${list.map((p) => `<div class="hx-row pt" data-pt="${esc(p.key)}"><span class="av">${ptInitial(p.name)}</span><div><b>${esc(p.name)}</b><small>${ptMeta(p)}</small></div><span>${shortIns(p.info.insurer)}</span>
        <b>${p.claims.length}</b><b>${fmt(Math.round(p.sum.claimed))}</b><b class="${p.sum.rejected ? "bad" : ""}">${fmt(Math.round(p.sum.rejected))}</b><div>${ptPill(p)}</div></div>`).join("") || '<div class="hx-empty">لا مرضى بهذا البحث.</div>'}</div></div>`;
  const B = $("#ptsBox");
  B.onclick = (ev) => { const f = ev.target.closest("[data-ptf]"); if (f) { ptF = f.dataset.ptf; renderPts(); return; } const r = ev.target.closest("[data-pt]"); if (r) { renderPts(r.dataset.pt); window.scrollTo({ top: 0 }); } };
  const I = $("#ptQ"); I.oninput = () => { ptQ = I.value; renderPts(); const J = $("#ptQ"); J.focus(); J.setSelectionRange(J.value.length, J.value.length); };
}
const ageOf = (dob) => { const d = dayOf(dob); if (!d) return ""; const n = new Date(), b = new Date(d); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a >= 0 ? a + " سنة" : ""; };
function ptPage(p) {
  const I = p.info, S = p.sum;
  const files = p.files.filter((f, i, A) => A.findIndex((g) => g.name === f.name) === i);
  const evc = (cl) => (cl.st === "rejected" ? "bad" : cl.pay && ["under", "req", "refused", "esc"].includes(payStage(cl.pay)) ? "req" : cl.st === "accepted" || cl.st === "won" ? "ok" : "");
  $("#ptsBox").innerHTML = `<div class="fade hx"><button class="back" id="ptBack">→ المرضى</button>
    <div class="card"><div class="pt-head"><div class="avatar">${ptInitial(p.name)}</div><div style="flex:1"><h1 style="margin:0">${esc(p.name)}</h1>
      <span class="hx-m">${[{ male: "ذكر", female: "أنثى" }[I.gender] || "", ageOf(I.dob), p.mrns.map(mrnTxt).join("، ")].filter(Boolean).join(" · ")}</span></div>
      <button class="btn lime pt-new" id="ptNewClaim">+ مطالبة جديدة لهذا المريض</button></div>
      <div class="pt-kv"><div><small>رقم الهوية</small><b class="ltr">${esc(p.pid || "—")}</b></div><div><small>شركة التأمين</small><b>${shortIns(I.insurer)}</b></div><div><small>رقم العضوية</small><b class="ltr">${esc(I.memberId || "—")}</b></div><div><small>الوثيقة</small><b class="ltr">${esc(I.policyNo || "—")}</b></div></div></div>
    <div class="ledger pt5"><div class="lc"><span>المطالب به</span><b>${fmt(Math.round(S.claimed))}</b><small>ريال</small></div><div class="lc"><span>الموافق عليه</span><b>${fmt(Math.round(S.approved))}</b><small>ريال</small></div>
      <div class="lc"><span>المدفوع</span><b>${fmt(Math.round(S.paid))}</b><small>ريال</small></div><div class="lc"><span>المرفوض</span><b class="${S.rejected ? "bad" : ""}">${fmt(Math.round(S.rejected))}</b><small>ريال</small></div><div class="lc"><span>معلّق</span><b>${fmt(Math.round(S.pending))}</b><small>لم تُرسل أو بانتظار الرد</small></div></div>
    <div class="card"><h2>المطالبات <small class="hx-m">الأحدث أولاً</small></h2><div class="pt-tl">
      ${p.claims.map((cl) => `<div class="ev ${evc(cl)}"><div class="clm" data-cl="${cl.kind}:${esc(cl.id)}"><div><b class="ltr">${esc(cl.no)}</b><small>${dayTxt(cl.date)}${cl.what ? " · " + esc(cl.what) : ""}</small></div>
        <div class="hide">${cl.pay ? `موافق عليه ${fmt(Math.round(cl.pay.au.approved))} · مدفوع ${fmt(Math.round(cl.pay.au.paid))}` : cl.dx ? `<span class="ltr">${esc(cl.dx)}</span>` : ""}</div><b class="hide">${fmt(Math.round(cl.claimed))}</b><div>${clPill(cl)}</div></div></div>`).join("")}</div></div>
    <div class="card"><h2>مرفقات المريض <small class="hx-m">من كل المطالبات</small></h2>${files.length ? `<div class="pt-files">${files.map((f) => `<span><b>${esc(f.name)}</b> <small class="hx-m ltr">${esc(f.from)}</small></span>`).join("")}</div>` : '<p class="hx-m">لا مرفقات بعد.</p>'}</div></div>`;
  $("#ptBack").onclick = () => renderPts();
  $("#ptNewClaim").onclick = () => { ptPreset = { name: p.name, patientId: p.pid, memberId: I.memberId || "", policyNo: I.policyNo || "", dob: I.dob || "", gender: I.gender || "", insurer: I.insurer || "", mrn: p.mrns[0] || "" }; intakeModal("new"); };
  $("#ptsBox").querySelectorAll("[data-cl]").forEach((el) => (el.onclick = () => {
    const [k, id] = [el.dataset.cl.slice(0, el.dataset.cl.indexOf(":")), el.dataset.cl.slice(el.dataset.cl.indexOf(":") + 1)];
    if (k === "pre") { go("pre"); openPre(id); } else if (k === "case") { go("cases"); openHosCase(id); } else { go("pay"); renderPay(id); }
  }));
}
// مطالبة جديدة من صفحة مريض: بياناته تُملأ فيما لم يُستخرج من المرفقات
function ptApplyPreset(c) {
  const P = ptPreset; ptPreset = null; if (!P) return;
  ["name", "patientId", "memberId", "policyNo", "dob", "gender"].forEach((k) => { if (!c.beneficiary[k] && P[k]) c.beneficiary[k] = P[k]; });
  if (!c.insurer && INSURERS.includes(P.insurer)) c.insurer = P.insurer;
  if (!c.episodeNo && P.mrn) c.episodeNo = P.mrn;
}
// قسم المريض في النموذج: قائمة منسدلة بالمرضى وبجانبها «+ مريض جديد»
function ptPicker(c) {
  const all = patients().filter((p) => !(p.claims.length === 1 && p.claims[0].kind === "pre" && p.claims[0].id === c.id));
  const b = c.beneficiary; const curKey = b.patientId ? "id:" + b.patientId : "";
  const has = all.some((p) => p.key === curKey);
  return `<div class="pf-pick"><label><small>المريض</small><select id="ptSel"><option value="">${b.name || b.patientId ? (has ? "— اختر مريضاً —" : "مريض جديد · " + esc(b.name || b.patientId)) : "— اختر مريضاً —"}</option>
    ${all.map((p) => `<option value="${esc(p.key)}" ${p.key === curKey ? "selected" : ""}>${esc(p.name)}${p.mrns[0] ? " · " + (/^\d/.test(p.mrns[0]) ? "MRN " : "") + esc(p.mrns[0]) : p.pid ? " · " + esc(p.pid) : ""}</option>`).join("")}</select></label>
    <button class="btn ghost" id="ptNewBtn" type="button">+ مريض جديد</button></div>`;
}
function ptPick(id, key) {
  const c = preGet(id); const p = patients().find((x) => x.key === key); if (!c || !p) return;
  const I = p.info;
  Object.assign(c.beneficiary, { name: p.name, patientId: p.pid || "", memberId: I.memberId || "", policyNo: I.policyNo || "", dob: I.dob || "", gender: I.gender || "" });
  if (!c.insurer && INSURERS.includes(I.insurer)) c.insurer = I.insurer;
  if (!c.episodeNo && p.mrns[0]) c.episodeNo = p.mrns[0];
  if (c.auto) ["name", "patientId", "memberId", "policyNo", "dob", "gender"].forEach((k) => delete c.auto["beneficiary." + k]);
  prePut(c); openPre(id); toast("عُبّئت بيانات " + p.name + " من ملفه.");
}
function ptNew(id) {
  const c = preGet(id); if (!c) return;
  c.beneficiary = { name: "", patientId: "", memberId: "", policyNo: "", dob: "", gender: "" };
  if (c.auto) ["name", "patientId", "memberId", "policyNo", "dob", "gender"].forEach((k) => delete c.auto["beneficiary." + k]);
  prePut(c); openPre(id); const n = document.querySelector('[data-f="beneficiary.name"]'); if (n) { n.scrollIntoView({ block: "center" }); n.focus(); }
}

// ================= ④ التشخيص: اقتراحات NIH بنسبة تطابق، والطبيب يختار القائمة النهائية =================
// الحالات تُستخرج من المرفقات (رمز مكتوب أو وصف) ومن الشكوى الرئيسية ومن بحث المستخدم، ويُبحث عن كل حالة في NIH.
// نسبة التطابق يحسبها سَنَد (لا تعطيها NIH): تغطية كلمات الحالة في وصف الرمز، والرمز المكتوب صراحة في المرفق 100%.
// القائمة النهائية = التشخيصات ذات الرمز بترتيبها، والأول هو الرئيسي.
const SG = {};
const DX_STOP = new Set(["of", "the", "and", "or", "with", "without", "in", "on", "to", "a", "an", "due", "other", "unspecified", "specified", "type", "site", "by", "for", "not", "elsewhere", "classified", "nos"]);
const dxTok = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !DX_STOP.has(w)).map((w) => w.slice(0, 5));
function dxConf(q, name) {
  const A = dxTok(q), B = dxTok(name); if (!A.length || !B.length) return 0;
  const cover = A.filter((w) => B.includes(w)).length / A.length, prec = B.filter((w) => A.includes(w)).length / B.length;
  return Math.max(1, Math.min(99, Math.round(100 * (0.75 * cover + 0.25 * prec))));
}
const isCode = (q) => /^[A-Za-z]\d{2}(\.?[0-9A-Za-z]{0,4})?$/.test(String(q).trim());
const dxSrcTxt = (s) => (!s ? "" : typeof s === "string" ? s : `${s.file} ص${s.page}`);
function dxTerms(c) {
  const T = []; const seen = new Set();
  const add = (t) => { const k = (t.code ? "#" + icdNorm(t.code) : "?" + t.query).toLowerCase(); if ((!t.code && !t.query) || seen.has(k)) return; seen.add(k); t.key = k; T.push(t); };
  (c.diagnoses || []).concat(c.dxOff || []).forEach((d) => {
    if (d.code && d.src && !d.via) add({ label: d.desc0 || d.desc || d.code, code: d.code, src: dxSrcTxt(d.src), q: d.src.q });
    else if (!d.code && d.desc && d.desc.trim()) add({ label: d.desc, query: dxQuery(d.desc), src: d.src ? dxSrcTxt(d.src) : "من المرفقات", raw: !dxQuery(d.desc) });
  });
  const cc = c.supporting && c.supporting.chiefComplaint; if (cc && cc.trim()) add({ label: cc, query: dxQuery(cc), src: "الشكوى الرئيسية", raw: !dxQuery(cc) });
  (c.dxq || []).forEach((q) => add(isCode(q) ? { label: q, code: q, src: "بحثك", mine: q } : { label: q, query: dxQuery(q) || q, src: "بحثك", mine: q }));
  return T;
}
function sgLoad(t) {
  if (SG[t.key]) return Promise.resolve(SG[t.key]);
  SG[t.key] = { st: "run" };
  const p = t.code
    ? nih(icdNorm(t.code), "code").then(async (rows) => { const code = icdNorm(t.code); if (!rows.length) rows = await nih(code.slice(0, 3), "code").catch(() => []);
        return { st: "ok", rows: rows.map((r) => ({ ...r, conf: r.code === code ? 100 : r.code.startsWith(code) ? 85 : r.code.startsWith(code.slice(0, 3)) ? 60 : 40 })) }; })
    : (async () => { const words = t.query.split(" "); const tries = [t.query, words.slice(-2).join(" "), words.slice(-1)[0]].filter((x, k, A) => x && A.indexOf(x) === k);
        const got = []; for (const q of tries) { const r = await nih(q, "code,name"); r.forEach((x) => { if (!got.some((g) => g.code === x.code)) got.push(x); }); if (got.length >= 4) break; }
        return { st: "ok", rows: got.map((r) => ({ ...r, conf: dxConf(t.query, r.name) })) }; })();
  return p.catch(() => ({ st: "err" })).then((v) => { if (v.rows) v.rows.sort((a, b) => b.conf - a.conf); SG[t.key] = v; return v; });
}
const confBar = (n) => `<div class="conf"><div class="bar"><i style="width:${n}%;background:${n >= 80 ? "#7FB800" : n >= 50 ? "#C8A000" : "#B8B8B8"}"></i></div>${n}%</div>`;
function dxVerify(code) {
  const v = ICDV[icdNorm(code)];
  if (!v || v.st === "run") return '<span class="hx-m">نتحقق في NIH…</span>';
  if (v.st === "ok") return '<span class="dv ok">✓ موجود في ICD-10-CM</span>';
  if (v.st === "warn") return '<span class="dv warn">! ليس رمزاً نهائياً: اختر الأدق</span>';
  if (v.st === "bad") return '<span class="dv bad">✕ غير موجود في ICD-10-CM</span>';
  return '<span class="hx-m">تعذّر التحقق (يحتاج إنترنت)</span>';
}
function dxSection(c, ed) {
  const fin = c.diagnoses.filter((d) => d.code);
  const N = "①②③④⑤⑥⑦⑧⑨⑩";
  return `<div class="dxg${ed ? "" : " ro"}"><div class="dxf"><h3>القائمة النهائية <small class="hx-m">تُرسل مع المطالبة · الأول هو الرئيسي</small></h3>
      ${fin.length ? fin.map((d, i) => { const k = c.diagnoses.indexOf(d); return `<div class="dxf-it${i === 0 ? " p" : ""}"><span class="n">${N[i] || i + 1}</span><div><b class="ltr">${esc(d.code)}</b> <span class="ltr">${esc(d.desc || "")}</span>${i === 0 ? ' <span class="tag">رئيسي</span>' : ""}
        <small>${d.src ? "من: " + esc(dxSrcTxt(d.src)) + " · " : ""}${d.conf ? "تطابق " + d.conf + "% · " : ""}${dxVerify(d.code)}</small></div>
        ${ed ? `<div class="dxf-a">${i ? `<button data-dxprim="${k}" title="اجعله الرئيسي">↑ رئيسي</button>` : ""}<button data-dxrm="${k}" aria-label="احذف">✕</button></div>` : ""}</div>`; }).join("")
      : `<div class="dxf-empty${c.intake ? " need" : ""}">لم يُختر تشخيص بعد. اضغط <b>+</b> بجانب الرمز المناسب من الاقتراحات، أو ابحث برمز أو كلمة.</div>`}
      ${ed ? `<div class="dxs"><input id="dxQ" class="ltr" placeholder="ابحث برمز أو كلمة: J18.9 أو pneumonia أو ربو"><button class="btn ghost" id="dxGo" type="button">بحث</button></div>` : ""}</div>
    ${ed ? `<div class="dxsg"><h3>الاقتراحات <small class="hx-m">من المرفقات والشكوى وبحثك · ICD-10-CM عبر NIH</small></h3><div id="dxSugg"></div>
      <div class="legend"><span>🟢 80% فأكثر: تطابق قوي</span><span>🟡 50–79%: راجعه</span><span>⚪ أقل من 50%: ضعيف</span></div>
      <p class="disc" style="margin:6px 0 0">النسبة يحسبها سَنَد من تطابق كلمات الحالة مع وصف الرمز، وهي ترتيب للاقتراحات لا قرار طبي. نفيس تعتمد ICD-10-AM: تأكد من الرمز فيه قبل الرفع.</p></div>` : ""}</div>`;
}
function dxPaint(id) {
  const c = preGet(id); const box = document.getElementById("dxSugg"); if (!c || !box || preOpen !== id) return;
  const T = dxTerms(c); const have = new Set(c.diagnoses.filter((d) => d.code).map((d) => icdNorm(d.code)));
  if (!T.length) { box.innerHTML = '<p class="hx-m">لا حالات مستخرجة بعد. اكتب الشكوى الرئيسية في ⑤، أو ابحث برمز أو كلمة.</p>'; return; }
  box.innerHTML = T.map((t, ti) => {
    const v = SG[t.key];
    let rows = "";
    if (t.raw) rows = '<div class="sg-msg">اكتب الحالة بالإنجليزية أو ابحث بالرمز: لم نجد لها مقابلاً في القاموس العربي.</div>';
    else if (!v || v.st === "run") rows = '<div class="sg-msg">نبحث في NIH…</div>';
    else if (v.st === "err") rows = '<div class="sg-msg">تعذّر الوصول إلى NIH (يحتاج إنترنت).</div>';
    else {
      const strong = v.rows.filter((r) => r.conf >= 50); const show = (strong.length ? strong : v.rows.slice(0, 3)).slice(0, 4);
      rows = show.length ? show.map((r) => { const on = have.has(r.code); return `<div class="sg${r.conf < 50 ? " weak" : ""}"><code>${esc(r.code)}</code><span>${esc(r.name)}</span>${confBar(r.conf)}
        <button class="add${on ? " on" : ""}" data-dxadd="${ti}" data-code="${esc(r.code)}" data-name="${esc(r.name)}" data-conf="${r.conf}" aria-label="${on ? "احذف من القائمة" : "أضف إلى القائمة"}">${on ? "✓" : "+"}</button></div>`; }).join("")
        : '<div class="sg-msg">لا نتائج في NIH. جرّب كلمة أخرى بالإنجليزية.</div>';
    }
    return `<div class="term"><div class="term-h"><b>${esc(t.label)}</b>${t.query && t.query !== t.label ? ` <span class="ltr hx-m">${esc(t.query)}</span>` : ""}<small>${t.q ? "«" + esc(String(t.q).slice(0, 70)) + "» · " : ""}${esc(t.src)}</small>${t.mine ? `<button class="pf-x" data-dxqdel="${esc(t.mine)}" aria-label="احذف البحث">✕</button>` : ""}</div>${rows}</div>`;
  }).join("");
  T.forEach((t) => { if (!t.raw && !SG[t.key]) sgLoad(t).then(() => dxPaint(id)); });
}
// ترتيب القائمة: ذات الرمز أولاً بترتيبها، والأول رئيسي وما بعده ثانوي. الوصف بلا رمز يبقى «حالة» تُقترح لها الرموز.
function dxNorm(c) {
  const coded = c.diagnoses.filter((d) => d.code), rest = c.diagnoses.filter((d) => !d.code);
  coded.forEach((d, i) => (d.type = i === 0 ? "principal" : "secondary")); rest.forEach((d) => (d.type = "term"));
  c.diagnoses = coded.concat(rest);
  if (!c.diagnoses.length) c.diagnoses = [{ code: "", type: "term", desc: "" }];
}
function dxAct(c, t) {
  const b = t.closest("[data-dxadd],[data-dxrm],[data-dxprim],[data-dxqdel]"); if (!b) return false;
  const d = b.dataset;
  if (d.dxadd != null) {
    const code = icdNorm(d.code); const i = c.diagnoses.findIndex((x) => icdNorm(x.code) === code);
    if (i >= 0) { const x = c.diagnoses[i]; c.diagnoses.splice(i, 1); if (x.src) (c.dxOff = c.dxOff || []).push({ ...x, desc0: x.desc0 || x.desc }); }
    else { const term = dxTerms(c)[+d.dxadd] || {}; const from = c.diagnoses.find((x) => !x.code && x.desc && term.label === x.desc);
      const nd = { code, desc: d.name, type: "secondary", conf: +d.conf, src: term.src && term.src !== "بحثك" ? (from && from.src) || term.src : undefined, desc0: term.label, via: term.key || 1 };
      c.dxOff = (c.dxOff || []).filter((x) => icdNorm(x.code) !== code); c.diagnoses.push(nd); }
  } else if (d.dxrm != null) { const x = c.diagnoses.splice(+d.dxrm, 1)[0]; if (x && x.src) (c.dxOff = c.dxOff || []).push({ ...x, desc0: x.desc0 || x.desc }); }
  else if (d.dxprim != null) { const x = c.diagnoses.splice(+d.dxprim, 1)[0]; c.diagnoses.unshift(x); }
  else if (d.dxqdel != null) c.dxq = (c.dxq || []).filter((q) => q !== d.dxqdel);
  dxNorm(c); return true;
}
function dxPrep(c) {
  // مصدر كل تشخيص استخرجه سَنَد من المرفقات يُحفظ معه (لأن الترتيب يتغير)
  if (c.auto && !c.dxSrc) { c.diagnoses.forEach((d, i) => { const a = c.auto["dx." + i]; if (a && !d.src) d.src = { file: a.file, page: a.page, q: a.q }; if (!d.code && !d.src && c.intake) d.src = "من المرفقات"; }); c.dxSrc = 1; }
  const before = JSON.stringify(c.diagnoses); dxNorm(c); return before !== JSON.stringify(c.diagnoses) || c.dxSrc === 1;
}

// ================= المطالبة المرفوضة: التفاصيل أولاً، ثم فحص الرفض، ثم طريقة الرد =================
// ثلاث طرق للرد: اعتراض بخطاب، أو تصحيح وإعادة إرسال، أو قبول الرفض وإغلاق المطالبة.
const RJ_CLOSE = ["الخدمة غير مغطاة فعلاً حسب الوثيقة", "خطأ من المستشفى لا يمكن تصحيحه", "انتهت مهلة الاعتراض", "المبلغ لا يستحق المتابعة", "سبب آخر"];
function rjLines(c) {
  const pre = c.preId && preGet(c.preId);
  if (pre) { const T = PS.totals(pre, contractOf(pre)); return pre.items.map((it, i) => ({ name: PS.svcOf(it).name, code: it.code || it.svc, amt: T.lines[i] ? T.lines[i].net : 0, rej: true })); }
  return (c.lines || []).map((l) => ({ name: String(l.s || l.name || "—").replace(/\s*\(قُ?بلت\)$/, ""), code: l.code || "", amt: Number(l.amt) || 0, rej: !l.ok && l.rej !== false }));
}
function rjTop(c, id) {
  const r = checkCase(c); const pol = policyOf(c); const L = rjLines(c);
  const rec = r.verdict === "S" ? "fix" : "appeal";
  const done = c.sentAt || c.resubmitted || c.escalated || c.paid;
  const reply = c.reply || (c.prep || done ? "appeal" : "");
  const sel = rjSel || reply || rec;
  const code = (c.denial && c.denial.code && c.denial.code !== "—" ? c.denial.code : "") || c.reasonCode || "—";
  const vp = r.verdict === "W" ? spill("ok", "لصالح المستشفى") : r.verdict === "S" ? spill("bad", "لصالح الشركة") : spill("req", esc(CL[r.verdict] || "متباين"));
  const fix = c.fixPre && preGet(c.fixPre);
  const OPTS = [["appeal", "اعتراض بخطاب", "يكتب سَنَد خطاب الاعتراض من المرفقات الطبية بالوقائع وأحكام اللجان المطابقة، فتراجعه وتعتمده."],
    ["fix", "تصحيح وإعادة إرسال", "إن كان الرفض بسبب خطأ في البيانات (رمز، أو حقل ناقص، أو موافقة مسبقة موجودة ولم تُذكر): يفتح نموذج مطالبة مصححة لتُرسل عبر الوسيط."],
    ["accept", "قبول الرفض وإغلاق المطالبة", "يُسجَّل السبب ويُحتسب في تقرير أسباب الرفض. يمكن إعادة فتحها لاحقاً."]];
  let reply_ = "";
  if (c.closedAt) reply_ = `<div class="banner warn" style="margin:0">أُغلقت في ${esc(c.closedAt)}: قُبل الرفض. السبب: ${esc(c.closeReason || "—")}${c.closeNote ? ` · ${esc(c.closeNote)}` : ""}</div><div class="actbar"><button class="btn ghost" id="rjReopen">↺ أعد فتحها</button></div>`;
  else if (done) reply_ = `<p class="hx-m" style="margin:0">اخترت <b>الاعتراض بخطاب</b>. تابعه في قسم «الاعتراض» أدناه: بانتظار رد الشركة ← قبلت: سجّل المصروف · رفضت مجدداً: صعّد إلى لجان الفصل بملف جاهز.</p>`;
  else {
    reply_ = `<div class="rj-opts">${OPTS.map(([k, t, d], i) => `<div class="rj-opt${sel === k ? " on" : ""}" data-rj="${k}" role="button" tabindex="0"><div class="n">${"١٢٣"[i]}</div><div><b>${t}${k === rec ? ' <span class="rec">مقترح</span>' : ""}${k === reply ? ' <span class="rec cur">المختار</span>' : ""}</b><small>${d}</small></div></div>`).join("")}</div>`;
    if (sel === "appeal") reply_ += reply === "appeal" ? '<p class="hx-m">الاعتراض مفتوح أدناه ↓</p>' : '<div class="actbar"><button class="btn lime" id="rjAppeal">ابدأ الاعتراض ←</button></div>';
    else if (sel === "fix") reply_ += fix ? `<div class="actbar"><span class="hx-m">المطالبة المصححة <b class="ltr">${esc(fix.id)}</b> · ${esc(PRE_ST[fix.status][0])}</span><button class="btn lime" id="rjFixOpen">افتح المطالبة المصححة ←</button></div>`
      : '<div class="actbar"><button class="btn lime" id="rjFix">افتح نموذج مطالبة مصححة ←</button></div><p class="hx-m">تُنسخ بيانات المطالبة إلى نموذج جديد بنفس الفحوص الخمسة، ويُذكر فيها رقم المطالبة الأصلية.</p>';
    else reply_ += `<div class="rj-close"><label><small>سبب قبول الرفض</small><select id="rjWhy">${RJ_CLOSE.map((x) => `<option>${x}</option>`).join("")}</select></label><label><small>ملاحظة (اختياري)</small><input id="rjNote"></label></div>
      <div class="actbar"><button class="btn" id="rjClose">أغلق المطالبة</button></div>`;
  }
  return `<div class="rj-grid"><div>
      <div class="card"><h2>تفاصيل الرفض</h2><div class="pt-kv rj3"><div><small>المريض</small><b>${esc(c.patient || "—")}</b></div><div><small>شركة التأمين</small><b>${shortIns(pol.insurer)}</b></div><div><small>تاريخ الرفض</small><b>${dayTxt(c.rejectedAt || c.opened)}</b></div>
        <div><small>المطالب به</small><b>${fmt(c.claimed || c.amount)}</b></div><div><small>المرفوض</small><b class="bad">${fmt(c.amount)}</b></div><div><small>رمز الرفض</small><b class="ltr">${esc(code)}</b></div></div>
        <p style="margin:10px 0 0"><b>نص الشركة:</b> «${esc(String((c.denial && c.denial.text && c.denial.text !== c.reason ? c.denial.text + ". " : "") + (c.reason || "")).trim())}»</p></div>
      <div class="card"><h2>بنود المطالبة <small class="hx-m">المرفوض مظلل</small></h2>${L.length ? `<table class="tbl rj-t"><tr><th>الخدمة</th>${L.some((l) => l.code) ? "<th>الرمز</th>" : ""}<th>المبلغ</th><th>القرار</th></tr>
        ${L.map((l) => `<tr class="${l.rej ? "rej" : ""}"><td>${esc(l.name)}</td>${L.some((x) => x.code) ? `<td><span class="ltr">${esc(l.code || "—")}</span></td>` : ""}<td>${fmt(Math.round(l.amt))}</td><td>${l.rej ? "مرفوض" : "مقبول"}</td></tr>`).join("")}</table>` : '<p class="hx-m">لم تُذكر البنود في إشعار الرفض: الرفض على المطالبة كاملة.</p>'}</div>
    </div><div>
      <details class="card hx-ben"><summary><b>فحص الرفض</b> ${vp} <small class="hx-m">ما حكمت به لجان الفصل في حالات مشابهة، والمستندات التي تطلبها</small></summary>${benBody(r, true)}</details>
      <div class="card"><h2>كيف تريد الرد؟</h2>${reply_}</div>
    </div></div>`;
}
let rjSel = ""; let rjFor = "";
function rjBind(box, c, id) {
  if (rjFor !== id) { rjFor = id; rjSel = ""; }
  const on = (s, f) => { const el = box.querySelector(s); if (el) el.onclick = f; };
  box.querySelectorAll("[data-rj]").forEach((el) => { el.onclick = () => { rjSel = el.dataset.rj; openHosCase(id); }; el.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); el.click(); } }; });
  on("#rjAppeal", () => { caseUpdate(id, { reply: "appeal" }); rjSel = ""; openHosCase(id); const s = box.querySelector(".rj-sec"); if (s) s.scrollIntoView({ block: "start", behavior: "smooth" }); });
  on("#rjFixOpen", () => { go("pre"); openPre(c.fixPre); });
  on("#rjFix", () => {
    const src = c.preId && preGet(c.preId); let n;
    if (src) { n = clone(src); Object.assign(n, { id: "PRE-" + Date.now().toString(36).toUpperCase(), status: "draft", date: src.date || isoDay() }); ["submittedAt", "submittedBy", "rejectedAt", "caseId", "approvedAmt", "paid", "paidAt"].forEach((k) => delete n[k]); }
    else { n = blankPre(); const P = patients().find((p) => p.claims.some((x) => x.kind === "case" && x.id === id)); const pol = policyOf(c);
      n.beneficiary.name = c.patient || ""; n.episodeNo = c.mrn || ""; if (INSURERS.includes(pol.insurer)) n.insurer = pol.insurer; if (pol.no && pol.no !== "—") n.beneficiary.policyNo = pol.no;
      if (P) { n.beneficiary.patientId = P.pid || ""; Object.assign(n.beneficiary, { memberId: P.info.memberId || "", dob: P.info.dob || "", gender: P.info.gender || "" }); }
      n.supporting.justification = (c.recordFacts || []).join(" "); n.supporting.chiefComplaint = ""; }
    n.resubmitOf = c.claimNo; n.fromCase = id;
    prePut(n); caseUpdate(id, { reply: "fix", fixPre: n.id }); rjSel = "";
    go("pre"); openPre(n.id); toast(`نموذج مصحح للمطالبة ${c.claimNo}: صحّح ما سبّب الرفض، ثم أرسلها عبر الوسيط.`);
  });
  on("#rjClose", () => { const why = box.querySelector("#rjWhy").value, note = box.querySelector("#rjNote").value.trim();
    if (!confirm(`إغلاق المطالبة ${c.claimNo} وقبول الرفض؟`)) return;
    caseUpdate(id, { reply: "accept", closedAt: today(), closeReason: why, closeNote: note, status: "أُغلقت: قُبل الرفض" }); rjSel = ""; toast("أُغلقت المطالبة. تُحتسب في تقرير أسباب الرفض."); openHosCase(id); });
  on("#rjReopen", () => { caseUpdate(id, { reply: "", closedAt: "", closeReason: "", closeNote: "", status: "" }); rjSel = ""; openHosCase(id); });
}
