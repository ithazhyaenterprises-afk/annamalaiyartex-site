// Razorpay payments. Secrets in Cloudflare (Pages project > Settings > Variables and secrets):
//   RZP_KEY_ID, RZP_KEY_SECRET. Until both exist the site keeps using UPI + UTR.
// The amount is always worked out here from data/price.json + the Google Sheet, never taken from the browser.
import PRICES from '../../data/price.json';
import COURIERS from '../../data/couriers.json';
import { sendAlerts } from '../_lib/push.js';
import { metaKeep, metaSale } from '../_lib/meta.js';
import { same, sign } from '../_lib/auth.js';
import { RULE, earn, most, keyOf, balance, book } from '../_lib/points.js';
// Google Apps Script web app of the stock Sheet (tools/stock_script.gs). It lowers the Stock number after a paid order.
export const STOCK_URL = 'https://script.google.com/macros/s/AKfycbwBvwGfc06oFcRa7FbF-VbRhef9YOZcrWvY1BFvQzrCO-SS_8O9paVtqVSGni91nmMRHg/exec';

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
// The two values may have been pasted in the wrong boxes, or as a whole line of the key file: pick the right part of each.
function keys(env) {
  const a = String(env.RZP_KEY_ID || ''), b = String(env.RZP_KEY_SECRET || ''), rx = /rzp_(?:live|test)_[A-Za-z0-9]+/;
  const id = ((a.match(rx) || b.match(rx)) || [''])[0];
  const left = t => (t.replace(new RegExp(rx, 'g'), ' ').match(/[A-Za-z0-9]{16,64}/g) || [])[0] || '';
  return { id, secret: left(b) || left(a) };
}
export const ready = env => { const k = keys(env); return !!(k.id && k.secret); };
export const isTest = env => /^rzp_test_/.test(keys(env).id);

export async function rzp(env, path, body) {
  const r = await fetch((env.RZP_BASE || 'https://api.razorpay.com/v1') + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: 'Basic ' + btoa(keys(env).id + ':' + keys(env).secret), 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((j.error && j.error.description) || 'razorpay ' + r.status); e.status = r.status; throw e; }
  return j;
}

function csv(t) {
  const R = []; let r = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; r.push(f); R.push(r); r = []; f = ''; }
    else f += c;
  }
  if (f || r.length) { r.push(f); R.push(r); }
  return R;
}
const pct = v => { v = String(v || '').trim(); if (!v) return null; let n = parseFloat(v.replace(/[^\d.]/g, '')); if (isNaN(n)) return null; if (!/%/.test(v) && n > 0 && n < 1) n *= 100; return n; };

// Same rules as the website: Sheet price, row discount, Settings discount, offer dates.
export async function sheetData(env) {
  const base = env.SHEET_BASE || `https://docs.google.com/spreadsheets/d/${PRICES.sheet}/gviz/tq`;
  const get = async q => { const r = await fetch(`${base}?tqx=out:csv${q}&t=${Math.floor(Date.now() / 20000)}`, { cf: { cacheTtl: 30 } }); if (!r.ok) throw new Error('sheet'); return csv(await r.text()); };
  const out = { rows: new Map(), v: 0, s: 0, ok: false };
  try {
    const [st, rows] = await Promise.all([get('&sheet=Settings').catch(() => []), get('&headers=1')]);
    st.forEach(r => { const k = (r[0] || '').toLowerCase(); if (!/discount/.test(k)) return; const v = pct(r[1]); if (v == null) return; if (/vesti|dhoti|shirt/.test(k)) out.v = v; else if (/saree/.test(k)) out.s = v; });
    const h = (rows.shift() || []).map(x => x.trim().toLowerCase()), col = (...n) => h.findIndex(x => n.some(k => x === k || x.startsWith(k)));
    const cc = col('code'), cs = col('stock', 'inventory'), cp = col('price'), cd = col('discount', 'offer');
    if (cc >= 0) rows.forEach(r => {
      const key = (r[cc] || '').trim().toUpperCase(); if (!key) return;
      const pr = cp >= 0 ? parseFloat((r[cp] || '').replace(/[^\d.]/g, '')) : NaN, sv = cs >= 0 ? (r[cs] || '').trim() : '';
      out.rows.set(key, { price: pr > 0 ? pr : 0, stock: sv !== '' && !isNaN(+sv) ? Math.max(0, Math.floor(+sv)) : null, d: cd > 0 ? pct(r[cd]) : null });
    });
    out.ok = out.rows.size >= 5;
  } catch (e) { /* Sheet not reachable: use the prices built into the site */ }
  return out;
}

