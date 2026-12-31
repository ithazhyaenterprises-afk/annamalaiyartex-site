// Orders page for the shop owner (/orders). Paid orders come straight from Razorpay, so none can be missed.
// Here we keep only: status, courier, tracking number, and orders added by hand (WhatsApp orders). Storage: KV "UTR_KV".
import PRICES from '../../data/price.json';
import { rzp, isTest, itemsOf, sheetData, STOCK_URL } from './pay.js';
import { hex, same, sign } from '../_lib/auth.js';
import { vapid, sendAlerts, okEndpoint, devices } from '../_lib/push.js';
import { KEY, decide, allReviews, photo } from '../_lib/reviews.js';
import { metaTest } from '../_lib/meta.js';
import { earn } from '../_lib/points.js';
import { TELLS, tellOrder, offerCount, sendOffer, offerTo, subOf } from '../_lib/customers.js';

// SHA-256 of the one-time code that lets the owner choose the password. New code = new hash here; the code itself is never stored.
const SETUP = '3a47ede45ac4375340f1ea82c65ae5051d09a202b971050a5cb5a83c55bbbb2a';
const SITE = 'https://annamalaiyartex.pages.dev', INDEXNOW = '259003f0ee6e87c5af75f7b0acf4fb77';
const STATES = ['new', 'packed', 'shipped', 'delivered', 'cancelled', 'test']; // test = our own trial order: kept in Razorpay, not shown or counted here. Set it back to 'new' to see it again
const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
const enc = new TextEncoder();
const sha = async t => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));
async function stretch(pw, salt) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 20000 }, k, 256));
}
const cookie = (v, age) => ({ 'set-cookie': `at_adm=${v}; Path=/api/orders; HttpOnly; Secure; SameSite=Strict; Max-Age=${age}` });
async function login(rec) { const end = Date.now() + 30 * 864e5; return cookie(end + '.' + await sign(rec, 'adm' + end), 30 * 86400); }
async function allowed(request, rec) {
  const m = (request.headers.get('cookie') || '').match(/(?:^|; )at_adm=(\d+)\.([0-9a-f]{64})/);
  return !!m && +m[1] > Date.now() && same(m[2], await sign(rec, 'adm' + m[1]));
}
const t = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

const withRates = (items, r) => { r = String(r || '').split(',').map(Number); return r.length === items.length && r.every(x => x > 0) ? items.map((i, k) => ({ ...i, r: r[k] })) : items; };

// Customers who pressed PAY in the last 7 days and did not finish. Comes from Razorpay each time; we do not store the customer again.
// KV "lft:<Razorpay order id>" keeps only a mark for 10 days: t = WhatsApp opened, x = taken off the list.
async function unpaid(env, days = 7) {
  const now = Date.now(), from = Math.floor(now / 1000) - days * 86400, wait = +(env.LEFT_MS || 1200000), all = [], bought = {}, marks = new Map(), seen = new Set(), out = [];
  const ph = v => String(v || '').replace(/\D/g, '').slice(-10), bk = (p, at) => { if (p) bought[p] = Math.max(bought[p] || 0, at); };
  for (let p = 0; p < 5; p++) { const l = (await rzp(env, `/orders?count=100&skip=${p * 100}&from=${from}`)).items || []; all.push(...l); if (l.length < 100) break; }
  let cur; do { const r = await env.UTR_KV.list({ prefix: 'lft:', cursor: cur }); r.keys.forEach(k => marks.set(k.name.slice(4), (k.metadata || {}).s)); cur = r.list_complete ? null : r.cursor; } while (cur);
  const hand = (await env.UTR_KV.list({ prefix: 'ord:AT' })).keys.filter(k => ((k.metadata || {}).ts || 0) >= from * 1000).slice(-50);
  for (const k of hand) { const v = await env.UTR_KV.get(k.name, 'json'); if (v) bk(ph(v.phone), k.metadata.ts); }
  const paid = o => o.amount_paid > 0 || o.status === 'paid';
  all.forEach(o => paid(o) && bk(ph((o.notes || {}).phone), o.created_at * 1000));
  for (const o of all.sort((a, b) => b.created_at - a.created_at)) {
    const n = o.notes || {}, p = ph(n.phone), ts = o.created_at * 1000, items = itemsOf(n);
    if (paid(o) || o.created_at < from || !/^AT\d{7}$/.test(o.receipt || '') || !/^[6-9]\d{9}$/.test(p) || !items.length || (bought[p] || 0) >= ts) continue;
    if (now - ts < wait) { seen.add(p); continue; } // may still be paying
    if (seen.has(p)) continue; seen.add(p); // one row for each customer: the latest try
    if (marks.get(o.id) === 'x') continue;
    out.push({ id: o.id, no: o.receipt, ts, amt: o.amount / 100, name: n.name || '', phone: p, pin: n.pincode || '', items: withRates(items, n.rates), tried: o.status === 'attempted', told: marks.get(o.id) === 't' });
  }
  return out;
}

