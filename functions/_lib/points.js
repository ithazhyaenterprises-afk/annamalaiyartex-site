// Customer points. ₹100 paid = per100 points, 1 point = ₹1 off a later order (at most maxPct % of that bill).
// Rules are in index.html (CFG.points) and copied to data/price.json by tools/make_price.py.
// KV "pts:<key>": key = scrambled mobile number. e = points earned { order: [points, time] }, u = used { order: [points, time, paid] }.
import PRICES from '../../data/price.json';
import { hex } from './auth.js';
export const RULE = PRICES.points || { per100: 0, maxPct: 0, days: 1 };
const HOLD = 20 * 60000; // points put in an unpaid order are free again after 20 minutes
export const earn = amt => Math.max(0, Math.floor(amt * RULE.per100 / 100));
export const most = sum => Math.floor(sum * RULE.maxPct / 100);
export const keyOf = async phone => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('pts:' + String(phone || '').replace(/\D/g, '').slice(-10)))).slice(0, 32);
const read = async (kv, k) => (await kv.get('pts:' + k, 'json')) || { e: {}, u: {} };
const dead = (L, now) => { const t = Object.values(L.e).map(x => x[1]); return !t.length || now - Math.max(...t) > RULE.days * 864e5; };
const sum = o => Object.values(o).reduce((a, x) => a + x[0], 0);
export function balance(L, now, skip) {
  if (dead(L, now)) return 0;
  const used = Object.fromEntries(Object.entries(L.u).filter(([id, x]) => id !== skip && (x[2] || now - x[1] < HOLD)));
  return Math.max(0, sum(L.e) - sum(used));
}

// got = [order, points earned, time of the order], use = [order, points, paid]. Safe to call again for the same order. Returns the list as it is now.
export async function book(kv, k, { got, use }) {
  let L = await read(kv, k), change = false; const now = Date.now();
  if (got && got[1] > 0 && !L.e[got[0]] && now - got[2] < RULE.days * 864e5) {
    if (Object.keys(L.e).length && dead(L, now)) L = { e: {}, u: {} }; // the old points ran out
    L.e[got[0]] = [got[1], got[2]]; change = true;
  }
  if (use && use[1] > 0 && !(L.u[use[0]] && L.u[use[0]][2])) { L.u[use[0]] = [use[1], now, use[2] ? 1 : 0]; change = true; }
  if (!change) return L;
  for (const id of Object.keys(L.u)) if (!L.u[id][2] && now - L.u[id][1] > HOLD) delete L.u[id];
  await kv.put('pts:' + k, JSON.stringify(L));
  return L;
}
