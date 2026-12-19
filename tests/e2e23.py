# The Edge Add-ons package: no "key", so it runs under its own id. It must know it came from a store
# (updates replace only the helper) and still talk to the helper when the helper allows that id.
import asyncio, json, os, shutil, subprocess, zipfile
from playwright.async_api import async_playwright
from common import HOST
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
P = '/tmp/vs-prof23'; X = '/tmp/vs23ext'
shutil.rmtree(P, ignore_errors=True); shutil.rmtree(X, ignore_errors=True); os.makedirs(P + '/NativeMessagingHosts')
pkg = subprocess.run([ROOT + '/scripts/edge-store.sh'], capture_output=True, text=True, check=True).stdout.strip().splitlines()[-1]
zipfile.ZipFile(pkg).extractall(X)
async def main():
    fails = 0
    def check(ok, *msg):
        nonlocal fails
        print(' ', 'ok ' if ok else 'FAIL', *msg); fails += not ok
    m = json.load(open(X + '/manifest.json'))
    check('key' not in m and 'hudhud_test_bridge' not in m, 'store package: no key, no test bridge')
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(P, executable_path=__import__('common').CHROME, headless=True, env=env,
            args=['--headless=new', '--no-proxy-server', f'--disable-extensions-except={X}', f'--load-extension={X}'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker')
        await asyncio.sleep(1.5); ext = sw.url.split('/')[2]
        check(ext != 'gdcallopdofegjbibhflneideofehmpk', 'its own id:', ext)
        # the helper allows this id (what the installer does once the store id is known)
        json.dump({"name": "com.hudhud.helper", "description": "x", "path": HOST, "type": "stdio", "allowed_origins": [f"chrome-extension://{ext}/"]}, open(P + '/NativeMessagingHosts/com.hudhud.helper.json', 'w'))
        o = await ctx.new_page(); await o.goto(f'chrome-extension://{ext}/options.html'); await o.wait_for_timeout(500)
        flags = await o.evaluate("import('./lib/platform.js').then(m => [m.FROM_STORE, m.STORE_UPDATES])")
        check(flags == [True, True], 'knows it came from a store:', flags)
        d = await o.evaluate("chrome.runtime.sendMessage({ type: 'diagnostics' })")
        text = d if isinstance(d, str) else json.dumps(d)
        check('Edge Add-ons' in text and 'Helper:' in text and 'not installed' not in text.split('Helper:')[1].split('\n')[0].lower(), 'diagnostics: store install, helper reached')
        await ctx.close()
    print('FAILS', fails); raise SystemExit(1 if fails else 0)
asyncio.run(main())
