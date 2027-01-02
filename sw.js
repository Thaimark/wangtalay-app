// ใช้ไฟล์จากแคชเสมอ ทุกครั้งที่แก้ไฟล์แอปต้องเปลี่ยน HASH (ค่าที่ถูกดูได้จาก node test/app.test.cjs)
const HASH='d1a9d8ef', F=['./','index.html','style.css','config.js','seed.js','store.js','stats.js','back.js','insight.js','close.js','app.js','firebase-app-compat.js','firebase-auth-compat.js','firebase-firestore-compat.js','manifest.webmanifest','icon-192.png','icon-512.png','itim-thai.woff2','itim-latin.woff2'];
const P='wtl2-'+new URL(self.registration.scope).pathname+'-', C=P+HASH;
// ชุดใหม่รอจนผู้ใช้กด "อัปเดต" จึงสลับ: ถ้าสลับเองตอนมีคนโหลดหน้าพอดี หน้าจะค้าง
// ยกเว้นครั้งแรกหรือมาจาก 1.1 ให้สลับเลย เพราะหน้า 1.1 ไม่รู้จักวิธีรอ
self.addEventListener('install',e=>e.waitUntil(caches.keys().then(async ks=>{await (await caches.open(C)).addAll(F.map(u=>new Request(u,{cache:'reload'})));if(!ks.some(k=>k.startsWith(P)&&k!==C))self.skipWaiting()})));
self.addEventListener('message',e=>{if(e.data==='skip')self.skipWaiting()});
// ลบเฉพาะแคชของโฟลเดอร์นี้ ไม่แตะแคชของ 1.1 (/v1/) ที่เก็บไว้ถอยกลับ
self.addEventListener('activate',e=>{self.clients.claim();e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&k.startsWith(P)).map(k=>caches.delete(k)))))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(C).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)));
});
