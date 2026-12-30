"""Makes the Saree guide pages (guide/ in English, guide/ta/ in Tamil), the guide row of index.html and sitemap.xml from tools/guide_text.py.
Run after changing the words or the photos of a guide:  python3 tools/make_guide.py"""
import datetime, html, json, os, re, shutil, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(root, 'tools'))
from guide_text import G
SITE = 'https://annamalaiyartex.pages.dev'; WA = '919080690940'; FIRST = '2026-12-30'
items = json.load(open(os.path.join(root, 'data', 'items.json'))); page = open(os.path.join(root, 'index.html'), encoding='utf8').read()
today = datetime.date.today().isoformat(); slugs = [g['slug'] for g in G]
W = {'en': dict(shop='Shop sarees', guide='Saree guide', home='Home', more='More guides', other='தமிழ்', by='ANNAMALAIYAAR TEX, Elampillai, Salem', h='Saree guide', sub='Short, simple answers before you buy a saree, and after.', see='See the saree', go='See all our sarees', ship='Free shipping all over India · Direct from the maker', ask='Ask us on WhatsApp', read='Read', d='Simple guides from a saree maker in Elampillai, Salem: how to choose, compare fabrics, wash and match sarees.'),
     'ta': dict(shop='சேலைகள்', guide='சேலை வழிகாட்டி', home='முகப்பு', more='மேலும் வழிகாட்டிகள்', other='English', by='ANNAMALAIYAAR TEX, இளம்பிள்ளை, சேலம்', h='சேலை வழிகாட்டி', sub='சேலை வாங்கும் முன்பும் பின்பும் வரும் கேள்விகளுக்குச் சுருக்கமான, எளிய பதில்கள்.', see='சேலையைப் பாருங்கள்', go='எங்கள் எல்லாச் சேலைகளும்', ship='இந்தியா முழுவதும் இலவச Shipping · தயாரிப்பாளரிடமிருந்து நேரடியாக', ask='WhatsApp-ல் கேளுங்கள்', read='படியுங்கள்', d='இளம்பிள்ளை, சேலம் சேலை தயாரிப்பாளரின் எளிய வழிகாட்டிகள்: தேர்வு, துணி வகை, பராமரிப்பு, குடும்ப நிறப் பொருத்தம்.')}
