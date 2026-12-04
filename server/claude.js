// قراءة المرفقات بـ Claude: PDF وصور ونصوص ← بيانات طبية منظمة (structured outputs).
// المفتاح على الخادم فقط (ANTHROPIC_API_KEY). لا يُحفظ أي ملف أو نتيجة على الخادم.
const P = require("../src/pipeline");

const MODEL = process.env.SANAD_MODEL || "claude-opus-5-5";
const MEDIA = { "application/pdf": "document", "image/png": "image", "image/jpeg": "image", "image/webp": "image", "image/gif": "image", "text/plain": "text" };

let client = null;
function getClient() {
  if (client) return client;
  const mod = require("@anthropic-ai/sdk");
  const Anthropic = mod.Anthropic || mod.default || mod;
  client = new Anthropic(); // يقرأ ANTHROPIC_API_KEY من البيئة
  return client;
}
const enabled = () => !!process.env.ANTHROPIC_API_KEY && process.env.SANAD_MODE !== "demo";

function fileBlocks(files) {
  const out = [];
  for (const f of files) {
    const kind = MEDIA[f.type];
    out.push({ type: "text", text: `الملف: ${f.name}` });
    if (kind === "document") out.push({ type: "document", title: f.name, source: { type: "base64", media_type: "application/pdf", data: f.data } });
    else if (kind === "image") out.push({ type: "image", source: { type: "base64", media_type: f.type, data: f.data } });
    else if (kind === "text") out.push({ type: "document", title: f.name, source: { type: "text", media_type: "text/plain", data: Buffer.from(f.data, "base64").toString("utf8") } });
  }
  return out;
}

class ExtractError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

async function extract({ files, claim, engine, kb }) {
  const reqs = P.allRequirements(engine, kb);
  const stream = getClient().messages.stream({
    model: MODEL,
    max_tokens: 16000,
    system: P.EXTRACTION_SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: P.EXTRACTION_SCHEMA } },
    messages: [{ role: "user", content: [...fileBlocks(files), { type: "text", text: P.extractionPrompt(reqs, claim) }] }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new ExtractError("refusal", "تعذّرت القراءة الآلية لهذه المرفقات. أدخل البيانات يدوياً.");
  if (msg.stop_reason === "max_tokens") throw new ExtractError("too_long", "المرفقات أطول من أن تُقرأ دفعة واحدة. قسّمها وأعد المحاولة.");
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new ExtractError("bad_output", "تعذّر فهم نتيجة القراءة الآلية. أعد المحاولة."); }
  return { ...data, source: "claude", model: msg.model, usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens } };
}

// نسخ نص صورة أو PDF ممسوح كما هو، صفحةً صفحة، لتعبّئ قواعد سَنَد الحقول منه (لا تفسير ولا استنتاج)
const TRANSCRIBE_SCHEMA = { type: "object", additionalProperties: false, required: ["pages"], properties: { pages: { type: "array", items: { type: "string" } } } };
const TRANSCRIBE_SYSTEM = `انسخ النص الظاهر في المستند الطبي المرفق حرفياً، بلغته كما هو (عربي أو إنجليزي)، سطراً بسطر، وكل صفحة عنصر مستقل في pages.
احفظ العناوين ونقطتيها كما هي (مثل Patient Name: أو التشخيص:) والأرقام والرموز والتواريخ بلا تعديل. لا تلخص ولا تترجم ولا تضف شيئاً غير مكتوب. ما لا يُقرأ اكتب مكانه [غير واضح].`;
async function transcribe(file) {
  const msg = await getClient().messages.create({
    model: MODEL, max_tokens: 8000, system: TRANSCRIBE_SYSTEM,
    output_config: { effort: "low", format: { type: "json_schema", schema: TRANSCRIBE_SCHEMA } },
    messages: [{ role: "user", content: [...fileBlocks([file]), { type: "text", text: "انسخ النص." }] }],
  });
  if (msg.stop_reason === "refusal") throw new ExtractError("refusal", "تعذّرت قراءة هذا المرفق آلياً. عبّئ ما فيه يدوياً.");
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  try { const j = JSON.parse(text); return (j.pages || []).map(String); } catch (e) { throw new ExtractError("bad_output", "تعذّر فهم نتيجة القراءة الآلية."); }
}

// للاختبارات: حقن عميل بديل دون اتصال
function _setClient(c) { client = c; }
module.exports = { extract, transcribe, enabled, MODEL, MEDIA, ExtractError, fileBlocks, _setClient };
