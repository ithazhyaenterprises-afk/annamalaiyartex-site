// One address for every product: /p/AT-SFS-01. Sends the shop page (index.html) with this product's name, photo and price at the top,
// for Google and for link previews (WhatsApp, Facebook). The page itself opens the product.
import LIST from '../../data/feed.json';
import PRICES from '../../data/price.json';
import { sheetData, offerNow, rate } from '../api/pay.js';

const e = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url), code = String(params.code || '').toUpperCase(), x = LIST.items[code];
  if (!x || !PRICES.items[code]) return Response.redirect(url.origin + '/', 302);
  if (params.code !== code) return Response.redirect(url.origin + '/p/' + code, 301);
  const [page, S] = await Promise.all([env.ASSETS.fetch(new URL('/', url)), sheetData(env)]);
  if (!page.ok || !page.body) return page;
  const o = offerNow(env), r = rate(code, '', S, o ? o.pct : 0), here = `${url.origin}/p/${code}`, img = `${url.origin}/${x.i}`;
  const inStock = !r.gone && r.stock !== 0, title = `${x.t} (${code}) | ANNAMALAIYAAR TEX`;
  const ld = { '@context': 'https://schema.org', '@type': 'Product', name: x.t, sku: code, image: [`${url.origin}/gimg/${x.i.replace(/^img\//, '')}`], description: x.d, url: here, brand: { '@type': 'Brand', name: 'ANNAMALAIYAAR TEX' }, ...(x.c ? { color: x.c } : {}), ...(x.m ? { material: x.m } : {}) };
  if (r.base > 0) ld.offers = {
    '@type': 'Offer', url: here, priceCurrency: 'INR', price: String(r.each), availability: 'https://schema.org/' + (inStock ? 'InStock' : 'OutOfStock'), itemCondition: 'https://schema.org/NewCondition',
    ...(o ? { priceValidUntil: new Date(Date.parse(o.end) - 864e5 + 198e5).toISOString().slice(0, 10) } : {}), seller: { '@type': 'Organization', name: 'ANNAMALAIYAAR TEX' },
    shippingDetails: { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: '0', currency: 'INR' }, shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'IN' }, deliveryTime: { '@type': 'ShippingDeliveryTime', handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' }, transitTime: { '@type': 'QuantitativeValue', minValue: 3, maxValue: 10, unitCode: 'DAY' } } },
    hasMerchantReturnPolicy: { '@type': 'MerchantReturnPolicy', applicableCountry: 'IN', returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted' }
  };
  const price = r.base > 0 ? `₹${r.each.toLocaleString('en-IN')}. ` : '', desc = price + x.d;
  // only the top of the page is changed; the rest is passed on as it is
  const top = h => h
    .replace(/<title>[^<]*<\/title>/, () => `<title>${e(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (m, a) => a + e(desc))
    .replace(/(<link rel="canonical" href=")[^"]*/, (m, a) => a + here)
    .replace(/(<meta property="og:type" content=")[^"]*/, (m, a) => a + 'product')
    .replace(/(<meta (?:property="og|name="twitter):title" content=")[^"]*/g, (m, a) => a + e(x.t + (price ? ' – ' + price.replace(/\. $/, '') : '')))
    .replace(/(<meta property="og:description" content=")[^"]*/, (m, a) => a + e(x.d))
    .replace(/(<meta property="og:url" content=")[^"]*/, (m, a) => a + here)
    .replace(/(<meta (?:property="og|name="twitter):image" content=")[^"]*/g, (m, a) => a + img)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => `<link rel="preload" as="image" href="/${x.i}"><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`);
  const H = { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' } }, rd = page.body.getReader(); let buf = new Uint8Array(0), cut = -1;
  while (cut < 0) {
    const { done, value } = await rd.read(); if (done) break;
    const n = new Uint8Array(buf.length + value.length); n.set(buf); n.set(value, buf.length); buf = n; cut = find(buf);
    if (cut < 0 && buf.length > 80000) break;
  }
  if (cut < 0) cut = 0; // no head found: send the page unchanged
  const { readable, writable } = new TransformStream();
  (async () => {
    const w = writable.getWriter();
    if (cut) await w.write(new TextEncoder().encode(top(new TextDecoder().decode(buf.subarray(0, cut)))));
    await w.write(buf.subarray(cut)); w.releaseLock(); rd.releaseLock(); await page.body.pipeTo(writable);
  })().catch(() => {});
  return new Response(readable, H);
}
// where "<style>" starts: everything before it is the head
function find(b) { for (let i = 0; i < b.length - 6; i++) if (b[i] === 60 && b[i + 1] === 115 && b[i + 2] === 116 && b[i + 3] === 121 && b[i + 4] === 108 && b[i + 5] === 101 && b[i + 6] === 62) return i; return -1; }
