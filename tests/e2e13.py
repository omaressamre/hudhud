# Right-click menu in the popup: different options for a download, a video and anywhere else; select mode.
import asyncio, json, os, shutil, glob
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
PROFILE = '/tmp/vs-prof13'
shutil.rmtree(PROFILE, ignore_errors=True); os.makedirs(PROFILE + '/NativeMessagingHosts')
json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio",
           "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(PROFILE + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
async def main():
    fails = 0
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(PROFILE, executable_path=__import__('common').CHROME, headless=True, env=env,
            args=['--headless=new', '--no-proxy-server', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
        url = 'http://127.0.0.1:8765/thumbs.html'
        pg = await ctx.new_page(); await pg.goto(url); await pg.wait_for_timeout(3000)
        tab = await sw.evaluate(f"(async()=> (await chrome.tabs.query({{url:'{url}'}}))[0].id)()")
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(300)
        await o.evaluate("chrome.storage.local.set({ackOutcome:['f0','ok1','f1'], jobs:[" + ",".join([
            "{jobId:'f0',engine:'browser',state:'interrupted',error:'SERVER_FORBIDDEN',path:'a.mp4',url:'http://127.0.0.1:8765/big.mp4',pageUrl:'http://127.0.0.1:8765/thumbs.html',startedAt:Date.now()-1000,endedAt:Date.now()-1000,req:{item:{url:'http://127.0.0.1:8765/big.mp4',kind:'direct'},baseName:'again',engineId:'browser'}}",
            "{jobId:'ok1',engine:'native',state:'complete',path:'done.mp4',file:'/tmp/vsnative/done.mp4',url:'http://127.0.0.1:8765/big.mp4',pageUrl:'http://127.0.0.1:8765/thumbs.html',startedAt:Date.now()-2000,endedAt:Date.now()-2000,req:{item:{url:'http://127.0.0.1:8765/big.mp4',kind:'direct',ext:'mp4'},baseName:'again',engineId:'native'}}",
            "{jobId:'f1',engine:'native',state:'interrupted',error:'boom',path:'b.mp4',startedAt:Date.now()-3000,endedAt:Date.now()-3000}"]) + "]})")
        pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 720})
        await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(2500)
        labels = lambda: pop.evaluate("[...document.querySelectorAll('#ctx button')].map(b=>b.textContent)")
        async def menu_on(sel, shot):
            await pop.locator(sel).first.scroll_into_view_if_needed(); await pop.wait_for_timeout(200)
            box = await pop.locator(sel).first.bounding_box()
            await pop.mouse.click(box['x'] + 40, box['y'] + 15, button='right'); await pop.wait_for_timeout(300)
            await pop.screenshot(path=f'{SHOTS}/{shot}.png'); return await labels()
        failed = await menu_on('.job[data-id="f0"]', 'ctx_failed')
        print('  failed download:', failed); fails += not any('Try again' in x for x in failed) or not any('helper' in x for x in failed)
        await pop.keyboard.press('Escape')
        done = await menu_on('.job[data-id="ok1"]', 'ctx_done')
        print('  finished download:', done); fails += not any('Show in folder' in x for x in done)
        # Download again keeps the old job and adds a new one
        await pop.click('#ctx button:has-text("Download again")'); await pop.wait_for_timeout(1500)
        n = await o.evaluate("chrome.storage.local.get('jobs').then(r=>r.jobs.length)")
        print('  download again → jobs:', n); fails += n != 4
        video = await menu_on('.item', 'ctx_video')
        print('  video:', video); fails += not any('MP3' in x for x in video)
        await pop.keyboard.press('Escape')
        await pop.evaluate("scrollTo(0,0)"); box = await pop.locator('header').first.bounding_box()
        await pop.mouse.click(box['x'] + 150, box['y'] + 20, button='right'); await pop.wait_for_timeout(300)
        await pop.screenshot(path=f'{SHOTS}/ctx_general.png')
        gen = await labels(); print('  anywhere:', gen); fails += not any('Check for updates' in x for x in gen) or not any('Select' in x for x in gen)
        # Check for updates: the answer stays on screen (a toast), not a half-second flash
        await pop.click('#ctx button:has-text("Check for updates")'); await pop.wait_for_timeout(300)
        busy = await pop.text_content('#toast span')
        await pop.wait_for_timeout(3000)
        res = await pop.evaluate("document.querySelector('#toast').hidden ? '(hidden)' : document.querySelector('#toast span').textContent")
        await pop.screenshot(path=f'{SHOTS}/ctx_update.png')
        print('  check for updates:', repr(busy), '→', repr(res)); fails += 'Checking' not in busy or res == '(hidden)' or 'Checking' in res
        await pop.mouse.click(box['x'] + 150, box['y'] + 20, button='right'); await pop.wait_for_timeout(300)
        await pop.click('#ctx button:has-text("Select downloads")'); await pop.wait_for_timeout(500)
        await pop.click('.job[data-id="f1"]'); await pop.click('.job[data-id="f0"]'); await pop.wait_for_timeout(300)
        await pop.screenshot(path=f'{SHOTS}/ctx_select.png')
        bar = await pop.text_content('#selbar span')
        await pop.click('#selRemove'); await pop.wait_for_timeout(1500)
        left = await o.evaluate("chrome.storage.local.get('jobs').then(r=>r.jobs.map(j=>j.jobId))")
        print('  select:', bar, '→ left', left); fails += 'f0' in left or 'f1' in left or 'ok1' not in left
        # Settings → speed limit: wrong values are flagged, sloppy ones are tidied
        await o.reload(); await o.wait_for_timeout(800)
        await o.fill('#rateLimit', '3s'); await o.press('#rateLimit', 'Tab'); await o.wait_for_timeout(400)
        bad = (await o.get_attribute('#rateLimit', 'aria-invalid'), await o.text_content('#rateErr'))
        await o.locator('#rateLimit').scroll_into_view_if_needed(); await o.screenshot(path=f'{SHOTS}/rate_bad.png')
        await o.fill('#rateLimit', '2 mb'); await o.press('#rateLimit', 'Tab'); await o.wait_for_timeout(400)
        good = (await o.input_value('#rateLimit'), await o.evaluate("chrome.storage.local.get('settings').then(r=>r.settings.rateLimit)"))
        print('  speed limit 3s →', bad[0], '·', '2 mb →', good); fails += bad[0] != 'true' or not bad[1] or good != ('2M', '2M')
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
