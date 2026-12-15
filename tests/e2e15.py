# Subtitles on the page card: languages from the probe, a file next to the video, or drawn into it.
import asyncio, json, os, shutil, glob, subprocess
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof15'; OUT = '/tmp/vs15out'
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
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', subdir:''}}}}))")
        jobs = lambda: o.evaluate("chrome.storage.local.get('jobs').then(r=>r.jobs||[])")
        url = 'http://www.youtube.com:8765/watch?v=subs1'
        pg = await ctx.new_page(); await pg.goto(url); await pg.wait_for_timeout(3000)
        tab = await sw.evaluate(f"(async()=> (await chrome.tabs.query({{url:'{url}'}}))[0].id)()")
        pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 700})
        await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(3500)
        await pop.click('#pageCard .qsel.cc'); await pop.wait_for_timeout(300)
        langs = await pop.evaluate("[...document.querySelectorAll('#menu button')].map(b=>b.textContent)")
        await pop.screenshot(path=f'{SHOTS}/subs_menu.png')
        print('  languages:', langs); fails += not any('Arabic' in x for x in langs) or any('French' in x for x in langs) or not any('auto' in x for x in langs)
        async def run(mode, name):
            await pop.click('#pageCard .qsel.cc'); await pop.wait_for_timeout(200)
            await pop.click('#menu button:has-text("Arabic")'); await pop.wait_for_timeout(200)
            await pop.click('#pageCard .qsel.cc'); await pop.wait_for_timeout(200)
            await pop.click(f'#menu button:has-text("{mode}")'); await pop.wait_for_timeout(200)
            await o.evaluate("chrome.storage.local.set({jobs:[]})")
            await pop.fill('#pageCard input.name', name) if await pop.locator('#pageCard input.name').is_visible() else None
            await pop.click('#pageCard .btn.big'); 
            for _ in range(60):
                js = await jobs()
                if js and js[0]['state'] != 'in_progress': break
                await pop.wait_for_timeout(500)
            return js[0]
        j = await run('SRT file', 'srt')
        srts = glob.glob(f'{OUT}/**/*.ar.srt', recursive=True)
        print('  srt mode:', j['state'], [os.path.basename(x) for x in srts]); fails += j['state'] != 'complete' or not srts
        for f in srts: os.remove(f)
        j = await run('Burned', 'burn')
        srts = glob.glob(f'{OUT}/**/*.srt', recursive=True)
        ok = j['state'] == 'complete' and not srts and subprocess.run(['ffprobe', '-v', 'error', j.get('file', '')]).returncode == 0
        print('  burn mode:', j['state'], 'srt left:', srts, 'file ok:', ok); fails += not ok
        # Alt+Shift+V: the page's own video (YouTube) and the biggest found video elsewhere
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        await sw.evaluate(f"(async()=>{{const t=(await chrome.tabs.query({{url:'{url}'}}))[0]; await hhShortcut(t)}})()"); await o.wait_for_timeout(800)
        js = await jobs(); print('  shortcut on YouTube:', [(x['engine'], x['req']['item']['kind']) for x in js]); fails += not js or js[0]['req']['item']['kind'] != 'page'
        u2 = 'http://127.0.0.1:8765/thumbs.html'; pg2 = await ctx.new_page(); await pg2.goto(u2); await pg2.wait_for_timeout(3000)
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        await sw.evaluate(f"(async()=>{{const t=(await chrome.tabs.query({{url:'{u2}'}}))[0]; await hhShortcut(t)}})()"); await o.wait_for_timeout(800)
        js = await jobs(); print('  shortcut on a page with videos:', [(x['engine'], x['req']['item']['kind'], x['req']['item'].get('height')) for x in js]); fails += len(js) != 1 or js[0]['req']['item']['kind'] == 'page'
        # YouTube: qualities are fetched as soon as the page opens; until then the card says so and Download waits
        u4 = 'http://www.youtube.com:8765/watch?v=slowprobe1'; pg4 = await ctx.new_page(); await pg4.goto(u4); await pg4.bring_to_front(); await pg4.wait_for_timeout(800)
        tab4 = await sw.evaluate(f"(async()=> (await chrome.tabs.query({{url:'{u4}'}}))[0].id)()")
        pop4 = await ctx.new_page(); await pop4.set_viewport_size({'width': 380, 'height': 600})
        await pop4.goto(f'chrome-extension://{ext}/popup.html?tabId={tab4}'); await pop4.wait_for_timeout(700)
        early = await pop4.evaluate("[!!document.querySelector('#pageCard .qsel.loading'), document.querySelector('#pageCard .btn.big').disabled]")
        await pop4.screenshot(path=f'{SHOTS}/probing.png')
        await pop4.wait_for_timeout(4000)
        late = await pop4.evaluate("[!!document.querySelector('#pageCard .qsel.loading'), document.querySelector('#pageCard .btn.big').disabled, document.querySelector('#pageCard .qsel').textContent, !!document.querySelector('#pageCard .qsel.cc')]")
        print('  while probing (loading, download off):', early, '· after:', late); fails += early != [True, True] or late[0] or late[1] or '1080' not in late[2] or not late[3]
        # the quality list closes when the popup scrolls (it doesn't float over the wrong card)
        await pop4.set_viewport_size({'width': 380, 'height': 420}); await pop4.wait_for_timeout(300)
        await pop4.evaluate("document.querySelector('#pageCard').scrollIntoView({block:'center'})")
        await pop4.click('#pageCard .qsel:not(.mp3):not(.cc)'); await pop4.wait_for_timeout(250)
        opened = await pop4.evaluate("!document.querySelector('#menu').hidden")
        await pop4.mouse.move(190, 100); await pop4.mouse.wheel(0, 150); await pop4.wait_for_timeout(300)
        closed = await pop4.evaluate("document.querySelector('#menu').hidden")
        print('  quality list on scroll: open', opened, '→ closed', closed); fails += not (opened and closed)
        # a page with no video at all: nothing starts, just "no video"
        open(os.path.join(os.environ.get('HH_SITE') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '.fixtures', 'site'), 'novideo.html'), 'w').write('<!doctype html><title>Just text</title><p>No video here.</p>')
        u3 = 'http://127.0.0.1:8765/novideo.html?fail=1'; pg3 = await ctx.new_page(); await pg3.goto(u3); await pg3.wait_for_timeout(1500)
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        await sw.evaluate(f"(async()=>{{const t=(await chrome.tabs.query({{url:'{u3}'}}))[0]; await hhShortcut(t)}})()"); await o.wait_for_timeout(800)
        js = await jobs(); print('  shortcut on a page without video:', len(js), 'jobs'); fails += len(js) != 0
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
