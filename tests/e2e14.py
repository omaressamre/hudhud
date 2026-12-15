# Pause/resume for helper downloads (continues from the .part file) and the waiting line's order.
import asyncio, json, os, shutil, glob
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof14'; OUT = '/tmp/vs14out'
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
        # 1) pause and resume one download
        r = await o.evaluate("(it)=>chrome.runtime.sendMessage({type:'downloadPage', tabId: 0, url: it.url, baseName: 'one'})", item(1))
        await o.wait_for_timeout(2500)
        j = (await jobs())[0]; before = j.get('percent', 0)
        await M({'type': 'pauseJob', 'jobId': j['jobId']}); await o.wait_for_timeout(1200)
        j = (await jobs())[0]; parts = glob.glob(f'{OUT}/**/*.part', recursive=True, include_hidden=True)
        print('  paused:', j['state'], round(before), '% · .part kept:', bool(parts)); fails += j['state'] != 'paused' or not parts
        pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 600})
        await pop.goto(f'chrome-extension://{ext}/popup.html'); await pop.wait_for_timeout(1500)
        await pop.screenshot(path=f'{SHOTS}/pause.png')
        await pop.click(f'.job[data-id="{j["jobId"]}"] .act.play'); await pop.wait_for_timeout(1300)
        j = (await jobs())[0]
        print('  resumed at', round(j.get('percent', 0)), '% (was', round(before), ')'); fails += j['state'] != 'in_progress' or j.get('percent', 0) < before - 1
        for _ in range(40):
            j = (await jobs())[0]
            if j['state'] != 'in_progress': break
            await o.wait_for_timeout(500)
        print('  finished:', j['state']); fails += j['state'] != 'complete'
        # 1b) the same video again (another quality): saved as "one (2)", not skipped
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        await o.evaluate("(it)=>chrome.runtime.sendMessage({type:'downloadPage', tabId: 0, url: it.url.replace('slow','fast'), baseName: 'one', height: 1080})", item(1))
        for _ in range(30):
            js = await jobs()
            if js and js[0]['state'] != 'in_progress': break
            await o.wait_for_timeout(400)
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        await o.evaluate("(it)=>chrome.runtime.sendMessage({type:'downloadPage', tabId: 0, url: it.url.replace('slow','fast'), baseName: 'one', height: 360})", item(1))
        for _ in range(30):
            js = await jobs()
            if js and js[0]['state'] != 'in_progress': break
            await o.wait_for_timeout(400)
        names = sorted(os.path.basename(x) for x in glob.glob(f'{OUT}/**/one*.mp4', recursive=True))
        print('  same name twice →', names, js[0].get('file', '').split('/')[-1]); fails += names != ['one (2).mp4', 'one (3).mp4', 'one.mp4'] or not js[0].get('file', '').endswith('one (3).mp4')
        # 2) the waiting line: 3 downloads with one slot; move the last one to the front
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        for n in (2, 3, 4):
            await o.evaluate("(it)=>chrome.runtime.sendMessage({type:'downloadPage', tabId: 0, url: it.url, baseName: 'q'+it.id})", item(n)); await o.wait_for_timeout(300)
        await o.wait_for_timeout(800)
        js = await jobs(); waiting = [x['jobId'] for x in sorted(js, key=lambda x: x['startedAt']) if x.get('queued')]
        await pop.reload(); await pop.wait_for_timeout(1500); await pop.screenshot(path=f'{SHOTS}/queue.png')
        shown = await pop.evaluate("[...document.querySelectorAll('.job')].map(e=>e.dataset.id+(e.classList.contains('waiting')?':w':''))")
        print('  jobs', [(x['jobId'][:4], x['state'], x.get('queued')) for x in js], 'shown', [x[:4]+x[36:] for x in shown]); fails += len(shown) != 3
        # drag the second waiting card above the first
        cards = pop.locator('.job.waiting')
        await cards.nth(1).drag_to(cards.nth(0), target_position={'x': 100, 'y': 5}); await pop.wait_for_timeout(800)
        order = [x['jobId'] for x in sorted([x for x in await jobs() if x.get('queued')], key=lambda x: x.get('queueRank', 99))]
        print('  drag →', [x[:4] for x in order], 'expected first', waiting[-1][:4]); fails += order[0] != waiting[-1]
        first = (await jobs())  # wait for the running one to finish, then see who started
        for _ in range(40):
            js = await jobs()
            running = [x for x in js if x['state'] == 'in_progress' and not x.get('queued')]
            if running and running[0]['jobId'] in waiting: break
            await o.wait_for_timeout(400)
        print('  queue:', len(waiting), 'waiting · next started:', running[0]['jobId'] == waiting[-1] if running else None); fails += not running or running[0]['jobId'] != waiting[-1]
        # 2b) two downloads with the same title at the same time: both kept ("Fake Page Title" and "(2)")
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        await o.evaluate("chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({settings:{...r.settings, maxConcurrent:3}}))"); await o.wait_for_timeout(400)
        for k in (1, 2):
            await o.evaluate(f"chrome.runtime.sendMessage({{type:'downloadPage', tabId: 0, url: 'http://www.youtube.com:8765/watch?v=twin{k}', baseName: ''}})")
        for _ in range(40):
            js = await jobs()
            if len(js) == 2 and all(x['state'] != 'in_progress' for x in js): break
            await o.wait_for_timeout(400)
        twins = sorted(os.path.basename(x) for x in glob.glob(f'{OUT}/**/Fake Page Title*.mp4', recursive=True))
        print('  same title at once →', twins); fails += twins != ['Fake Page Title (2).mp4', 'Fake Page Title.mp4']
        # 3) download all on a page with several videos
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        await o.evaluate("chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({settings:{...r.settings, maxConcurrent:3}}))")
        url = 'http://127.0.0.1:8765/thumbs.html'
        pg = await ctx.new_page(); await pg.goto(url); await pg.wait_for_timeout(3000)
        tab = await sw.evaluate(f"(async()=> (await chrome.tabs.query({{url:'{url}'}}))[0].id)()")
        pop2 = await ctx.new_page(); await pop2.set_viewport_size({'width': 380, 'height': 700})
        await pop2.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop2.wait_for_timeout(2000)
        cards = await pop2.evaluate("document.querySelectorAll('#items .item').length")
        await pop2.screenshot(path=f'{SHOTS}/all.png')
        await pop2.click('.allrow .link-btn:last-child'); await pop2.wait_for_timeout(2500)
        n = len(await jobs()); msg = await pop2.text_content('#toast span')
        print('  download all:', cards, 'cards →', n, 'jobs ·', repr(msg)); fails += n != cards
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
