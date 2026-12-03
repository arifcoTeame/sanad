"""يسجل فيديو العرض الحي لسَنَد من الملف الذي يعمل دون إنترنت (dist/index.html)."""
import asyncio, glob, os, shutil, time, json
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.dirname(os.path.abspath(__file__))
VID = os.path.join(OUT, "raw_demo")
CAP = """(t)=>{let c=document.getElementById('cap');if(!c){c=document.createElement('div');c.id='cap';
c.style.cssText='position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:rgba(21,21,21,.92);color:#fff;font:700 21px Alexandria,Cairo;padding:12px 28px;border-radius:999px;z-index:99;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:80%;text-align:center;transition:opacity .3s';
document.body.appendChild(c);}c.style.opacity=t?1:0;if(t)c.textContent=t;}"""

CUR = """()=>{if(document.getElementById('fakeCur'))return;
const c=document.createElement('div');c.id='fakeCur';
c.innerHTML='<svg width="28" height="32" viewBox="0 0 28 32"><path d="M3 2 L3 25 L9.2 19.2 L13.4 28.6 L17.6 26.8 L13.4 17.6 L21.6 17.6 Z" fill="#111827" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>';
c.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(1200px,700px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));transform-origin:3px 2px';
document.body.appendChild(c);
const r=document.createElement('div');r.id='fakeRip';
r.style.cssText='position:fixed;left:0;top:0;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;background:rgba(228,248,115,.45);border:2px solid rgba(21,21,21,.85);z-index:2147483646;pointer-events:none;opacity:0';
document.body.appendChild(r);}"""
MOVE = """([x,y,ms])=>{const c=document.getElementById('fakeCur');c.style.transition='transform '+ms+'ms cubic-bezier(.25,.75,.3,1)';c.style.transform='translate('+(x-3)+'px,'+(y-2)+'px)';}"""
PRESS = """([x,y])=>{const r=document.getElementById('fakeRip'),c=document.getElementById('fakeCur');r.style.left=x+'px';r.style.top=y+'px';
r.animate([{opacity:.95,transform:'scale(.35)'},{opacity:0,transform:'scale(1.5)'}],{duration:480,easing:'ease-out'});
const t=c.style.transform;c.animate([{transform:t},{transform:t+' scale(.86)'},{transform:t}],{duration:200});}"""
POS = [1200.0, 700.0]

async def point(pg, sel):
    loc = pg.locator(sel).first
    try: await loc.scroll_into_view_if_needed(timeout=2000)
    except Exception: pass
    bb = await loc.bounding_box()
    if not bb: return None
    return (bb["x"] + bb["width"] * 0.5, bb["y"] + bb["height"] * 0.5)

async def move_to(pg, sel, extra=80):
    pt = await point(pg, sel)
    if not pt: return None
    x, y = pt
    d = ((x - POS[0]) ** 2 + (y - POS[1]) ** 2) ** 0.5
    ms = int(min(520, max(200, 160 + d * 0.32)))
    await pg.evaluate(MOVE, [x, y, ms])
    await pg.wait_for_timeout(ms + extra)
    POS[0], POS[1] = x, y
    return pt

async def press(pg, pt):
    if pt: await pg.evaluate(PRESS, [pt[0], pt[1]])

async def cap(pg, t, wait=2600):
    await pg.evaluate(CAP, t)
    await pg.wait_for_timeout(wait)

async def scroll_to(pg, sel, wait=1800):
    await pg.evaluate("(s)=>document.querySelector(s).scrollIntoView({behavior:'smooth',block:'center'})", sel)
    await pg.wait_for_timeout(wait)

