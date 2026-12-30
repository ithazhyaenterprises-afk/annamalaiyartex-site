// The list of our products for Google Merchant Center (also right for the Meta catalogue): /products.txt
// Words, photos and links come from data/feed.json (tools/make_feed.py); price and stock are taken from the Google Sheet each time, with the same rule as payments.
import LIST from '../data/feed.json';
import { sheetData, offerNow, rate } from './api/pay.js';

const COLS = ['id', 'title', 'description', 'link', 'image_link', 'additional_image_link', 'price', 'sale_price', 'sale_price_effective_date', 'availability', 'condition', 'brand', 'identifier_exists', 'google_product_category', 'product_type', 'color', 'material', 'size', 'age_group', 'gender', 'item_group_id', 'shipping(country:price)'];
const CAT = 'Apparel & Accessories > Clothing > Traditional & Ceremonial Clothing';
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url).origin, S = await sheetData(env), o = offerNow(env), dates = o ? `${o.start}/${o.end}` : '', rows = [COLS.join('\t')];
  for (const [c, x] of Object.entries(LIST.items)) {
    const r = rate(c, '', S, o ? o.pct : 0); if (!(r.base > 0) || r.gone) continue; // "ask on WhatsApp" products have no price: Google does not take them
    const g = f => `${u}/gimg/${f.replace(/^img\//, '')}`, sale = r.each < r.base;
    rows.push([c, x.t, x.d, `${u}/p/${c}`, g(x.i), (x.j || []).map(g).join(','), r.base + ' INR', sale ? r.each + ' INR' : '', sale && o && r.each === Math.round(r.base * (1 - o.pct / 100)) ? dates : '', r.stock === 0 ? 'out_of_stock' : 'in_stock', 'new', 'ANNAMALAIYAAR TEX', 'no', x.y === 's' ? CAT + ' > Saris & Lehengas' : CAT, x.p, x.c, x.m, x.z, x.a, x.g, x.f || '', 'IN:0 INR'].map(v => String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ')).join('\t'));
  }
  return new Response(rows.join('\n') + '\n', { headers: { 'content-type': 'text/tab-separated-values; charset=utf-8', 'cache-control': 'public, max-age=900' } });
}
