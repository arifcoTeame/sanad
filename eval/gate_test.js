// اختبار بوابة التحقق على قاعدة المعرفة كاملة (قابل للإعادة، بلا عشوائية)
//  1) كل رقم قرار حقيقي يُقبل، وكل رقم محرّف (±1، +7، +113، سنة سابقة) غير موجود في المدونة يُحجب.
//  2) كل رمز سابقة حقيقي يُقبل، وكل رمز مختلق يُحجب.
//  3) كل اقتباس حرفي من نص السابقة يُقبل، وتغيير كلمة واحدة فيه يُحجب.
// النتيجة تُكتب في eval/gate_results.json
const fs = require("fs");
const path = require("path");
const { createEngine } = require("../src/engine.js");
const kb = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/kb.json"), "utf8"));
const e = createEngine(kb);
const RE = /(\d{1,5})\s*\/\s*(أع|أ|ر)\s*\/?\s*(\d{4})/;
const norm = (s) => String(s).replace(/\s/g, "");

const real = new Set();
for (const p of kb.precedents) for (const k of ["primary_no", "appeal_no"]) if (p[k]) real.add(norm(p[k]));
for (const p of kb.principles) for (const d of p.decisions || []) real.add(norm(d));

const out = { decisions_real_accepted: [0, 0], decisions_fake_blocked: [0, 0], codes_real_accepted: [0, 0], codes_fake_blocked: [0, 0], quotes_exact_accepted: [0, 0], quotes_altered_blocked: [0, 0] };
const tally = (k, ok) => { out[k][1]++; if (ok) out[k][0]++; };

for (const p of kb.precedents) for (const k of ["primary_no", "appeal_no"]) {
  const m = String(p[k] || "").match(RE); if (!m) continue;
  tally("decisions_real_accepted", e.verify(`القرار ${m[1]}/${m[2]}/${m[3]}`).ok);
  const fakes = [1, 7, 113].map((d) => `${+m[1] + d}/${m[2]}/${m[3]}`).concat([`${m[1]}/${m[2]}/${+m[3] - 1}`]);
  for (const f of fakes) { if (real.has(norm(f))) continue; tally("decisions_fake_blocked", !e.verify(`القرار ${f}`).ok); }
}
for (const p of kb.precedents) {
  tally("codes_real_accepted", e.verify(`(${p.code})`).ok);
  const [a, b] = p.code.split("/");
  tally("codes_fake_blocked", !e.verify(`(${+a + 500}/${b})`).ok);
  const sents = (p.statement || "").split(/[.،]/).map((x) => x.trim()).filter((x) => x.split(" ").length >= 6).slice(0, 2);
  for (const s of sents) {
    tally("quotes_exact_accepted", e.verify(`«${s}»`).ok);
    const w = s.split(" "); const i = Math.floor(w.length / 2); w[i] = w[i] === "لا" ? "نعم" : "لا";
    tally("quotes_altered_blocked", !e.verify(`«${w.join(" ")}»`).ok);
  }
}
// السرعة: متوسط زمن فحص المطالبة على أمثلة العرض
const demo = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/demo.json"), "utf8"));
const t0 = process.hrtime.bigint(); let n = 0;
for (let i = 0; i < 200; i++) for (const c of demo.cases) { e.check({ facts: c.facts, reason: c.reason, track: c.track }); n++; }
out.avg_check_ms = +(Number(process.hrtime.bigint() - t0) / 1e6 / n).toFixed(2);
// الإنتاجية: فحص 10,000 مطالبة بالدفعة
const rows = []; for (let i = 0; i < 2500; i++) for (const c of demo.cases) rows.push({ claimNo: "C" + i, facts: c.facts, reason: c.reason, track: c.track });
const t1 = Date.now(); e.batch(rows); out.batch_10000_seconds = +((Date.now() - t1) / 1000).toFixed(1);
// أثر السوابق المربوطة بأسباب الرفض (ربط بشري)
const eff = { S: 0, W: 0, C: 0 }; for (const r of kb.reasons) for (const l of r.precedents) eff[l.effect]++;
out.linked_precedents_effect = { weakens_rejection: eff.W, supports_rejection: eff.S, conditional: eff.C, total: eff.S + eff.W + eff.C };
out.date = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(__dirname, "gate_results.json"), JSON.stringify(out, null, 2) + "\n");
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(26), Array.isArray(v) ? `${v[0]}/${v[1]}` : v);
const bad = ["decisions_real_accepted", "decisions_fake_blocked", "codes_real_accepted", "codes_fake_blocked", "quotes_exact_accepted", "quotes_altered_blocked"].filter((k) => out[k][0] !== out[k][1]);
if (bad.length) { console.error("فشل:", bad.join(", ")); process.exit(1); }
