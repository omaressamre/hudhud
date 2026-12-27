# Quick clips (the last / next 15 · 30 · 60 s in one click, into the clips folder) and videos made
# ready to send (WhatsApp: H.264 MP4 in place of the download).
import asyncio, json, os, shutil, glob, subprocess
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
env['HH_FAKE_REAL'] = '1'
P = '/tmp/vs-prof24'; OUT = '/tmp/vs24out'
shutil.rmtree(P, ignore_errors=True); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(P + '/NativeMessagingHosts')
json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio", "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(P + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
async def main():
    fails = 0
    def check(ok, *msg):
        nonlocal fails
        print(' ', 'ok ' if ok else 'FAIL', *msg); fails += not ok
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(P, executable_path=__import__('common').CHROME, headless=True, env=env,
            args=['--headless=new', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP www.youtube.com 127.0.0.1', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(400)
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', subdir:'', quickClipCustom: 45}}}}))")
        pg = await ctx.new_page(); await pg.goto('http://www.youtube.com:8765/watch?v=withvideo1'); await pg.wait_for_timeout(2500)
        await pg.evaluate("document.querySelector('video').currentTime = 40")
        tab = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'*://www.youtube.com/*'}))[0].id)()")
        async def popup():
            pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 900})
            await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(3500)
            return pop
        async def wait_job(n):
            for _ in range(300):
                js = (await o.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
                if len(js) >= n and js[0]['state'] != 'in_progress': return js[0]
                await o.wait_for_timeout(100)
            return js[0] if js else {}
        def args_with(flag):
            out = []
            for f in glob.glob('/tmp/fake-args-*.json'):
                a = json.load(open(f))
                if flag in a: out.append(a)
            return out
        for f in glob.glob('/tmp/fake-args-*.json'): os.remove(f)
        pop = await popup()
        durs = await pop.eval_on_selector_all('.quick .qc-dur', 'e=>e.map(x=>x.getAttribute("aria-label"))')
        check(len(durs) == 4, 'quick clip buttons 15 / 30 / 60 + custom 45:', durs)
        modes = await pop.eval_on_selector_all('.quick .qc-mode', 'e=>e.map(x=>x.getAttribute("aria-pressed"))')
        check(modes == ['true', 'false'], '"Last" picked first:', modes)
        await pop.screenshot(path=f'{SHOTS}/quick-clip.png')
        # the last 30 s before 0:40
        await pop.locator('.quick .qc-dur').nth(1).click()
        j = await wait_job(1)
        check(j.get('state') == 'complete' and j.get('clip') == {'start': 10, 'end': 40}, 'last 30 s:', j.get('state'), j.get('clip'), j.get('error'))
        a = args_with('--download-sections')
        check(a and a[-1][a[-1].index('--download-sections') + 1] == '*10.00-40.00', 'yt-dlp cut 0:10–0:40')
        files = glob.glob(f'{OUT}/Hudhud Clips/*')
        check(any('(0.10 - 0.40)' in f for f in files), 'saved in the clips folder:', [os.path.basename(f) for f in files])
        # the next 15 s
        await pop.locator('.quick .qc-mode').nth(1).click()
        await pop.locator('.quick .qc-dur').first.click()
        j = await wait_job(2)
        check(j.get('clip') == {'start': 40, 'end': 55}, 'next 15 s:', j.get('clip'))
        qc = (await o.evaluate("chrome.storage.local.get('quickClip')")).get('quickClip')
        check(qc == {'mode': 'next', 'secs': 15}, 'remembered for the shortcut:', qc)
        await pop.close()
        # at the very start: nothing to clip
        await pg.evaluate("document.querySelector('video').currentTime = 0.2")
        pop = await popup()
        await pop.locator('.quick .qc-mode').first.click()
        await pop.locator('.quick .qc-dur').first.click(); await pop.wait_for_timeout(600)
        js = (await o.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
        check(len(js) == 2, 'at the start of the video: no clip')
        # ready for WhatsApp, from the quality menu
        await pop.locator('#pageCard .qsel').first.click(); await pop.wait_for_timeout(300)
        items = await pop.eval_on_selector_all('#menu button', 'e=>e.map(x=>x.textContent)')
        wa = next((i for i, x in enumerate(items) if 'واتساب' in x or 'WhatsApp' in x), -1)
        check(wa >= 0 and any('9:16' in x for x in items), 'WhatsApp and Reels in the quality menu')
        await pop.locator('#menu button').nth(wa).click(); await pop.wait_for_timeout(300)
        await pop.locator('#pageCard .btn-primary').click()
        j = await wait_job(3)
        check(j.get('state') == 'complete' and j.get('exportAs') == 'whatsapp' and j.get('quality') == 'WhatsApp', 'WhatsApp job:', j.get('state'), j.get('exportAs'), j.get('warning'), j.get('error'))
        wa_files = [f for f in glob.glob(f'{OUT}/Hudhud Clips/*') if '(WhatsApp)' in f]
        check(len(wa_files) == 1 and wa_files[0].endswith('.mp4'), 'file named "(WhatsApp).mp4":', [os.path.basename(f) for f in glob.glob(f'{OUT}/Hudhud Clips/*')])
        if wa_files:
            info = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', wa_files[0]], capture_output=True, text=True).stdout.split()
            check('h264' in info and 'aac' in info, 'H.264 + AAC:', info)
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
