"""Build-time patch of the web files for the Android app. Fails loudly if the expected code is not found."""
import sys, re
www = sys.argv[1]
js_path = www + '/1-cloud-v20.js'
s = open(js_path, encoding='utf-8').read()

old_in = 'let b=new Ct;b.setCustomParameters({prompt:"select_account"}),await Th(Mr,b)'
new_in = ('if(window.__deNative){let c=await window.__deGoogleCred();await Zy(Ie(Mr),Ct.credential(c.id,c.ac))}'
          'else{let b=new Ct;b.setCustomParameters({prompt:"select_account"}),await Th(Mr,b)}')
assert s.count(old_in) == 1, 'sign-in code not found'
s = s.replace(old_in, new_in)

old_del = 'await Ah(En,new Ct)'
new_del = ('window.__deNative?await(async()=>{let c=await window.__deGoogleCred();await Zy(Ie(Mr),Ct.credential(c.id,c.ac))})():await Ah(En,new Ct)')
assert s.count(old_del) == 1, 'delete code not found'
s = s.replace(old_del, new_del)

# accent-tolerant speech scoring: confusable first letters (r/l, b/v, v/w, b/p, s/z, d/t) count like same letter
old_gt = 'function GT(n,e,a){'
new_gt = ('function GT(n,e,a){let deCP="rl lr bv vb vw wv bp pb sz zs dt td".split(" "),'
          'deConf=(x,y)=>x===y||deCP.indexOf(x+y)>=0;')
assert s.count(old_gt) == 1, 'scoring function not found'
s = s.replace(old_gt, new_gt)

old_sw = 's7(l,i)<=2&&l[0]===i[0]'
new_sw = 's7(l,i)<=2&&deConf(l[0],i[0])'
assert s.count(old_sw) == 1, 'single-word scoring not found'
s = s.replace(old_sw, new_sw)

old_mw = 'h=r[0]===o[0]'
new_mw = 'h=deConf(r[0],o[0])'
assert s.count(old_mw) == 1, 'multi-word scoring not found'
s = s.replace(old_mw, new_mw)

open(js_path, 'w', encoding='utf-8').write(s)

h = open(www + '/index.html', encoding='utf-8').read()
h = h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="color-scheme" content="dark">', 1)
h = h.replace('<link rel="stylesheet" href="2-cloud-v17.css">', '<link rel="stylesheet" href="2-cloud-v17.css">\n<link rel="stylesheet" href="native.css">', 1)
assert 'native.css' in h
h = h.replace('<script src="1-cloud-v20.js"></script>', '<script src="native.js"></script>\n<script src="auth-web.js"></script>\n<script src="1-cloud-v20.js"></script>', 1)
assert 'auth-web.js' in h
open(www + '/index.html', 'w', encoding='utf-8').write(h)
print('web patched')
