"""Makes data/feed.json (words, photos and Google fields of every product, used by /products.txt and /p/...) and sitemap-products.xml.
Run after adding or changing products (after tools/make_price.py):  python3 tools/make_feed.py"""
import datetime, functools, html, http.server, json, os, re, threading
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SITE = 'https://annamalaiyartex.pages.dev'
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=root)); threading.Thread(target=srv.serve_forever, daemon=True).start()
page = open(os.path.join(root, 'index.html'), encoding='utf8').read(); a = 'window.__AT={'; assert page.count(a) == 1
page = page.replace(a, 'Object.assign(window,{FABC,DFAB,DSG,I18N,isCombo,SIZES,CFG});' + a)
with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page(); base = f'http://127.0.0.1:{srv.server_port}/'
    pg.route('**/*', lambda r: r.fulfill(body=page, content_type='text/html') if r.request.url == base else r.continue_() if '127.0.0.1' in r.request.url else r.abort())
    pg.goto(base); pg.wait_for_function('window.__AT')
    P = pg.evaluate("""()=>__AT.P.map(p=>({c:p.code,n:p.name,cat:p.cat,k:p.kind,kids:!!p.kids,two:!!p.two,a:p.ageN||0,fam:p.fam||'',cf:p.cf||'',co:p.co||'',combo:isCombo(p),fab:FABC[p.cat]||DFAB[p.dz]||'',g:DSG[p.dz]||DSG[p.code]||{m:[],b:'-'},dz:p.dz||'',base:p.base||0,hide:!!p.hideList}))""")
    EN = pg.evaluate("()=>Object.fromEntries(Object.entries(I18N).filter(([k])=>/^(co|mo|bd)_/.test(k)).map(([k,v])=>[k,v.en]))"); SZ = pg.evaluate('()=>SIZES'); L1, L2 = pg.evaluate('()=>[CFG.sareeLength,CFG.blouseLength]'); b.close()
IT = json.load(open(os.path.join(root, 'data', 'items.json'))); FAB = {'semi': 'Semi silk', 'sc': 'Silk cotton', 'cot': 'Cotton'}; END = 'Free shipping all over India, sent directly by the maker in Elampillai, Salem.'
OUT = {}; seen = {}
for p in P:
    c = p['c']; name = re.sub(r'\s+', ' ', p['n']); d = re.search(r' – Design (\d+)$', name); core = name[:d.start()] if d else name; no = f', Design {d[1]}' if d else ''
    cols = [EN['co_' + x] for x in p['co'][:2]]; col = '/'.join(dict.fromkeys(cols)); one = cols[0] if cols else ''; fab = FAB.get(p['fab'], ''); x = {'i': IT[c][1]}
    mot = [EN['mo_' + m] for m in p['g']['m'] if m not in ('pl', 'sh', 'dp')]; bd = EN.get('bd_' + p['g']['b'], '') if p['g']['b'] not in '-n' else ''
    if p['kids']:
        boy = p['cat'] == 'kidsdhoti'; age = p['a']; t = core.replace('Pattu Paavadai Sattai –', 'Girls Pattu Paavadai Sattai,').replace('Kids Dhoti Shirt –', 'Boys Vesti Shirt Set,').replace('White Dhoti', 'White Vesti')
        t = f'{t}, Age {age}' + ('' if boy else no); x.update(p='Kids Wear > ' + ('Boys Vesti Shirt' if boy else 'Pattu Paavadai Sattai'), y='o', g='male' if boy else 'female', z=f'{age} years', a='infant' if age < 1 else 'toddler' if age <= 5 else 'kids' if age <= 13 else 'adult')
        x['d'] = (f'Shirt and vesti set for boys, age {age}. Cotton.' if boy else f'Skirt and blouse set for girls, age {age}. {fab}.') + f' Colour: {col}. {END}'
    elif p['k'] == 'vesti':
        t = f'Men {core}{no}'; x.update(p='Vesti Shirts', y='o', g='male', a='adult', z=f'{SZ[0]}-{SZ[-1]}'); fab = 'Cotton' if 'Cotton' in core else ''
        x['d'] = f'Shirt and vesti set for men, shirt sizes {", ".join(map(str, SZ))}. Colour: {col}. {END}'
    elif p['combo']:
        t = core.replace('Couple Combo (Saree + Vesti + Shirt)', f'{one} Couple Combo, Saree + Vesti + Shirt'.strip()) + no; x.update(p='Couple Combo', y='o', g='unisex', a='adult', z=f'{SZ[0]}-{SZ[-1]}' if p['cat'] == 'combo' else 'Free Size')
        x['d'] = f'Matching set for a couple: one saree ({fab.lower()}, {L1}, with {L2} blouse piece, not stitched), one shirt and one vesti. Colour: {col}. {END}' if fab else f'Matching set for a couple: one saree with blouse piece, one shirt and one vesti. Colour: {col}. {END}'
    elif p['two']:
        t = f'{core}, {" and ".join(cols)}, 2 Sarees with Blouse Pieces{no}'; x.update(p='Sarees > ' + IT[c][2].replace(' Saree', ''), y='s', g='female', a='adult', z='Free Size')
        x['d'] = f'Set of 2 sarees, both as in the photo. Each saree is {L1} long, with a {L2} blouse piece (not stitched). Colours: {" and ".join(cols)}. {END}'
    else:
        t = core if p['cat'] == 'royal' else f'{one} {core}'.strip(); t += ('' if p['cat'] == 'royal' else ' Piece' if core.endswith('Blouse') else ' and Blouse Piece' if ' with ' in core else ' with Blouse Piece') + no; x.update(p='Sarees > ' + IT[c][2].replace(' Saree', ''), y='s', g='female', a='adult', z='Free Size')
        zari = not (p['cat'] in ('digital', 'fancy', 'narayana', 'spacesilk') or re.match(r'^(d\d+|n[12]|sp)$', p['dz']))
        x['d'] = f'{fab or "Saree"}{" saree" if fab else ""}, {L1} long, with a {L2} blouse piece (not stitched).' + (f' Design: {", ".join(mot).lower()}.' if mot else '') + (f' {bd}{" in zari" if zari else ""}.' if bd else '') + f' Colour: {col}. {END}'
    x.update(t=t[:150], c=col); x['m'] = fab
    g = p['fam'] or p['cf']; key = (g, col, x['z'])
    if g and key not in seen: seen[key] = c; x['f'] = g
    more = [y for y in (re.sub(r'\.jpg$', f'-{n}.jpg', x['i']) for n in (2, 3)) if os.path.exists(os.path.join(root, y))]  # second and third photo
    if more: x['j'] = more
    OUT[c] = {k: v for k, v in x.items() if v}
assert len(OUT) == len(P) and len({v['t'] + k for k, v in OUT.items()}) == len(P)
json.dump({'items': OUT}, open(os.path.join(root, 'data', 'feed.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
heads = {}; urls = []
for p in P:
    if p['fam']:
        if p['fam'] in heads: continue   # kids sets: one page for a design, not one for each age
        heads[p['fam']] = 1
    urls.append(f'  <url><loc>{SITE}/p/{p["c"]}</loc><image:image><image:loc>{SITE}/{IT[p["c"]][1]}</image:loc></image:image></url>\n')
open(os.path.join(root, 'sitemap-products.xml'), 'w', encoding='utf8').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' + ''.join(urls) + '</urlset>\n')
print(len(OUT), 'products,', len(urls), 'pages in the sitemap,', os.path.getsize(os.path.join(root, 'data', 'feed.json')) // 1024, 'KB')
