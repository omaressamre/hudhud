# X-style HLS (separate .aac audio the browser can't join): the browser engine hands it to the helper by itself.
import asyncio, json, os, shutil
from playwright.async_api import async_playwright
from common import EXT, HOST
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof17'; OUT = '/tmp/vs17out'
shutil.rmtree(P, ignore_errors=True); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(P + '/NativeMessagingHosts')
json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio", "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(P + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
async def main():
    fails = 0
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(P, executable_path=__import__('common').CHROME, headless=True, env=env,
            args=['--headless=new', '--no-proxy-server', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(400)
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', subdir:''}}}}))")
        page = await ctx.new_page(); await page.goto('http://127.0.0.1:8765/xaudio.html'); await page.wait_for_timeout(2500)
        tab = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'http://127.0.0.1:8765/*'}))[0].id)()")
        M = lambda m: o.evaluate(f"chrome.runtime.sendMessage({json.dumps(m)})")
        st = (await M({'type': 'getState', 'tabId': tab}))['data']
        it = next((i for i in st['items'] if 'hls3' in i['url']), None)
        print('  found:', bool(it)); fails += not it
        if it:
            r = await M({'type': 'download', 'tabId': tab, 'itemId': it['id'], 'baseName': 'xvid', 'engine': 'browser'})
            for _ in range(40):
                js = (await o.evaluate("chrome.storage.local.get('jobs')"))['jobs']
                if any(j['engine'] == 'native' and j['state'] == 'complete' for j in js): break
                await o.wait_for_timeout(500)
            print('  jobs:', [(j['engine'], j['state'], (j.get('error') or '')[:40]) for j in js])
            fails += not any(j['engine'] == 'native' and j['state'] == 'complete' for j in js) or any(j['engine'] == 'browser' for j in js)
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
