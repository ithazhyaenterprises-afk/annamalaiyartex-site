// Search by photo. Everything runs on the customer's own phone; the photo is never sent anywhere.
// 1. sameAs(): is it one of our own photos (forwarded, screenshot, a little cut or darker)?  2. like(): products nearest to one colour.
const N = 8, G = N * N * 3, REC = G + 6;
let DB = null;
const load = () => DB || (DB = Promise.all([fetch('/data/photo.json').then(r => r.json()), fetch('/data/photo.bin').then(r => r.arrayBuffer())]).then(([codes, b]) => {
  const u = new Uint8Array(b), n = codes.length, g = new Float32Array(n * G), m = new Float32Array(n * 3), s4 = new Float32Array(n * 48), pal = new Float32Array(n * 6);
  if (u.length !== n * REC) throw new Error('photo data');
  const un = (v, k) => k % 3 ? v - 128 : v / 2.55;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < G; k++) { const v = un(u[i * REC + k], k); g[i * G + k] = v; m[i * 3 + k % 3] += v / 64; }
    for (let k = 0; k < G; k++) { g[i * G + k] -= m[i * 3 + k % 3]; const c = k / 3 | 0, y = c >> 3, x = c & 7; s4[i * 48 + ((y >> 1) * 4 + (x >> 1)) * 3 + k % 3] += g[i * G + k] / 4; }
    for (let k = 0; k < 6; k++) pal[i * 6 + k] = un(u[i * REC + G + k], k);
  }
  return { codes, n, g, m, s4, pal };
}).catch(e => { DB = null; throw e; }));

const lin = new Float32Array(256).map((_, i) => { const a = i / 255; return a <= .04045 ? a / 12.92 : ((a + .055) / 1.055) ** 2.4; });
const f = x => x > .008856 ? Math.cbrt(x) : 7.787 * x + 16 / 116;
export const labOf = (r, g, b) => { r = lin[r]; g = lin[g]; b = lin[b]; const y = f(.2126 * r + .7152 * g + .0722 * b), x = f((.4124 * r + .3576 * g + .1805 * b) / .9505), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };

// photo -> small Lab picture with running sums, so the mean of any box is quick
export function read(img) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height; let src = img, w = W, h = H; const s = Math.min(1, 256 / Math.max(W, H)), tw = Math.max(8, Math.round(W * s)), th = Math.max(8, Math.round(H * s));
  const cv = (a, b) => { const c = document.createElement('canvas'); c.width = a; c.height = b; return c; };
  while (w > tw * 2) { const a = Math.max(tw, w >> 1), b = Math.max(th, h >> 1), c = cv(a, b); c.getContext('2d').drawImage(src, 0, 0, a, b); src = c; w = a; h = b; } // halve step by step: smooth
  const c = cv(tw, th), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, tw, th); x.drawImage(src, 0, 0, tw, th);
  const d = x.getImageData(0, 0, tw, th).data, L = new Float32Array(tw * th * 3), I = new Float64Array((tw + 1) * (th + 1) * 3);
  for (let j = 0, p = 0; j < th; j++) for (let i = 0; i < tw; i++, p++) {
    const v = labOf(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]), k = ((j + 1) * (tw + 1) + i + 1) * 3, u = k - (tw + 1) * 3;
    for (let z = 0; z < 3; z++) { L[p * 3 + z] = v[z]; I[k + z] = v[z] + I[k - 3 + z] + I[u + z] - I[u - 3 + z]; }
  }
  return { w: tw, h: th, L, I };
}
const rest = () => new Promise(r => setTimeout(r, 0));

