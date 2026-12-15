# The interface in Arabic and dark mode: the action row fits the card, typing isn't lost to redraws,
# the quality menu works from the keyboard, colours are readable, and closing the popup puts the
# page's video back where it was.
import asyncio, json, os, shutil
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof21'; OUT = '/tmp/vs21out'
shutil.rmtree(P, ignore_errors=True); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(P + '/NativeMessagingHosts')
json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio", "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(P + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
CONTRAST = """(sel) => { const e = document.querySelector(sel); if (!e) return null;
  const rgb = (c) => (c.match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
  const L = (c) => { const [r, g, b] = rgb(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let bgEl = e, bg = 'rgba(0, 0, 0, 0)';
  while (bgEl && (bg = getComputedStyle(bgEl).backgroundColor) && /rgba\\(.*, 0\\)$/.test(bg)) bgEl = bgEl.parentElement;
  const a = L(getComputedStyle(e).color), b = L(bg || 'rgb(255,255,255)');
  return Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 100) / 100; }"""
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
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(500)
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', subdir:'', uiLang:'ar', theme:'light'}}}}))")
        await o.wait_for_timeout(800)
        # settings: every control has a name
        await o.reload(); await o.wait_for_timeout(1500)
        unnamed = await o.evaluate("""[...document.querySelectorAll('input, select, textarea, button')].filter((c) => c.offsetParent && !(c.getAttribute('aria-label') || c.getAttribute('aria-labelledby') || c.labels?.length || (c.textContent || '').trim() || c.title)).map((c) => c.id || c.outerHTML.slice(0, 40))""")
        check(not unnamed, 'every settings control has a name:', unnamed)
        pg = await ctx.new_page(); await pg.goto('http://www.youtube.com:8765/watch?v=withvideo1'); await pg.wait_for_timeout(2500)
        await pg.evaluate("document.querySelector('video').currentTime = 40")
        tab = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'http://www.youtube.com:8765/*'}))[0].id)()")
        pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 900})
        await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(3500)
        out = await pop.evaluate("""(() => { const c = document.querySelector('#pageCard .page').getBoundingClientRect();
          return [...document.querySelectorAll('#pageCard .acts > *')].filter((e) => { const r = e.getBoundingClientRect(); return r.left < c.left - 0.5 || r.right > c.right + 0.5; }).map((e) => e.className); })()""")
        check(not out, 'action row inside the card (ar):', out)
        # typing a name survives the once-a-second redraws
        await pop.locator('#pageCard .acts .icon-btn').last.click(); await pop.wait_for_timeout(400)
        await pop.locator('#pageCard input.name').fill('اسمي'); await pop.wait_for_timeout(2600)
        await pop.keyboard.type(' الجديد')
        v = await pop.locator('#pageCard input.name').input_value()
        check(v == 'اسمي الجديد', 'typing isn’t lost to redraws:', v)
        await pop.locator('#pageCard .acts .icon-btn').last.click(); await pop.wait_for_timeout(300)
        # quality menu: opens on Enter, focus inside, Escape closes and returns focus
        await pop.locator('#pageCard .acts .qsel').first.focus(); await pop.keyboard.press('Enter'); await pop.wait_for_timeout(300)
        inside = await pop.evaluate("document.querySelector('#menu').contains(document.activeElement) && !document.querySelector('#menu').hidden")
        await pop.keyboard.press('ArrowDown'); await pop.keyboard.press('Escape'); await pop.wait_for_timeout(200)
        back = await pop.evaluate("document.querySelector('#menu').hidden && document.activeElement.classList.contains('qsel')")
        check(inside and back, 'quality menu by keyboard (focus in, Escape out):', inside, back)
        c1 = await pop.evaluate(CONTRAST, '#pageCard .btn-primary')
        check(c1 and c1 >= 4.5, 'Download button text contrast ≥ 4.5:', c1)
        await pop.screenshot(path=f'{SHOTS}/ar-light.png')
        # dark mode
        await o.evaluate("chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({settings:{...r.settings, theme:'dark'}}))")
        await pop.wait_for_timeout(2500)
        c2 = await pop.evaluate(CONTRAST, '#pageCard .btn-primary')
        check(c2 and c2 >= 4.5, 'dark: Download button contrast ≥ 4.5:', c2)
        await pop.screenshot(path=f'{SHOTS}/ar-dark.png')
        # closing the popup with the clip panel open (after a preview moved the video) puts it back
        await pop.locator('#pageCard .acts .icon-btn[aria-pressed]').click(); await pop.wait_for_timeout(900)
        await pop.locator('.trimp .pbtn').nth(1).click(); await pop.wait_for_timeout(1200)
        moved = await pg.evaluate("document.querySelector('video').currentTime")
        await pop.close(); await pg.wait_for_timeout(800)
        st = await pg.evaluate("(()=>{const v=document.querySelector('video'); return [v.currentTime, v.paused]})()")
        check(abs(moved - 40) > 1 and abs(st[0] - 40) < 0.5 and st[1], 'popup closed → video back at 0:40, paused:', round(moved, 1), st)
        # …and the clip is still there when it opens again
        pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 900})
        await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(3000)
        check(await pop.locator('.trimp').count() == 1, 'clip panel comes back with the same clip')
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
