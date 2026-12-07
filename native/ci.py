import sys, re, xml.etree.ElementTree as ET
mode = sys.argv[1]
AUDIO_JS = r'''(async()=>{
 const out={};
 try{
  const r=await fetch('audio/index.json'); out.indexStatus=r.status; const j=await r.json(); const keys=Object.keys(j); out.indexCount=keys.length;
  const key=keys.indexOf('hello')>=0?'hello':keys[0]; out.key=key; const fn=j[key]; out.fn=fn;
  const h=await fetch('audio/'+fn); out.fileStatus=h.status; out.ctype=h.headers.get('content-type'); const b=await h.arrayBuffer(); out.bytes=b.byteLength;
  out.canPlayOgg=document.createElement('audio').canPlayType('audio/ogg; codecs=opus');
  const a=new Audio('audio/'+fn); a.volume=1; const events=[]; ['loadedmetadata','canplay','playing','ended','error','stalled'].forEach(function(e){a.addEventListener(e,function(){events.push(e)})});
  try{ await a.play(); out.playResolved=true;}catch(e){out.playErr=String(e)}
  await new Promise(function(r){setTimeout(r,2500)});
  out.audio={ct:a.currentTime,dur:a.duration,ended:a.ended,paused:a.paused,rs:a.readyState,err:a.error&&a.error.code,events:events};
  const ev=[]; const u=new SpeechSynthesisUtterance(key); u.lang='en-US'; const vs=speechSynthesis.getVoices(); out.voices=vs.map(function(v){return v.name}); if(vs[0]) u.voice=vs[0];
  u.onstart=function(){ev.push('start')}; u.onend=function(){ev.push('end')}; u.onerror=function(e){ev.push('error:'+(e&&e.error))};
  speechSynthesis.speak(u); await new Promise(function(r){setTimeout(r,4000)}); out.synth=ev;
 }catch(e){out.fatal=String(e)}
 return JSON.stringify(out);
})()
'''
if mode == 'cdp':
    import json, urllib.request, subprocess
    import socket, base64, os, struct
    targets = json.load(urllib.request.urlopen('http://localhost:9222/json'))
    pages = [t for t in targets if t.get('type') == 'page']
    print('CDP pages', [p.get('url') for p in pages])
    u = pages[0]['webSocketDebuggerUrl'].split('://')[1]
    hp, path = u.split('/', 1)
    host, port = hp.split(':')
    sk = socket.create_connection((host, int(port)), timeout=90)
    key = base64.b64encode(os.urandom(16)).decode()
    sk.sendall(('GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n' % (path, hp, key)).encode())
    buf = b''
    while b'\r\n\r\n' not in buf:
        c = sk.recv(4096)
        if not c:
            print('WS-HANDSHAKE-CLOSED', repr(buf[:200])); sys.exit(0)
        buf += c
    print('WS-HANDSHAKE', buf.split(b'\r\n')[0])
    buf = buf.split(b'\r\n\r\n', 1)[1]
    def rd(n):
        global buf
        while len(buf) < n:
            c = sk.recv(65536)
            if not c:
                print('WS-CLOSED'); sys.exit(0)
            buf += c
        r, buf = buf[:n], buf[n:]
        return r
    def recv():
        data = b''
        while True:
            h = rd(2); fin = h[0] & 128; ln = h[1] & 127
            if ln == 126: ln = struct.unpack('>H', rd(2))[0]
            elif ln == 127: ln = struct.unpack('>Q', rd(8))[0]
            data += rd(ln)
            if fin: return data.decode('utf8', 'replace')
    msg = json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {'expression': AUDIO_JS, 'awaitPromise': True, 'returnByValue': True, 'userGesture': True}}).encode()
    mk = os.urandom(4); ln = len(msg)
    hd = bytes([129]) + (bytes([128 | ln]) if ln < 126 else bytes([128 | 126]) + struct.pack('>H', ln) if ln < 65536 else bytes([128 | 127]) + struct.pack('>Q', ln))
    sk.sendall(hd + mk + bytes(c ^ mk[i % 4] for i, c in enumerate(msg)))
    while True:
        m = json.loads(recv())
        if m.get('id') == 1:
            print('AUDIO-TEST', json.dumps(m.get('result'), ensure_ascii=False)[:2500])
            break
    sys.exit(0)
path = sys.argv[2]
try:
    root = ET.parse(path).getroot()
except Exception as e:
    print('UI-DUMP-FAILED', e); sys.exit(0)
def center(b):
    m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', b or '')
    if not m: return None
    x1, y1, x2, y2 = map(int, m.groups()); return (x1 + x2) // 2, (y1 + y2) // 2
nodes = list(root.iter('node'))
if mode == 'show':
    print('NODES', len(nodes))
    for n in nodes:
        t = (n.get('text') or '').strip(); d = (n.get('content-desc') or '').strip()
        c = n.get('class', '').split('.')[-1]
        if t or d or n.get('clickable') == 'true' or c in ('WebView', 'EditText'):
            print('A11Y', c, 'text=%r' % t[:60], 'desc=%r' % d[:60], 'click=' + n.get('clickable', ''), 'focusable=' + n.get('focusable', ''), 'pkg=' + n.get('package', ''))
elif mode == 'tap':
    want = sys.argv[3]
    cand = [n for n in nodes if want == (n.get('text') or '').strip() or want == (n.get('content-desc') or '').strip()]
    cand = cand or [n for n in nodes if want in (n.get('text') or '') or want in (n.get('content-desc') or '')]
    c = center(cand[0].get('bounds')) if cand else None
    print('%d %d' % c if c else '1 1')
elif mode == 'edit':
    eds = [n for n in nodes if n.get('class', '').endswith('EditText')]
    i = int(sys.argv[3])
    c = center(eds[i].get('bounds')) if len(eds) > i else None
    print('%d %d' % c if c else '1 1')
