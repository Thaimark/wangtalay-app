// อัปเดตเวอร์ชัน 2.x: เครื่องที่เปิดค้างและเครื่องที่เปิดใหม่ต้องได้เวอร์ชันใหม่ (ไม่ต้องใช้ Firebase)
const {chromium}=require('playwright'),{spawn}=require('child_process'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os');
(async()=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'wtu-')),PORT=8134;fs.cpSync(path.join(__dirname,'..'),d+'/v2',{recursive:true});fs.writeFileSync(d+'/v2/config.js','const FB=null;');
  const set=(v,hash)=>{for(const [f,re,x]of[['app.js',/const VERSION='[^']+'/,`const VERSION='${v}'`],['sw.js',/HASH='\w+'/,`HASH='${hash}'`]])fs.writeFileSync(`${d}/v2/${f}`,fs.readFileSync(`${d}/v2/${f}`,'utf8').replace(re,x))};set('8.1','aaaaaaaa');
  const srv=spawn('python3',['-m','http.server',String(PORT),'-d',d],{stdio:'ignore'});await new Promise(r=>setTimeout(r,700));const br=await chromium.launch();
  try{
    const c=await br.newContext(),p=await c.newPage();p.setDefaultTimeout(8000);const label=()=>p.locator('header small').innerText();
    await p.goto(`http://localhost:${PORT}/v2/`);await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForFunction(()=>navigator.serviceWorker.controller);await p.reload();assert.equal(await label(),'ทดลอง 8.1');
    await p.evaluate(()=>A.checkUpdate());assert.match(await p.locator('#toast').innerText(),/ล่าสุดแล้ว \(8\.1\)/);
    set('8.2','bbbbbbbb');await p.evaluate(()=>A.checkUpdate());await p.click('[data-a=update]');await p.waitForFunction(()=>VERSION==='8.2');assert.equal(await label(),'ทดลอง 8.2');
    set('8.3','cccccccc');await p.reload();await p.waitForSelector('[data-a=update]');await p.click('[data-a=update]');await p.waitForFunction(()=>VERSION==='8.3');assert.deepEqual(await p.evaluate(()=>caches.keys()),['wtl2-trial-cccccccc']);
    console.log('อัปเดต 2.x ผ่าน');
  }finally{await br.close();srv.kill();fs.rmSync(d,{recursive:true})}
})().catch(e=>{console.error(e);process.exit(1)});