cats = set(re.findall(r"\{id:'([\w-]+)'", page)); pages = set(re.findall(r'\n(\w+):\{(?:wide:true,)?en:', page))
url = lambda l, s='': '/guide/' + ('ta/' if l == 'ta' else '') + (s + '/' if s else '')
CSS = """:root{--bg:#fbf6ee;--ink:#2a1216;--mut:#6f5856;--mar:#6d0f1f;--mar2:#3e0710;--gold:#c79a3e;--gold2:#e9cf8c;--line:#ead9bf}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--ink);font:18px/1.7 'Mukta Malar',system-ui,sans-serif;overflow-x:clip}img{max-width:100%;height:auto}a{color:var(--mar)}
.top{background:#fffaf2;border-bottom:3px solid var(--gold)}.top>div{max-width:1080px;margin:0 auto;padding:10px 18px;display:flex;align-items:center;gap:10px}.top img{height:46px;width:auto;display:block}.top a:first-child{display:flex;align-items:center;gap:8px}.top a.b{margin-left:auto}
.b,.big{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 18px;border-radius:999px;font-weight:700;text-decoration:none;font-size:16px;white-space:nowrap}.b{border:1.5px solid var(--mar);background:#fff}.b.l{margin-left:0!important;padding:0 14px}.big{background:linear-gradient(#83142a,var(--mar2));color:var(--gold2);padding:0 28px;font-size:18px;min-height:52px}.big.w{background:#17803f;color:#fff}
main{max-width:760px;margin:0 auto;padding:22px 18px 40px}main.wide{max-width:1080px}.cr{font-size:15px;color:var(--mut);margin:0 0 10px}.cr a{color:inherit}
h1,h2{font-family:'Cormorant Garamond','Noto Serif Tamil',Georgia,serif;color:var(--mar);line-height:1.2;text-wrap:balance}h1{font-size:clamp(31px,6vw,46px);margin:0 0 8px;font-weight:600}h2{font-size:28px;margin:34px 0 8px;font-weight:600}
html[lang=ta] h1{font-size:clamp(26px,5vw,37px);line-height:1.4;font-weight:700}html[lang=ta] h2{font-size:23px;line-height:1.45;font-weight:700}
.by{color:var(--mut);font-size:15px;margin:0 0 16px}.hero{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:16px;border:1px solid var(--gold);background:#f1e9dc}.lead{font-size:20px;line-height:1.65}p{margin:10px 0}ul,ol{padding-left:24px;margin:8px 0}li{margin:6px 0}li::marker{color:var(--gold);font-weight:700}
.tip{background:#fff;border:1px solid var(--line);border-left:5px solid var(--gold);border-radius:10px;padding:14px 16px;margin:20px 0}.tb{overflow-x:auto;margin:18px 0}table{border-collapse:collapse;width:100%;background:#fff;font-size:16px;line-height:1.45}th,td{border:1px solid var(--line);padding:10px 11px;text-align:left;vertical-align:top}thead th{background:var(--mar);color:var(--gold2)}tbody th{color:var(--mar);width:23%}
.ph{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0}.ph a,.cd a{display:flex;flex-direction:column;background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden;text-decoration:none;color:var(--ink)}.ph img{aspect-ratio:1;object-fit:cover;width:100%;display:block}.ph span{padding:8px 10px 10px;font-size:14.5px;line-height:1.35}.ph b{display:block;color:var(--mar);font-size:15px}
.end{margin:34px 0 0;padding:24px 18px;background:linear-gradient(135deg,var(--mar),var(--mar2));color:#fff6e3;border-radius:18px;text-align:center}.end p{margin:0 0 14px}.end div{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}.end .big{background:var(--gold2);color:var(--mar2)}.end .big.w{background:#17803f;color:#fff}
.cd{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin:18px 0}.f{object-position:50% 3%}.cd img{aspect-ratio:4/3;object-fit:cover;width:100%;display:block}.cd span{padding:14px 16px 16px;display:block}.cd b{display:block;font:600 22px/1.25 'Cormorant Garamond','Noto Serif Tamil',serif;color:var(--mar)}html[lang=ta] .cd b{font-size:18px;line-height:1.5;font-weight:700}.cd i{font-style:normal;font-size:15.5px;line-height:1.5;color:var(--mut);display:block;margin-top:6px}
footer{background:var(--mar2);color:#f0dcc0;padding:22px 18px;text-align:center;font-size:15px}footer a{color:var(--gold2)}a:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
@media(max-width:760px){.cd{grid-template-columns:1fr}.cd a{flex-direction:row}.cd img{width:112px;height:auto;aspect-ratio:auto;align-self:stretch;flex:none}.cd span{padding:12px 14px}.ph{grid-template-columns:repeat(2,minmax(0,1fr))}.top img{height:38px}.top img.lb{height:24px}.top>div{padding:9px 12px;gap:7px}.b{min-height:42px;padding:0 13px;font-size:15px}.top a.s{display:none}.end .big{width:100%}table{font-size:14.5px;table-layout:fixed}th,td{padding:7px 6px;overflow-wrap:anywhere}tbody th{width:auto}html[lang=ta] table{font-size:13.5px}}"""
def links(b, l):
    def f(m):
        k, i, t = m.groups()
        if k == 'c': assert i in cats or i in ('all', 'u900', 'vest') or i.startswith('occ-'), i; return f'<a href="/#c={i}">{t}</a>'
        if k == 'p': assert i in pages, i; return f'<a href="/#page={i}">{t}</a>'
        assert i in slugs, i; return f'<a href="{url(l, i)}">{t}</a>'
    b = re.sub(r'\{([cpg]):([\w-]+)\|([^}]*)\}', f, b)
    def ph(m):
        o = ''
        for c in m[1].split():
            n, im, cat = items[c]; n = re.sub(r' – Design.*', '', n); o += f'<a href="/p/{c}"><img src="/{im}" alt="{html.escape(n)} {c}" loading="lazy" width="800" height="800"><span><b>{html.escape(n)}</b>{c}</span></a>'
        return f'<div class="ph">{o}</div>'
    b = re.sub(r'\{P:([^}]*)\}', ph, b); assert '{' not in b, b[b.index('{'):][:60]; return b.strip()