// The price rule, used for payments, product pages (/p/...) and the product list for Google (/products.txt).
export const offerNow = env => { const o = PRICES.offer, now = env.NOW ? Date.parse(env.NOW) : Date.now(); return o && now >= Date.parse(o.start) && now < Date.parse(o.end) ? o : null; };
export function rate(code, z, S, on) {
  const p = PRICES.items[code], row = S.rows.get(code), b = p.r && p.r.find(x => +(z || p.a) >= x[0] && +(z || p.a) <= x[1]);
  const base = b ? b[2] : (row && row.price) || p.b, d0 = Math.max((row && row.d != null ? row.d : p.k === 'v' ? S.v : p.k === 'c' ? 0 : S.s) || 0, on), d = d0 > 0 && d0 < 90 ? d0 : 0;
  return { base, each: d ? Math.round(base * (1 - d / 100)) : base, gone: S.ok && !!p.h && !row, stock: row ? row.stock : null };
}

async function priceCart(items, env) {
  if (!Array.isArray(items) || !items.length || items.length > 60) throw new Error('items');
  const S = await sheetData(env), on = (offerNow(env) || { pct: 0 }).pct;
  let sum = 0; const lines = [], rates = [], used = {};
  for (const i of items) {
    const code = String(i.c || '').toUpperCase(), q = Math.floor(+i.q), p = PRICES.items[code];
    if (!p || !(q > 0 && q <= 100)) throw new Error('items');
    const z = String(i.z || '').slice(0, 6), { base, each, gone, stock } = rate(code, z, S, on);
    if (gone) throw new Error('gone');
    used[code] = (used[code] || 0) + q;
    if (stock != null && used[code] > stock) throw new Error('stock');
    if (!(base > 0)) throw new Error('price');
    sum += each * q; rates.push(each);
    lines.push(`${code}${z ? ' ' + (p.k === 'c' ? 'Age ' : 'Size ') + z.replace(/[^\w.-]/g, '') : ''} x${q}`);
  }
  return { sum, text: lines.join('; '), rates: rates.join(',') };
}

