// The customer pressed "Send me order updates" or "Send me offers" on the website.
import { rzp } from './pay.js';
import { hex } from '../_lib/auth.js';
import { vapid } from '../_lib/push.js';
import { subOf, hid } from '../_lib/customers.js';

const json = (o, s = 200, c = 'no-store') => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': c } });

export async function onRequestGet({ env }) {
  if (!env.UTR_KV) return json({ error: 'off' }, 503);
  return json({ key: (await vapid(env.UTR_KV)).pub }, 200, 'public, max-age=3600');
}
// 60 presses an hour from one connection. Kept in Cloudflare's cache, so it costs no storage writes.
async function tooMany(request) {
  try {
    const ip = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(request.headers.get('cf-connecting-ip') || 'x'))).slice(0, 20);
    const k = new Request(`${new URL(request.url).origin}/api/push/limit/${ip}/${Math.floor(Date.now() / 36e5)}`), c = caches.default, n = +(await c.match(k).then(r => (r ? r.text() : 0))) || 0;
    if (n >= 60) return true;
    await c.put(k, new Response(String(n + 1), { headers: { 'cache-control': 'max-age=3600' } }));
  } catch { }
  return false;
}
export async function onRequestPost({ request, env }) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
  const kv = env.UTR_KV; if (!kv) return json({ error: 'off' }, 503);
  if (+(request.headers.get('content-length') || 0) > 4000) return json({ error: 'input' }, 413);
  let b; try { b = await request.json(); } catch { return json({ error: 'body' }, 400); }
  const s = subOf(env, b || {}); if (!s) return json({ error: 'input' }, 400);
  if (!(b.offers === false && b.order === undefined) && await tooMany(request)) return json({ error: 'wait' }, 429);
  const h = await hid(s.e), old = (await kv.getWithMetadata('cp:' + h)).metadata || {}, f = b.offers === undefined ? old.f || 0 : b.offers ? 1 : 0;
  if (b.order !== undefined) {
    // the Razorpay order id is known only to the phone that placed the order, and the order must be paid
    if (!/^order_\w{6,40}$/.test(b.order)) return json({ error: 'input' }, 400);
    let o; try { o = await rzp(env, '/orders/' + b.order); } catch (e) { return json({ error: e.status === 400 ? 'order' : 'gateway' }, e.status === 400 ? 404 : 502); }
    if (!(o.amount_paid > 0 || o.status === 'paid')) return json({ error: 'order' }, 404);
    const L = ((await kv.get('cpo:' + b.order, 'json')) || []).filter(x => x !== h); L.push(h);
    await kv.put('cpo:' + b.order, JSON.stringify(L.slice(-3)), { expirationTtl: 90 * 86400 });
  } else if (b.offers === undefined) return json({ error: 'input' }, 400);
  if (b.offers === false && b.order === undefined && !old.e) return json({ ok: true, offers: false });
  if (old.e !== s.e || old.p !== s.p || old.a !== s.a || old.l !== s.l || (old.f || 0) !== f) await kv.put('cp:' + h, '', { metadata: { ...s, f, ts: old.ts || Date.now() } });
  return json({ ok: true, offers: !!f });
}
