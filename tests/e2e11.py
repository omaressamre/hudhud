# Audio only (MP3/M4A) for videos found on the page (direct files, HLS, split stories), not just the page card
import asyncio, json, os, shutil, glob
from playwright.async_api import async_playwright
from common import EXT, HOST, SHOTS
PROFILE='/tmp/vs-prof11'
shutil.rmtree(PROFILE, ignore_errors=True)
os.makedirs(PROFILE+'/NativeMessagingHosts')
json.dump({"name":"com.hudhud.helper","description":"x","path":HOST,"type":"stdio",
  "allowed_origins":["chrome-extension://gdcallopdofegjbibhflneideofehmpk/"]}, open(PROFILE+'/NativeMessagingHosts/com.hudhud.helper.json','w'))
env = {k:v for k,v in os.environ.items() if 'proxy' not in k.lower()}
def last_args():
    fs = sorted(glob.glob('/tmp/fake-args-*.json'), key=os.path.getmtime)
    return json.load(open(fs[-1])) if fs else []
async def main():
  for f in glob.glob('/tmp/fake-args-*.json'): os.remove(f)
  async with async_playwright() as p:
    ctx = await p.chromium.launch_persistent_context(PROFILE, executable_path='/usr/bin/google-chrome', headless=True, env=env,
      args=['--headless=new', '--no-proxy-server', '--host-resolver-rules=MAP *.fbcdn.net 127.0.0.1, MAP *.cdninstagram.com 127.0.0.1', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'])
    sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
    await asyncio.sleep(1.5); ext=sw.url.split('/')[2]
    o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(300)
    await o.evaluate("chrome.storage.local.set({settings:{nativeDir:'/tmp/vsnative'}})")
    M = lambda m: o.evaluate(f"chrome.runtime.sendMessage({json.dumps(m)})")
    fails = 0
    for url in ('http://127.0.0.1:8765/thumbs.html', 'http://127.0.0.1:8765/stories2.html'):
      pg = await ctx.new_page(); await pg.goto(url); await pg.wait_for_timeout(3000)
      tab = await sw.evaluate(f"(async()=> (await chrome.tabs.query({{url:'{url}'}}))[0].id)()")
      st = (await M({'type':'getState','tabId':tab}))['data']
      for it in st['items']:
        if it.get('live') or it.get('drm') or 'native' not in it['engines']: continue
        for fmt in ('mp3', 'm4a'):
          r = await M({'type':'download','tabId':tab,'itemId':it['id'],'baseName':'aud-'+fmt,'engine':'browser','variant':0,'audioFormat':fmt})
          await o.wait_for_timeout(600)
          a = last_args()
          src = a[a.index('--')+1] if '--' in a else ''
          ok = r.get('ok') and '-x' in a and fmt in a and (not it.get('split') or src == it['audio']['url'])
          fails += not ok
          print(f"  {'OK ' if ok else 'BAD'} {it['kind']:<6}{' split' if it.get('split') else '      '} {fmt} → {src.split('8765')[-1][:40]}", r.get('error') or '')
      if url.endswith('thumbs.html'):
        pop = await ctx.new_page(); await pop.set_viewport_size({'width':400,'height':600})
        await pop.goto(f'chrome-extension://{ext}/popup.html?tabId={tab}'); await pop.wait_for_timeout(1500)
        opts = await pop.evaluate("[...document.querySelectorAll('.item select[title]')].map(s=>[...s.options].map(o=>o.value).join(','))")
        print('  popup quality menus:', opts[:3])
        fails += not any('mp3' in x for x in opts)
        await pop.screenshot(path=SHOTS+'/popup_audio.png')
    jobs = await o.evaluate("chrome.storage.local.get('jobs').then(r=>r.jobs)")
    print('  job names:', sorted({j['path'].split('/')[-1] for j in jobs})[:4])
    fails += not any(j['path'].endswith('.mp3') for j in jobs)
    await ctx.close()
  print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