// "AT-KDS-01 Age 1 x2; AT-SFS-01 x1" -> list
export const itemsOf = n => ['items', 'items2', 'items3', 'items4'].map(k => n[k] || '').join('').split('; ').map(x => x.match(/^(AT-[A-Z0-9]+-\d+)\b ?(.*?) ?x(\d+)$/)).filter(Boolean).map(m => ({ c: m[1], z: m[2], q: +m[3] }));
export const courierLink = c => { const x = c && COURIERS.find(k => new RegExp(k.match, 'i').test(String(c).trim())); return x ? x.url : ''; };
// Finds one paid order. With the Razorpay order id (kept on the customer's own phone) or Order ID + mobile number.
async function locate(env, b) {
  let o, key, hand;
  if (b.order) { if (!/^order_\w{6,40}$/.test(b.order)) return null; o = await rzp(env, `/orders/${b.order}`); key = o.id; }
  else {
    const no = String(b.id || '').trim().toUpperCase(), ph = String(b.phone || '').replace(/\D/g, '').slice(-10);
    if (!/^AT\d{7}$/.test(no) || ph.length !== 10) return null;
    o = ((await rzp(env, `/orders?receipt=${no}&count=20`)).items || []).find(x => x.amount_paid > 0 && String((x.notes || {}).phone || '').replace(/\D/g, '').slice(-10) === ph);
    key = o && o.id;
    if (!o && env.UTR_KV) { hand = await env.UTR_KV.get('ord:' + no, 'json'); if (!hand || hand.phone !== ph) return null; key = no; }
  }
  return hand || (o && (o.amount_paid > 0 || o.status === 'paid')) ? { o, key, hand } : null;
}
// Where is my order? Never returns name or address.
export async function track(env, b) {
  const f = await locate(env, b); if (!f) return { found: false };
  const { o, key, hand } = f;
  const m = (env.UTR_KV && (await env.UTR_KV.getWithMetadata('ord:' + key)).metadata) || {};
  return { found: true, id: hand ? key : o.receipt, ts: hand ? hand.ts : o.created_at * 1000, pin: hand ? hand.pin : (o.notes || {}).pincode || '', s: m.s === 'test' ? 'cancelled' : m.s || 'new', courier: m.c || '', track: m.t || '', link: m.t ? courierLink(m.c) : '', h: m.h || {}, items: (hand ? hand.items : itemsOf(o.notes || {})).map(i => ({ c: i.c, z: i.z, q: i.q })) };
}
// Points of the customer who made this earlier order. "now" = the order being made, its own points are not counted as used.
const goods = o => o.amount / 100 - (+(o.notes || {}).gift || 0);
async function points(env, b, now) {
  if (!env.UTR_KV || !RULE.per100 || isTest(env)) return { found: false };
  const f = await locate(env, b); if (!f) return { found: false };
  const { o, hand } = f, id = hand ? f.key : o.receipt, at = hand ? hand.ts : o.created_at * 1000, k = await keyOf(hand ? hand.phone : (o.notes || {}).phone);
  const L = await book(env.UTR_KV, k, /^AT\d{7}$/.test(id || '') ? { got: [id, earn(hand ? hand.amt : goods(o)), at] } : {});
  return { found: true, bal: balance(L, Date.now(), now), k };
}
// After payment: give the points of this order, and close the points used in it.
async function settlePoints(env, oid) {
  if (!env.UTR_KV || !RULE.per100 || isTest(env)) return true;
  const o = await rzp(env, `/orders/${oid}`), n = o.notes || {}, id = o.receipt || '';
  if (!/^AT\d{7}$/.test(id)) return true;
  const k = await keyOf(n.phone), got = [id, earn(goods(o)), o.created_at * 1000], use = +n.points > 0 ? [id, +n.points, true] : null;
  if (use && n.pts_from !== k) { await book(env.UTR_KV, n.pts_from, { use }); await book(env.UTR_KV, k, { got }); }
  else await book(env.UTR_KV, k, { got, use });
  return true;
}
// What was sold in a paid order. No customer details. The Apps Script asks for this, so it never has to trust the caller.
async function sold(env, oid) {
  const o = await rzp(env, `/orders/${oid}`), n = o.notes || {};
  if (isTest(env) || (o.status !== 'paid' && !(((await rzp(env, `/orders/${oid}/payments`)).items || []).some(x => x.status === 'captured')))) return { paid: false };
  const items = itemsOf(n).filter(i => /^AT-/.test(i.c)).map(i => ({ c: i.c, q: i.q }));
  return { paid: true, id: String(o.receipt || ''), items };
}
// Both return true when nothing is left to do for this order.
async function pushStock(env, oid) {
  const url = env.STOCK_URL || STOCK_URL;
  if (!url || isTest(env) || !env.UTR_KV || await env.UTR_KV.get('stk:' + oid)) return true;
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order: oid }) });
  const j = await r.json().catch(() => ({}));
  if (j.ok) await env.UTR_KV.put('stk:' + oid, '1', { expirationTtl: 7776000 });
  return !!j.ok;
}
async function tellOwner(env, oid) {
  if (!env.UTR_KV || await env.UTR_KV.get('ntf:' + oid)) return true;
  const r = await sendAlerts(env);
  if (r.failed && !r.sent) return false;
  await env.UTR_KV.put('ntf:' + oid, '1', { expirationTtl: 604800 });
  return true;
}
// The sale for Meta: products with the price of each line
async function tellMeta(env, oid) {
  if (isTest(env)) return true;
  return metaSale(env, oid, async () => { const o = await rzp(env, `/orders/${oid}`), n = o.notes || {}, L = itemsOf(n), r = String(n.rates || '').split(',').map(Number); return { o, items: L.map((i, k) => ({ ...i, r: r.length === L.length && r[k] > 0 ? r[k] : 0 })) }; });
}
// Safety net: a customer may pay and never come back, or Google may be slow. Every 3 minutes at most, look at recent payments again.
// "swp" keeps the finished ones, so each payment is looked up only once.
async function sweep(env) {
  try {
    if (!ready(env) || isTest(env) || !env.UTR_KV) return;
    const kv = env.UTR_KV, last = +(await kv.get('stk-last')) || 0, now = Date.now();
    if (now - last < +(env.SWEEP_MS || 180000)) return;
    await kv.put('stk-last', String(now));
    const l = (await rzp(env, `/payments?count=100&from=${Math.floor(now / 1000) - 172800}`)).items || [];
    const seen = new Set((await kv.get('swp', 'json')) || []), keep = []; let n = 0, add = false;
    for (const p of l) {
      if (p.status !== 'captured' || !p.order_id) continue;
      if (seen.has(p.order_id)) { keep.push(p.order_id); continue; }
      if (n >= 8) continue; n++;
      const o = await rzp(env, `/orders/${p.order_id}`), ours = /^AT\d{7}$/.test(o.receipt || '');
      const log = e => { console.error('sweep:', e.message); return false; };
      if (ours && !((await Promise.all([pushStock(env, p.order_id).catch(log), tellOwner(env, p.order_id).catch(log), settlePoints(env, p.order_id).catch(log), tellMeta(env, p.order_id).catch(log)])).every(Boolean))) continue;
      keep.push(p.order_id); add = true;
    }
    if (add) await kv.put('swp', JSON.stringify(keep), { expirationTtl: 259200 });
  } catch (e) { console.error('sweep:', e.message); }
}

