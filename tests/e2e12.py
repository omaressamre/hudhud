# 0.11 popup layout: MP3 button works on item cards, other videos fold away under the page card,
# and the no-helper screen (comparison + OS picker). Screenshots for a human look.
import asyncio, json, os, shutil, glob
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
ARGS = ['--headless=new', '--no-proxy-server', '--host-resolver-rules=MAP www.youtube.com 127.0.0.1, MAP *.fbcdn.net 127.0.0.1', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}']
def profile(path, helper):
    shutil.rmtree(path, ignore_errors=True); os.makedirs(path + '/NativeMessagingHosts')
    if helper:
        json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio",
                   "allowed_origins": ["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(path + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
def last_args():
    fs = sorted(glob.glob('/tmp/fake-args-*.json'), key=os.path.getmtime)
    return json.load(open(fs[-1])) if fs else []
async def run(p, helper):
    path = '/tmp/vs-prof12' + ('h' if helper else 'n'); profile(path, helper)
    ctx = await p.chromium.launch_persistent_context(path, executable_path=__import__('common').CHROME, headless=True, env=env, args=ARGS)
    sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
    await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
    fails = 0
    async def popup(url, shot, h=760):
        pg = await ctx.new_page(); await pg.goto(url); await pg.wait_for_timeout(3000)
        tab = await sw.evaluate(f"(async()=> (await chrome.tabs.query({{url:'{url}'}}))[0].id)()")
        pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': h})
        await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(2500)
        await pop.screenshot(path=f'{SHOTS}/{shot}.png')
        return pop
    if helper:
        for f in glob.glob('/tmp/fake-args-*.json'): os.remove(f)
        pop = await popup('http://127.0.0.1:8765/thumbs.html', 'v11_items')
        await pop.click('.item .qsel.mp3'); await pop.wait_for_timeout(1500)
        a = last_args(); ok = '-x' in a and 'mp3' in a
        print('  item MP3 button →', 'yt-dlp -x mp3' if ok else a[:6]); fails += not ok
        # TikTok-style: the browser download gets 403 (no referer) → handed to the helper on its own
        await popup('http://127.0.0.1:8765/needref.html', 'v11_needref')
        tab = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'http://127.0.0.1:8765/needref.html'}))[0].id)()")
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(300)
        st = await o.evaluate(f"chrome.runtime.sendMessage({{type:'getState',tabId:{tab}}})")
        it = [i for i in st['data']['items'] if 'needref' in i['url']]
        if it:
            await o.evaluate(f"chrome.runtime.sendMessage({{type:'download',tabId:{tab},itemId:'{it[0]['id']}',baseName:'needref',engine:'browser',variant:0}})")
            await o.wait_for_timeout(5000)
            jobs = await o.evaluate("chrome.storage.local.get('jobs').then(r=>r.jobs)")
            mine = [j for j in jobs if 'needref' in (j.get('path') or j.get('name') or j.get('file') or '') or (j.get('req') or {}).get('baseName') == 'needref']
            ok = any(j.get('engine') == 'native' for j in mine) and not any(j.get('state') == 'interrupted' for j in mine)
            print('  403 in browser → helper:', [(j.get('engine'), j.get('state'), j.get('error')) for j in mine]); fails += not ok
            # second time: the site is remembered, so it goes straight to the helper (no failed browser try)
            await o.evaluate("chrome.storage.local.set({jobs:[]})")
            await o.evaluate(f"chrome.runtime.sendMessage({{type:'download',tabId:{tab},itemId:'{it[0]['id']}',baseName:'needref2',engine:'browser',variant:0}})")
            await o.wait_for_timeout(3000)
            jobs = await o.evaluate("chrome.storage.local.get('jobs').then(r=>r.jobs)")
            ok2 = len(jobs) == 1 and jobs[0].get('engine') == 'native'
            print('  remembered site → straight to helper:', [(j.get('engine'), j.get('state')) for j in jobs]); fails += not ok2
        else:
            print('  needref video not detected'); fails += 1
        # removing failed downloads: hover trash, "Clear failed (n)", undo
        now = "Date.now()"
        await o.evaluate("chrome.storage.local.set({jobs:[" + ",".join(
            f"{{jobId:'f{i}',engine:'browser',state:'interrupted',error:'SERVER_FORBIDDEN',path:'TikTok {i}.mp4',startedAt:Date.now()-{i}000,endedAt:Date.now()-{i}000,req:{{item:{{url:'x'}}}}}}" for i in range(3)
        ) + ",{jobId:'ok1',engine:'native',state:'complete',path:'done.mp3',file:'/tmp/done.mp3',startedAt:Date.now()-9000,endedAt:Date.now()-9000}]})")
        pop = await ctx.new_page(); await pop.set_viewport_size({'width': 380, 'height': 700})
        await pop.goto(f'chrome-extension://{ext}/popup.html'); await pop.wait_for_timeout(1500)
        await pop.hover('.job[data-id="f0"]'); await pop.screenshot(path=f'{SHOTS}/v11_jobs.png')
        label = await pop.text_content('#btnClearFailed')
        await pop.click('#btnClearFailed'); await pop.wait_for_timeout(1500)
        left = await pop.evaluate("[...document.querySelectorAll('.job')].map(e=>e.dataset.id)")
        await pop.screenshot(path=f'{SHOTS}/v11_jobs_undo.png')
        await pop.click('#undo button'); await pop.wait_for_timeout(1500)
        back = await pop.evaluate("[...document.querySelectorAll('.job')].map(e=>e.dataset.id)")
        await pop.hover('.job[data-id="f1"]'); await pop.click('.job[data-id="f1"] .act.trash'); await pop.wait_for_timeout(1500)
        one = await pop.evaluate("[...document.querySelectorAll('.job')].map(e=>e.dataset.id)")
        ok = label.strip() and left == ['ok1'] and len(back) == 4 and 'f1' not in one and len(one) == 3
        print('  clear failed:', repr(label), left, '· undo:', back, '· one trash:', one); fails += not ok
        pop = await popup('http://127.0.0.1:8765/index.html', 'v11_generic')
        tab = await sw.evaluate("(async()=> (await chrome.tabs.query({url:'http://127.0.0.1:8765/index.html'}))[0].id)()")
        await pop.evaluate(f"chrome.runtime.sendMessage({{type:'probePage',tabId:{tab}}})"); await pop.reload(); await pop.wait_for_timeout(2500)
        await pop.screenshot(path=f'{SHOTS}/v11_page.png')
        folded = await pop.evaluate("!!document.querySelector('.others') && !document.querySelector('#items .item')")
        await pop.click('.others'); await pop.wait_for_timeout(300)
        opened = await pop.evaluate("document.querySelectorAll('#items .item').length")
        print('  other videos folded:', folded, '· after click:', opened); fails += (not folded) + (not opened)
        await pop.click('#pageCard .qsel.mp3'); await pop.wait_for_timeout(1500)
        a = last_args(); ok = 'mp3' in a
        print('  page MP3 button →', 'mp3' if ok else a[:6]); fails += not ok
        await pop.screenshot(path=f'{SHOTS}/v11_page_after.png')
    else:
        pop = await popup('http://www.youtube.com:8765/watch?v=abcDEF12345', 'v11_nohelper', 820)
        n = await pop.evaluate("document.querySelectorAll('.compare .cap').length")
        print('  no-helper comparison rows:', n); fails += n != 5
    await ctx.close()
    return fails
async def main():
    async with async_playwright() as p:
        fails = await run(p, True) + await run(p, False)
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
