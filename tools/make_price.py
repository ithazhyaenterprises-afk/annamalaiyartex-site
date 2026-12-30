"""Writes data/price.json (payment server) and data/items.json (names and photos for the Orders page) from index.html.
Run after changing any price, discount offer or product in index.html:  python3 tools/make_price.py"""
import json, threading, http.server, functools, os
from playwright.sync_api import sync_playwright
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
class S(http.server.ThreadingHTTPServer):
    def handle_error(self, *a): pass
srv = S(('127.0.0.1', 0), functools.partial(H, directory=root))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page()
    pg.route('**/*', lambda r: r.continue_() if '127.0.0.1' in r.request.url else r.abort())
    pg.goto(f'http://127.0.0.1:{srv.server_port}/'); pg.wait_for_function('window.__AT')
    d = pg.evaluate("""()=>({offer:__AT.offer,points:__AT.points,gift:__AT.gift,sheet:__AT.sheet,items:Object.fromEntries(__AT.P.map(p=>[p.code,Object.assign({k:p.kind==='vesti'?'v':p.kids?'c':'s',b:p.base||0},p.kids&&p.ageN?{a:p.ageN}:{},p.kids&&p.bands?{r:p.bands}:{},p.kind==='saree'?{h:1}:{})])),n:__AT.P.length,list:Object.fromEntries(__AT.P.map(p=>[p.code,[p.name,p.img,((__AT.CATS.find(c=>c.id===p.cat)||__AT.FILTERS.find(f=>f.id===p.cat)||{}).name||(p.kind==='vesti'?'Vesti Shirt':''))]]))})""")
    b.close()
L = d.pop('list'); json.dump(L, open(os.path.join(root, 'data', 'items.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
n = d.pop('n'); assert n == len(d['items']), 'duplicate codes'
json.dump(d, open(os.path.join(root, 'data', 'price.json'), 'w'), separators=(',', ':'))
print(n, 'products,', os.path.getsize(os.path.join(root, 'data', 'price.json')) // 1024, 'KB', d['offer'])
