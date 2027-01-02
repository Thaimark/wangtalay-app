// ข้อมูลย้อนหลังและช่วยคัดเมนู (ใช้ Firebase Emulator คนละ project กับชุดอื่น จึงรันพร้อมกันได้)
const {chromium}=require('playwright'),{spawn,execFileSync}=require('child_process'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os');
const root=path.join(__dirname,'..'),PROJ='demo-wtl-back',PORT=8133,shots=process.env.SHOTS,ok=s=>console.log('✓',s);
(async()=>{
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJ}/databases/(default)/documents`,{method:'DELETE'});
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/accounts`,{method:'DELETE'});
  await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts`,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer owner'},body:JSON.stringify({localId:'SHOP_UID',email:'shop@example.com',password:'secret123'})});
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'wtb-'));fs.cpSync(root,d,{recursive:true,filter:f=>!f.includes('.git')});
  fs.writeFileSync(d+'/config.js',`const FB={apiKey:'x',projectId:'${PROJ}',authDomain:'x',appId:'x',emulator:true};`);
  const srv=spawn('python3',['-m','http.server',String(PORT),'-d',d],{stdio:'ignore'});await new Promise(r=>setTimeout(r,700));
  const br=await chromium.launch(),errs=[];
  try{
    const c=await br.newContext({viewport:{width:1180,height:1000},acceptDownloads:true,timezoneId:'Asia/Bangkok'}),p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
    await p.clock.setFixedTime(new Date('2027-01-10T15:30:00+07:00'));
    await p.goto(`http://localhost:${PORT}/`);await p.fill('[name=email]','shop@example.com');await p.fill('[name=pass]','secret123');await p.click('#login .go');await p.click('[data-a=useSeed]');await p.locator('#ask button[value=ok]').click();await p.waitForSelector('.dish');await p.waitForFunction(()=>L.dev);
    const nav=t=>p.locator('#nav button',{hasText:t}).click(), idle=()=>p.waitForFunction(()=>view==='stats'&&rolled===day()&&backLoaded&&!St.busy);
    const dialog=async()=>{await p.click('[data-a=back]');await p.waitForSelector('#bkyear')}, imp=async f=>{await p.setInputFiles('#bkfile',f);await p.waitForFunction(()=>document.querySelector('#dlg h2')?.textContent==='ตรวจก่อนนำเข้า')};
    await nav('ยอดขาย');await idle();await dialog();
    // แบบฟอร์มรายเดือนปี 2569 กรอกแล้วนำเข้า
    const [dl]=await Promise.all([p.waitForEvent('download'),p.click('[data-a=bkTpl][data-v=year]')]);await dl.saveAs(d+'/t.csv');
    const rows=fs.readFileSync(d+'/t.csv','utf8').replace(/^\ufeff/,'').split('\r\n').map(l=>l.split(','));assert.equal(rows[0].length,3+24);assert.equal(rows[0][3],'ม.ค. 2569 จำนวน');
    const at=code=>rows.find(r=>r[0]===code);
    for(let m=0;m<12;m++){ // กะเพราหมูขายดีคงที่, ผัดฉ่ารวมลดลงครึ่งปีหลัง, กุ้งก้ามขายเป็นกิโล
      at('M006')[3+m*2]='200';at('M006')[4+m*2]='9000';at('M008')[3+m*2]='๑๐๐';at('M001')[3+m*2]='150';at('M001')[4+m*2]='6750';
      at('D14')[3+m*2]=m<9?'40':'5';at('D14')[4+m*2]=m<9?'4000':'500'}
    rows.push(['','เมนูเลิกขาย','จาน','10','500']);
    const csv=()=>rows.map(r=>r.join(',')).join('\r\n'),want=12*(9000+6000+6750)+9*4000+3*500+500;
    fs.writeFileSync(d+'/a.csv','\ufeff'+csv());await imp(d+'/a.csv');const txt=await p.locator('#dlg').innerText();assert(txt.includes(want.toLocaleString('th-TH')+' ฿'),txt);assert(txt.includes('72,000 ฿ เป็นยอดประมาณ'),txt);if(shots)await p.screenshot({path:shots+'/bk-check.png'});
    await p.click('[data-a=doImport][data-v=all]');await p.waitForFunction(()=>B.size===12&&document.querySelector('#bkyear'));if(shots)await p.screenshot({path:shots+'/bk-menu.png'});await p.click('#dlg [data-a=closeDlg]');
    const year=()=>p.evaluate(()=>{const t=pool('2026-01-01','2026-12-31'),s=o=>Object.values(o).reduce((a,b)=>a+b,0);return [t.sum,s(t.cats),s(t.ings),s(t.ch)]});
    assert.deepEqual(await year(),[want,want,want,want]);ok('แบบฟอร์ม Excel นำเข้าแล้วยอดตรงทุกมุมมอง รวมเลขไทยและยอดประมาณ');
    // นำเข้าซ้ำ ทั้ง xlsx และ CSV รหัสไทยเก่า: ต้องแทนที่ ไม่บวกซ้ำ
    fs.writeFileSync(d+'/r.json',JSON.stringify(rows));
    execFileSync('python3',['-c',`import json,openpyxl
rows=json.load(open('${d}/r.json'));wb=openpyxl.Workbook();ws=wb.active
for r in rows: ws.append([int(x) if x.isascii() and x.isdigit() else (x or None) for x in r])
wb.save('${d}/a.xlsx');open('${d}/b.csv','wb').write('\\r\\n'.join(','.join(r) for r in rows).encode('cp874','replace'))`]);
    for(const f of['a.xlsx','b.csv']){await dialog();await imp(d+'/'+f);assert((await p.locator('#dlg').innerText()).includes('12 ช่วงเคยนำเข้าแล้ว'));await p.click('[data-a=doImport][data-v=all]');await p.waitForSelector('#bkyear');await p.click('#dlg [data-a=closeDlg]');assert.deepEqual(await year(),[want,want,want,want],f)}
    ok('ไฟล์ .xlsx และ CSV จาก Excel ไทย นำเข้าซ้ำแล้วไม่นับซ้ำ');
    // ไฟล์ผิด: ห้ามนำเข้า
    fs.writeFileSync(d+'/bad.csv','รหัส,เมนู,หน่วย,ม.ค. 2569 จำนวน,ก.พ. 2571 จำนวน\nM006,กะเพรา,จาน,สิบ,5\nM024,ข้าวไข่เจียว,จาน,4,');await dialog();await imp(d+'/bad.csv');const e=await p.locator('#dlg').innerText();assert(/ไม่ใช่ตัวเลข/.test(e)&&/ไม่ใช่ช่วงเวลาที่ผ่านมา/.test(e)&&/ต้องใส่ยอดเงิน/.test(e),e);assert.equal(await p.locator('[data-a=doImport]').count(),0);await p.click('#dlg [data-a=closeDlg]');ok('ไฟล์ที่กรอกผิดบอกจุดผิดและไม่นำเข้า');
    // รายวันทับเดือนที่มีแล้ว: เตือนและข้ามได้
    fs.writeFileSync(d+'/day.csv','รหัส,เมนู,หน่วย,5 ธ.ค. 2569 จำนวน,5 ธ.ค. 2569 ยอดเงิน,5 ม.ค. 2570 จำนวน,5 ม.ค. 2570 ยอดเงิน\nM006,กะเพรา,จาน,3,150,2,90');await dialog();await imp(d+'/day.csv');assert(/1 ช่วงมียอดอยู่ในระบบแล้ว/.test(await p.locator('#dlg').innerText()));await p.click('[data-a=doImport][data-v=clean]');await p.waitForFunction(()=>B.has('2027-01-05'));assert(!await p.evaluate(()=>B.has('2026-12-05')));assert.equal(await p.evaluate(()=>one('2027-01-05').sum),90);await p.click('#dlg [data-a=closeDlg]');ok('ช่วงที่มียอดแล้วเตือนก่อน ไม่นับซ้ำ');
    // คัดเมนู แนวโน้ม
    await p.click('[data-a=stKind][data-v=year]');await p.click('[data-a=stStep][data-n="-1"]');await idle();await p.click('[data-a=stTab][data-v=cut]');
    const rv=await p.evaluate(()=>{const g=review(pool('2026-01-01','2026-12-31')),f=id=>Object.keys(g).find(k=>g[k].some(x=>x.d.id===id)),w=id=>Object.values(g).flat().find(x=>x.d.id===id).why.join();return {kp:f('D2'),kw:w('D2'),cha:w('D14'),none:f('D3'),nw:w('D3'),n:Object.values(g).flat().length,all:S.dishes.length,last:lastSold().D14}});
    assert.equal(rv.kp,'keep');assert.equal(rv.kw,'');assert(/ลดลง 88%/.test(rv.cha),rv.cha);assert.equal(rv.none,'cut');assert(/ไม่มีคนสั่งเลย/.test(rv.nw));assert.equal(rv.n,rv.all);assert.equal(rv.last,'2026-12');if(shots)await p.screenshot({path:shots+'/bk-cut.png',fullPage:true});
    await p.click('[data-a=stTab][data-v=menu]');assert(/กำลังลง[\s\S]*ผัดฉ่า/.test(await p.locator('.sales').innerText()));if(shots)await p.screenshot({path:shots+'/bk-trend.png',fullPage:true});ok('แนวโน้มและคัดเมนูพร้อมเหตุผล');
    // พักขายแล้วหายจากหน้าสั่ง กลับมาขายได้
    await p.click('[data-a=stTab][data-v=cut]');await p.locator('[data-a=offDish][data-v=D3]').click();await p.waitForFunction(()=>dishOf('D3').off==='2027-01-10');await nav('สั่ง');assert.equal(await p.locator('.dish[data-v=D3]').count(),0);assert.equal(await p.locator('.dish').count(),50);
    await nav('ยอดขาย');await idle();await p.click('[data-a=stStep][data-n="-1"]');await idle();await p.locator('[data-a=onDish][data-v=D3]').click();await p.waitForFunction(()=>!dishOf('D3').off);ok('พักขายและกลับมาขาย');
    // ของชั่ง: ใส่กิโลได้เงิน ใส่เงินได้กิโล
    await nav('สั่ง');await p.evaluate(()=>{const d=S.dishes.find(d=>d.kg&&d.vs.length>1);self.K=d;A.dish({v:d.id})});const val=()=>p.evaluate(()=>[document.querySelector('#pkg').value,document.querySelector('#pbaht').value]),r0=await p.evaluate(()=>K.vs.map(v=>v.price));
    await p.fill('#pbaht','200');assert.deepEqual(await val(),['','200']);assert(await p.locator('#put').isDisabled());
    await p.locator('#dlg [data-a=v]').nth(0).click();assert.deepEqual(await val(),[String(Math.round(200/r0[0]*1000)/1000),'200']);
    await p.locator('#dlg [data-a=v]').nth(1).click();assert.deepEqual(await val(),[String(Math.round(200/r0[1]*1000)/1000),'200']);if(shots)await p.screenshot({path:shots+'/weigh.png'});
    await p.fill('#pkg','๐.๗๕');assert.deepEqual(await val(),['๐.๗๕',String(Math.round(r0[1]*.75))]);await p.fill('#pkg','0');assert.deepEqual(await val(),['0','']);assert(await p.locator('#put').isDisabled());
    // ทุกยอดเงิน 1–1,500 ต้องได้เงินตรงตามที่พิมพ์ และเปิดแก้ไขแล้วไม่เปลี่ยน
    assert.deepEqual(await p.evaluate(()=>{const bad=[];for(const v of K.vs)for(let b=1;b<=1500;b++){P.v=v.id;P.by='baht';P.baht=String(b);const l=pickLine();L.cart.lines=[l];A.editLine({v:0});const m=pickLine();if(l.price!==b||m.price!==b||m.kg!==l.kg)bad.push([v.price,b,l,m.price,m.kg])}L.cart.lines=[];return bad.slice(0,3)}),[]);
    await p.evaluate(()=>{document.querySelector('#dlg').close();A.dish({v:K.id})});await p.locator('#dlg [data-a=v]').nth(0).click();await p.click('[data-a=baht][data-v="500"]');await p.click('#put');assert.equal(await p.evaluate(()=>total(L.cart.lines)),500);await p.evaluate(()=>{L.cart=emptyCart();keep();render()});
    assert.deepEqual(await p.evaluate(()=>{const v=K.vs[0],o=parseBack([['รหัส','เมนู','หน่วย','ม.ค. 2569 จำนวน','ม.ค. 2569 ยอดเงิน'],[v.id,K.name,'กก.','',String(v.price*3)]]);return [o.bad.length,o.out['2026-01'].items[K.id].kg,o.out['2026-01'].estKg]}),[0,3,3]);ok('ของชั่งใส่กิโลหรือยอดเงินก็ได้ ยอดเงินตรงตามที่พิมพ์');
    await nav('ยอดขาย');await idle();
    // คีย์บิลย้อนหลังทีละใบ
    await dialog();await p.fill('#bkday','2027-01-08');await p.click('[data-a=backBill]');await p.waitForSelector('[data-a=backStop]');
    await p.locator('.dish').filter({has:p.locator('b:text-is("ตำไทยปู")')}).click();await p.click('#put');await p.selectOption('#table','โต๊ะ 2');if(shots)await p.screenshot({path:shots+'/bk-bill.png'});await p.click('[data-a=send]');await p.fill('#bkgot','25');await p.click('[data-a=backSave][data-v=cash]');
    await p.waitForFunction(()=>one('2027-01-08').sum===25);assert.deepEqual(await p.evaluate(()=>[one('2027-01-08').bills,Object.keys(one('2027-01-08').hours).length,waiting().length,L.cart.date,L.cart.lines.length]),[1,0,0,'2027-01-08',0]);await p.click('[data-a=backStop]');
    assert.equal(await p.evaluate(()=>L.cart.date),undefined);
    await nav('บิล');await p.fill('input[type=date]','2027-01-08');await p.locator('input[type=date]').dispatchEvent('change');await p.click('[data-a=backDel]');await p.locator('#ask button[value=ok]').click();await p.waitForFunction(()=>one('2027-01-08').sum===0&&!past.length);ok('คีย์บิลย้อนหลัง ไม่เข้าครัว และลบได้');
    // ลบยอดนำเข้า
    await nav('ยอดขาย');await idle();await dialog();await p.locator('[data-a=bkDel][data-v="2026-01"]').click();await p.locator('#ask button[value=ok]').click();await p.waitForFunction(()=>!B.has('2026-01'));await p.click('#dlg [data-a=closeDlg]');
    await p.reload();await p.waitForSelector('.dish');await nav('ยอดขาย');await idle();assert.equal(await p.evaluate(()=>B.size),12);ok('ลบยอดนำเข้า และข้อมูลยังอยู่หลังเปิดใหม่');
    await p.setViewportSize({width:360,height:760});await p.click('[data-a=stKind][data-v=year]');await p.click('[data-a=stStep][data-n="-1"]');await idle();for(const t of['menu','time','cut','sum']){await p.click(`[data-a=stTab][data-v=${t}]`);if(shots)await p.screenshot({path:`${shots}/bk-m-${t}.png`});assert(await p.evaluate(()=>main.scrollWidth<=main.clientWidth),'ล้นจอ '+t)}
    await nav('สั่ง');await p.evaluate(()=>{A.dish({v:S.dishes.find(d=>d.kg&&d.vs.length>1).id})});await p.locator('#dlg [data-a=v]').nth(0).click();await p.fill('#pbaht','200');if(shots)await p.screenshot({path:shots+'/weigh-m.png'});assert(await p.evaluate(()=>{const b=document.querySelector('#dlg .body');return b.scrollWidth<=b.clientWidth}),'กล่องชั่งล้นจอ');await p.click('#dlg [data-a=closeDlg]');await nav('ยอดขาย');await idle();
    await dialog();if(shots)await p.screenshot({path:shots+'/bk-m-dlg.png'});assert(await p.evaluate(()=>{const b=document.querySelector('#dlg .body');return b.scrollWidth<=b.clientWidth}),'กล่องล้นจอ');
    await p.click('#dlg [data-a=closeDlg]');await nav('จัดการ');if(shots)await p.locator('[data-a=clearSales]').scrollIntoViewIfNeeded();await p.click('[data-a=clearSales]');await p.waitForSelector('#askin');assert(/ยอดจาก Excel 12 ช่วง/.test(await p.locator('#ask').innerText()));if(shots)await p.screenshot({path:shots+'/clear.png'});await p.fill('#askin','ล้าง');await p.locator('#ask button[value=ok]').click();await p.waitForFunction(()=>/ล้างบิลและประวัติการขายแล้ว/.test(document.querySelector('#toast').textContent));await nav('ยอดขาย');await idle();assert.deepEqual(await p.evaluate(()=>[B.size,pool('2026-01-01','2027-01-31').sum,S.dishes.length]),[0,0,51]);ok('ล้างยอดจาก Excel');
    assert.deepEqual(errs,[]);console.log('ผ่านทั้งหมด');
  }catch(e){console.error(errs);throw e}finally{await br.close();srv.kill();fs.rmSync(d,{recursive:true})}
})().catch(e=>{console.error(e);process.exit(1)});
