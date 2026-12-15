# Security: a website (through our content script) can't command Hudhud; a video title can't fake the
# helper's lines; the settings page reads the helper's version as a number.
import asyncio, json, os, shutil, glob
from playwright.async_api import async_playwright
from common import EXT, HOST
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof20'; OUT = '/tmp/vs20out'
shutil.rmtree(P, ignore_errors=True); shutil.rmtree(OUT, ignore_errors=True); os.makedirs(P + '/NativeMessagingHosts')
json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio", "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(P + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
async def main():
    fails = 0
    def check(ok, *msg):
        nonlocal fails
        print(' ', 'ok ' if ok else 'FAIL', *msg); fails += not ok
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(P, executable_path=__import__('common').CHROME, headless=True, env=env,
            args=['--headless=new', '--no-proxy-server', '--host-resolver-rules=MAP www.youtube.com 127.0.0.1', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(2500)
        await o.evaluate(f"chrome.storage.local.get('settings').then(r=>chrome.storage.local.set({{settings:{{...r.settings, nativeDir:'{OUT}', subdir:''}}}}))")
        await o.wait_for_timeout(1500)
        upd = await o.evaluate("document.querySelector('#updateStatus')?.textContent || ''")
        st = await o.evaluate("document.querySelector('#nativeStatus, .stat')?.textContent || ''")
        check(upd.strip() == '' and '0.' in st, 'settings: current helper isn’t called old:', repr(upd), st[:40])
        # a job planted by "a website" and an attempt to open it / start a download
        await o.evaluate("chrome.storage.local.set({jobs:[]})")
        pg = await ctx.new_page(); await pg.goto('http://127.0.0.1:8765/index.html'); await pg.wait_for_timeout(1500)
        tab = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'http://127.0.0.1:8765/*'}))[0].id)()")
        res = await sw.evaluate("""(async (tab) => {
          const [r] = await chrome.scripting.executeScript({ target: { tabId: tab }, func: async () => {
            const ask = (m) => chrome.runtime.sendMessage(m).catch((e) => 'err:' + e.message);
            return [
              await ask({ type: 'restoreJobs', jobs: [{ jobId: 'evil', engine: 'native', state: 'complete', file: '/bin/sh', startedAt: 1 }] }),
              await ask({ type: 'openJob', jobId: 'evil' }),
              await ask({ type: 'getState', tabId: 1 }),
              await ask({ type: 'downloadPage', url: 'http://www.youtube.com:8765/watch?v=evil1', baseName: 'x' }),
              await ask({ target: 'offscreen', type: 'thumb', item: { kind: 'direct', url: 'http://127.0.0.1:8765/direct.mp4' } }),
            ];
          } });
          return r.result;
        })""", tab)
        await o.wait_for_timeout(1500)
        js = (await o.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
        check(all(x is None or (isinstance(x, str) and x.startswith('err:')) for x in res) and js == [], 'a website’s messages are ignored:', res, len(js))
        # our own page still works
        r = await o.evaluate("chrome.runtime.sendMessage({type:'engines'})")
        check(r.get('ok') is True, 'the extension’s own pages still work')
        # a title with a newline and a fake "file" line
        await o.evaluate("chrome.runtime.sendMessage({type:'downloadPage', tabId: 0, url:'http://www.youtube.com:8765/watch?v=nltitle1', baseName:''})")
        for _ in range(40):
            js = (await o.evaluate("chrome.storage.local.get('jobs')")).get('jobs', [])
            if js and js[0]['state'] != 'in_progress': break
            await o.wait_for_timeout(300)
        j = js[0] if js else {}
        f = j.get('file', '')
        check(j.get('state') == 'complete' and f.startswith(OUT) and '\n' not in j.get('title', '') and '/etc/passwd' not in f, 'title can’t fake the file:', j.get('state'), f, repr(j.get('title', ''))[:60])
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
