# yt-dlp refuses servers that call a plain video "video/iso.segment" (LinkedIn): the helper saves it with ffmpeg instead
import subprocess, struct, json, threading, time, os, shutil
from common import HOST
home = '/tmp/vshome-iso'; shutil.rmtree(home, ignore_errors=True)
p = subprocess.Popen([HOST, 'chrome-extension://x/'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env={**os.environ, 'HOME': home})
msgs = []
def reader():
    while True:
        h = p.stdout.read(4)
        if len(h) < 4: break
        n = struct.unpack('<I', h)[0]; msgs.append(json.loads(p.stdout.read(n)))
threading.Thread(target=reader, daemon=True).start()
def send(o):
    b = json.dumps(o).encode(); p.stdin.write(struct.pack('<I', len(b)) + b); p.stdin.flush()
u = 'http://127.0.0.1:8765/thumbs/direct.mp4?isoseg=1'
send({'id': '1', 'cmd': 'download', 'jobId': 'v', 'url': os.environ.get('ISO_URL', u), 'name': 'li-video'})
send({'id': '2', 'cmd': 'download', 'jobId': 'a', 'url': u, 'name': 'li-audio', 'audioOnly': True, 'audioFormat': 'mp3'})
send({'id': '3', 'cmd': 'download', 'jobId': 'm', 'url': u, 'name': 'li-m4a', 'audioOnly': True, 'audioFormat': 'm4a'})
for _ in range(60):
    if sum(1 for m in msgs if m.get('event') in ('done', 'error')) >= 3: break
    time.sleep(0.5)
p.stdin.close(); p.wait(timeout=10)
fails = 0
prog = [m for m in msgs if m.get('event') == 'progress' and m.get('jobId') == 'v']
print('last progress:', {k: prog[-1].get(k) for k in ('percent', 'speed', 'eta', 'downloaded', 'total')} if prog else None)
for j in ('v', 'a', 'm'):
    end = [m for m in msgs if m.get('jobId') == j and m.get('event') in ('done', 'error')]
    f = end and end[-1].get('file') or ''
    probe = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name', '-of', 'csv=p=0', f], capture_output=True, text=True).stdout.split() if f else []
    ok = end and end[-1]['event'] == 'done' and os.path.getsize(f) > 1000
    fails += not ok
    print('OK ' if ok else 'BAD', j, os.path.basename(f), probe, end[-1].get('message', '') if end else 'no end')
print('FAILS', fails); raise SystemExit(1 if fails else 0)
