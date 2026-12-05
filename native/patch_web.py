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
open(js_path, 'w', encoding='utf-8').write(s)

h = open(www + '/index.html', encoding='utf-8').read()
h = h.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="color-scheme" content="dark">', 1)
h = h.replace('<link rel="stylesheet" href="2-cloud-v17.css">', '<link rel="stylesheet" href="2-cloud-v17.css">\n<link rel="stylesheet" href="native.css">', 1)
assert 'native.css' in h
h = h.replace('<script src="1-cloud-v20.js"></script>', '<script src="native.js"></script>\n<script src="1-cloud-v20.js"></script>', 1)
assert 'native.js' in h
open(www + '/index.html', 'w', encoding='utf-8').write(h)
print('web patched')
