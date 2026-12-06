"""Build-time patch of the generated Android project: icons, splash, dark theme, permissions."""
import sys, os, re, subprocess, shutil
android, icon = sys.argv[1], sys.argv[2]
res = android + '/app/src/main/res'
BG = '#1D4ED8'
DARK = '#0F1420'

def run(*a):
    subprocess.check_call(list(a))

dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for d, f in dens.items():
    p = '%s/mipmap-%s' % (res, d)
    os.makedirs(p, exist_ok=True)
    s = int(48 * f); fg = int(108 * f); inner = int(fg * 0.72)
    run('convert', icon, '-resize', '%dx%d' % (s, s), p + '/ic_launcher.png')
    run('convert', icon, '-resize', '%dx%d' % (s, s), '(', '+clone', '-alpha', 'extract', '-fill', 'black', '-colorize', '100',
        '-fill', 'white', '-draw', 'circle %d,%d %d,%d' % (s // 2, s // 2, s // 2, 0), ')', '-alpha', 'off', '-compose', 'CopyOpacity', '-composite', p + '/ic_launcher_round.png')
    run('convert', '-size', '%dx%d' % (fg, fg), 'xc:none', '(', icon, '-resize', '%dx%d' % (inner, inner), ')', '-gravity', 'center', '-composite', p + '/ic_launcher_fg.png')

os.makedirs(res + '/mipmap-anydpi-v26', exist_ok=True)
for n in ('ic_launcher', 'ic_launcher_round'):
    open('%s/mipmap-anydpi-v26/%s.xml' % (res, n), 'w').write(
        '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '  <background android:drawable="@color/de_icon_bg"/>\n  <foreground android:drawable="@mipmap/ic_launcher_fg"/>\n</adaptive-icon>\n')

os.makedirs(res + '/values', exist_ok=True)
open(res + '/values/de_colors.xml', 'w').write(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="de_icon_bg">%s</color>\n  <color name="de_dark">%s</color>\n</resources>\n' % (BG, DARK))

# splash icon (shown centered on dark background)
os.makedirs(res + '/drawable', exist_ok=True)
run('convert', '-size', '960x960', 'xc:none', '(', icon, '-resize', '560x560', ')', '-gravity', 'center', '-composite', res + '/drawable/de_splash_icon.png')

# notification small icon: white "Aa" on transparent
try:
    run('convert', '-size', '96x96', 'xc:none', '-fill', 'white', '-gravity', 'center', '-pointsize', '58', '-annotate', '0', 'Aa', res + '/drawable/ic_stat_icon.png')
except Exception:
    run('convert', '-size', '96x96', 'xc:none', '-fill', 'white', '-draw', 'circle 48,48 48,10', res + '/drawable/ic_stat_icon.png')

# theme: dark, splash
sp = res + '/values/styles.xml'
x = open(sp, encoding='utf-8').read()
x = x.replace('Theme.AppCompat.DayNight.NoActionBar', 'Theme.AppCompat.NoActionBar')
x = x.replace('Theme.AppCompat.DayNight.DarkActionBar', 'Theme.AppCompat.NoActionBar')
splash = ('<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n'
          '        <item name="windowSplashScreenBackground">@color/de_dark</item>\n'
          '        <item name="windowSplashScreenAnimatedIcon">@drawable/de_splash_icon</item>\n'
          '        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>\n'
          '        <item name="android:statusBarColor">@color/de_dark</item>\n'
          '        <item name="android:navigationBarColor">@color/de_dark</item>\n'
          '    </style>')
x, n = re.subn(r'<style name="AppTheme.NoActionBarLaunch".*?</style>', splash, x, flags=re.S)
assert n == 1, 'launch style not found'
x, n = re.subn(r'(<style name="AppTheme.NoActionBar"[^>]*>)', r'\1\n        <item name="android:windowBackground">@color/de_dark</item>\n        <item name="android:statusBarColor">@color/de_dark</item>\n        <item name="android:navigationBarColor">@color/de_dark</item>', x)
assert n == 1, 'NoActionBar style not found'
open(sp, 'w', encoding='utf-8').write(x)

# manifest permissions
mp = android + '/app/src/main/AndroidManifest.xml'
m = open(mp, encoding='utf-8').read()
perms = ['android.permission.INTERNET', 'android.permission.POST_NOTIFICATIONS', 'android.permission.RECEIVE_BOOT_COMPLETED', 'android.permission.VIBRATE', 'android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS']
add = ''.join('    <uses-permission android:name="%s" />\n' % p for p in perms if p not in m)
m = m.replace('<application', add + '    <application', 1)
open(mp, 'w', encoding='utf-8').write(m)

# version
gp = android + '/app/build.gradle'
g = open(gp, encoding='utf-8').read()
g = re.sub(r'versionCode \d+', 'versionCode 3', g)
g = re.sub(r'versionName "[^"]*"', 'versionName "1.2"', g)
sig = ("android {\n    signingConfigs {\n        debug {\n            storeFile file('/tmp/de-debug.keystore')\n"
       "            storePassword 'android'\n            keyAlias 'androiddebugkey'\n            keyPassword 'android'\n        }\n    }\n")
assert g.count('android {') >= 1, 'android block not found'
g = g.replace('android {', sig, 1)
open(gp, 'w', encoding='utf-8').write(g)
print('android patched')