export async function sameAs(P) {
  const D = await load(), { w, h, I } = P, m = Math.min(w, h), best = new Float32Array(D.n).fill(99), q = new Float32Array(G), q4 = new Float32Array(48), mu = new Float32Array(3), ok = new Uint8Array(64);
  const at = (x, y, z) => I[(y * (w + 1) + x) * 3 + z];
  const cells = (x0, y0, sz) => { // mean colour of the 64 cells of a square; cells outside the photo are left out
    let n = 0; mu.fill(0);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const i = r * N + c, ax = Math.round(x0 + c * sz / N), bx = Math.round(x0 + (c + 1) * sz / N), ay = Math.round(y0 + r * sz / N), by = Math.round(y0 + (r + 1) * sz / N);
      ok[i] = ax >= 0 && ay >= 0 && bx <= w && by <= h && bx > ax && by > ay ? 1 : 0; if (!ok[i]) continue; n++;
      const a = (bx - ax) * (by - ay); for (let z = 0; z < 3; z++) { const v = (at(bx, by, z) - at(ax, by, z) - at(bx, ay, z) + at(ax, ay, z)) / a; q[i * 3 + z] = v; mu[z] += v; }
    }
    for (let z = 0; z < 3; z++) mu[z] /= n || 1; return n;
  };
  const light = i => { let e = 0; for (let z = 0; z < 3; z++) e = Math.max(e, Math.abs(mu[z] - D.m[i * 3 + z])); return Math.max(0, e - 12) * .5; };
  let t = performance.now(); const breathe = async () => { if (performance.now() - t > 30) { await rest(); t = performance.now(); } };
  // whole squares: rough 4 x 4 look first, the 8 x 8 look only where the rough one is near
  for (let sz = m; sz >= Math.max(40, m * .38); sz *= .92) {
    const nx = Math.floor((w - sz) / (sz / 15)) + 1, ny = Math.floor((h - sz) / (sz / 15)) + 1;
    for (let j = 0; j < ny; j++) for (let k = 0; k < nx; k++) {
      cells(nx > 1 ? (w - sz) * k / (nx - 1) : (w - sz) / 2, ny > 1 ? (h - sz) * j / (ny - 1) : (h - sz) / 2, sz);
      q4.fill(0); for (let i = 0; i < 64; i++) for (let z = 0; z < 3; z++) { q[i * 3 + z] -= mu[z]; q4[((i >> 4) * 4 + ((i & 7) >> 1)) * 3 + z] += q[i * 3 + z] / 4; }
      for (let i = 0; i < D.n; i++) {
        const lim = best[i] < 14 ? best[i] : 14, l4 = lim * lim * 48; let e = 0, b = i * 48; for (let c = 0; c < 48; c += 3) { let u = q4[c] - D.s4[b + c]; e += u * u; u = q4[c + 1] - D.s4[b + c + 1]; e += u * u; u = q4[c + 2] - D.s4[b + c + 2]; e += u * u; if (e > l4) break; }
        if (e > l4) continue; const l8 = lim * lim * G; let s = 0; b = i * G; for (let c = 0; c < G; c++) { const u = q[c] - D.g[b + c]; s += u * u; if (s > l8) break; }
        if (s <= l8) { const v = Math.sqrt(s / G) + light(i); if (v < best[i]) best[i] = v; }
      }
      await breathe();
    }
  }
  let min = 99; for (const v of best) if (v < min) min = v;
  // a cut photo: let the square stand out over the edge and compare only the part we can see
  if (min > 5) for (const r of [1.04, 1.1, 1.17, 1.25, 1.34]) for (const base of w === h ? [m] : [m, Math.max(w, h)]) {
    const sz = base * r, sx = [], sy = [], step = sz / 22;
    for (let x = w - sz; x <= 1e-6; x += step) sx.push(x); for (let y = h - sz; y <= 1e-6; y += step) sy.push(y); if (!sx.length) sx.push((w - sz) / 2); if (!sy.length) sy.push((h - sz) / 2);
    for (const y of sy) for (const x of sx) {
      const n = cells(x, y, sz); if (n < 34) continue;
      for (let i = 0; i < D.n; i++) {
        const b = i * G; let s = 0, d0 = 0, d1 = 0, d2 = 0; for (let c = 0; c < 64; c++) if (ok[c]) { const k = c * 3, u = q[k] - D.g[b + k], v = q[k + 1] - D.g[b + k + 1], o = q[k + 2] - D.g[b + k + 2]; d0 += u; d1 += v; d2 += o; s += u * u + v * v + o * o; }
        d0 /= n; d1 /= n; d2 /= n; s = Math.sqrt(Math.max(0, s - n * (d0 * d0 + d1 * d1 + d2 * d2)) / (n * 3)); if (s >= best[i]) continue;
        const e = Math.max(Math.abs(d0 - D.m[i * 3]), Math.abs(d1 - D.m[i * 3 + 1]), Math.abs(d2 - D.m[i * 3 + 2])), v = s + Math.max(0, e - 12) * .5; if (v < best[i]) best[i] = v;
      }
      await breathe();
    }
  }
  const o = [...best.keys()].sort((a, b) => best[a] - best[b]).slice(0, 12);
  return o.map(i => ({ c: D.codes[i], d: best[i] }));
}

