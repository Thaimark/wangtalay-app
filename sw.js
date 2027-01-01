// เปิดจากแคชก่อนเสมอ (ใช้ได้ตอนไม่มีเน็ต) แล้วดึงเวอร์ชันใหม่เงียบๆ มาใช้ครั้งถัดไป
const C='wangtalay-1', F=['./','index.html','style.css','seed.js','app.js','manifest.webmanifest','icon-192.png','icon-512.png','itim-thai.woff2','itim-latin.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('wangtalay-')&&k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(C).then(async c=>{
    const hit=await c.match(e.request,{ignoreSearch:true}), net=fetch(e.request).then(r=>{if(r.ok)c.put(e.request,r.clone());return r});
    if(hit){e.waitUntil(net.catch(()=>{}));return hit} return net}));
});