async def main():
    shutil.rmtree(VID, ignore_errors=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 1440, "height": 860}, offline=True,
                                  record_video_dir=VID, record_video_size={"width": 1440, "height": 860})
        pg = await ctx.new_page()
        t0 = time.monotonic()
        EV = []
        orig_click = pg.click
        async def click(sel, **kw):
            pt = await move_to(pg, sel); await press(pg, pt)
            await orig_click(sel, **kw); EV.append(["click", time.monotonic() - t0])
        pg.click = click
        async def typ(sel, text, delay=14):
            pt = await move_to(pg, sel); await press(pg, pt)
            await orig_click(sel); EV.append(["click", time.monotonic() - t0])
            for ch in text:
                await pg.keyboard.type(ch)
                if ch != " ": EV.append(["key", time.monotonic() - t0])
                else: EV.append(["space", time.monotonic() - t0])
                await asyncio.sleep(delay / 1000)
        pg.type = typ
        await pg.goto("file://" + os.path.join(ROOT, "dist/index.html"))
        await pg.evaluate(CUR)
        await pg.wait_for_timeout(700)

        # 1) الدخول عبر نفاذ (محاكاة)
        await cap(pg, "سَنَد للعميل: الدخول بالهوية عبر نفاذ (محاكاة في نسخة العرض)", 1400)
        await pg.click("#lgNafath"); await pg.wait_for_timeout(400)
        await pg.fill("#lgId", "")
        await pg.type("#lgId", "1000000002", delay=70)
        await pg.click("#lgNext"); await pg.wait_for_timeout(1100)
        await pg.click("#lgOk"); await pg.wait_for_timeout(500)
        await cap(pg, "حسابان: المريض المؤمَّن له، والمستشفى مقدم الخدمة", 1200)
        await pg.click(".acct[data-role='patient']"); await pg.wait_for_timeout(400)

        # 2) دعاواي
        await cap(pg, "دعاواي: موقفك في كل مطالبة طبية بحسب قضاء اللجان، وصافيك بعد 15%", 2800)

        # 3) مطالبة طبية: سكري وعدم إفصاح
        await cap(pg, "مطالباتك في بطاقات: فرصتك، وأين وصلت، والمطلوب منك الآن", 2600)
        await pg.click("button[data-open='D-2026-0161'][data-tab='file']")
        await cap(pg, "مطالبة طبية رُفضت بحجة: حالة سابقة لم يُفصح عنها", 2200)
        await pg.click("#cTabs button[data-k='analysis']")
        await cap(pg, "من سجلك الطبي: التشخيص بعد بدء الوثيقة، والشركة قبلت مطالبة سابقة للحالة نفسها", 3200)
        await cap(pg, "فرصتك قوية: اللجان لم تقبل هذا السبب في حالات مشابهة", 2200)
        await pg.click("details.more summary"); await pg.wait_for_timeout(400)

        # 4) المرجع يُضغط
        await pg.click("#caseView .prec a.ref[data-ref='179/س.ت']")
        await cap(pg, "اضغط رقم الحكم: تنتقل إلى نصه ووقائعه في المدونة", 3000)
        await pg.click("#retBtn"); await pg.wait_for_timeout(500)

        # 5) المرفقات
        await pg.evaluate("window.scrollTo({top:0})"); await pg.wait_for_timeout(300)
        await pg.click("#cTabs button[data-k='docs']")
        await pg.click("#attRec")
        await cap(pg, "أرفق سجلك الطبي بضغطة، فتُستخرج منه الوقائع التي تقوّي ردك", 2400)
        await pg.evaluate("window.scrollTo({top:0})"); await pg.wait_for_timeout(300)
        pt = await move_to(pg, "label:has(.docIn[data-i='0'])"); await press(pg, pt)
        await pg.set_input_files(".docIn[data-i='0']", files=[{"name": "تقرير-عيادة-الغدد.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 demo"}])
        EV.append(["click", time.monotonic() - t0])
        await cap(pg, "والمستند تحت النقطة التي يثبتها", 2000)

        # 6) خطاب الاعتراض والتحقق
        await pg.click("#cTabs button[data-k='objection']")
        await cap(pg, "الرد جاهز في ثوانٍ بدل نحو 35 دقيقة يدوياً (افتراض)، وبلا رسوم", 3200)
        txt = await pg.input_value("#oDraft")
        await move_to(pg, "#oDraft"); await press(pg, POS); EV.append(["click", time.monotonic() - t0])
        await pg.fill("#oDraft", txt.replace("418/أ/1442", "418/أ/1443"))
        for _ in range(4): EV.append(["key", time.monotonic() - t0]); await pg.wait_for_timeout(90)
        await pg.click("#oVerify")
        await scroll_to(pg, "#oGate .banner", 900)
        await cap(pg, "رقم قرار خاطئ؟ يوقفه فحص المراجع، ولا يُعتمد الرد حتى يُصحَّح", 2600)
        await pg.evaluate("window.scrollTo({top:0})"); await pg.wait_for_timeout(300)
        await pg.fill("#oDraft", txt)
        await pg.click("#oSave")
        await cap(pg, "بعد التصحيح: كل مرجع مطابق للمصدر الرسمي، واعتُمد الرد", 2200)

        # 7) طارئ خارج الشبكة: مكان العلاج
        await pg.click("#cBack"); await pg.wait_for_timeout(400)
        await pg.click("button[data-open='D-2026-0164'][data-tab='file']")
        await scroll_to(pg, ".loc", 1000)
        await cap(pg, "طارئ خارج الشبكة: مكان العلاج يثبت أنه أقرب مستشفى، وصور المستندات تُرفق بالخطاب", 3200)

        # 8) الأتعاب
        await pg.evaluate("window.scrollTo({top:0})"); await pg.wait_for_timeout(300)
        await pg.click("#cBack"); await pg.wait_for_timeout(400)
        await pg.click("button[data-open='D-2026-0098'][data-tab='file']")
        await pg.click("#cTabs button[data-k='fee']")
        await cap(pg, "الرسوم: 15% مما يُصرف لك فقط، ولا شيء مقدّماً", 3200)

        # 9) حساب المستشفى
        await pg.evaluate("window.scrollTo({top:0})")
        await pg.click("#logout"); await pg.wait_for_timeout(300)
        await pg.click("#lgNafath"); await pg.click("#lgNext"); await pg.wait_for_timeout(500); await pg.click("#lgOk"); await pg.wait_for_timeout(300)
        await pg.click(".acct[data-role='hospital']")
        await cap(pg, "وللمستشفى شاشة واحدة: كل مطالبة مرفوضة لها زر واحد هو الخطوة التالية", 2800)
        F = lambda n: {"name": n, "mimeType": "image/jpeg" if n.endswith(".jpg") else "application/pdf", "buffer": b"x"}
        await pg.click("#hxNew"); await pg.wait_for_timeout(400)
        await cap(pg, "مطالبة جديدة: يضع المختص إشعار الرفض والمرفقات معاً", 2200)
        async with pg.expect_file_chooser() as fc: await pg.click("#nDrop")
        await (await fc.value).set_files([F("اشعار_رفض_الشركة.pdf"), F("تقرير_الطوارئ.pdf"), F("نتائج_التحاليل.pdf")])
        await pg.wait_for_selector("#nGo", timeout=20000)
        await cap(pg, "سَنَد يقرأ إشعار الرفض ويعبّي البيانات، والمختص يتأكد فقط", 2800)
        await pg.click("#nGo"); await pg.wait_for_timeout(500)
        await cap(pg, "الرد جاهز: وقائع من المرفقات، وأحكام مطابقة للمدونة حرفاً بحرف", 3200)
        await scroll_to(pg, ".hx-chk", 900)
        await cap(pg, "ما تطلبه اللجان لهذا الرفض: ✓ وُجد في أي ملف وصفحة، و! ما ينقص", 2800)
        await scroll_to(pg, "#cOk", 900); await pg.click("#cOk"); await pg.wait_for_timeout(500)
        await cap(pg, "اعتماد وإرسال بضغطة. وإن رفضت الشركة مجدداً: زر واحد للتصعيد", 2800)
        await pg.click("#cPaid"); await pg.click("#pOk"); await pg.wait_for_timeout(500)
        await cap(pg, "صُرف المبلغ: الرسوم 15% من المصروف فقط", 3000)
        EV.append(["end", time.monotonic() - t0])
        json.dump(EV, open(os.path.join(OUT, "demo_events.json"), "w"))
        await ctx.close()
        await b.close()
    raw = glob.glob(os.path.join(VID, "*.webm"))[0]
    print(raw)

asyncio.run(main())
