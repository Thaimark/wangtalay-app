// ใช้ไฟล์จากแคชเสมอ ทุกครั้งที่แก้ไฟล์แอปต้องเปลี่ยน HASH (ค่าที่ถูกดูได้จาก node v2/test/app.test.cjs)
const HASH='1c199e3e', F=['./','index.html','style.css','config.js','seed.js','store.js','stats.js','back.js','insight.js','close.js','app.js','firebase-app-compat.js','firebase-auth-compat.js','firebase-firestore-compat.js','manifest.webmanifest','icon-192.png','icon-512.png','itim-thai.woff2','itim-latin.woff2'];
const TRIAL=self.registration.scope.endsWith('/v2/'), P=TRIAL?'wtl2-trial-':'wtl2-live-', C=P+HASH;
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
// ตัวทดลองต้องไม่ลบแคชของเวอร์ชัน 1.1 ที่ยังใช้ขายอยู่
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&(k.startsWith(P)||!TRIAL&&k.startsWith('wangtalay-'))).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(C).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)));
});
