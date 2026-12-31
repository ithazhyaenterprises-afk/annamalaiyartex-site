/* Orders page: shows an alert for a new order, also when the page is closed */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>e.waitUntil((async()=>{
  let t='New order',b='Open the Orders page to see it.';
  try{const r=await fetch('/api/orders?days=4',{cache:'no-store',signal:AbortSignal.timeout?AbortSignal.timeout(8000):undefined});
    if(r.ok){const n=((await r.json()).orders||[]).filter(o=>o.s==='new'&&!o.hand),o=n[0];
      if(o){const q=o.items.reduce((a,i)=>a+i.q,0);t=n.length>1?n.length+' new orders':'New order '+o.no;b=(n.length>1?'Latest: '+o.no+', ':'')+'₹'+Number(o.amt).toLocaleString('en-IN')+(q?', '+q+(q>1?' items':' item'):'')}
      else{t='Alerts are on';b='You will get a message here when a new order comes.'}}}catch(x){}
  await self.registration.showNotification(t,{body:b,icon:'/img/icon-192.png',tag:'order',renotify:true})})()));
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const l=await self.clients.matchAll({type:'window',includeUncontrolled:true}),w=l.find(c=>new URL(c.url).pathname.startsWith('/orders'));if(w){await w.focus();w.postMessage('refresh')}else await self.clients.openWindow('/orders/')})())});