async function list(env, days) {
  const out = [], from = Math.floor(Date.now() / 1000) - days * 86400;
  const st = new Map(); let cur;
  do { const r = await env.UTR_KV.list({ prefix: 'ord:', cursor: cur }); r.keys.forEach(k => st.set(k.name.slice(4), k.metadata || {})); cur = r.list_complete ? null : r.cursor; } while (cur);
  let more = false;
  for (let p = 0; p < 10; p++) {
    const l = (await rzp(env, `/orders?authorized=1&count=100&skip=${p * 100}&from=${from}`)).items || [];
    for (const o of l) {
      const n = o.notes || {};
      if (!/^AT\d{7}$/.test(o.receipt || '') || !(o.amount_paid > 0 || o.status === 'paid')) continue;
      if ((st.get(o.id) || {}).s === 'test') continue;
      out.push({ id: o.id, no: o.receipt, ts: o.created_at * 1000, amt: o.amount / 100, name: n.name || '', phone: n.phone || '', addr: n.address || '', pin: n.pincode || '', items: withRates(itemsOf(n), n.rates), gift: +n.gift || 0, gm: n.gift_msg || '', pts: +n.points || 0, got: earn(o.amount / 100 - (+n.gift || 0)), ...pick(st.get(o.id)) });
    }
    if (l.length < 100) break;
    more = p === 9;
  }
  const hand = [...st].filter(([k, m]) => /^AT\d{7}$/.test(k) && m.s !== 'test' && (m.ts || 0) >= from * 1000).slice(0, 300);
  for (const [k, m] of hand) { const v = await env.UTR_KV.get('ord:' + k, 'json'); if (v) out.push({ got: earn(v.amt), ...v, id: k, no: k, hand: true, ...pick(m) }); }
  return { orders: out.sort((a, b) => b.ts - a.ts), more };
}
const pick = m => ({ s: (m && m.s) || 'new', courier: (m && m.c) || '', track: (m && m.t) || '', w: (m && m.w) || '', a: (m && m.a) || '', h: (m && m.h) || {} });

// Price, stock, discount or name changed on the Orders page: send it to the Apps Script, which writes it in the Google Sheet.
// The change is signed; the script asks us (/api/pay, action "check") whether the signature is right before it writes.
async function changeSheet(env, rec, b) {
  const bad = () => json({ error: 'input' }, 400), num = (v, max) => (v === '' ? '' : /^\d{1,6}$/.test(String(v)) && +v <= max ? +v : null);
  const name = v => t(v, 120).replace(/^[=+\-@\s]+/, ''), rows = [];
  if (!Array.isArray(b.rows) || b.rows.length > 300) return bad();
  for (const r of b.rows) {
    const p = PRICES.items[r.c], x = { c: r.c }; if (!p) return bad();
    if (r.stock !== undefined) { x.stock = num(r.stock, 99999); x.was = t(r.was, 12); if (x.stock === null) return bad(); }
    if (r.price !== undefined) { x.price = num(r.price, 500000); if (x.price === null || x.price === 0 || p.r) return bad(); }
    if (r.disc !== undefined) { x.disc = num(r.disc, 89); if (x.disc === null) return bad(); }
    if (r.n !== undefined) { x.n = name(r.n); if (!x.n) return bad(); }
    if (r.ta !== undefined) x.ta = name(r.ta);
    x.add = { g: name(r.g), n: name(r.dn) }; // used only when the product has no row yet
    rows.push(x);
  }
  const set = {}; for (const k of ['s', 'v']) if (b.set && b.set[k] !== undefined) { set[k] = num(b.set[k], 89); if (set[k] === null) return bad(); }
  if (!rows.length && !Object.keys(set).length) return bad();
  // plain ASCII, so no letter can change on the way and break the signature
  const edit = JSON.stringify({ t: Date.now(), rows, set }).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  try {
    const r = await fetch(env.STOCK_URL || STOCK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ edit, sig: await sign(rec, 'edit' + edit) }) });
    const j = await r.json();
    return j.ok ? json({ ok: true, done: j.done, clash: j.clash || [] }) : json({ error: 'sheet', why: j.why || '' }, 502);
  } catch (e) { console.error('sheet:', e.message); return json({ error: 'sheet', why: 'network' }, 502); }
}

