// ใช้ไฟล์จากแคชเสมอ (ทำงานได้ตอนไม่มีเน็ต) ทุกครั้งที่แก้ไฟล์แอปต้องเปลี่ยนรหัสท้าย C เพื่อให้เครื่องที่ติดตั้งแล้วโหลดชุดใหม่
// รหัสที่ถูกต้องดูได้จาก node test/update.test.cjs
const C='wangtalay-7ee43667', F=['./','index.html','style.css','seed.js','app.js','manifest.webmanifest','icon-192.png','icon-512.png','itim-thai.woff2','itim-latin.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('wangtalay-')&&k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(C).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)));
});