def shell(l, path, title, desc, img, body, ld, wide=False, kind='article'):
    o = 'ta' if l == 'en' else 'en'; w = W[l]; en, ta = (path, path.replace('/guide/', '/guide/ta/', 1)) if l == 'en' else (path.replace('/guide/ta/', '/guide/', 1), path); e = html.escape
    return f'''<!DOCTYPE html>
<html lang="{l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)} | ANNAMALAIYAAR TEX</title><meta name="description" content="{e(desc)}"><meta name="robots" content="index,follow,max-image-preview:large"><meta name="theme-color" content="#3e0710">
<link rel="canonical" href="{SITE}{path}"><link rel="alternate" hreflang="en" href="{SITE}{en}"><link rel="alternate" hreflang="ta" href="{SITE}{ta}"><link rel="alternate" hreflang="x-default" href="{SITE}{en}">
<meta property="og:type" content="{kind}"><meta property="og:site_name" content="ANNAMALAIYAAR TEX"><meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}"><meta property="og:url" content="{SITE}{path}"><meta property="og:image" content="{SITE}/{img}"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
<link rel="icon" href="/img/favicon.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600&family=Noto+Serif+Tamil:wght@700&family=Mukta+Malar:wght@400;700&display=swap" rel="stylesheet">
<style>{CSS}</style></head><body>
<header class="top"><div><a href="/" aria-label="ANNAMALAIYAAR TEX"><img src="/img/logo-emblem.png" alt=""><img class="lb" src="/img/logo-banner.png" alt="ANNAMALAIYAAR TEX"></a><a class="b" href="/#c=all">{w['shop']}</a><a class="b l" href="{ta if l == 'en' else en}" lang="{o}" hreflang="{o}">{w['other']}</a></div></header>
<main{' class="wide"' if wide else ''}>{body}
<section class="end"><p>{w['ship']}</p><div><a class="big" href="/#c=all">{w['go']}</a><a class="big w" href="https://wa.me/{WA}?text={'Hi%20ANNAMALAIYAAR%20TEX%2C%20I%20have%20a%20question.'}" target="_blank" rel="noopener">✆ {w['ask']}</a></div></section></main>
<footer>© 2026 <a href="/">ANNAMALAIYAAR TEX</a> · Elampillai, Salem 637502</footer></body></html>
'''
fam = lambda g: ' class="f"' if '/fam-' in g['img'] else ''
def cards(l, skip=None):
    return '<div class="cd">' + ''.join(f'<a href="{url(l, g["slug"])}"><img{fam(g)} src="/{g["img"]}" alt="" loading="lazy" width="800" height="600"><span><b>{html.escape(g[l]["t"])}</b><i>{html.escape(g[l]["d"])}</i></span></a>' for g in G if g['slug'] != skip) + '</div>'
