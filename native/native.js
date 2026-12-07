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
  var TTS = plug('TextToSpeech'), SR = plug('SpeechRecognition');

  /* ---- Google sign-in (native), used by the patched web code ---- */
  window.__deGoogleCred = async function () {
    var r = await FA.signInWithGoogle({ skipNativeAuth: true });
    var c = r && r.credential;
    if (!c || !c.idToken) throw new Error('no-google-token');
    return { id: c.idToken, ac: c.accessToken || undefined };
  };

  /* ================= speech: bundled neural audio + native TTS ================= */
  function norm(t) { return String(t == null ? '' : t).trim().toLowerCase().replace(/\s+/g, ' '); }
  function aliasOf(t) { var x = String(t).replace(/[.!?]+\s*$/, '').trim(); return norm(x); }

  var NEURAL = { voiceURI: 'de-neural', name: 'Daily English Neural (offline)', lang: 'en-US', localService: true, default: true };
  var DEVICE = { voiceURI: 'de-device', name: 'Device speech (Android)', lang: 'en-US', localService: true, default: false };
  var VOICES = [NEURAL, DEVICE];

  var audioIndex = null, audioReady = false;
  fetch('audio/index.json').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) {
    audioIndex = j || {}; audioReady = true;
  }).catch(function () { audioIndex = {}; audioReady = true; });

  var q = [], speaking = false, paused = false, cur = null; // cur: {audio, utt, kind}
  var GEN = 0;

  function fire(u, f, ev) { try { if (u && typeof u[f] === 'function') u[f](ev || { target: u }); } catch (e) {} }

  function next() {
    if (speaking || !q.length) return;
    var u = q.shift();
    var myGen = GEN;
    speaking = true; paused = false;
    var useNeural = !(u.voice && u.voice.voiceURI === 'de-device');
    var k = norm(u.text), fn = null;
    if (useNeural && audioIndex) fn = audioIndex[k] || audioIndex[aliasOf(u.text)] || null;
    if (fn) {
      var a = new Audio('audio/' + fn);
      cur = { audio: a, utt: u, kind: 'audio' };
      a.onended = function () { if (cur && cur.audio === a) finish(u, a, true); };
      a.onerror = function () { if (cur && cur.audio === a) { cur = null; speaking = false; speakNative(u, myGen); } };
      var rate = (typeof u.rate === 'number' && u.rate > 0) ? u.rate : 1;
      try { a.playbackRate = Math.min(2, Math.max(0.5, rate)); } catch (e) {}
      var pr = a.play();
      if (pr && pr.catch) pr.catch(function () { if (cur && cur.audio === a) { cur = null; speaking = false; speakNative(u, myGen); } });
      setTimeout(function () { if (cur && cur.audio === a && myGen === GEN) fire(u, 'onstart'); }, 0);
    } else {
      speakNative(u, myGen);
    }
  }
  function finish(u, a, ok) {
    cur = null; speaking = false;
    if (ok) fire(u, 'onend'); else fire(u, 'onerror', { error: 'audio-failed', target: u });
    setTimeout(next, 0);
  }
  function speakNative(u, myGen) {
    speaking = true;
    cur = { audio: null, utt: u, kind: 'tts' };
    var rate = (typeof u.rate === 'number' && u.rate > 0) ? u.rate : 1;
    setTimeout(function () { if (cur && cur.utt === u && myGen === GEN) fire(u, 'onstart'); }, 0);
    if (!TTS) { speaking = false; cur = null; fire(u, 'onerror', { error: 'not-supported', target: u }); setTimeout(next, 0); return; }
    TTS.speak({ text: String(u.text), lang: 'en-US', rate: rate, pitch: 1.0, volume: 1.0, category: 'ambient' })
      .then(function () { if (cur && cur.utt === u && myGen === GEN) finish(u, null, true); })
      .catch(function (e) { if (cur && cur.utt === u && myGen === GEN) { cur = null; speaking = false; fire(u, 'onerror', { error: 'synthesis-failed', target: u }); setTimeout(next, 0); } });
  }

  var synth = {
    getVoices: function () { return VOICES.slice(); },
    speak: function (u) { if (!u || !u.text) { fire(u, 'onerror', { error: 'not-supported', target: u }); return; } q.push(u); setTimeout(next, 0); },
    cancel: function () {
      GEN++; q = [];
      var c = cur; cur = null; speaking = false; paused = false;
      if (c) {
        if (c.audio) { try { c.audio.onended = null; c.audio.onerror = null; c.audio.pause(); } catch (e) {} }
        else if (TTS) { try { TTS.stop(); } catch (e) {} }
        fire(c.utt, 'onerror', { error: 'interrupted', target: c.utt });
      }
    },
    pause: function () { if (cur && cur.audio) { try { cur.audio.pause(); paused = true; } catch (e) {} } },
    resume: function () { if (cur && cur.audio && paused) { try { cur.audio.play(); paused = false; } catch (e) {} } },
    onvoiceschanged: null
  };
  Object.defineProperty(synth, 'speaking', { get: function () { return speaking; } });
  Object.defineProperty(synth, 'pending', { get: function () { return q.length > 0; } });
  Object.defineProperty(synth, 'paused', { get: function () { return paused; } });
  try { window.speechSynthesis = synth; } catch (e) { try { Object.defineProperty(window, 'speechSynthesis', { value: synth }); } catch (e2) {} }
  /* Android WebView has no Web Speech API, so the app's `new SpeechSynthesisUtterance(...)` threw and nothing was ever spoken */
  if (typeof window.SpeechSynthesisUtterance === 'undefined') {
    window.SpeechSynthesisUtterance = function (text) {
      this.text = (text === undefined || text === null) ? '' : String(text);
      this.lang = ''; this.volume = 1; this.rate = 1; this.pitch = 1; this.voice = null;
      this.onstart = null; this.onend = null; this.onerror = null; this.onboundary = null; this.onpause = null; this.onresume = null;
    };
  }

  /* ================= speech recognition (native) ================= */
  if (SR) {
    var DeSR = function () {
      this.lang = 'en-US'; this.interimResults = false; this.maxAlternatives = 1;
      this.onresult = null; this.onerror = null; this.onend = null; this.onstart = null;
      this._last = null; this._done = false; this._listeners = [];
    };
    DeSR.prototype._listen = function () {
      var self = this;
      try {
        SR.addListener('partialResults', function (d) { if (d && d.matches && d.matches.length) self._last = d.matches; }).then(function (h) { self._listeners.push(h); });
        SR.addListener('listeningState', function (d) { if (d && d.status === 'stopped') self._final(); }).then(function (h) { self._listeners.push(h); });
      } catch (e) {}
    };
    DeSR.prototype._unlisten = function () { this._listeners.forEach(function (h) { try { h.remove(); } catch (e) {} }); this._listeners = []; };
    DeSR.prototype._final = function (err) {
      if (this._done) return; this._done = true;
      this._unlisten();
      var self = this;
      setTimeout(function () {
        if (err) { if (self.onerror) self.onerror({ error: err }); }
        else if (self._last && self._last.length) {
          var alts = self._last.slice(0, self.maxAlternatives || 3).map(function (t, i) { return { transcript: t, confidence: i === 0 ? 0.9 : 0.5 }; });
          alts.isFinal = true;
          if (self.onresult) self.onresult({ resultIndex: 0, results: [alts] });
        } else if (self.onerror) self.onerror({ error: 'no-speech' });
        if (self.onend) self.onend();
      }, 0);
    };
    DeSR.prototype.start = function () {
      var self = this;
      this._done = false; this._last = null;
      SR.requestPermissions().then(function (p) {
        if (p && p.speechRecognition && p.speechRecognition !== 'granted') { self._final('not-allowed'); return; }
        self._listen();
        if (self.onstart) setTimeout(function () { self.onstart(); }, 0);
        SR.start({ language: self.lang || 'en-US', maxResults: Math.max(1, self.maxAlternatives || 3), partialResults: true, popup: false })
          .then(function (r) { if (r && r.matches && r.matches.length) self._last = self._last || r.matches; self._final(); })
          .catch(function (e) { self._final(e && /match|speech/i.test(String(e && e.message || e)) ? 'no-speech' : 'audio-capture'); });
      }).catch(function () { self._final('not-allowed'); });
    };
    DeSR.prototype.stop = function () { var self = this; try { SR.stop().then(function () { self._final(); }).catch(function () { self._final(); }); } catch (e) { self._final(); } };
    DeSR.prototype.abort = function () { this._last = null; try { SR.stop().catch(function () {}); } catch (e) {} this._final('aborted'); };
    window.SpeechRecognition = DeSR;
    window.webkitSpeechRecognition = DeSR;
  }

  /* ---- status bar ---- */
  try { if (SB) { SB.setStyle({ style: 'DARK' }); SB.setBackgroundColor({ color: '#0f1420' }); } } catch (e) {}

  /* ================= entry screen (sign in) ================= */
  var entryEl = null;
  var inerted = [];
  function lockBg(except) { var kids = document.body.children; for (var i = 0; i < kids.length; i++) { var k = kids[i]; if (k === except || k.tagName === 'SCRIPT' || k.inert) continue; k.inert = true; inerted.push(k); } }
  function unlockBg() { inerted.forEach(function (k) { try { k.inert = false; } catch (e) {} }); inerted = []; }
  function focusApp() { setTimeout(function () { var t = document.querySelector('.app-root h1,.app-root h2,.app-root'); if (!t) return; if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1'); try { t.focus({ preventScroll: true }); } catch (e) {} }, 200); }
  function hideEntry() { if (entryEl) { entryEl.remove(); entryEl = null; unlockBg(); focusApp(); } }
  function authErr(code) {
    var m = {
      'auth/invalid-email': 'כתובת האימייל לא תקינה.',
      'auth/user-disabled': 'החשבון הזה הושבת.',
      'auth/user-not-found': 'לא נמצא חשבון עם האימייל הזה. אפשר להירשם למטה.',
      'auth/wrong-password': 'הסיסמה לא נכונה.',
      'auth/invalid-credential': 'האימייל או הסיסמה לא נכונים.',
      'auth/email-already-in-use': 'כבר יש חשבון עם האימייל הזה. אפשר להיכנס.',
      'auth/weak-password': 'הסיסמה קצרה מדי. צריך לפחות 6 תווים.',
      'auth/too-many-requests': 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.',
      'auth/network-request-failed': 'אין חיבור לאינטרנט כרגע.',
      'auth/operation-not-allowed': 'כניסה באימייל עוד לא מופעלת. כרגע אפשר עם Google.'
    };
    return m[code] || 'משהו לא עבד. נסו שוב.';
  }
  function errLine(e) {
    var code = String((e && (e.code || e.errorCode)) || '').trim();
    var raw = String((e && e.message) || e || '').trim();
    var known = authErr(code);
    var detail = (code || raw || 'unknown').replace(/\s+/g, ' ').slice(0, 90);
    if (/cancel/i.test(code + raw)) return 'הכניסה עם Google בוטלה.';
    if (/referer|blocked|API_KEY/i.test(code + raw)) return 'הכניסה נחסמה בהגדרות המפתח של השרת. קוד: ' + detail;
    if (/no.?credential|NoCredential/i.test(code + raw) && !/auth\//.test(code)) return 'לא נמצא חשבון Google במכשיר. הוסיפו חשבון בהגדרות ונסו שוב. קוד: ' + detail;
    if (known.indexOf('משהו לא עבד') === 0) return 'הכניסה נכשלה. קוד שגיאה: ' + detail;
    return known;
  }
  function showEntry() {
    if (entryEl || sessionStorage.getItem('de.entry.guest')) return;
    var A = window.__deAuth;
    if (!A || !A.auth) return;
    var back = document.createElement('div'); back.className = 'de-entry';
    var d = document.createElement('div'); d.className = 'de-entry-card';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'de-en-t');
    d.innerHTML =
      '<img class="de-entry-logo" src="7-icon-512.png" alt="">' +
      '<h1 id="de-en-t">אנגלית יומי</h1>' +
      '<p class="de-entry-sub">כדי לשמור את ההתקדמות שלך בענן ולסנכרן בין מכשירים, כדאי להיכנס. אפשר גם להמשיך בלי חשבון.</p>' +
      '<button type="button" class="de-entry-google" id="de-en-google">כניסה עם Google</button>' +
      '<div class="de-entry-or" role="separator">או עם אימייל</div>' +
      '<label class="de-entry-lb" for="de-en-email">אימייל</label>' +
      '<input id="de-en-email" type="email" inputmode="email" autocomplete="email" dir="ltr">' +
      '<label class="de-entry-lb" for="de-en-pass">סיסמה</label>' +
      '<input id="de-en-pass" type="password" autocomplete="current-password" dir="ltr">' +
      '<button type="button" class="de-entry-primary" id="de-en-signin">כניסה</button>' +
      '<div class="de-entry-row">' +
      '<button type="button" class="de-entry-link" id="de-en-signup">יצירת חשבון חדש</button>' +
      '<button type="button" class="de-entry-link" id="de-en-reset">שכחתי את הסיסמה</button>' +
      '</div>' +
      '<p class="de-entry-msg" role="alert" aria-live="assertive" aria-atomic="true" id="de-en-msg"></p>' +
      '<button type="button" class="de-entry-guest" id="de-en-guest">המשך בלי חשבון</button>';
    back.appendChild(d); document.body.appendChild(back); entryEl = back; lockBg(back);
    var msg = d.querySelector('#de-en-msg');
    var busy = false;
    function ok() { sessionStorage.removeItem('de.entry.guest'); hideEntry(); }
    function fail(e) { busy = false; try { console.error('auth fail', e); } catch (x) {} msg.textContent = errLine(e); }
    function em() { return d.querySelector('#de-en-email').value.trim(); }
    function pw() { return d.querySelector('#de-en-pass').value; }
    d.querySelector('#de-en-google').onclick = function () {
      if (busy) return; busy = true; msg.textContent = 'רגע...';
      window.__deGoogleCred().then(function (c) {
        return A.signInWithCredential(A.auth, A.GoogleAuthProvider.credential(c.id, c.ac));
      }).then(ok).catch(function (e) { fail(e); });
    };
    d.querySelector('#de-en-signin').onclick = function () {
      if (busy) return;
      if (!em() || !pw()) { msg.textContent = 'כותבים אימייל וסיסמה.'; return; }
      busy = true; msg.textContent = 'רגע...';
      A.signInWithEmailAndPassword(A.auth, em(), pw()).then(ok).catch(fail);
    };
    d.querySelector('#de-en-signup').onclick = function () {
      if (busy) return;
      if (!em() || !pw()) { msg.textContent = 'כותבים אימייל וסיסמה, ואז יוצרים חשבון.'; return; }
      busy = true; msg.textContent = 'רגע...';
      A.createUserWithEmailAndPassword(A.auth, em(), pw()).then(ok).catch(fail);
    };
    d.querySelector('#de-en-reset').onclick = function () {
      if (busy) return;
      if (!em()) { msg.textContent = 'כותבים קודם את האימייל.'; return; }
      busy = true; msg.textContent = 'רגע...';
      A.sendPasswordResetEmail(A.auth, em()).then(function () { busy = false; msg.textContent = 'נשלח אימייל לאיפוס סיסמה.'; }).catch(fail);
    };
    d.querySelector('#de-en-guest').onclick = function () { sessionStorage.setItem('de.entry.guest', '1'); hideEntry(); };
    var hh1 = d.querySelector('#de-en-t'); hh1.setAttribute('tabindex', '-1'); setTimeout(function () { try { hh1.focus(); } catch (e) {} }, 150);
  }
  function maybeEntry() {
    var A = window.__deAuth;
    if (!A || !A.auth) return;
    try {
      A.onAuthStateChanged(A.auth, function (u) {
        if (u) { hideEntry(); }
        else if (!sessionStorage.getItem('de.entry.guest')) showEntry();
      });
    } catch (e) {}
  }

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
    dlg.remove(); dlg = null; unlockBg();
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
    back.appendChild(d); document.body.appendChild(back); dlg = back; lockBg(back);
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
      if (entryEl) { sessionStorage.setItem('de.entry.guest', '1'); hideEntry(); return; }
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
  function later() { clearTimeout(timer); timer = setTimeout(function () { ensureButton(); a11y(); if (entryEl) lockBg(entryEl); }, 250); }
  function start() {
    try { var stl = document.createElement('style'); stl.textContent = '[tabindex="-1"]:focus{outline:none}'; document.head.appendChild(stl); } catch (e) {}
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true, characterData: true });
    later();
    maybeEntry();
    if (!load().asked) setTimeout(function () { if (!entryEl) openDlg(); }, 6000);
    else if (load().on && LN) { LN.checkPermissions().then(function (p) { if (p.display === 'granted') schedule(load().h, load().m); }).catch(function () {}); }
    try { if (C.Plugins && C.Plugins.SplashScreen) C.Plugins.SplashScreen.hide(); } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