// colour around one point of the photo (0..1), the middle value so that small patterns do not matter
export function colourAt(P, x, y) {
  const r = Math.max(3, Math.round(Math.max(P.w, P.h) * .028)), cx = Math.round(x * (P.w - 1)), cy = Math.round(y * (P.h - 1)), v = [[], [], []];
  for (let j = Math.max(0, cy - r); j <= Math.min(P.h - 1, cy + r); j++) for (let i = Math.max(0, cx - r); i <= Math.min(P.w - 1, cx + r); i++) for (let z = 0; z < 3; z++) v[z].push(P.L[(j * P.w + i) * 3 + z]);
  return v.map(a => a.sort((p, q) => p - q)[a.length >> 1]);
}
// a first guess where the saree is: the strongest cloth colour near the middle (skin, gold, white and grey count less)
export function guess(P) {
  const B = new Map();
  for (let j = 0; j < P.h; j += 2) for (let i = 0; i < P.w; i += 2) {
    const k = (j * P.w + i) * 3, l = P.L[k], a = P.L[k + 1], b = P.L[k + 2], C = Math.hypot(a, b), h = (Math.atan2(b, a) * 57.2958 + 360) % 360, x = i / P.w, y = j / P.h;
    let w = Math.exp(-(((x - .5) / .26) ** 2 + ((y - .52) / .28) ** 2) / 2); if (C < 14) w *= .18; else { if (h > 34 && h < 94 && l > 40) w *= C < 46 ? .12 : .3; w *= .6 + Math.min(1, C / 60); }
    const key = Math.round(l / 18) + '|' + Math.round(a / 16) + '|' + Math.round(b / 16); let o = B.get(key); if (!o) B.set(key, o = { w: 0, x: 0, y: 0, c: [0, 0, 0], p: [] }); o.w += w; o.x += w * x; o.y += w * y; o.c[0] += w * l; o.c[1] += w * a; o.c[2] += w * b; if (w > .1) o.p.push([x, y]);
  }
  const t = [...B.values()].sort((a, b) => b.w - a.w)[0]; if (!t || !t.p.length) return [.5, .5];
  // of its places, the one where the cloth around it is really this colour
  const mx = t.x / t.w, my = t.y / t.w, st = Math.max(1, Math.floor(t.p.length / 150)); let best = t.p[0], bd = 1e9;
  for (let i = 0; i < t.p.length; i += st) { const q = t.p[i], c = colourAt(P, q[0], q[1]), d = Math.hypot(c[0] - t.c[0] / t.w, c[1] - t.c[1] / t.w, c[2] - t.c[2] / t.w) + 12 * Math.hypot(q[0] - mx, q[1] - my); if (d < bd) { bd = d; best = q; } }
  return best;
}
// every product, nearest colour first; the light in a customer's photo differs, so brightness counts less than the colour itself
export async function like(c) {
  const D = await load(), o = [];
  for (let i = 0; i < D.n; i++) { const p = i * 6, e = k => Math.hypot((c[0] - D.pal[p + k]) * .55, c[1] - D.pal[p + k + 1], c[2] - D.pal[p + k + 2]); o.push({ c: D.codes[i], d: Math.min(e(0), e(3) + 7) }); }
  return o.sort((a, b) => a.d - b.d);
}

// one of our own products -> all the others, nearest colours first (main colour, then the second one: border)
export async function near(code) {
  const D = await load(), i = D.codes.indexOf(code) * 6, o = []; if (i < 0) return o;
  const e = (p, k) => Math.hypot((D.pal[i + k] - D.pal[p + k]) * .7, D.pal[i + k + 1] - D.pal[p + k + 1], D.pal[i + k + 2] - D.pal[p + k + 2]);
  for (let n = 0; n < D.n; n++) if (n * 6 !== i) o.push({ c: D.codes[n], d: e(n * 6, 0) + .35 * e(n * 6, 3) });
  return o.sort((a, b) => a.d - b.d);
}
