"""Extract every English string the app can speak from the JS bundle."""
import re, json, sys, hashlib

bundle = sys.argv[1]
out = sys.argv[2]
s = open(bundle, encoding='utf-8').read()

texts = set()

def unesc(x):
    return json.loads('"' + x + '"')

def add(t):
    t = (t or '').strip()
    if t and re.search(r'[A-Za-z]', t):
        texts.add(t)

# 1) word bank entries
pat = re.compile(r'\{en:"((?:[^"\\]|\\.)*)",he:"((?:[^"\\]|\\.)*)",forms:\[([^\]]*)\],exampleEn:"((?:[^"\\]|\\.)*)",exampleHe:"((?:[^"\\]|\\.)*)"\}')
for m in pat.findall(s):
    add(unesc(m[0]))
    add(unesc(m[3]))
    for f in re.findall(r'"((?:[^"\\]|\\.)*)"', m[2]):
        add(unesc(f))

# 2) guided conversations: Q("en","he") and M("en","he"[,1])
for pat2 in (re.compile(r'\bQ\("((?:[^"\\]|\\.)*)","((?:[^"\\]|\\.)*)"\)'),
             re.compile(r'\bM\("((?:[^"\\]|\\.)*)","((?:[^"\\]|\\.)*)"(?:,1)?\)')):
    for m in pat2.findall(s):
        en = unesc(m[0])
        # only count strings inside the conversations array: he must be hebrew-ish or short; keep all latin en
        add(en)

items = sorted(texts)
h = hashlib.sha256('\n'.join(items).encode('utf-8')).hexdigest()[:16]
json.dump({'hash': h, 'count': len(items), 'texts': items}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print('extracted', len(items), 'hash', h)
