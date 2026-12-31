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
