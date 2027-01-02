// อัปเดตเวอร์ชัน 2.x: เครื่องที่เปิดค้างและเครื่องที่เปิดใหม่ต้องได้เวอร์ชันใหม่ (ไม่ต้องใช้ Firebase)
const {chromium}=require('playwright'),{spawn}=require('child_process'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os');
(async()=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'wtu-')),PORT=8134;fs.cpSync(path.join(__dirname,'..'),d,{recursive:true,filter:f=>!f.includes('.git')});fs.writeFileSync(d+'/config.js','const FB=null;');
  let tick=Date.now()/1e3;const set=(v,hash)=>{tick+=5;for(const [f,re,x]of[['app.js',/const VERSION='[^']+'/,`const VERSION='${v}'`],['sw.js',/HASH='\w+'/,`HASH='${hash}'`]]){fs.writeFileSync(`${d}/${f}`,fs.readFileSync(`${d}/${f}`,'utf8').replace(re,x));fs.utimesSync(`${d}/${f}`,tick,tick)}};set('8.1','aaaaaaaa');
  const srv=spawn('python3',['-m','http.server',String(PORT),'-d',d],{stdio:'ignore'});await new Promise(r=>setTimeout(r,700));const br=await chromium.launch();
  try{
    const c=await br.newContext(),p=await c.newPage();p.setDefaultTimeout(8000);const label=()=>p.locator('header small').innerText();
    await p.goto(`http://localhost:${PORT}/`);await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForFunction(()=>navigator.serviceWorker.controller);await p.reload();assert.equal(await label(),'8.1');
    await p.evaluate(()=>A.checkUpdate());assert.match(await p.locator('#toast').innerText(),/ล่าสุดแล้ว \(8\.1\)/);
    set('8.2','bbbbbbbb');await p.evaluate(()=>A.checkUpdate());await p.click('[data-a=update]');await p.waitForFunction(()=>typeof VERSION!=='undefined'&&VERSION==='8.2');assert.equal(await label(),'8.2');
    set('8.3','cccccccc');await p.reload();await p.waitForSelector('[data-a=update]');await p.click('[data-a=update]');await p.waitForFunction(()=>typeof VERSION!=='undefined'&&VERSION==='8.3');assert.deepEqual(await p.evaluate(()=>caches.keys()),['wtl2-/-cccccccc']);
    // เปิดครั้งแรกแล้วไม่เคยโหลดใหม่ ก็ต้องขึ้นแถบอัปเดต
    const q=await(await br.newContext()).newPage();q.setDefaultTimeout(8000);await q.goto(`http://localhost:${PORT}/`);await q.waitForFunction(()=>navigator.serviceWorker.controller);set('8.4','dddddddd');await q.evaluate(()=>A.checkUpdate());await q.click('[data-a=update]');await q.waitForFunction(()=>typeof VERSION!=='undefined'&&VERSION==='8.4');
    // โหลดหน้าซ้ำทันทีขณะสลับชุด ต้องไม่ค้าง และจบที่ชุดใหม่
    for(let n=0;n<8;n++){set('9.'+n,'eeeeeee'+n);await q.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();r.update()});await q.waitForTimeout(n*25);for(let i=0;i<3;i++)await q.reload({timeout:5000});await q.waitForFunction(()=>document.querySelector('[data-a=update]')||typeof VERSION!=='undefined');}
    assert.equal(await q.evaluate(()=>VERSION),'8.4'); // ไม่กดก็ยังเป็นชุดเดิมครบทุกไฟล์
    await q.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()});await q.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration();return r.waiting&&!r.installing&&(await caches.keys()).some(k=>k.endsWith('eeeeeee7'))});await q.click('[data-a=update]');await q.waitForFunction(()=>typeof VERSION!=='undefined'&&VERSION==='9.7');
    // สองแท็บ: กดอัปเดตที่แท็บหนึ่ง อีกแท็บขึ้นแถบให้โหลดใหม่เอง ไม่เด้งกลางคัน
    const r2=await q.context().newPage();await r2.goto(`http://localhost:${PORT}/`);set('9.8','ffffffff');await q.evaluate(()=>A.checkUpdate());await q.click('[data-a=update]');await q.waitForFunction(()=>typeof VERSION!=='undefined'&&VERSION==='9.8');assert.equal(await r2.evaluate(()=>VERSION),'9.7');await r2.click('[data-a=update]');await r2.waitForFunction(()=>typeof VERSION!=='undefined'&&VERSION==='9.8');
    console.log('อัปเดต 2.x ผ่าน');
  }finally{await br.close();srv.kill();fs.rmSync(d,{recursive:true})}
})().catch(e=>{console.error(e);process.exit(1)});
