"""يسجل المقدمة والخاتمة المتحركتين من video/card.html."""
import asyncio, glob, os, shutil
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
async def rec(name, secs):
    d = os.path.join(HERE, f"raw_{name}"); shutil.rmtree(d, ignore_errors=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox", "--allow-file-access-from-files"])
        ctx = await b.new_context(viewport={"width": 1440, "height": 860}, record_video_dir=d, record_video_size={"width": 1440, "height": 860})
        pg = await ctx.new_page(); await pg.goto("file://" + os.path.join(HERE, "card.html") + "#" + name); await pg.wait_for_timeout(int(secs * 1000))
        await ctx.close(); await b.close()
asyncio.run(rec("intro", 6)); asyncio.run(rec("outro", 6.5))