export async function onRequestGet({ request, env }) {
  if (!env.UTR_KV) return json({ error: 'storage' }, 503);
  const rec = await env.UTR_KV.get('adm:pw', 'json');
  if (!rec) return json({ error: 'setup' }, 401);
  if (!(await allowed(request, rec))) return json({ error: 'login' }, 401);
  const P = new URL(request.url).searchParams;
  // products with 2 or fewer left; only rows with a number in the Stock column are known
  if (P.get('stock')) { const S = await sheetData(env), all = [...S.rows].filter(x => x[1].stock != null); return json({ ok: S.ok, counted: all.length, low: all.filter(x => x[1].stock <= 2).map(x => ({ c: x[0], n: x[1].stock })).sort((a, b) => a.n - b.n || a.c.localeCompare(b.c)) }); }
  if (P.get('left')) { try { return json({ left: isTest(env) ? [] : await unpaid(env) }); } catch (e) { console.error('left:', e.status || '', e.message); return json({ error: 'gateway' }, 502); } }
  if (P.get('offers')) return json({ n: await offerCount(env.UTR_KV), last: await env.UTR_KV.get('adm:offer', 'json') });
  if (P.get('reviews')) return json(await allReviews(env.UTR_KV));
  if (P.get('rphoto')) return photo(env.UTR_KV, P.get('rphoto'));
  const days = Math.min(180, Math.max(1, +P.get('days') || 30));
  try { return json({ ...(await list(env, days)), dev: await devices(env.UTR_KV), help: await env.UTR_KV.get('adm:help', 'json'), test: isTest(env), now: Date.now() }); }
  catch (e) { console.error('orders:', e.status || '', e.message); return json({ error: 'gateway', why: e.status || 'network' }, 502); }
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
  if (!env.UTR_KV) return json({ error: 'storage' }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: 'body' }, 400); }
  const kv = env.UTR_KV, rec = await kv.get('adm:pw', 'json');
  const ip = 'adm:f:' + (await sha(request.headers.get('cf-connecting-ip') || 'x')).slice(0, 16);

  if (b.action === 'setup' || b.action === 'login') {
    const f = +(await kv.get(ip)) || 0;
    if (f >= 8) return json({ error: 'wait' }, 429);
    const miss = async e => { await kv.put(ip, String(f + 1), { expirationTtl: 900 }); return json({ error: e }, 401); };
    if (b.action === 'setup') {
      const setup = env.SETUP_HASH || SETUP;
      if (rec && rec.used === setup) return json({ error: 'used' }, 409);
      if (!same(await sha(String(b.code || '')), setup)) return miss('code');
      const pw = String(b.password || ''); if (pw.length < 8 || pw.length > 100) return json({ error: 'short' }, 400);
      const salt = hex(crypto.getRandomValues(new Uint8Array(16))), n = { salt, hash: await stretch(pw, salt), key: hex(crypto.getRandomValues(new Uint8Array(32))), used: setup };
      await kv.put('adm:pw', JSON.stringify(n));
      return json({ ok: true }, 200, await login(n));
    }
    if (!rec) return json({ error: 'setup' }, 401);
    if (!same(await stretch(String(b.password || '').slice(0, 100), rec.salt), rec.hash)) return miss('password');
    return json({ ok: true }, 200, await login(rec));
  }
  if (b.action === 'logout') return json({ ok: true }, 200, cookie('', 0));
  if (!rec || !(await allowed(request, rec))) return json({ error: 'login' }, 401);

  if (b.action === 'sheet') return changeSheet(env, rec, b);
  if (b.action === 'review') {
    if (!KEY.test(b.k || '') || !['ok', 'no', 'del'].includes(b.s)) return json({ error: 'input' }, 400);
    const v = await decide(kv, b.k, b.s, b.re == null ? null : t(b.re, 400));
    return v ? json({ ok: true, review: v }) : json({ error: 'gone' }, 404);
  }

  // the person customers can call about a problem; shown only to someone who has an order (action "track" in pay.js)
  if (b.action === 'help') {
    const n = t(b.name, 60), p = t(b.phone, 20).replace(/\D/g, '').slice(-10);
    if (!n || !/^[6-9]\d{9}$/.test(p)) return json({ error: 'input' }, 400);
    await kv.put('adm:help', JSON.stringify({ n, p })); return json({ ok: true, help: { n, p } });
  }
  if (b.action === 'push-key') return json({ key: (await vapid(kv)).pub });
  if (b.action === 'push-on' || b.action === 'push-off') {
    if (!okEndpoint(env, b.endpoint)) return json({ error: 'input' }, 400);
    if (b.action === 'push-on' && (await vapid(kv)).pub !== b.key) return json({ error: 'again' }, 409);
    const L = ((await kv.get('adm:push', 'json')) || []).filter(x => x.e !== b.endpoint);
    if (b.action === 'push-on') L.push({ e: b.endpoint, ts: Date.now(), n: t(b.name, 20) });
    await kv.put('adm:push', JSON.stringify(L.slice(-10)));
    return json({ ok: true });
  }
  if (b.action === 'push-test') return json(await sendAlerts(env, String(b.endpoint || '-')));

  if (b.action === 'set') {
    const ids = Array.isArray(b.ids) ? b.ids.slice(0, 40) : [];
    if (!ids.length || !STATES.includes(b.s) || ids.some(x => !/^(order_\w{6,40}|AT\d{7})$/.test(x))) return json({ error: 'input' }, 400);
    const now = Date.now(), nos = Array.isArray(b.nos) ? b.nos : [], told = [];
    await Promise.all(ids.map(async (id, k) => {
      const r = await kv.getWithMetadata('ord:' + id), m = r.metadata || {};
      const h = { ...(m.h || {}) }; h[b.s] = h[b.s] && m.s === b.s ? h[b.s] : now;
      STATES.slice(STATES.indexOf(b.s) + 1).forEach(x => delete h[x]);
      const n = { ...m, s: b.s, h, c: b.courier != null ? t(b.courier, 40) : m.c || '', t: b.track != null ? t(b.track, 40) : m.t || '' };
      const upto = v => [...(v || '')].filter(x => 'psd'.indexOf(x) < STATES.indexOf(b.s)).join('');
      if (m.w) n.w = upto(m.w);
      // a = steps the customer already got as a message on the phone (only customers who asked for it)
      n.a = b.s === 'cancelled' ? m.a || '' : upto(m.a);
      const up = STATES.indexOf(b.s) > STATES.indexOf(m.s || 'new'), no = String(nos[k] || '');
      if (TELLS.includes(b.s) && up && !n.a.includes(b.s[0]) && /^AT\d{7}$/.test(no)) {
        try { if (await tellOrder(env, id, b.s, { no, courier: n.c, track: n.t })) { n.a += b.s[0]; told.push(id); } } catch (e) { console.error('tell:', e.message); }
      }
      await kv.put('ord:' + id, r.value || '{}', { metadata: n });
    }));
    return json({ ok: true, at: now, told });
  }
  // WhatsApp was opened for this customer: p = packed, s = shipped, d = delivered
  if (b.action === 'told') {
    if (!/^(order_\w{6,40}|AT\d{7})$/.test(b.id) || !['packed', 'shipped', 'delivered'].includes(b.s)) return json({ error: 'input' }, 400);
    const r = await kv.getWithMetadata('ord:' + b.id), m = r.metadata || {}, w = m.w || '', x = b.s[0];
    if (!w.includes(x)) await kv.put('ord:' + b.id, r.value || '{}', { metadata: { ...m, w: w + x } });
    return json({ ok: true });
  }
  // Tells Bing (and the search engines that work with it, such as Yandex and Naver) which pages we have: IndexNow.
  // The key is meant to be public: the file /<key>.txt on our website proves that the request is ours.
  if (b.action === 'meta-test') return json(await metaTest(env, request, b.code));
  if (b.action === 'indexnow') {
    const here = new URL(request.url).origin, urls = [];
    for (const f of ['sitemap.xml', 'sitemap-products.xml']) { const r = await env.ASSETS.fetch(new URL('/' + f, here)); if (r.ok) urls.push(...[...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(u => u.startsWith(SITE + '/'))); }
    if (!urls.length) return json({ error: 'empty' }, 500);
    // the engines share the list with each other; Cloudflare's shared address is sometimes refused (429), so try the next one
    const body = JSON.stringify({ host: SITE.slice(8), key: INDEXNOW, keyLocation: `${SITE}/${INDEXNOW}.txt`, urlList: [...new Set(urls)].slice(0, 10000) }), tried = [];
    for (const to of env.INDEXNOW_URL ? [env.INDEXNOW_URL] : ['https://www.bing.com/indexnow', 'https://api.indexnow.org/indexnow', 'https://yandex.com/indexnow', 'https://searchadvisor.naver.com/indexnow', 'https://search.seznam.cz/indexnow']) {
      try { const r = await fetch(to, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body }); tried.push(new URL(to).host + ' ' + r.status); if (r.ok) return json({ ok: true, pages: urls.length, tried }); } catch (e) { tried.push(new URL(to).host + ' ' + e.message); }
    }
    return json({ ok: false, pages: urls.length, tried });
  }
  // Offer message to every customer who asked for offers. "me" = only this phone, to look at it first.
  if (b.action === 'offer') {
    const msg = { t: t(b.t, 60), b: t(b.b, 160), u: /^\/(#c=[\w-]{1,30}|#page=pongal|p\/AT-[A-Z0-9]{2,4}-\d{1,4})?$/.test(b.u || '') ? b.u : '/', g: 'offer' };
    if (/^\/?img\/[\w./-]{1,120}\.jpg$/.test(b.i || '') && !b.i.includes('..')) msg.i = '/' + b.i.replace(/^\//, '');
    if (msg.t.length < 3 || msg.b.length < 3) return json({ error: 'input' }, 400);
    if (b.me) { const s = subOf(env, b.me); return s ? json({ ok: true, sent: (await offerTo(env, s, msg)) === 'ok' ? 1 : 0 }) : json({ error: 'input' }, 400); }
    const r = await sendOffer(env, msg, b.cursor ? String(b.cursor).slice(0, 600) : null), n = Math.max(0, Math.min(1e6, +b.sent || 0)) + r.sent;
    if (!r.cursor) await kv.put('adm:offer', JSON.stringify({ t: msg.t, b: msg.b, u: msg.u, ts: Date.now(), sent: n }));
    return json({ ok: true, ...r });
  }
  if (b.action === 'left') {
    if (!/^order_\w{6,40}$/.test(b.id) || !['t', 'x'].includes(b.s)) return json({ error: 'input' }, 400);
    await kv.put('lft:' + b.id, '', { metadata: { s: b.s }, expirationTtl: 864000 }); return json({ ok: true });
  }
  if (b.action === 'add') {
    const no = 'AT' + Date.now().toString().slice(-7), o = { ts: Date.now(), amt: Math.max(0, Math.round(+b.amt || 0)), name: t(b.name, 80), phone: t(b.phone, 20).replace(/\D/g, '').slice(-10), addr: t(b.addr, 300), pin: t(b.pin, 6), items: String(b.items || '').toUpperCase().split(/[\n,;]+/).map(x => t(x, 60)).filter(Boolean).slice(0, 40).map(x => { const m = x.match(/^(.*?)(?:\s*X\s*(\d{1,3}))?$/); return { c: m[1].trim(), z: '', q: +(m[2] || 1) }; }) };
    if (!o.name || !/^[6-9]\d{9}$/.test(o.phone) || o.addr.length < 8 || !/^[1-9]\d{5}$/.test(o.pin) || !o.items.length) return json({ error: 'input' }, 400);
    await kv.put('ord:' + no, JSON.stringify(o), { metadata: { s: 'new', ts: o.ts } });
    return json({ ok: true, no });
  }
  return json({ error: 'action' }, 400);
}
