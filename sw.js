/* network-first: always fresh site, offline fallback */
const C='at-v2';
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin||/^\/api\//.test(new URL(r.url).pathname)||/^\/(img\/.*\.jpg$|gimg\/|products\.txt$)/.test(new URL(r.url).pathname))return;
 e.respondWith(fetch(r).then(res=>{if(res.ok){const p=new URL(r.url).pathname.startsWith('/p/');if(!p){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}}return res}).catch(()=>caches.match(r).then(m=>m||caches.match('/'))))});
