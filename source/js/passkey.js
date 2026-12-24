/* Sign in with Face ID, Touch ID, a fingerprint or Windows Hello (a passkey). The phone keeps the key and does the face check;
   the server only gets a public key and a signed answer (loader c12). Emailed codes always keep working. */
(function (root) {
  'use strict';
  const CP = root.CP, U = CP.u, A = () => CP.app, $ = s => document.querySelector(s);
  const ua = () => navigator.userAgent, ipad = () => /iPad/.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const NAME = ipad() ? 'Face ID or Touch ID' : /iPhone/.test(ua()) ? 'Face ID' : /Macintosh/.test(ua()) ? 'Touch ID' : /Windows/.test(ua()) ? 'Windows Hello' : 'your fingerprint or face';
  const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(c => { s += String.fromCharCode(c); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  /* only where this device itself can check a face, a finger or its passcode */
  let can = null;
  const ready = () => can || (can = (async () => { try { return !!(root.PublicKeyCredential && navigator.credentials && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } })());
  const post = (p, o) => A().api(p, { method: 'POST', body: JSON.stringify(o || {}) });
  const fail = e => { const c = e && typeof e.code === 'string' ? e.code : '', n = e && e.name;   /* a browser error has a number there */
     return c === 'slow_down' ? 'Too many tries. Wait a little and try again.' : c === 'too_many' ? 'That is the most this account can have. Remove an old one first.' : c === 'no_passkey' ? 'That one was removed, or belongs to another account. Use an emailed code.' : c ? 'That did not work. Try again, or use an emailed code.'
    : n === 'InvalidStateError' ? 'It is already on for this device.' : n === 'NotAllowedError' || n === 'AbortError' ? null : n === 'TypeError' ? 'No connection. Try again when you have signal.' : 'This browser could not do it. Use an emailed code.'; };
  const must = r => { if (!r.ok) { const e = new Error(r.error || 'server'); e.code = r.error || 'server'; throw e; } return r; };

  async function signIn() {
    const o = must(await post('/api/auth/pkstart'));
    const c = await navigator.credentials.get({ publicKey: { challenge: unb(o.challenge), rpId: o.rpId, userVerification: 'required', timeout: 120000 } }), r = c.response;
    return must(await post('/api/auth/pkfinish', { id: b64(c.rawId), cdj: b64(r.clientDataJSON), ad: b64(r.authenticatorData), sig: b64(r.signature), uh: r.userHandle ? b64(r.userHandle) : '', device: A().device() }));
  }
  async function turnOn() {
    const o = must(await post('/api/me/passkey/start'));
    const c = await navigator.credentials.create({ publicKey: { challenge: unb(o.challenge), rp: { id: o.rpId, name: 'CrankPulse' }, user: { id: unb(o.uh), name: o.email, displayName: o.email },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], excludeCredentials: o.have.map(id => ({ type: 'public-key', id: unb(id) })),
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none', timeout: 120000 } });
    return must(await post('/api/me/passkey/add', { id: b64(c.rawId), cdj: b64(c.response.clientDataJSON), ao: b64(c.response.attestationObject), name: A().device() }));
  }

  /* ---------- the sign-in page ---------- */
  const button = () => '<button class="btn" id="siPk" style="display:none;margin-top:10px">Sign in with ' + NAME + '</button>';
  function bind(done, msg) {
    const b = $('#siPk'); ready().then(ok => { if (ok && b) b.style.display = ''; });
    if (b) b.onclick = () => { if (b.disabled) return; b.disabled = true; msg(''); signIn().then(done, e => { msg(fail(e) || 'Not signed in. If you have not turned this on yet, use an emailed code first.'); }).then(() => { b.disabled = false; }); };
  }

  /* ---------- after signing in with a code: offer it once ---------- */
  function offer(r) {
    const st = A().st(); if (r.passkey !== false || st.pkAsk === r.user.id) return;
    ready().then(ok => {
      if (!ok || !st.token || $('#sheet').style.display === 'flex') return; st.pkAsk = r.user.id; A().save(); $('#toast').style.display = 'none';   /* "Signed in" would cover the button */
      A().sheet('<h3>Use ' + NAME + ' next time?</h3><p>Then you can sign in without an emailed code, also from a new icon.</p><p class="dim">The check happens on your device. CrankPulse never sees your face or finger. Emailed codes keep working.</p><button class="btn pri" id="pkYes">Turn it on</button><p></p><button class="btn" id="pkNo">Not now</button>');
      $('#pkNo').onclick = A().closeSheet; $('#pkYes').onclick = () => go($('#pkYes'), A().closeSheet);
    });
  }
  function go(b, after) { if (b.disabled) return; b.disabled = true; turnOn().then(() => { after(); A().toast('On. Next time, sign in with ' + NAME, 4000); }, e => { b.disabled = false; A().toast(fail(e) || 'Not turned on', 4000); }); }

  /* ---------- Settings, Your data ---------- */
  const row = () => '<button class="item" id="sPk"><span class="l"><b>Sign in with ' + NAME + '</b><small>Instead of an emailed code</small></span><span class="r">›</span></button>';
  async function manage() {
    const ok = await ready(); let list;
    try { const r = await A().api('/api/me/passkey'); if (!r.list) throw 0; list = r.list; } catch (e) { return A().toast('This needs a connection. Try again in a minute', 4000); }
    const day = t => new Date(t).toLocaleDateString();
    A().sheet('<h3>Sign in with ' + NAME + '</h3><p class="dim">' + (list.length ? 'On for this account. On Apple devices, one covers every device that shares the same passwords.' : 'Off. Turn it on and you can sign in without an emailed code, also from a new icon.') + '</p>' +
      (list.length ? '<div class="list">' + list.map(p => '<div class="item"><span class="l"><b>' + U.esc(p.name) + '</b><small>Added ' + day(p.at) + (p.used ? ', used ' + day(p.used) : '') + '</small></span><button class="btn" style="width:auto;flex:none" data-pkx="' + U.esc(p.id) + '" aria-label="Remove ' + U.esc(p.name) + '">Remove</button></div>').join('') + '</div><p></p>' : '') +
      (ok ? '<button class="btn pri" id="pkOn">Turn on for this device</button><p></p>' : '<p>This browser or device cannot do it. On iPhone, use Safari or the Home Screen icon.</p>') + '<button class="btn" id="pkDone">Done</button>');
    $('#pkDone').onclick = A().closeSheet; if (ok) $('#pkOn').onclick = () => go($('#pkOn'), manage);
    document.querySelectorAll('[data-pkx]').forEach(b => { b.onclick = () => { b.disabled = true; post('/api/me/passkey/remove', { id: b.dataset.pkx }).then(must).then(() => { A().toast('Removed. You can delete it from your saved passwords too', 4000); return manage(); }).catch(() => { b.disabled = false; A().toast('Could not remove it. Try again in a minute', 4000); }); }; });
  }
  CP.passkey = { ready, button, bind, offer, row, manage, NAME };
})(typeof window !== 'undefined' ? window : globalThis);
