# Hard cases: cancel after pause cleans the half files; odd titles still save.
import asyncio, json, os, shutil, glob
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof16'; OUT = '/tmp/vs16out'
shutil.rmtree(P, ignore_errors=True); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(P + '/NativeMessagingHosts')
json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio", "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(P + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
async def main():
    fails = 0
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(P, executable_path=__import__('common').CHROME, headless=True, env=env,
            args=['--headless=new', '--no-proxy-server', '--host-resolver-rules=MAP www.youtube.com 127.0.0.1', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(400)
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', maxConcurrent:1, subdir:''}}}}))")
        await o.wait_for_timeout(500)
        M = lambda m: o.evaluate(f"chrome.runtime.sendMessage({json.dumps(m)})")
        jobs = lambda: o.evaluate("chrome.storage.local.get('jobs').then(r=>r.jobs||[])")
        def item(n): return {'id': f'x{n}', 'kind': 'page', 'url': f'http://www.youtube.com:8765/watch?v=slow{n}', 'title': f'slow {n}', 'engines': ['native']}
        # pause, then cancel: the entry stops and its half files go
        await o.evaluate("(it)=>chrome.runtime.sendMessage({type:'downloadPage', tabId: 0, url: it.url, baseName: 'gone'})", item(7))
        await o.wait_for_timeout(2500)
        j = (await jobs())[0]
        await M({'type': 'pauseJob', 'jobId': j['jobId']}); await o.wait_for_timeout(1200)
        had = glob.glob(f'{OUT}/**/*.part', recursive=True, include_hidden=True)
        await M({'type': 'cancelJob', 'jobId': j['jobId']}); await o.wait_for_timeout(1200)
        j = (await jobs())[0]; left = glob.glob(f'{OUT}/**/*.part', recursive=True, include_hidden=True)
        work = glob.glob(f'{OUT}/**/.hudhud-*', recursive=True, include_hidden=True)
        print('  pause → cancel:', j['state'], '· parts before', len(had), 'after', len(left), '· work folders left', len(work)); fails += j['state'] != 'interrupted' or not had or bool(left) or bool(work)
        # a weird title: emoji, RTL, %, brackets, leading dot
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        await o.evaluate("(it)=>chrome.runtime.sendMessage({type:'downloadPage', tabId: 0, url: it.url.replace('slow','fast'), baseName: '.فيديو 🎬 100% [4K]'})", item(8))
        for _ in range(30):
            js = await jobs()
            if js and js[0]['state'] != 'in_progress': break
            await o.wait_for_timeout(400)
        f = os.path.basename(js[0].get('file', ''))
        print('  odd name →', js[0]['state'], repr(f)); fails += js[0]['state'] != 'complete' or f.startswith('.') or '🎬' not in f or not os.path.exists(js[0].get('file', ''))
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
