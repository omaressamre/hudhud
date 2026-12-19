import http.server, socketserver, sys, os, urllib.parse
os.chdir(sys.argv[1])
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.mp4':'video/mp4', '.m3u8':'application/vnd.apple.mpegurl', '.ts':'video/mp2t', '.key':'application/octet-stream'}
    def log_message(self,*a): pass
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*'); super().end_headers()
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = urllib.parse.parse_qs(u.query)
        if u.path == '/watch' or u.path.startswith('/shorts/'):
            vid = q.get('v', [u.path.split('/')[-1]])[0]
            html = f'<!doctype html><html><head><meta charset="utf-8"><title>Video {vid} - YouTube</title></head><body><h1>{vid}</h1>{'<video src="/v125.mp4" muted playsinline width="640" height="360"></video>' if 'withvideo' in vid else ''}</body></html>'.encode()
            self.send_response(200); self.send_header('Content-Type','text/html; charset=utf-8'); self.send_header('Content-Length', str(len(html))); self.end_headers(); self.wfile.write(html); return
        if u.path.startswith(('/reel/', '/reels/', '/p/')):  # an Instagram / Facebook post page
            vid = u.path.strip('/').split('/')[-1]
            html = f'<!doctype html><html><head><meta charset="utf-8"><title>Instagram</title></head><body>{'' if 'photo' in vid else '<video src="/v125.mp4" muted playsinline width="360" height="640"></video>'}</body></html>'.encode()
            self.send_response(200); self.send_header('Content-Type','text/html; charset=utf-8'); self.send_header('Content-Length', str(len(html))); self.end_headers(); self.wfile.write(html); return
        if 'needref' in q and not self.headers.get('Referer'):  # like TikTok: only the page's own player may load it
            body = b'<html><body>Forbidden</body></html>'
            self.send_response(403); self.send_header('Content-Type', 'text/html'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body); return
        if 'bytestart' in q:
            data = open('.' + u.path, 'rb').read()
            s, e = int(q['bytestart'][0]), int(q.get('byteend', [len(data)-1])[0])
            chunk = data[s:e+1]
            self.send_response(200); self.send_header('Content-Type', 'video/mp4'); self.send_header('Content-Length', str(len(chunk))); self.end_headers(); self.wfile.write(chunk); return
        rng = self.headers.get('Range')
        path = '.' + u.path
        if rng and os.path.isfile(path):
            data = open(path,'rb').read(); a, _, b = rng.replace('bytes=','').partition('-')
            a = int(a or 0); b = int(b) if b else len(data)-1; chunk = data[a:b+1]
            self.send_response(206); self.send_header('Content-Type', self.guess_type(path)); self.send_header('Accept-Ranges','bytes')
            self.send_header('Content-Range', f'bytes {a}-{a+len(chunk)-1}/{len(data)}'); self.send_header('Content-Length', str(len(chunk))); self.end_headers(); self.wfile.write(chunk); return
        return super().do_GET()
socketserver.ThreadingTCPServer.allow_reuse_address=True
socketserver.ThreadingTCPServer(('127.0.0.1',8765),H).serve_forever()
