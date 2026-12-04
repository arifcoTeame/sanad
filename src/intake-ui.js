// ================= أداة واحدة: ارفع المرفقات ← سَنَد يقرأها ويعبّي ← أكمل الناقص يدوياً =================
// تخدم المطالبة الجديدة (نموذج ما قبل الإرسال) والمطالبة المرفوضة (الاعتراض) معاً: إن وُجد إشعار رفض ذهبت للاعتراض.
// القراءة في المتصفح نفسه: PDF (pdf.js مضمّن) وWord ونص. الصور الممسوحة تُقرأ بـ Claude إن كان الخادم متصلاً، وإلا تُعبّأ يدوياً.
// يعمل داخل الواجهة (يستخدم دوال app.html العامة ودوال hospital-pre.js).
const IN = window.SanadIntake;
const SAMPLES = /*__SAMPLES__*/null;
const DEMO_SETS = {
  new: { t: "مطالبة جديدة: تقرير طوارئ + ملخص خروج + صورة ممسوحة", files: ["er_report.pdf", "discharge_codes.pdf", "scan_discharge.png"] },
  ar: { t: "تقرير عربي (Word)", files: ["ar_report.docx"] },
  denial: { t: "مطالبة مرفوضة: إشعار رفض + التقارير", files: ["denial_notice.txt", "er_report.pdf", "discharge_codes.pdf"] },
};
const FIELD_AR = {
  date: "تاريخ الزيارة", type: "نوع المطالبة", subType: "نوع الزيارة", episodeNo: "رقم الملف (MRN)", insurer: "شركة التأمين", eligibilityRef: "رقم الأهلية", preauthRef: "رقم الموافقة المسبقة", preexisting: "حالة مزمنة أو سابقة",
  "beneficiary.name": "اسم المريض", "beneficiary.patientId": "رقم الهوية", "beneficiary.memberId": "رقم العضوية", "beneficiary.policyNo": "رقم الوثيقة", "beneficiary.dob": "تاريخ الميلاد", "beneficiary.gender": "الجنس",
  "careTeam.name": "الطبيب", "careTeam.license": "رقم الترخيص", "careTeam.specialty": "التخصص",
  "supporting.chiefComplaint": "الشكوى الرئيسية", "supporting.onset": "بداية الأعراض", "supporting.justification": "المبرر الطبي",
  "supporting.vitals.sys": "الضغط الانقباضي", "supporting.vitals.dia": "الضغط الانبساطي", "supporting.vitals.pulse": "النبض", "supporting.vitals.spo2": "الأكسجين", "supporting.vitals.temp": "الحرارة", "supporting.vitals.resp": "التنفس",
};
const VAL_AR = { male: "ذكر", female: "أنثى", yes: "نعم", no: "لا", ip: "تنويم", op: "خارجي", emr: "طوارئ", institutional: "Institutional · تنويم", professional: "Professional · عيادات" };