async function settle(env, pay) {
  if (pay.status === 'authorized') {
    try { pay = await rzp(env, `/payments/${pay.id}/capture`, { amount: pay.amount, currency: pay.currency || 'INR' }); }
    catch (e) { pay = await rzp(env, `/payments/${pay.id}`).catch(() => pay); }
  }
  const paid = pay.status === 'captured' || pay.status === 'authorized';
  return { paid, captured: pay.status === 'captured', payment: pay.id, amount: Math.round(pay.amount) / 100, test: isTest(env) };
}

async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)))].map(x => x.toString(16).padStart(2, '0')).join('');
}

export async function onRequestGet({ env, waitUntil }) {
  waitUntil(sweep(env));
  const k = keys(env), inbox = !!(env.UTR_KV && await env.UTR_KV.get('adm:pw', { cacheTtl: 300 }));
  return json(ready(env) ? { on: true, test: isTest(env), inbox } : { on: false, has_id: !!k.id, has_secret: !!k.secret });
}

export async function onRequestPost({ request, env, waitUntil }) {
  const done = r => { if (r.paid) for (const f of [pushStock, tellOwner, settlePoints, tellMeta]) waitUntil(f(env, oid0).catch(e => console.error('after payment:', e.message))); return json(r); };
  let oid0 = '';
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
  if (!ready(env)) return json({ error: 'off' }, 503);
  let b; try { b = await request.json(); } catch { return json({ error: 'body' }, 400); }
  try {
    if (b.action === 'create') {
      const id = String(b.id || ''), c = b.cust || {}, t = (v, n = 250) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
      if (!/^AT\d{7}$/.test(id)) return json({ error: 'input' }, 400);
      const p = await priceCart(b.items, env);
      const gift = b.gift && PRICES.gift > 0 ? PRICES.gift : 0, w = b.points && Math.floor(+b.points.n) > 0 ? await points(env, b.points, id) : null;
      const use = w ? Math.floor(+b.points.n) : 0, left = w && w.found ? Math.min(w.bal, most(p.sum)) : 0;
      if (use > left) return json({ error: 'points', bal: w.found ? w.bal : 0 }, 409);
      const sum = p.sum + gift - use;
      if (+b.total !== sum) return json({ error: 'amount', total: sum }, 409);
      const notes = { order_id: id, name: t(c.name), phone: t(c.phone, 20), address: t(c.addr), pincode: t(c.pin, 10) };
      for (let i = 0; i < 4 && p.text.length > i * 250; i++) notes['items' + (i ? i + 1 : '')] = p.text.slice(i * 250, i * 250 + 250);
      if (p.rates.length <= 250) notes.rates = p.rates; // price of each line, for the bill
      if (gift) { notes.gift = String(gift); const m = t(b.gift.msg, 160); if (m) notes.gift_msg = m; }
      if (use) { notes.points = String(use); notes.pts_from = w.k; }
      const o = await rzp(env, '/orders', { amount: Math.round(sum * 100), currency: 'INR', receipt: id, notes });
      if (use) await book(env.UTR_KV, w.k, { use: [id, use, false] });
      if (b.ad && !isTest(env)) waitUntil(metaKeep(env, request, o.id, b.ad).catch(e => console.error('meta:', e.message)));
      return json({ order: o.id, amount: o.amount, key: keys(env).id, test: isTest(env) });
    }
    if (b.action === 'check') { // asked by the Apps Script: did this change really come from the Orders page, in the last 5 minutes?
      const e = String(b.edit || ''), rec = env.UTR_KV && await env.UTR_KV.get('adm:pw', 'json'); let at = 0; try { at = JSON.parse(e).t; } catch { }
      return json({ ok: !!rec && Math.abs(Date.now() - at) < 300000 && same(await sign(rec, 'edit' + e), b.sig || '') });
    }
    if (b.action === 'track') { const r = await track(env, b); if (r.found && env.UTR_KV) r.help = await env.UTR_KV.get('adm:help', { type: 'json', cacheTtl: 300 }); return json(r); }
    if (b.action === 'points') { const w = await points(env, b, String(b.now || '')); return json(w.found ? { found: true, bal: w.bal } : { found: false }); }
    const oid = String(b.order || '');
    if (!/^order_\w{6,40}$/.test(oid)) return json({ error: 'input' }, 400);
    oid0 = oid;
    if (b.action === 'sold') return json(await sold(env, oid));
    if (b.action === 'verify') {
      const pid = String(b.payment || ''), sig = String(b.signature || '');
      if (!/^pay_\w{6,40}$/.test(pid) || !same(await hmac(keys(env).secret, oid + '|' + pid), sig)) return json({ paid: false, error: 'signature' }, 400);
      const pay = await rzp(env, `/payments/${pid}`);
      if (pay.order_id !== oid) return json({ paid: false, error: 'order' }, 400);
      return done(await settle(env, pay));
    }
    if (b.action === 'status') {
      const l = (await rzp(env, `/orders/${oid}/payments`)).items || [], pay = l.find(x => x.status === 'captured') || l.find(x => x.status === 'authorized');
      return pay ? done(await settle(env, pay)) : json({ paid: false });
    }
    return json({ error: 'action' }, 400);
  } catch (e) {
    const k = ['items', 'gone', 'stock', 'price'].includes(e.message) ? e.message : 'gateway';
    if (k === 'gateway') console.error('razorpay:', e.status || '', e.message);
    if (k !== 'gateway') return json({ error: k }, 409);
    return json({ error: k, why: e.status || 'network' }, 502);
  }
}
