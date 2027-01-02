// รหัสแคชใน sw.js ต้องตรงกับไฟล์แอป และเครื่องที่ติดตั้งแล้วต้องอัปเดตได้โดยข้อมูลไม่หาย
const {chromium}=require('playwright'),{spawn}=require('child_process'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os');
const root=path.join(__dirname,'..'),sw=fs.readFileSync(root+'/sw.js','utf8');
const files=eval(sw.match(/F=(\[.*?\])/)[1]).filter(f=>f!=='./'),sha=require('crypto').createHash('sha256');
files.forEach(f=>sha.update(fs.readFileSync(path.join(root,f))));
const want=sha.digest('hex').slice(0,8),have=sw.match(/wangtalay-(\w+)'/)[1];
if(want!==have){console.error(`แก้รหัสใน sw.js จาก ${have} เป็น ${want}`);process.exit(1)}
(async()=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'wtl-'));[...files,'sw.js'].forEach(f=>fs.copyFileSync(path.join(root,f),path.join(d,f)));
  const srv=spawn('python3',['-m','http.server','8127','-d',d],{stdio:'ignore'});await new Promise(r=>setTimeout(r,800));
  const br=await chromium.launch();
  try{
    const p=await (await br.newContext({viewport:{width:400,height:760}})).newPage();p.setDefaultTimeout(6000);
    await p.goto('http://localhost:8127/');await p.waitForFunction(()=>navigator.serviceWorker.controller);
    assert(await p.locator('#warn').isHidden(),'ติดตั้งครั้งแรกต้องไม่แจ้ง');
    await p.evaluate(async()=>{S.dishes[0].vs[0].price=47;await save()});
    fs.writeFileSync(d+'/app.js',fs.readFileSync(d+'/app.js','utf8').replace(/VERSION='[^']+'/,"VERSION='9.9'"));
    fs.writeFileSync(d+'/sw.js',sw.replace(have,'feedbeef'));
    await p.reload();await p.locator('[data-a=update]').waitFor();
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/u-bar.png'});
    await p.click('[data-a=update]');await p.waitForFunction(()=>typeof VERSION!=='undefined'&&VERSION==='9.9'&&S.dishes[0].vs[0].price===47);
    assert(await p.locator('#warn').isHidden());console.log('อัปเดตผ่าน');
  }finally{await br.close();srv.kill();fs.rmSync(d,{recursive:true})}
})().catch(e=>{console.error(e);process.exit(1)});
