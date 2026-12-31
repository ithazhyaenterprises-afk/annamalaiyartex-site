/* network-first: always fresh site, offline fallback. Photos and fonts are left to the browser's own cache (_headers) */
const C='at-v3';
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin||/^\/api\//.test(new URL(r.url).pathname)||/^\/(img\/|gimg\/|fonts\/|products\.txt$|pinterest\.tsv$)/.test(new URL(r.url).pathname))return;
 e.respondWith(fetch(r).then(res=>{if(res.ok){const p=new URL(r.url).pathname.startsWith('/p/');if(!p){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}}return res}).catch(()=>caches.match(r).then(m=>m||caches.match('/'))))});
/* messages the customer asked for: order updates and offers */
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){}
 e.waitUntil(self.registration.showNotification(d.t||'ANNAMALAIYAAR TEX',{body:d.b||'',icon:'/img/icon-192.png',image:d.i,tag:d.g||'at',renotify:true,data:{u:d.u||'/'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();let u='/';try{const x=new URL((e.notification.data||{}).u||'/',location.origin);if(x.origin===location.origin)u=x.href}catch(x){}
 e.waitUntil(self.clients.openWindow(u))});
