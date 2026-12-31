// Tells Meta about a paid order from our server too (Conversions API), for customers who paid and closed the page before the Pixel could.
// Same event id as the Pixel (our order number), so Meta counts a sale once. We never send the name, mobile number or address.
// Needs the secret META_TOKEN in the Cloudflare settings (Events Manager, dataset, Settings, Conversions API, Generate access token).
// KV "fbe:<Razorpay order id>": browser type, IP address and Meta's own cookie ids, only when the customer has not turned the Pixel off;
// deleted when the sale is sent, or after 3 days.
export const PIXEL = '1404083694485724';
const URL_ = env => (env.META_BASE || 'https://graph.facebook.com/v25.0') + `/${PIXEL}/events`;
const fb = v => (/^fb\.\d\.\d{10,16}\.[\w.-]{1,480}$/.test(v || '') ? v : undefined);

export async function metaKeep(env, request, oid, ad) {
  if (!env.META_TOKEN || !env.UTR_KV || !ad || typeof ad !== 'object') return;
  const h = k => (request.headers.get(k) || '').slice(0, 500);
  if (!h('user-agent')) return;
  await env.UTR_KV.put('fbe:' + oid, JSON.stringify({ p: fb(ad.p), c: fb(ad.c), ip: h('cf-connecting-ip') || undefined, ua: h('user-agent') }), { expirationTtl: 259200 });
}
async function post(env, body) {
  const r = await fetch(URL_(env), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, access_token: env.META_TOKEN.trim() }) });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok && j.events_received > 0, why: j.error ? `${j.error.code || ''} ${String(j.error.message || '').slice(0, 160)}` : '' };
}
// o = the paid order, items = [{c, q, r}]. Returns true when nothing is left to do.
export async function metaSale(env, oid, load) {
  if (!env.META_TOKEN || !env.UTR_KV) return true;
  const k = await env.UTR_KV.get('fbe:' + oid, 'json'); if (!k) return true;
  const { o, items } = await load(), L = items.map(i => ({ id: i.c, quantity: i.q, ...(i.r ? { item_price: i.r } : {}) }));
  const r = await post(env, { data: [{
    event_name: 'Purchase', event_time: Math.min(o.created_at + 60, Math.floor(Date.now() / 1000)), event_id: o.receipt, action_source: 'website', event_source_url: 'https://annamalaiyartex.pages.dev/',
    user_data: { client_user_agent: k.ua, ...(k.ip ? { client_ip_address: k.ip } : {}), ...(k.p ? { fbp: k.p } : {}), ...(k.c ? { fbc: k.c } : {}) },
    custom_data: { currency: 'INR', value: o.amount / 100, order_id: o.receipt, content_type: 'product', content_ids: L.map(x => x.id), contents: L, num_items: L.reduce((a, x) => a + x.quantity, 0) }
  }] });
  if (r.ok) { await env.UTR_KV.delete('fbe:' + oid); return true; }
  console.error('meta:', r.status, r.why);
  return r.status < 500; // a wrong key is not tried again and again
}
// Owner's check: one harmless PageView, shown in Events Manager, Test events (code = the TEST number written there)
export async function metaTest(env, request, code) {
  if (!env.META_TOKEN) return { on: false };
  const r = await post(env, { data: [{ event_name: 'PageView', event_time: Math.floor(Date.now() / 1000), event_id: 'check' + Date.now(), action_source: 'website', event_source_url: 'https://annamalaiyartex.pages.dev/', user_data: { client_user_agent: request.headers.get('user-agent') || 'check', client_ip_address: request.headers.get('cf-connecting-ip') || undefined } }], ...(/^TEST\d{2,8}$/.test(code || '') ? { test_event_code: code } : {}) });
  return { on: true, ...r };
}
