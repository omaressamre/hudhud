# Clips on Facebook / Instagram: a single video's page (reel, post, watch link) gets a page card with the
# scissors, a plain time strip (these sites have no storyboards), and a clip download of that page.
import asyncio, json, os, shutil, glob
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof22'; OUT = '/tmp/vs22out'
shutil.rmtree(P, ignore_errors=True); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(P + '/NativeMessagingHosts')
json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio", "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(P + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
async def main():
    fails = 0
    def check(ok, *msg):
        nonlocal fails
        print(' ', 'ok ' if ok else 'FAIL', *msg); fails += not ok
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(P, executable_path=__import__('common').CHROME, headless=True, env=env,
            args=['--headless=new', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required',
                  '--host-resolver-rules=MAP www.instagram.com 127.0.0.1, MAP www.facebook.com 127.0.0.1', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(400)
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', subdir:''}}}}))")
        async def popup_for(url):
            pg = await ctx.new_page(); await pg.goto(url); await pg.wait_for_timeout(3500)  # the helper is asked after 2 s on the page
            tab = await sw.evaluate(f"(async()=> (await chrome.tabs.query({{url:{json.dumps(url.split('?')[0].replace('http://', '*://').replace(':8765', '') + '*')}}}))[0].id)()")
            pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 900})
            await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(3000)
            return pg, tab, pop
        # an Instagram reel
        pg, tab, pop = await popup_for('http://www.instagram.com:8765/reel/C9abcDEF12/')
        it = await sw.evaluate(f"(async()=> Object.values((await chrome.storage.session.get('tab:{tab}'))['tab:{tab}'].items).find(i=>i.kind==='page'))()")
        check(it and it.get('site') == 'Instagram' and it.get('probed') and it.get('duration') == 125 and it.get('title') == 'ريل تجريبي', 'reel page card, asked ahead:', it and {k: it.get(k) for k in ('site', 'probed', 'duration', 'title')})
        sc = pop.locator('#pageCard .acts .icon-btn[aria-pressed]')
        check(await sc.count() == 1, 'scissors on the reel card')
        await sc.click(); await pop.wait_for_timeout(1200)
        check(await pop.locator('.trimp').count() == 1 and await pop.locator('.trimp .tile').count() == 0, 'trim panel, with a plain strip (no storyboard)')
        prev = await pop.locator('.trimp .prev:not([hidden])').count()
        check(prev == 1, 'preview on the page’s own video')
        await pop.locator('.trimp .tval').first.fill('0:10'); await pop.locator('.trimp .tval').first.press('Enter')
        await pop.locator('.trimp .tval').nth(1).fill('0:25'); await pop.locator('.trimp .tval').nth(1).press('Enter'); await pop.wait_for_timeout(300)
        await pop.screenshot(path=f'{SHOTS}/trim-instagram.png')
        before = set(glob.glob('/tmp/fake-args-*.json'))
        await pop.locator('#pageCard .btn-primary').click()
        for _ in range(120):
            js = (await o.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
            if js and js[0]['state'] != 'in_progress': break
            await o.wait_for_timeout(100)
        j = js[0]
        check(j['state'] == 'complete' and j.get('clip') == {'start': 10, 'end': 25}, 'clip job:', j['state'], j.get('clip'), j.get('error'))
        args = [json.load(open(f)) for f in set(glob.glob('/tmp/fake-args-*.json')) - before]
        dl = next((a for a in args if '--download-sections' in a), None)
        check(dl and dl[dl.index('--download-sections') + 1] == '*10.00-25.00' and any('instagram.com' in x and '/reel/' in x for x in dl), 'yt-dlp cut that part of the reel')
        await pop.close(); await pg.close()
        # a Facebook reel
        pg, tab, pop = await popup_for('http://www.facebook.com:8765/reel/1234567890')
        check(await pop.locator('#pageCard .acts .icon-btn[aria-pressed]').count() == 1, 'Facebook reel: scissors')
        await pop.close(); await pg.close()
        # a photo post: no video, so no card
        pg, tab, pop = await popup_for('http://www.instagram.com:8765/p/photo1/')
        it = await sw.evaluate(f"(async()=> Object.values(((await chrome.storage.session.get('tab:{tab}'))['tab:{tab}']||{{items:{{}}}}).items).find(i=>i.kind==='page')||null)()")
        check(it is None and await pop.locator('#pageCard .page').count() == 0, 'photo post: no page card')
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
