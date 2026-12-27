// Used-UTR list: one UTR can belong to one order only.
// Needs a KV namespace bound as "UTR_KV" (Pages project > Settings > Bindings).
// Stores only UTR number, Order ID and time. No customer details.
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
  let b;
  try { b = await request.json(); } catch { return json({ error: 'body' }, 400); }
  const utr = String((b && b.utr) || ''), id = String((b && b.id) || '');
  if (!/^\d{12}$/.test(utr) || !/^AT\d{7}$/.test(id)) return json({ error: 'input' }, 400);
  if (!env.UTR_KV) return json({ checked: false });
  try {
    const old = await env.UTR_KV.get(utr, 'json');
    if (old) return json({ checked: true, used: old.id !== id });
    await env.UTR_KV.put(utr, JSON.stringify({ id, at: new Date().toISOString() }));
    return json({ checked: true, used: false });
  } catch (e) {
    return json({ checked: false });
  }
}
