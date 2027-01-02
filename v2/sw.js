// ลิงก์ทดลองย้ายไปลิงก์หลักแล้ว: เปิดหน้าใหม่ให้โหลดจากเว็บ (หน้าพาไปลิงก์หลัก)
// ไฟล์อื่นยังให้จากแคชชุดเก่า เพราะหน้าเก่าที่กำลังโหลดค้างอยู่ต้องได้ไฟล์ครบชุด และใช้ต่อได้ถ้าไม่มีเน็ต
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  const old=()=>caches.match(e.request,{ignoreSearch:true});
  e.respondWith(e.request.mode==='navigate'?fetch(e.request.url,{cache:'no-store'}).catch(async x=>await old()||Promise.reject(x)):old().then(r=>r||fetch(e.request)));
});
