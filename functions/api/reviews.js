// Reviews for the website. Only a customer whose order has the product can write one (checked with the order),
// and nothing is shown until the owner says yes on the Orders page.
import PRICES from '../../data/price.json';
import { ready, track } from './pay.js';
import { OPEN, PHOTO, photo } from '../_lib/reviews.js';
import { hex } from '../_lib/auth.js';

const json = (o, s = 200, c = 'no-store') => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': c } });
const rid = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/ +/g, ' ').trim().slice(0, n);
const WAIT = 5 * 864e5, MAXP = 3, MAXB = 450000, TRIES = 5;

// Delivered, or sent 2 days ago, or an order 5 days old (the owner may forget to mark it).
const mayWrite = r => r.s === 'delivered' || (r.s === 'shipped' && Date.now() - ((r.h || {}).shipped || 0) > 2 * 864e5) || (r.s !== 'cancelled' && r.s !== 'test' && Date.now() - r.ts > WAIT);
const codesOf = r => [...new Set(r.items.map(i => i.c))].filter(c => PRICES.items[c]).slice(0, 20);
const find = (env, b) => track(env, b.order ? { order: String(b.order) } : { id: b.id, phone: b.phone });

export async function onRequestGet({ request, env }) {
  const p = new URL(request.url).searchParams.get('p');
  if (!env.UTR_KV) return json({ list: [] });
  const list = (await env.UTR_KV.get(OPEN, { type: 'json', cacheTtl: 60 })) || [];
  if (p) return PHOTO.test(p) && list.some(x => x.ph.includes(p)) ? photo(env.UTR_KV, p) : new Response('', { status: 404 });
  return json({ list }, 200, 'public, max-age=60');
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
  const kv = env.UTR_KV;
  if (!kv || !ready(env)) return json({ error: 'off' }, 503);
  if (+(request.headers.get('content-length') || 0) > MAXP * MAXB + 20000) return json({ error: 'big' }, 413);
  const form = /^multipart\/form-data/.test(request.headers.get('content-type') || '');
  let b, files = [];
  try { if (form) { const f = await request.formData(); b = Object.fromEntries([...f].filter(x => typeof x[1] === 'string')); files = f.getAll('photo').filter(x => typeof x !== 'string'); } else b = await request.json(); }
  catch { return json({ error: 'body' }, 400); }
  try {
    const r = await find(env, b);
    if (!r.found) return json({ error: 'order' }, 404);
    if (!form) { // which products of this order can be reviewed?
      const items = await Promise.all(codesOf(r).map(async c => { const m = await kv.getWithMetadata(`rv:${r.id}:${c}`); return { c, done: !!m.value, s: (m.metadata || {}).s || '' }; }));
      return json({ ok: true, id: r.id, can: mayWrite(r), items: items.map(x => ({ c: x.c, done: x.done && x.s !== 'wait', sent: x.done })) });
    }
    const c = String(b.c || ''), st = +b.st;
    if (!codesOf(r).includes(c) || ![1, 2, 3, 4, 5].includes(st) || files.length > MAXP) return json({ error: 'input' }, 400);
    if (!mayWrite(r)) return json({ error: 'early' }, 409);
    const key = `rv:${r.id}:${c}`, old = await kv.getWithMetadata(key, 'json'), o = old.value;
    if (o && ((old.metadata || {}).s !== 'wait' || (o.n || 1) >= TRIES)) return json({ error: 'done' }, 409);
    const pics = [];
    for (const f of files) {
      const a = await f.arrayBuffer(), h = new Uint8Array(a, 0, Math.min(3, a.byteLength));
      if (a.byteLength > MAXB || h[0] !== 0xff || h[1] !== 0xd8 || h[2] !== 0xff) return json({ error: 'photo' }, 400);
      pics.push(a);
    }
    const ph = []; for (const a of pics) { const id = rid(16); await kv.put('rvp:' + id, a); ph.push(id); }
    const v = { i: o ? o.i : rid(6), c, st, tx: clean(b.tx, 600), nm: clean(b.nm, 30), ts: Date.now(), ph, n: ((o && o.n) || 0) + 1 };
    await kv.put(key, JSON.stringify(v), { metadata: { s: 'wait', ts: v.ts } });
    if (o) for (const p of o.ph) await kv.delete('rvp:' + p);
    return json({ ok: true });
  } catch (e) { console.error('review:', e.status || '', e.message); return json({ error: 'gateway' }, 502); }
}
