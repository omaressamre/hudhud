# An older helper (without the "clip" feature): no scissors, and a clip request is refused instead of
# silently saving the whole video as if it were the clip.
import asyncio, json, os, shutil
from playwright.async_api import async_playwright
from common import EXT
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
OLD = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fakebin', 'old-helper')
P = '/tmp/vs-prof19'; OUT = '/tmp/vs19out'
shutil.rmtree(P, ignore_errors=True); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(P + '/NativeMessagingHosts')
json.dump({"name": "com.hudhud.helper", "description": "x", "path": OLD, "type": "stdio", "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(P + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
async def main():
    fails = 0
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(P, executable_path=__import__('common').CHROME, headless=True, env=env,
            args=['--headless=new', '--no-proxy-server', '--host-resolver-rules=MAP www.youtube.com 127.0.0.1', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(400)
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', subdir:''}}}}))")
        pg = await ctx.new_page(); await pg.goto('http://www.youtube.com:8765/watch?v=withvideo1'); await pg.wait_for_timeout(2500)
        tab = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'http://www.youtube.com:8765/*'}))[0].id)()")
        pop = await ctx.new_page(); await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(3500)
        n_dl = await pop.locator('#pageCard .btn-primary').count(); n_sc = await pop.locator('#pageCard .acts .icon-btn[aria-pressed]').count()
        print('  helper works, no scissors:', n_dl, n_sc); fails += n_dl != 1 or n_sc != 0
        r = await o.evaluate("chrome.runtime.sendMessage({type:'downloadPage', tabId: %d, url:'http://www.youtube.com:8765/watch?v=withvideo1', baseName:'', clip:{start:5, end:20}})" % tab)
        js = (await o.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
        print('  clip refused:', r.get('ok'), (r.get('error') or '')[:60], '· jobs:', len(js)); fails += r.get('ok') is not False or not js == []
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
