// Phone alert for a new order (Web Push). No order details are sent: the phone asks our own server for them, with the owner's login.
// KV: adm:vapid = our sending key (made here once), adm:push = the phones/computers that turned alerts on.
const HOSTS = /^https:\/\/([\w-]+\.)*(fcm\.googleapis\.com|jmt17\.google\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)\//;
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = t => new TextEncoder().encode(t);
export const okEndpoint = (env, e) => typeof e === 'string' && e.length < 1000 && (HOSTS.test(e) || (!!env.PUSH_TEST && e.startsWith(env.PUSH_TEST)));

export async function vapid(kv) {
  let v = await kv.get('adm:vapid', 'json');
  if (!v) {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    v = { pub: b64(await crypto.subtle.exportKey('raw', k.publicKey)), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
    await kv.put('adm:vapid', JSON.stringify(v));
  }
  return v;
}

// "vapid" header that proves the message comes from us
export async function header(v, endpoint) {
  const key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const h = b64(enc('{"typ":"JWT","alg":"ES256"}')) + '.' + b64(enc(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'mailto:annamalaiyaar280@gmail.com' })));
  return `vapid t=${h}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc(h)))}, k=${v.pub}`;
}
export const un = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...l) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
// Locks the text so that only that phone can read it (RFC 8291, aes128gcm)
export async function seal(text, p256dh, auth) {
  const ua = un(p256dh), me = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), pub = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const peer = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, me.privateKey, 256));
  const ikm = await hkdf(un(auth), shared, join(enc('WebPush: info\0'), ua, pub), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc('Content-Encoding: nonce\0'), 12);
  const ck = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, ck, join(enc(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, ct);
}

export const devices = async kv => ((await kv.get('adm:push', 'json')) || []).map(x => x.n || '');
// Sends the alert to every device. Returns { sent, failed }.
export async function sendAlerts(env, only) {
  const kv = env.UTR_KV, subs = (await kv.get('adm:push', 'json')) || [], list = only ? subs.filter(s => s.e === only) : subs;
  if (!list.length) return { sent: 0, failed: 0 };
  const v = await vapid(kv), key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  let sent = 0, failed = 0; const gone = [];
  for (const s of list) {
    try {
      const h = b64(enc('{"typ":"JWT","alg":"ES256"}')) + '.' + b64(enc(JSON.stringify({ aud: new URL(s.e).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'mailto:annamalaiyaar280@gmail.com' })));
      const sig = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc(h)));
      const r = await fetch(s.e, { method: 'POST', headers: { authorization: `vapid t=${h}.${sig}, k=${v.pub}`, ttl: '86400', urgency: 'high' } });
      if (r.ok) sent++; else { if (r.status === 404 || r.status === 410) gone.push(s.e); else { failed++; console.error('alert:', r.status, (await r.text()).slice(0, 120)); } }
    } catch (e) { failed++; console.error('alert:', e.message); }
  }
  if (gone.length) await kv.put('adm:push', JSON.stringify(subs.filter(s => !gone.includes(s.e))));
  return { sent, failed };
}
