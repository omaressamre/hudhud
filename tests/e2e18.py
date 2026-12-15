# Clips: the scissors panel on the page card, its preview on the page's own video, and a clip download.
import asyncio, json, os, shutil, glob
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof18'; OUT = '/tmp/vs18out'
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
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', subdir:''}}}}))")
        pg = await ctx.new_page(); await pg.goto('http://www.youtube.com:8765/watch?v=withvideo1'); await pg.wait_for_timeout(2500)
        await pg.evaluate("document.querySelector('video').currentTime = 40")
        tab = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'http://www.youtube.com:8765/*'}))[0].id)()")
        pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 900})
        await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(3500)
        sc = pop.locator('#pageCard .acts .icon-btn[aria-pressed]')
        check(await sc.count() == 1, 'scissors button on the page card')
        await sc.click(); await pop.wait_for_timeout(900)
        vals = await pop.eval_on_selector_all('.trimp .tval', 'e=>e.map(x=>x.value)')
        check(vals == ['0:40', '1:10'], 'opens at the video’s place, 30 s:', vals)
        check(await pop.locator('.trimp .tile').count() == 10, 'filmstrip from the storyboard')
        check(await pop.locator('.trimp .head:not([hidden])').count() == 1, 'playhead shows where the page’s video is')
        await pg.evaluate("document.querySelector('video').currentTime = 60"); await pop.wait_for_timeout(700)
        await pop.locator('.trimp .mark').first.click(); await pop.wait_for_timeout(500)
        vals = await pop.eval_on_selector_all('.trimp .tval', 'e=>e.map(x=>x.value)')
        check(vals == ['1:00', '1:10'], '“Start here” takes the page’s time:', vals)
        await pop.locator('.trimp .chip').first.click(); await pop.wait_for_timeout(500)
        vals = await pop.eval_on_selector_all('.trimp .tval', 'e=>e.map(x=>x.value)')
        check(vals == ['1:00', '1:15'], '15 s from the video’s place:', vals)
        # preview the clip's first 2 seconds on the page's own video
        await pop.locator('.trimp .pbtn').nth(1).click(); await pop.wait_for_timeout(3200)
        st = await pg.evaluate("(()=>{const v=document.querySelector('video'); return [v.currentTime, v.paused]})()")
        check(st[1] and 61.4 <= st[0] <= 63.5, 'preview played 1:00–1:02 and stopped:', st)
        # the person takes over during a preview: their seek isn't paused by the preview's stop point
        await pop.locator('.trimp .pbtn').first.click(); await pop.wait_for_timeout(600)
        await pg.evaluate("document.querySelector('video').currentTime = 100"); await pop.wait_for_timeout(1200)
        st = await pg.evaluate("(()=>{const v=document.querySelector('video'); return [v.currentTime, v.paused]})()")
        check(not st[1] and st[0] > 100, 'a seek by the person during the preview keeps playing:', st)
        await pg.evaluate("document.querySelector('video').pause(); document.querySelector('video').currentTime = 62")
        # typing a time; dragging the end handle with the keyboard
        await pop.locator('.trimp .tval').first.fill('0:05'); await pop.locator('.trimp .tval').first.press('Enter'); await pop.wait_for_timeout(300)
        await pop.locator('.trimp .h').nth(1).focus(); await pop.keyboard.press('ArrowRight'); await pop.wait_for_timeout(300)
        vals = await pop.eval_on_selector_all('.trimp .tval', 'e=>e.map(x=>x.value)')
        check(vals == ['0:05', '1:16'], 'typed start, arrow on the end handle:', vals)
        st = await pg.evaluate("document.querySelector('video').currentTime")
        check(abs(st - 62) < 0.2, 'fields and keys don’t move the page’s video:', st)
        await pop.locator('.trimp .tval').nth(1).fill('1:16.5'); await pop.locator('.trimp .tval').nth(1).press('Enter'); await pop.wait_for_timeout(200)
        await pop.locator('.trimp .tval').nth(1).fill('nonsense'); await pop.locator('.trimp .tval').nth(1).press('Enter'); await pop.wait_for_timeout(200)
        vals = await pop.eval_on_selector_all('.trimp .tval', 'e=>e.map(x=>x.value)')
        check(vals == ['0:05', '1:16.5'], 'tenths accepted, nonsense ignored:', vals)
        sumtxt = await pop.inner_text('.trimp .sum')
        check('1:11.5' in sumtxt and 'MB' in sumtxt, 'summary shows the length and size:', sumtxt.replace('\n', ' '))
        await pop.screenshot(path=f'{SHOTS}/trim.png')
        before = set(glob.glob('/tmp/fake-args-*.json'))
        await pop.locator('#pageCard .btn-primary').click()
        saw_cut = False
        for _ in range(120):
            js = (await o.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
            saw_cut = saw_cut or bool(js and js[0].get('clipping') and 0 < js[0].get('percent', 0) < 100)
            if js and js[0]['state'] != 'in_progress': break
            await o.wait_for_timeout(100)
        j = js[0]
        check(saw_cut, 'progress while cutting (“Cutting x%”)')
        check(j['state'] == 'complete' and j.get('clip') == {'start': 5, 'end': 76.5}, 'clip job:', j['state'], j.get('clip'))
        check(os.path.basename(j.get('file', '')) == 'Fake Page Title (0.05 - 1.16).mp4', 'file name:', os.path.basename(j.get('file', '')))
        args = [json.load(open(f)) for f in set(glob.glob('/tmp/fake-args-*.json')) - before]
        dl = next((a for a in args if '--download-sections' in a), None)
        check(dl and dl[dl.index('--download-sections') + 1] == '*5.00-76.50' and '--force-keyframes-at-cuts' in dl and '--write-subs' not in dl, 'yt-dlp asked for that part only, cut exactly, no subtitles')
        # an MP3 clip with fast cutting on in the settings
        await o.evaluate("chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({settings:{...r.settings, clipFast:true}}))"); await o.wait_for_timeout(400)
        await pg.evaluate("(()=>{const v=document.querySelector('video'); v.pause(); v.currentTime = 40})()")
        await pop.wait_for_timeout(1500)  # a settings change reloads the popup: open the panel again
        if not await pop.locator('.trimp').count(): await pop.locator('#pageCard .acts .icon-btn[aria-pressed]').click(); await pop.wait_for_timeout(800)
        before = set(glob.glob('/tmp/fake-args-*.json'))
        await pop.locator('#pageCard .qsel.mp3').click()
        for _ in range(60):
            js = (await o.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
            if js and js[0].get('quality') == 'MP3' and js[0]['state'] != 'in_progress': break
            await o.wait_for_timeout(200)
        args = [json.load(open(f)) for f in set(glob.glob('/tmp/fake-args-*.json')) - before]
        dl = next((a for a in args if '--download-sections' in a), None)
        check(dl and '-x' in dl and 'mp3' in dl and '--force-keyframes-at-cuts' not in dl and js[0].get('clip'), 'MP3 clip, fast cutting from the settings')
        await pop.wait_for_timeout(800)
        badges = await pop.eval_on_selector_all('.job .clipb', 'e=>e.map(x=>x.textContent)')
        # the popup reloaded (settings changed) and kept the clip that was picked: both are 1:11.5
        check(len(badges) == 2 and all('1:11.5' in b for b in badges), 'job card badges (clip kept after reopening):', badges)
        await pop.screenshot(path=f'{SHOTS}/trim-done.png')
        # closing the panel puts the page's video back where the person left it (0:40, paused)
        await pop.locator('.trimp .link-btn').click(); await pop.wait_for_timeout(700)
        st = await pg.evaluate("(()=>{const v=document.querySelector('video'); return [v.currentTime, v.paused]})()")
        check(abs(st[0] - 40) < 0.3 and st[1], 'page video back at 0:40 after closing:', st)
        # a page without a reachable video: no preview, and it says so
        pg2 = await ctx.new_page(); await pg2.goto('http://www.youtube.com:8765/watch?v=plain1'); await pg2.wait_for_timeout(2500)
        tab2 = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'http://www.youtube.com:8765/watch?v=plain1'}))[0].id)()")
        pop2 = await ctx.new_page(); await pop2.set_viewport_size({'width': 380, 'height': 900})
        await pop2.goto(f'chrome-extension://{ext}/popup.html?tabId={tab2}'); await pop2.wait_for_timeout(3500)
        await pop2.locator('#pageCard .acts .icon-btn[aria-pressed]').click(); await pop2.wait_for_timeout(1200)
        vals = await pop2.eval_on_selector_all('.trimp .tval', 'e=>e.map(x=>x.value)')
        msg = await pop2.locator('.trimp .nopv').inner_text()
        check(vals == ['0:00', '0:30'] and msg and await pop2.locator('.trimp .prev[hidden]').count() == 1, 'no video on the page: starts at 0, says why there’s no preview:', vals, msg)
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