// ---------- قراءة الملفات في المتصفح ----------
let pdfReady = null;
function ensurePdf() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  return pdfReady || (pdfReady = new Promise((res, rej) => {
    try {
      for (const id of ["pdfjsWorkerSrc", "pdfjsLibSrc"]) { const t = document.getElementById(id); if (!t || !t.textContent.trim()) throw new Error("قارئ PDF غير مضمّن في هذه النسخة."); const s = document.createElement("script"); s.textContent = t.textContent; document.head.appendChild(s); }
      if (!window.pdfjsLib) throw new Error("تعذّر تشغيل قارئ PDF."); res(window.pdfjsLib);
    } catch (e) { pdfReady = null; rej(e); }
  }));
}
async function pdfPages(buf) {
  const lib = await ensurePdf();
  const doc = await lib.getDocument({ data: buf, isEvalSupported: false, disableFontFace: true }).promise; const out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const tc = await (await doc.getPage(n)).getTextContent(); let s = "", y = null;
    for (const it of tc.items) {
      const yy = it.transform ? Math.round(it.transform[5]) : y;
      if (y !== null && yy !== null && Math.abs(yy - y) > 2 && !s.endsWith("\n")) s += "\n";
      s += it.str || ""; if (it.hasEOL) s += "\n"; else if (it.str && !/\s$/.test(it.str)) s += " "; y = yy;
    }
    out.push(s);
  }
  return out;
}
async function unzipEntry(buf, name) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), dec = new TextDecoder(); let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("ليس ملف Word صالحاً");
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  for (let i = 0; i < count; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), loff = dv.getUint32(p + 42, true);
    if (dec.decode(buf.subarray(p + 46, p + 46 + nlen)) === name) {
      const start = loff + 30 + dv.getUint16(loff + 26, true) + dv.getUint16(loff + 28, true), data = buf.subarray(start, start + csize);
      if (method === 0) return dec.decode(data);
      return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    }
    p += 46 + nlen + elen + clen;
  }
  return null;
}
const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e.toLowerCase()]));
async function docxText(buf) {
  const xml = await unzipEntry(buf, "word/document.xml"); if (!xml) throw new Error("لا نص في ملف Word");
  const run = (x) => [...x.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g)].map((m) => (m[1] != null ? unxml(m[1]) : " ")).join("").trim();
  const out = [];
  for (const m of xml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>|<w:p\b(?:[^>]*[^/])?>[\s\S]*?<\/w:p>/g)) {
    const b = m[0]; const t = b.startsWith("<w:tr") ? [...b.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)].map((c) => run(c[0])).filter(Boolean).join(" | ") : run(b);
    if (t) out.push(t);
  }
  return out.join("\n");
}
const isDocx = (f) => /\.docx$/i.test(f.name);
const isImg = (f) => /^image\//.test(ftype(f));
// ---------- قراءة الصور والصفحات الممسوحة (OCR) في المتصفح: Tesseract.js، مجاني وبلا خادم ----------
// المكتبة مضمّنة في الملف (63KB). محرك القراءة ونماذج العربية والإنجليزية (نحو 9MB) تُحمَّل من jsdelivr أول مرة فقط،
// ويحفظها المتصفح. الملف نفسه لا يغادر الجهاز.
const TESS = { worker: "https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/worker.min.js", core: "https://cdn.jsdelivr.net/npm/tesseract.js-core@7.0.0" };
let tessReady = null;
function ensureTess() {
  if (tessReady) return tessReady;
  tessReady = (async () => {
    if (!window.Tesseract) { const t = document.getElementById("tessLibSrc"); if (!t || !t.textContent.trim()) throw new Error("قارئ الصور غير مضمّن في هذه النسخة.");
      const s = document.createElement("script"); s.textContent = t.textContent; document.head.appendChild(s); }
    if (!window.Tesseract) throw new Error("تعذّر تشغيل قارئ الصور.");
    await fetch(TESS.worker, { method: "HEAD" }).then((r) => { if (!r.ok) throw new Error("load"); }, () => { throw new Error("network"); }); // بلا إنترنت: نتوقف هنا برسالة واضحة
    return window.Tesseract.createWorker(["ara", "eng"], 1, { workerPath: TESS.worker, corePath: TESS.core, logger: (m) => ocrStatus(null, m), errorHandler: () => {} });
  })();
  tessReady.catch(() => { tessReady = null; });
  return tessReady;
}
let ocrFile = "";
function ocrStatus(file, m) {
  if (file != null) ocrFile = file;
  let el = document.getElementById("ocrBar");
  if (file === "") { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "ocrBar"; el.className = "ocr-bar"; document.body.appendChild(el); }
  const st = m && m.status ? m.status : "";
  const what = /load|init|download/i.test(st) ? "نحمّل نماذج القراءة (أول مرة فقط، نحو 9MB)…" : "نقرأ النص من الصورة…";
  el.innerHTML = `<b>قراءة الصور (OCR)</b> ${esc(ocrFile)}<br><small>${what}${m && m.progress != null && !/load|init|download/i.test(st) ? " " + Math.round(m.progress * 100) + "%" : ""}</small>`;
}
async function ocrPages(f, buf) {
  const W = await ensureTess(); const out = [];
  if (isImg(f)) { const r = await W.recognize(f); out.push(r.data.text || ""); return out; }
  const lib = await ensurePdf(); const doc = await lib.getDocument({ data: buf, isEvalSupported: false, disableFontFace: true }).promise;
  for (let n = 1; n <= Math.min(doc.numPages, 12); n++) {
    const pg = await doc.getPage(n); const vp = pg.getViewport({ scale: 2 }); const cv = document.createElement("canvas"); cv.width = vp.width; cv.height = vp.height;
    await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise; ocrStatus(`${f.name} · ص${n} من ${doc.numPages}`);
    const r = await W.recognize(cv); out.push(r.data.text || "");
  }
  return out;
}
// ملف ← {file, size, pages[], scanned, via}
async function readLocal(f) {
  const base = { file: f.name, size: f.size, pages: [""], scanned: false, via: "local" };
  if (isImg(f)) return { ...base, scanned: true };
  const buf = new Uint8Array(await f.arrayBuffer());
  if (/pdf$/.test(ftype(f))) { const pages = await pdfPages(buf); return { ...base, pages, scanned: pages.every((p) => p.replace(/\s/g, "").length < 25) }; }
  if (isDocx(f)) return { ...base, pages: [await docxText(buf)] };
  return { ...base, pages: new TextDecoder().decode(buf).split("\f") };
}
// الصور والصفحات الممسوحة: Claude ينسخ النص كما هو (على الخادم فقط)
async function transcribe(f) {
  const tok = hset().token;
  const r = await fetch("api/read", { method: "POST", headers: { "Content-Type": "application/json", ...(tok ? { "x-sanad-token": tok } : {}) }, body: JSON.stringify({ file: { name: f.name, type: ftype(f), data: await b64(f) } }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.pages) throw new Error(j.message || "تعذّرت القراءة الآلية");
  return j.pages;
}
async function readAll(files, onEach) {
  await srvCheck(); const docs = [];
  for (const f of files) {
    let d; try { d = await readLocal(f); } catch (e) { d = { file: f.name, size: f.size, pages: [""], scanned: true, err: e.message }; }
    if (d.scanned && SRV.mode === "claude") { try { d = { ...d, pages: await transcribe(f), scanned: false, via: "claude" }; } catch (e) { d.err = e.message; } }
    else if (d.scanned && (isImg(f) || /pdf$/.test(ftype(f)))) { // بلا خادم: نقرأ الصورة في المتصفح
      try { ocrStatus(f.name); const pages = await ocrPages(f, isImg(f) ? null : new Uint8Array(await f.arrayBuffer()));
        const ok = pages.join("").replace(/\s/g, "").length >= 25; d = { ...d, pages: ok ? pages : d.pages, scanned: !ok, via: ok ? "ocr" : d.via, err: ok ? "" : "قرأنا الصورة ولم نجد فيها نصاً واضحاً" };
      } catch (e) { const msg = String((e && e.message) || e || ""); tessReady = null;
        d.err = "تعذّرت قراءة الصورة: " + (/fetch|network|load|import/i.test(msg) ? "تحتاج إنترنت أول مرة لتحميل نماذج القراءة" : msg); }
      finally { ocrStatus(""); } }
    docs.push(d); if (onEach) onEach(d);
  }
  return docs;
}
// للمسار القائم (إضافة مرفقات لمطالبة مرفوضة): قراءة محلية حقيقية بدل البيانات الافتراضية
async function localExtraction(files) {
  const R = IN.extract(await readAll(files), { insurers: INSURERS });
  return PL.normalizeExtraction(IN.toExtraction(R, PL.allRequirements(engine, KB)));
}
function sampleFiles(set) {
  return DEMO_SETS[set].files.filter((n) => SAMPLES && SAMPLES[n]).map((n) => { const s = SAMPLES[n]; const bin = atob(s.data); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new File([u], n, { type: s.type }); });
}

// ---------- الأداة ----------
function intakeModal(prefer) {
  const m = document.createElement("div"); m.className = "hx-modal"; document.body.appendChild(m);
  const reasons = KB.reasons.filter((r) => r.track === "health");
  let files = [], docs = [], R = null, mode = "drop", route = null, err = "";
  const close = () => m.remove();
  const kindName = (d) => (d.kind === "denial" ? "إشعار رفض" : d.kind ? PS.DOCS[d.kind] : "");
  const fileRow = (f) => { const d = docs.find((x) => x.file === f.name); const rd = R && R.docs.find((x) => x.file === f.name);
    const st = !d ? (mode === "reading" ? '<small class="hx-m">نقرأ…</small>' : "")
      : d.scanned ? `<small class="ik-w">⚠ ${d.err ? esc(d.err) : "صورة أو صفحة ممسوحة: لم نقرأ نصها هنا"}. ما فيها يُعبّأ يدوياً.</small>`
      : `<small class="ok">✓ ${d.pages.length} ${d.pages.length === 1 ? "صفحة" : "صفحات"}${d.via === "claude" ? " · نسخها Claude" : d.via === "ocr" ? " · قُرئت من الصورة (OCR): راجع القيم" : ""}${rd && rd.kind ? " · " + esc(kindName(rd)) : ""}</small>`;
    return `<div class="hx-file"><div class="hx-ic">${esc((f.name.split(".").pop() || "").toUpperCase().slice(0, 4))}</div><div style="flex:1"><b>${esc(f.name)}</b> ${st}</div></div>`; };
  const valAr = (p, v) => (p === "type" || p === "subType" || p === "preexisting" || p === "beneficiary.gender" ? VAL_AR[v] || v : v);
  const filled = () => {
    const rows = Object.entries(R.fields).map(([p, f]) => [FIELD_AR[p] || p, valAr(p, f.v), f]);
    R.diagnoses.forEach((d) => rows.push([d.type === "principal" ? "التشخيص الرئيسي" : "تشخيص ثانوي", `${d.code} ${d.desc}`.trim(), d]));
    R.items.forEach((x) => rows.push(["خدمة", `${x.svc === "PROC" ? x.desc || "إجراء" : PS.SERVICES[x.svc].name}${x.code ? " · " + x.code : ""}${x.qty > 1 ? " × " + x.qty : ""}`, x]));
    return rows;
  };
  const draw = () => {
    const rt = route || (R ? R.route : prefer) || "new";
    const den = R && R.denial;
    const pc = R ? IN.toClaim(R, blankForIntake()) : null; const miss = pc ? IN.missing(pc) : [];
    const rows = R ? filled() : [];
    m.innerHTML = `<div class="hx-dlg card ik" role="dialog" aria-label="مطالبة جديدة"><button class="hx-x" aria-label="إغلاق">✕</button>
      <h1>${rt === "denial" && R ? "مطالبة مرفوضة" : "مطالبة جديدة"}</h1><div class="hx-sub">ابدأ بالمرفقات: التقارير والتحاليل وملخص الخروج، وإشعار الرفض إن وُجد. سَنَد يقرأها ويعبّي النموذج، وما لا يجده تعبّئه أنت.</div>
      ${mode !== "review" ? `<div class="hx-drop" id="nDrop" tabindex="0"><b>⇩ اسحب المرفقات هنا</b> أو <u>اختر من جهازك</u><br><small>PDF أو Word أو نص أو صور · يُقرأ داخل المتصفح</small></div>` : ""}
      ${files.map(fileRow).join("")}
      ${mode === "reading" ? '<div class="hx-bar big"><i></i></div><p class="hx-m" style="text-align:center">نقرأ النص ونعبّي الحقول…</p>' : ""}
      ${err ? `<div class="banner bad">${esc(err)}</div>` : ""}
      ${mode === "drop" && SAMPLES ? `<div class="ik-demo"><small class="hx-m">للتجربة بمرفقات مصطنعة:</small> ${Object.entries(DEMO_SETS).map(([k, s]) => `<button class="btn ghost hx-b" data-demo="${k}">${esc(s.t)}</button>`).join("")}</div>` : ""}
      ${mode === "review" ? `
        <div class="ik-route"><button data-rt="new" class="${rt === "new" ? "on" : ""}">مطالبة جديدة <small>قبل الإرسال لنفيس</small></button><button data-rt="denial" class="${rt === "denial" ? "on" : ""}">مطالبة مرفوضة <small>تجهيز الاعتراض</small></button></div>
        <p class="hx-m" style="margin:6px 0 0">${den ? `وجدنا إشعار رفض في <b>${esc(den.file)}</b>${den.codes.length ? ` (رمز <span class="ltr">${esc(den.codes.join("، "))}</span>)` : ""}، فاخترنا الاعتراض.` : files.length ? "لا يوجد إشعار رفض في المرفقات، فاخترنا مطالبة جديدة. غيّرها إن لزم." : "بلا مرفقات: ستعبّئ البيانات يدوياً."}</p>
        ${rt === "denial" ? denialFields(den) : `
        <div class="ik-sum"><div><b>${rows.length}</b><span>حقلاً عبّأها سَنَد من المرفقات</span></div><div class="${miss.length ? "w" : ""}"><b>${miss.length}</b><span>${miss.length ? "تحتاج تعبئتك يدوياً" : "لا نواقص إلزامية"}</span></div></div>
        ${rows.length ? `<details class="ik-got" ${rows.length < 9 ? "open" : ""}><summary>ما عبّأه سَنَد ومصدر كل حقل</summary><div class="ik-grid">${rows.map(([l, v, f]) => `<div><small>${esc(l)}</small><b>${esc(String(v).slice(0, 120))}</b><em title="${esc(f.q || "")}">${esc(f.file)} · ص${f.page}</em></div>`).join("")}</div></details>` : ""}
        ${miss.length ? `<div class="ik-miss"><small>لم نجدها في المرفقات، تعبّئها في النموذج (معلّمة «ناقص»):</small> ${miss.map((x) => `<span>${esc(x.label)}</span>`).join("")}</div>` : ""}`}` : ""}
      <div class="hx-foot">${mode === "drop" ? `<small class="hx-m" style="flex:1">بلا مرفقات؟ <a href="#" data-blank="new">نموذج مطالبة فارغ</a> · <a href="#" data-blank="denial">رفض بلا إشعار</a></small>`
        : mode === "review" ? `<button class="btn ghost hx-b" id="nBack">→ مرفقات أخرى</button><span style="flex:1"></span><button class="btn hx-b lime big" id="nGo">${rt === "denial" ? "ابدأ تجهيز الاعتراض ←" : "افتح النموذج وأكمل الناقص ←"}</button>` : ""}</div>
      <p class="disc">مرحلة تجريبية: استخدم مرفقات تجريبية أو مجهولة الهوية فقط. القراءة تتم في متصفحك، ولا يحتفظ سَنَد بالملفات بل بالبيانات المستخرجة منها.</p></div>`;
    bind(rt, den);
  };
  const denialFields = (den) => {
    const insurers = [...new Set([den && den.insurer, ...INSURERS, ...allCases().filter((c) => c.owner === "hospital").map((c) => policyOf(c).insurer)].filter(Boolean))];
    const auto = den && den.reasonText ? engine.classify(den.reasonText, "health")[0] : null;
    const code = (den && den.reasonCode) || (auto && auto.code) || "";
    const src = (k) => (den && den.src[k] ? `<em class="ik-src">✓ ${esc(den.src[k].file)}</em>` : '<em class="ik-src w">أدخله</em>');
    return `<div class="hx-fields">
      <label><small>رقم المطالبة ${src("claimNo")}</small><input id="nNo" class="ltr" value="${esc(den ? den.claimNo : "")}" placeholder="PR-2026-…"></label>
      <label><small>شركة التأمين ${src("insurer")}</small><select id="nIns">${insurers.map((x) => `<option>${esc(x)}</option>`).join("")}<option value="__o">أخرى…</option></select></label>
      <label><small>المبلغ المرفوض (ريال) ${src("amount")}</small><input id="nAmt" inputmode="numeric" value="${den && den.amount ? den.amount : ""}"></label>
      <label><small>سبب الرفض ${src("reason")}</small><select id="nRsn">${reasons.map((r) => `<option value="${r.code}" ${r.code === code ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>
    </div>${den && den.reasonText ? `<p class="hx-m">نص الرفض كما ورد: «${esc(den.reasonText)}»</p>` : ""}
    ${R && R.docs.some((d) => d.kind !== "denial") ? `<p class="hx-m">سنستخرج الوقائع الطبية من ${R.docs.filter((d) => d.kind !== "denial").length} مرفقات طبية ونربط كل واقعة بملفها وصفحتها.</p>` : '<p class="hx-m">لا مرفقات طبية بعد: أضفها لاحقاً من صفحة المطالبة ليجهّز سَنَد الرد.</p>'}`;
  };
  const take = async (fs) => {
    fs = goodFiles(fs); if (!fs.length || mode === "reading") return;
    fs = fs.filter((f) => !files.some((g) => g.name === f.name)); files = files.concat(fs); mode = "reading"; err = ""; draw();
    try { const got = await readAll(fs, () => draw()); docs = docs.concat(got); R = IN.extract(docs, { insurers: INSURERS }); mode = "review"; route = null; }
    catch (e) { err = e.message; mode = docs.length ? "review" : "drop"; }
    draw();
  };
  const bind = (rt, den) => {
    m.querySelector(".hx-x").onclick = close;
    const drop = m.querySelector("#nDrop");
    if (drop) {
      drop.onclick = () => pickFiles(take); drop.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickFiles(take); } };
      drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("on"); }; drop.ondragleave = () => drop.classList.remove("on");
      drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove("on"); take([...e.dataTransfer.files]); };
    }
    m.querySelectorAll("[data-demo]").forEach((b) => (b.onclick = () => take(sampleFiles(b.dataset.demo))));
    m.querySelectorAll("[data-blank]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); R = IN.extract([], { insurers: INSURERS }); route = a.dataset.blank; mode = "review"; draw(); }));
    m.querySelectorAll("[data-rt]").forEach((b) => (b.onclick = () => { route = b.dataset.rt; draw(); }));
    const back = m.querySelector("#nBack"); if (back) back.onclick = () => { mode = "drop"; draw(); };
    const ins = m.querySelector("#nIns"); if (ins) ins.onchange = () => { if (ins.value === "__o") { const v = prompt("اسم شركة التأمين"); if (v && v.trim()) { const o = document.createElement("option"); o.textContent = v.trim(); ins.insertBefore(o, ins.firstChild); ins.value = v.trim(); } else ins.selectedIndex = 0; } };
    const go_ = m.querySelector("#nGo"); if (go_) go_.onclick = () => (rt === "denial" ? goDenial(den) : goNew());
  };
  const goNew = () => {
    const c = IN.toClaim(R, blankForIntake());
    c.attachments.forEach((at) => { if (at.kind === "other" && (R.scanned || []).includes(at.name)) at.kind = guessKind(at.name); });
    c.docs = docs.map((d) => ({ file: d.file, size: d.size, pages: d.pages, scanned: d.scanned })); // نص المرفقات لإعادة البناء لاحقاً
    if (typeof ptApplyPreset === "function") ptApplyPreset(c); // مطالبة جديدة من صفحة مريض: بياناته جاهزة
    prePut(c); close();
    go("pre"); openPre(c.id); window.scrollTo({ top: 0 });
    toast(c.intake.filled ? `عبّأ سَنَد ${c.intake.filled} حقلاً من المرفقات. أكمل الحقول المعلّمة «ناقص».` : "نموذج فارغ: عبّئ الحقول، والفحص يتحدث مع كل حرف.");
  };
  const goDenial = async (den) => {
    const no = m.querySelector("#nNo").value.trim(), amount = Math.round(Number(String(m.querySelector("#nAmt").value).replace(/[^\d.]/g, ""))) || 0;
    if (!no) return m.querySelector("#nNo").focus(); if (!amount) return m.querySelector("#nAmt").focus();
    if (allCases().some((c) => c.claimNo === no)) { err = "هذه المطالبة موجودة في قائمة المرفوضة."; return draw(); }
    const code = m.querySelector("#nRsn").value; const rr = reasons.find((r) => r.code === code);
    const reason = (den && den.reasonText) || (rr ? rr.insurer_wording || rr.name : "");
    const F = R.fields; const id = "N-" + Date.now().toString(36).toUpperCase();
    const st = stGet(); st.__imp = (st.__imp || []).concat([{ id, owner: "hospital", track: "health", claimNo: no, reason, reasonCode: code || undefined, amount, claimed: amount,
      patient: F["beneficiary.name"] ? F["beneficiary.name"].v : "مريض", mrn: F.episodeNo ? F.episodeNo.v : "", opened: today(), status: "", facts: reason,
      denial: { code: den && den.codes.length ? den.codes.join("، ") : rr ? rr.code : "—", text: den && den.reasonText ? qt(den.reasonText, 12) : rr ? rr.name : "" }, lines: [], recordFacts: [],
      policy: { type: "وثيقة تأمين صحي للمريض", insurer: m.querySelector("#nIns").value, no: F["beneficiary.policyNo"] ? F["beneficiary.policyNo"].v : "—", period: "—", limit: "—", notes: [] } }]);
    stSet(st);
    const medFiles = files.filter((f) => { const d = R.docs.find((x) => x.file === f.name); return d && d.kind !== "denial"; });
    close(); go("cases"); renderCases();
    if (medFiles.length) {
      if (SRV.mode === "claude") { addFiles(id, files); }
      else { savePrep(id, PL.normalizeExtraction(IN.toExtraction(R, PL.allRequirements(engine, KB))), 0); openHosCase(id); toast("الرد جاهز للمراجعة. الوقائع منقولة من المرفقات مع ملفها وصفحتها."); }
    } else toast("أُضيفت المطالبة. أضف المرفقات الطبية ليجهّز سَنَد الرد.");
  };
  m.onclick = (e) => { if (e.target === m) close(); };
  draw();
}
// مطالبة فارغة للأداة: التاريخ وشركة التأمين فارغان حتى يُستخرجا أو يُدخلا (لا نفترضهما)
function blankForIntake() { const c = blankPre(); c.date = ""; c.insurer = ""; return c; }
