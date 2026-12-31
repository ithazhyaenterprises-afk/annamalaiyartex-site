// Messages to customers' phones (Web Push), only for people who pressed the button on the website.
// KV "UTR_KV":
//   cp:<id>            one phone or computer (metadata: e address, p + a its keys, l language, f = 1 wants offers). No name or mobile number.
//   cpo:<order id>     which phones asked for the updates of this order (90 days)
//   adm:offer          the last offer message the owner sent
import { hex } from './auth.js';
import { vapid, okEndpoint, un, seal, header } from './push.js';

const enc = new TextEncoder();
export const LANGS = ['ta', 'en', 'hi', 'te', 'kn', 'ml'];
export const hid = async e => hex(await crypto.subtle.digest('SHA-256', enc.encode(e))).slice(0, 24);

// x = what the browser gave us. Returns null when something is not right.
export function subOf(env, x) {
  try {
    if (!okEndpoint(env, x.e) || x.e.length > 700 || un(x.p).length !== 65 || un(x.p)[0] !== 4 || un(x.a).length !== 16) return null;
    return { e: x.e, p: x.p, a: x.a, l: LANGS.includes(x.l) ? x.l : 'en' };
  } catch { return null; }
}
// Sends one message. Returns ok / gone / fail.
async function one(env, v, s, msg, ttl) {
  try {
    const r = await fetch(s.e, { method: 'POST', body: await seal(JSON.stringify(msg), s.p, s.a), headers: { authorization: await header(v, s.e), ttl: String(ttl), urgency: 'normal', 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream' } });
    if (r.ok) return 'ok';
    if (r.status === 404 || r.status === 410) return 'gone';
    console.error('customer message:', r.status, (await r.text()).slice(0, 120));
  } catch (e) { console.error('customer message:', e.message); }
  return 'fail';
}

const X = {
  packed: {
    ta: ['உங்கள் order pack ஆகிவிட்டது', o => `Order ${o.no}. விரைவில் அனுப்புவோம்.`], en: ['Your order is packed', o => `Order ${o.no}. We will send it soon.`],
    hi: ['आपका ऑर्डर पैक हो गया', o => `ऑर्डर ${o.no}. हम जल्द भेजेंगे।`], te: ['మీ ఆర్డర్ ప్యాక్ అయింది', o => `ఆర్డర్ ${o.no}. త్వరలో పంపుతాము.`],
    kn: ['ನಿಮ್ಮ ಆರ್ಡರ್ ಪ್ಯಾಕ್ ಆಗಿದೆ', o => `ಆರ್ಡರ್ ${o.no}. ಶೀಘ್ರದಲ್ಲೇ ಕಳುಹಿಸುತ್ತೇವೆ.`], ml: ['നിങ്ങളുടെ ഓർഡർ പാക്ക് ചെയ്തു', o => `ഓർഡർ ${o.no}. ഉടൻ അയയ്ക്കും.`]
  },
  shipped: {
    ta: ['உங்கள் parcel அனுப்பப்பட்டது', o => `Order ${o.no}${o.by}`], en: ['Your order is on the way', o => `Order ${o.no}${o.by}`],
    hi: ['आपका पार्सल भेज दिया गया', o => `ऑर्डर ${o.no}${o.by}`], te: ['మీ పార్సెల్ పంపించాము', o => `ఆర్డర్ ${o.no}${o.by}`],
    kn: ['ನಿಮ್ಮ ಪಾರ್ಸೆಲ್ ಕಳುಹಿಸಲಾಗಿದೆ', o => `ಆರ್ಡರ್ ${o.no}${o.by}`], ml: ['നിങ്ങളുടെ പാഴ്സൽ അയച്ചു', o => `ഓർഡർ ${o.no}${o.by}`]
  },
  delivered: {
    ta: ['உங்கள் parcel வந்து சேர்ந்தது', () => 'மிக்க நன்றி! எப்படி இருக்கிறது? ஒரு கருத்து எழுதுங்கள்.'], en: ['Your order is delivered', () => 'Thank you! How is it? Write a review.'],
    hi: ['आपका ऑर्डर पहुँच गया', () => 'धन्यवाद! कैसा लगा? अपनी राय लिखें।'], te: ['మీ ఆర్డర్ చేరింది', () => 'ధన్యవాదాలు! ఎలా ఉంది? రివ్యూ రాయండి.'],
    kn: ['ನಿಮ್ಮ ಆರ್ಡರ್ ತಲುಪಿದೆ', () => 'ಧನ್ಯವಾದಗಳು! ಹೇಗಿದೆ? ವಿಮರ್ಶೆ ಬರೆಯಿರಿ.'], ml: ['നിങ്ങളുടെ ഓർഡർ എത്തി', () => 'നന്ദി! എങ്ങനെയുണ്ട്? ഒരു റിവ്യൂ എഴുതൂ.']
  }
};
export const TELLS = Object.keys(X);

// The owner marked an order packed, shipped or delivered. Returns true when a message reached at least one phone.
export async function tellOrder(env, id, s, o) {
  const kv = env.UTR_KV, L = (await kv.get('cpo:' + id, 'json')) || [];
  if (!X[s] || !L.length) return false;
  const v = await vapid(kv), by = [o.courier, o.track].filter(Boolean).join(' ');
  const r = await Promise.all(L.slice(0, 3).map(async h => {
    const m = (await kv.getWithMetadata('cp:' + h)).metadata; if (!m) return 'gone';
    const [t, b] = X[s][m.l] || X[s].en;
    const w = await one(env, v, m, { t, b: b({ no: o.no, by: by ? ', ' + by : '' }), u: s === 'delivered' ? '/#review=' + o.no : '/#page=orders', g: 'o' + o.no }, 259200);
    if (w === 'gone') await kv.delete('cp:' + h);
    return w;
  }));
  return r.includes('ok');
}

// How many phones want offers
export async function offerCount(kv) {
  let n = 0, cur; do { const r = await kv.list({ prefix: 'cp:', cursor: cur }); r.keys.forEach(k => { if ((k.metadata || {}).f) n++; }); cur = r.list_complete ? null : r.cursor; } while (cur);
  return n;
}
// Sends an offer to 40 phones at a time (Cloudflare allows 50 calls in one go); the Orders page asks again with "cursor" until done.
export async function sendOffer(env, msg, cursor) {
  const kv = env.UTR_KV, v = await vapid(kv), l = await kv.list({ prefix: 'cp:', limit: 40, cursor: cursor || undefined });
  const r = await Promise.all(l.keys.filter(k => (k.metadata || {}).f).map(async k => { const w = await one(env, v, k.metadata, msg, 86400); if (w === 'gone') await kv.delete(k.name); return w; }));
  return { sent: r.filter(x => x === 'ok').length, gone: r.filter(x => x === 'gone').length, failed: r.filter(x => x === 'fail').length, cursor: l.list_complete ? null : l.cursor };
}
export const offerTo = async (env, sub, msg) => one(env, await vapid(env.UTR_KV), sub, msg, 3600);
