/* Native (Android app) extras for Daily English. Does nothing in a normal browser. */
(function () {
  var C = window.Capacitor;
  var native = !!(C && C.isNativePlatform && C.isNativePlatform());
  window.__deNative = native;
  if (!native) return;

  function plug(n) {
    try { return (C.Plugins && C.Plugins[n]) || C.registerPlugin(n); } catch (e) { return null; }
  }
  var LN = plug('LocalNotifications'), App = plug('App'), SB = plug('StatusBar'), FA = plug('FirebaseAuthentication');

  /* ---- Google sign-in (native), used by the patched web code ---- */
  window.__deGoogleCred = async function () {
    var r = await FA.signInWithGoogle({ skipNativeAuth: true });
    var c = r && r.credential;
    if (!c || !c.idToken) throw new Error('no-google-token');
    return { id: c.idToken, ac: c.accessToken || undefined };
  };

  /* ---- status bar ---- */
  try { if (SB) { SB.setStyle({ style: 'DARK' }); SB.setBackgroundColor({ color: '#0f1420' }); } } catch (e) {}

  /* ---- reminders ---- */
  var KEY = 'de.native.v1';
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  async function schedule(h, m) {
    try { await LN.cancel({ notifications: [{ id: 1 }] }); } catch (e) {}
    await LN.schedule({ notifications: [{
      id: 1,
      title: 'אנגלית יומי',
      body: 'הגיע הזמן לתרגול של היום. כמה דקות ודי.',
      smallIcon: 'ic_stat_icon',
      schedule: { on: { hour: h, minute: m }, allowWhileIdle: true }
    }] });
  }
  async function enable(h, m) {
    if (!LN) return 'missing';
    var p = await LN.checkPermissions();
    if (p.display !== 'granted') p = await LN.requestPermissions();
    if (p.display !== 'granted') return 'denied';
    await schedule(h, m);
    return 'ok';
  }
  async function disable() {
    try { await LN.cancel({ notifications: [{ id: 1 }] }); } catch (e) {}
  }

  var dlg = null, lastFocus = null;
  function closeDlg() {
    if (!dlg) return;
    dlg.remove(); dlg = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function openDlg() {
    if (dlg) return;
    lastFocus = document.activeElement;
    var st = load();
    var h = st.h == null ? 19 : st.h, m = st.m == null ? 0 : st.m;
    var back = document.createElement('div'); back.className = 'de-back';
    var d = document.createElement('div'); d.className = 'de-dlg';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'de-t');
    d.innerHTML = '<h2 id="de-t">תזכורת יומית</h2>' +
      '<p>אפשר לקבל התראה פעם ביום, כדי לא לשכוח לתרגל. ההתראה נשלחת מהמכשיר, בלי אינטרנט.</p>' +
      '<label for="de-time">באיזו שעה להזכיר?</label>' +
      '<input id="de-time" type="time" value="' + pad(h) + ':' + pad(m) + '">' +
      '<p class="de-msg" role="status" aria-live="polite" id="de-msg">' + (st.on ? 'התזכורת פעילה ב-' + pad(h) + ':' + pad(m) + '.' : 'התזכורת כבויה.') + '</p>' +
      '<button type="button" class="de-primary" id="de-on">הפעלת תזכורת</button>' +
      '<button type="button" id="de-off">כיבוי תזכורת</button>' +
      '<button type="button" id="de-close">סגירה</button>';
    back.appendChild(d); document.body.appendChild(back); dlg = back;
    var msg = d.querySelector('#de-msg');
    d.querySelector('#de-on').onclick = async function () {
      var v = d.querySelector('#de-time').value || '19:00';
      var hh = parseInt(v.split(':')[0], 10), mm = parseInt(v.split(':')[1], 10);
      msg.textContent = 'רגע...';
      try {
        var r = await enable(hh, mm);
        if (r === 'ok') { save({ asked: true, on: true, h: hh, m: mm }); msg.textContent = 'התזכורת הופעלה ל-' + pad(hh) + ':' + pad(mm) + '.'; }
        else if (r === 'denied') { save({ asked: true, on: false, h: hh, m: mm }); msg.textContent = 'לא אושרו התראות. אפשר לאשר בהגדרות הטלפון: אפליקציות, אנגלית יומי, התראות.'; }
        else { msg.textContent = 'ההתראות לא זמינות במכשיר הזה.'; }
      } catch (e) { msg.textContent = 'לא הצלחתי להפעיל את התזכורת.'; }
    };
    d.querySelector('#de-off').onclick = async function () {
      await disable(); var s = load(); s.on = false; s.asked = true; save(s); msg.textContent = 'התזכורת כובתה.';
    };
    d.querySelector('#de-close').onclick = closeDlg;
    back.addEventListener('click', function (ev) { if (ev.target === back) closeDlg(); });
    d.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeDlg(); });
    setTimeout(function () { var b = d.querySelector('#de-on'); if (b) b.focus(); }, 50);
  }

  function ensureButton() {
    if (document.querySelector('.de-remind-btn')) return;
    var panel = document.querySelector('.cloud-panel');
    if (!panel) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'de-remind-btn';
    b.textContent = '🔔 תזכורת יומית';
    b.setAttribute('aria-label', 'תזכורת יומית והתראות');
    b.onclick = openDlg;
    panel.appendChild(b);
  }

  /* ---- Android back button ---- */
  try {
    if (App) App.addListener('backButton', function () {
      if (dlg) { closeDlg(); return; }
      var btns = document.querySelectorAll('.app-root button');
      for (var i = 0; i < btns.length; i++) {
        var t = (btns[i].textContent || '').trim();
        if (/^(←|→)?\s*(חזרה|חזור|סגירה)/.test(t) && !btns[i].disabled) { btns[i].click(); return; }
      }
      var tog = document.querySelector('.cloud-toggle[aria-expanded="true"]');
      if (tog) { tog.click(); return; }
      App.minimizeApp();
    });
  } catch (e) {}

  /* ---- screen reader helpers ---- */
  var LATIN = /^[A-Za-z0-9\s.,!?'"\-:;()\/&%+]*$/;
  function a11y() {
    var els = document.querySelectorAll('button,[role=button],a,input,select,textarea');
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      if (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby')) continue;
      if ((e.textContent || '').trim()) continue;
      if (e.labels && e.labels.length) continue;
      var l = e.getAttribute('title') || e.getAttribute('placeholder') || e.getAttribute('name');
      if (l) e.setAttribute('aria-label', l);
    }
    var imgs = document.querySelectorAll('img:not([alt])');
    for (var j = 0; j < imgs.length; j++) imgs[j].setAttribute('alt', '');
    var r = document.querySelector('.app-root');
    if (r && !r.getAttribute('role')) r.setAttribute('role', 'main');
    var leaves = document.querySelectorAll('.app-root *');
    for (var k = 0; k < leaves.length; k++) {
      var n = leaves[k];
      if (n.children.length || n.hasAttribute('lang')) continue;
      var tx = (n.textContent || '').trim();
      if (tx.length > 1 && /[A-Za-z]{2}/.test(tx) && LATIN.test(tx)) n.setAttribute('lang', 'en');
    }
  }
  var timer = null;
  function later() { clearTimeout(timer); timer = setTimeout(function () { ensureButton(); a11y(); }, 250); }
  function start() {
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
    later();
    if (!load().asked) setTimeout(openDlg, 2500);
    else if (load().on && LN) { LN.checkPermissions().then(function (p) { if (p.display === 'granted') schedule(load().h, load().m); }).catch(function () {}); }
    try { if (C.Plugins && C.Plugins.SplashScreen) C.Plugins.SplashScreen.hide(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