def crumbs(l, last=None, path=None):
    L = [(W[l]['home'], '/'), (W[l]['guide'], url(l))] + ([(last, path)] if last else [])
    return {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': SITE + u} for i, (n, u) in enumerate(L)]}
org = {'@type': 'Organization', 'name': 'ANNAMALAIYAAR TEX', 'url': SITE + '/', 'logo': {'@type': 'ImageObject', 'url': SITE + '/img/logo.png'}}
out = os.path.join(root, 'guide'); shutil.rmtree(out, ignore_errors=True); urls = []
def save(path, text): d = os.path.join(root, path.strip('/')); os.makedirs(d, exist_ok=True); open(os.path.join(d, 'index.html'), 'w', encoding='utf8').write(text); urls.append(path)
for l in ('en', 'ta'):
    w = W[l]; save(url(l), shell(l, url(l), w['h'], w['d'], G[0]['img'], f'<p class="cr"><a href="/">{w["home"]}</a> › {w["guide"]}</p><h1>{w["h"]}</h1><p class="lead">{w["sub"]}</p>{cards(l)}', {'@context': 'https://schema.org', '@graph': [crumbs(l)]}, True, 'website'))
    for g in G:
        a = g[l]; p = url(l, g['slug']); assert os.path.exists(os.path.join(root, g['img']))
        ld = {'@context': 'https://schema.org', '@graph': [{'@type': 'Article', 'headline': a['t'], 'description': a['d'], 'image': [SITE + '/' + g['img']], 'inLanguage': l, 'datePublished': FIRST, 'dateModified': today, 'author': org, 'publisher': org, 'mainEntityOfPage': SITE + p}, crumbs(l, a['t'], p)]}
        save(p, shell(l, p, a['t'], a['d'], g['img'], f'<p class="cr"><a href="/">{w["home"]}</a> › <a href="{url(l)}">{w["guide"]}</a></p><article><h1>{html.escape(a["t"])}</h1><p class="by">{w["by"]}</p><img class="hero{" f" if "/fam-" in g["img"] else ""}" src="/{g["img"]}" alt="{html.escape(a["t"])}" width="800" height="450">{links(a["b"], l)}</article><h2>{w["more"]}</h2>{cards(l, g["slug"])}', ld))
home = ''.join(f'<a href="{url("en", g["slug"])}" data-gd><img src="{g["img"].replace("img/", "img/t/") if os.path.exists(os.path.join(root, g["img"].replace("img/", "img/t/"))) else g["img"]}" alt="" loading="lazy" width="110" height="110"><b data-ta="{html.escape(g["ta"]["t"])}">{html.escape(g["en"]["t"])}</b></a>' for g in G)
page = re.sub(r'<!--guide-->.*?<!--/guide-->', lambda m: '<!--guide-->' + home + '<!--/guide-->', page, flags=re.S); open(os.path.join(root, 'index.html'), 'w', encoding='utf8').write(page)
# Return & exchange policy as a page of its own, for Google Merchant Center. Keep the words the same as PAGES.returns in index.html
ret = """<p class="cr"><a href="/">Home</a> › Return &amp; exchange policy</p><h1>Return &amp; exchange policy</h1><p class="by">ANNAMALAIYAAR TEX, Elampillai, Salem</p>
<ul><li><b>No returns.</b> We do not take back or refund a product for a change of mind, colour or size. Please check the photos, details and size before you order.</li><li><b>Exchange only if the product reaches you damaged.</b></li><li>Tell us on WhatsApp <b>within 2 days of delivery</b>.</li><li>A full <b>unboxing video</b> (from opening the parcel) is needed for any exchange.</li><li>After we check the video, we will arrange the exchange.</li></ul>
<h2>How to ask for an exchange</h2><ol><li>Send the video and your Order ID on WhatsApp: <a href="https://wa.me/919080690940">+91 90806 90940</a></li><li>Or by email: <a href="mailto:annamalaiyaar280@gmail.com">annamalaiyaar280@gmail.com</a></li></ol>
<div lang="ta"><h2>திருப்பி அனுப்புதல் &amp; மாற்றம்</h2><ul><li><b>Return கிடையாது.</b> மனம் மாறினாலும், நிறம், அளவு பிடிக்கவில்லை என்றாலும் திரும்பப் பெறுவதோ, பணம் திருப்பித் தருவதோ இல்லை. Order செய்யும் முன் photo, விவரம், அளவு பாருங்கள்.</li><li><b>பொருள் சேதமடைந்து வந்தால் மட்டும் மாற்றித் தரப்படும்.</b></li><li>Delivery ஆன <b>2 நாளுக்குள்</b> WhatsApp-ல் தெரிவிக்கவும்.</li><li>Parcel திறப்பதிலிருந்து முழு <b>unboxing video</b> அவசியம்.</li><li>Video-வை சரிபார்த்த பின் மாற்றம் செய்து தருவோம்.</li></ul></div>
<p>Address: #15/165-A, Salem Main Road, Elampillai, Salem 637502, Tamil Nadu, India</p>"""
rp = shell('en', '/returns/', 'Return & exchange policy', 'No returns. Exchange only if the product reaches you damaged: tell us within 2 days of delivery with a full unboxing video.', 'img/fam-models.jpg', ret, {'@context': 'https://schema.org', '@type': 'WebPage', 'name': 'Return & exchange policy', 'url': SITE + '/returns/'}, False, 'website')
rp = re.sub(r'<link rel="alternate" hreflang[^>]*>', '', rp); rp = re.sub(r'<a class="b l"[^>]*>[^<]*</a>', '', rp); save('/returns/', rp)
alt = lambda p: f'<xhtml:link rel="alternate" hreflang="en" href="{SITE}{p.replace("/guide/ta/", "/guide/", 1)}"/><xhtml:link rel="alternate" hreflang="ta" href="{SITE}{p if p.startswith("/guide/ta/") else p.replace("/guide/", "/guide/ta/", 1)}"/>'
open(os.path.join(root, 'sitemap.xml'), 'w', encoding='utf8').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + f'  <url><loc>{SITE}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>\n' + ''.join(f'  <url><loc>{SITE}{p}</loc><lastmod>{today}</lastmod>{alt(p) if p.startswith('/guide/') else ''}</url>\n' for p in urls) + '</urlset>\n')
print(len(urls), 'pages')
