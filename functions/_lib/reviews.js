// Customer reviews in KV "UTR_KV":
//   rv:<order>:<code>  one review (metadata s: wait / ok / no). The order number stays here and is never sent to the website.
//   rvp:<id>           a photo (JPEG)
//   rvpub              the reviews the website shows, newest first
export const OPEN = 'rvpub';
export const KEY = /^AT\d{7}:AT-[A-Z0-9]{2,4}-\d{1,4}$/;
export const PHOTO = /^[0-9a-f]{32}$/;
export const forSite = v => ({ i: v.i, c: v.c, st: v.st, tx: v.tx, nm: v.nm, ts: v.ts, ph: v.ph, re: v.re || '' });

// Owner's choice: s = ok (show), no (hide), del (remove for good, with its photos). re = the shop's answer.
export async function decide(kv, k, s, re) {
  const r = await kv.getWithMetadata('rv:' + k, 'json'), v = r.value;
  if (!v) return null;
  const list = ((await kv.get(OPEN, 'json')) || []).filter(x => x.i !== v.i);
  if (re != null) v.re = re;
  if (s === 'ok') list.push(forSite(v));
  list.sort((a, b) => b.ts - a.ts);
  await kv.put(OPEN, JSON.stringify(list.slice(0, 1000)));
  if (s === 'del') { for (const p of v.ph) await kv.delete('rvp:' + p); await kv.delete('rv:' + k); }
  else await kv.put('rv:' + k, JSON.stringify(v), { metadata: { s, ts: v.ts } });
  return { ...v, k, s };
}
export async function allReviews(kv) {
  const names = []; let cur;
  do { const r = await kv.list({ prefix: 'rv:', cursor: cur }); names.push(...r.keys); cur = r.list_complete ? null : r.cursor; } while (cur);
  const m = x => x.metadata || {}, L = names.sort((a, b) => (m(b).s === 'wait') - (m(a).s === 'wait') || (m(b).ts || 0) - (m(a).ts || 0)).slice(0, 200);
  const out = (await Promise.all(L.map(async x => { const v = await kv.get(x.name, 'json'); return v && { ...v, k: x.name.slice(3), s: m(x).s || 'wait' }; }))).filter(Boolean);
  return { reviews: out, total: names.length };
}
export async function photo(kv, id) {
  const b = PHOTO.test(id) ? await kv.get('rvp:' + id, { type: 'arrayBuffer', cacheTtl: 300 }) : null;
  return b ? new Response(b, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'", 'cache-control': 'private, max-age=86400' } }) : new Response('', { status: 404 });
}
