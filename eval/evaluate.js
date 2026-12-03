// تقييم محرك سَنَد على العيّنة المحجوبة نفسها في تدقيق 4 نوفمبر 2026 (بذرة 11042026)
// التصميم المعلن قبل التشغيل:
//  - المدخل: ملخص القضية حتى أول إشارة لقرار اللجنة (caseText)، دون المنطوق.
//  - قاعدة المعرفة لا تحوي أي حالة محجوبة؛ وفي التطوير تُحجب الحالة نفسها (ترك واحد).
//  - المقياس 1: إصابة سبب الرفض (الأول، وضمن أعلى 3) مقابل التصنيف البشري.
//  - المقياس 2: إصابة الموضوع ضمن أعلى 3 سوابق مسترجعة، مقارنةً بأرقام التدقيق للحالات نفسها.
//  - لا ضبط للأوزان بعد رؤية نتيجة العيّنة المحجوبة.
const fs = require("fs");
const path = require("path");
const { createEngine, caseText } = require("../src/engine.js");
const kb = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/kb.json"), "utf8"));
const audit = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/audit_rows.json"), "utf8"));
const auditBy = new Map(audit.map((r) => [r.code, r]));
const prec = new Map(kb.precedents.map((p) => [p.code, p]));

const labels = new Map(); const trackOf = new Map();
for (const r of kb.reasons) for (const l of r.precedents) { if (!labels.has(l.code)) labels.set(l.code, new Set()); labels.get(l.code).add(r.code); trackOf.set(l.code, r.track || "motor"); }
const cases = [...labels.keys()].map((c) => ({ code: c, split: prec.get(c).split, gold: labels.get(c), track: trackOf.get(c) }));
const holdCodes = cases.filter((c) => c.split === "holdout").map((c) => c.code);

function run(set, mkExclude) {
  let t1 = 0, t3 = 0, topic = 0; const rows = [];
  for (const c of set) {
    const eng = createEngine(kb, { exclude: mkExclude(c) });
    const p = prec.get(c.code);
    const ranked = eng.classify(caseText(p), c.track);
    const h1 = c.gold.has(ranked[0].code), h3 = ranked.slice(0, 3).some((x) => c.gold.has(x.code));
    const res = eng.check({ facts: caseText(p), reason: "", track: c.track });
    const th = res.precedents.some((x) => x.topic === p.topic);
    t1 += h1; t3 += h3; topic += th;
    rows.push({ code: c.code, gold: [...c.gold].join("+"), pred: ranked.slice(0, 3).map((x) => x.code).join(","), top1: h1, top3: h3, topic_hit: th });
  }
  return { n: set.length, top1: t1, top3: t3, topic: topic, rows };
}

function evalTrack(track) {
  const T = cases.filter((c) => c.track === track);
  const dev = T.filter((c) => c.split === "development");
  const hold = T.filter((c) => c.split === "holdout");
  const D = run(dev, (c) => [c.code, ...holdCodes]);
  const H = run(hold, () => holdCodes);
  // خط الأساس: أكثر الأسباب تكراراً في حالات التطوير للمسار نفسه
  const freq = {}; dev.forEach((c) => c.gold.forEach((g) => (freq[g] = (freq[g] || 0) + 1)));
  const prior = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
  const prior1 = hold.filter((c) => c.gold.has(prior[0])).length, prior3 = hold.filter((c) => prior.slice(0, 3).some((g) => c.gold.has(g))).length;
  const aud = (k) => hold.filter((c) => auditBy.get(c.code) && auditBy.get(c.code)[k]).length;
  return {
    development_loo: { n: D.n, reason_top1: D.top1, reason_top3: D.top3, topic_top3: D.topic },
    holdout: { n: H.n, reason_top1: H.top1, reason_top3: H.top3, topic_top3: H.topic,
      baseline_prior_reason_top1: prior1, baseline_prior_reason_top3: prior3, prior_order: prior.slice(0, 3),
      audit_bm25_topic_top3: aud("bm25_topic_hit"), audit_product_prior_topic_top3: aud("product_prior_topic_hit") },
    holdout_rows: H.rows,
  };
}
const motor = evalTrack("motor"), health = evalTrack("health");
const report = {
  date: new Date().toISOString().slice(0, 10),
  design: "audit holdout seed11042026; KB excludes all holdout cases; input = summary before committee decision; weights fixed before holdout run; health labels not yet expert-reviewed",
  development_loo: motor.development_loo, holdout: motor.holdout, holdout_rows: motor.holdout_rows,
  health: { development_loo: health.development_loo, holdout: health.holdout, holdout_rows: health.holdout_rows },
};
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ motor: motor.holdout, health: health.holdout, health_dev: health.development_loo }, null, 1));
