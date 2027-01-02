// รัน: node test/app.test.cjs  (ต้องมี playwright และ python3)
const {chromium}=require('playwright'),{spawn,execFileSync}=require('child_process'),assert=require('assert'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),shots=process.env.SHOTS;
(async()=>{
  const srv=spawn('python3',['-m','http.server','8123','-d',path.dirname(root)],{stdio:'ignore'});await new Promise(r=>setTimeout(r,800));
  const br=await chromium.launch();
  try{
    const ctx=await br.newContext({viewport:{width:1180,height:800},acceptDownloads:true}),p=await ctx.newPage(),errs=[];p.setDefaultTimeout(4000);
    p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
    const shot=async n=>{if(shots)await p.screenshot({path:`${shots}/${n}.png`})};
    const tap=(s,o)=>p.locator(s).filter(o||{}).first().click(), nav=async t=>{await tap('#nav button',{hasText:t});await p.waitForFunction(t=>document.querySelector('#ask').open||document.querySelector('#nav [aria-current]').textContent.includes(t),t)}, has=async(s,re)=>{for(let i=0;;i++){const t=await p.locator(s).innerText();if(re.test(t))return;if(i>40)assert.match(t,re);await p.waitForTimeout(50)}}, sum=n=>p.waitForFunction(n=>document.querySelector('#cart .big').textContent.startsWith(n+' ')&&!document.querySelector('#dlg').open,n);
    await p.goto(`http://localhost:8123/${path.basename(root)}/`);await p.waitForSelector('.dish');
    // เมนูตั้งต้นต้องตรงกับ menu.db ทุกราคา
    const db=JSON.parse(execFileSync('python3',['-c',`import sqlite3,json;print(json.dumps(sqlite3.connect('${__dirname}/menu.db').execute('select id,price from menu order by id').fetchall()))`]));
    assert.deepEqual(await p.evaluate(()=>[...SEED.flatMap(d=>d.vs),...ADDONS.filter(a=>a.id[0]==='M')].map(v=>[v.id,v.price]).sort((a,b)=>a[0]<b[0]?-1:1)),db);
    assert.deepEqual(await p.evaluate(async()=>{await document.fonts.ready;return [...document.querySelectorAll('.dish')].filter(d=>d.scrollHeight>d.clientHeight+1).map(d=>d.textContent)}),[],'การ์ดล้น');
    await shot('1-order');
    // กะเพราหมูกรอบ 55 + พิเศษ 10 + ไข่ดาว x2 20, จำนวน 2 = 170
    await tap('.dish',{hasText:'ข้าวกะเพรา'});assert(await p.locator('#put').isDisabled());
    await tap('#dlg [data-a=v]',{hasText:'หมูกรอบ'});
    const plus=n=>p.getByRole('button',{name:'เพิ่ม '+n,exact:true}).click();
    await plus('พิเศษ');await plus('ไข่ดาว');await plus('ไข่ดาว');await p.locator('[data-a=qty][data-n="1"]').click();
    await tap('#dlg .pills button',{hasText:'ไม่เผ็ด'});await p.fill('#pnote','ไม่เผ็ด, ไม่ใส่ถั่ว');
    await shot('2-pick');await p.click('#put');await sum(170);
    // เปลี่ยนเนื้อ: ต้องใส่ราคาก่อน
    await tap('.dish',{hasText:'ข้าวกะเพรา'});await tap('#dlg [data-a=swap]',{hasText:'ปลาหมึก'});assert(await p.locator('#put').isDisabled());
    for(const bad of['0','-5','1.5','abc']){await p.fill('#pprice',bad);assert(await p.locator('#put').isDisabled(),bad)}
    await p.fill('#pprice','65');await p.click('#put');await has('#cart',/ข้าวกะเพรา ปลาหมึก/);await sum(235);
    // ขายตามน้ำหนัก 310 x 0.75 = 232.5 -> 233
    await p.fill('#q','กุ้งขาว');await tap('.dish',{hasText:'กุ้งขาวสด'});assert(await p.locator('#put').isDisabled());await p.fill('#pkg','0.75');await shot('3-kg');await p.click('#put');await sum(468);
    // แก้รายการเดิมแล้วน้ำหนักยังอยู่
    await tap('#cart .line',{hasText:'กุ้งขาวสด'});assert.equal(await p.inputValue('#pkg'),'0.75');await p.click('#put');await sum(468);
    await p.fill('#q','');
    // ตะกร้าไม่หายเมื่อโหลดใหม่ และ HTML ในหมายเหตุไม่ทำงาน
    await p.fill('#allergy','<img src=x onerror=alert(1)>ถั่ว');await p.waitForTimeout(200);await p.reload();await p.waitForSelector('.dish');await sum(468);
    await p.click('[data-a=send]');await has('#toast',/เลือกโต๊ะ/);
    await p.selectOption('#table','โต๊ะ 3');await shot('4-cart');await p.click('[data-a=send]');await p.waitForFunction(()=>O.length===1);
    // สั่งเพิ่มเข้าบิลเดิม
    await p.selectOption('#table','โต๊ะ 3');await tap('.dish',{hasText:'ตำไทยปู'});await p.click('#put');await has('[data-a=send]',/สั่งเพิ่ม/);await p.click('[data-a=send]');await p.waitForFunction(()=>O[0].lines.length===4&&O.length===1);
    await nav('รอทำ');assert.equal(await p.locator('.card').count(),2);assert.equal(await p.locator('main img').count(),0);await shot('5-kitchen');
    await tap('[data-a=next]');await has('.card .st >> nth=0',/กำลังทำ/);await tap('[data-a=allDone]');await p.waitForFunction(()=>document.querySelectorAll('.card').length===1);
    // แก้ราคาแล้วบิลเดิมไม่เปลี่ยน
    await nav('จัดการ');await shot('6-manage');const pr=p.locator('input[data-v=M007]');await pr.fill('99');await pr.blur();await p.waitForFunction(()=>S.dishes[1].vs[1].price===99);
    await pr.fill('-1');await pr.blur();assert.equal(await pr.inputValue(),'99');
    await nav('บิล');await has('.card .big',/498/);await shot('7-bills');
    // ยกเลิกรายการ -> คิดเงิน
    await tap('.card [data-a=voidLine] >> nth=3');await tap('#ask button[value=ok]');await p.waitForFunction(()=>total(O[0].lines)===468);
    await p.click('[data-a=pay]');await p.fill('#cash','500');await has('#change',/32/);await shot('8-pay');await p.click('[data-a=paid]');await p.waitForFunction(()=>O[0].status==='paid');await has('main',/1 บิล รวม 468/);
    // ของหมด
    await nav('สั่ง');await p.click('[data-a=stock]');await tap('[data-a=ing]',{hasText:'กุ้ง'});await tap('#dlg [data-a=closeDlg]');assert.match(await p.locator('.dish',{hasText:'พล่ากุ้ง'}).innerText(),/หมด/);
    // สำรอง -> ล้าง -> กู้คืน
    await nav('บิล');const [dl]=await Promise.all([p.waitForEvent('download'),p.click('[data-a=backup]')]);const f='/tmp/wangtalay-backup.json';await dl.saveAs(f);assert(!('pin' in JSON.parse(fs.readFileSync(f)).state));
    await nav('จัดการ');fs.writeFileSync('/tmp/bad.json','{"app":"wangtalay","v":1}');await p.setInputFiles('#file','/tmp/bad.json');await p.waitForFunction(()=>/ไม่ใช่ไฟล์สำรอง/.test(document.querySelector('#toast').textContent));
    await p.locator('input[data-v=M007]').fill('11');await p.locator('input[data-v=M007]').blur();await p.waitForFunction(()=>S.dishes[1].vs[1].price===11);
    await p.setInputFiles('#file',f);await tap('#ask button[value=ok]');await p.waitForFunction(()=>S.dishes[1].vs[1].price===99&&O.length===1);
    // เพิ่มเมนู
    await tap('[data-a=editDish]',{hasText:'เพิ่มเมนู'});await p.click('[data-a=saveDish]');await has('#toast',/ใส่ชื่อเมนู/);
    assert.deepEqual(await p.evaluate(()=>['55',' 60 ','๑๕๐','150\u200b','\u200e60','1,150','60 บาท','60.-','150 ฿','','60 70','1,5','150.5','0','-5','abc'].map(readPrice)),[55,60,150,150,60,1150,60,60,150,null,undefined,undefined,undefined,undefined,undefined,undefined]);
   await shot('9-toast');await p.fill('[name=ename]','น้ำเปล่า');await p.fill('[name=ecat]','เครื่องดื่ม');await p.locator('.vrow input').nth(1).fill('10');await shot('9-edit');await p.click('[data-a=saveDish]');await p.waitForFunction(()=>S.dishes.at(-1).name==='น้ำเปล่า');
    // หลายตัวเลือก: บอกช่องที่ผิด แล้วกด Enter บันทึกได้
    await tap('[data-a=editDish]',{hasText:'เพิ่มเมนู'});await p.fill('[name=ename]','มาม่าผัดฉ่า');await p.fill('[name=ecat]','ผัด');
    for(const [i,[a,b]] of [['หมู','55'],['ทะเล','60'],['ปู','60-70']].entries()){if(i)await p.click('[data-a=addV]');const r=p.locator('.vrow').nth(i).locator('input');await r.nth(0).fill(a);await r.nth(1).fill(b)}
    await p.click('[data-a=saveDish]');await has('#toast',/ราคา "ปู" ใช้ไม่ได้/);assert(await p.evaluate(()=>document.activeElement===document.querySelectorAll('.vrow')[2].querySelectorAll('input')[1]));await shot('9-badprice');
    await p.keyboard.type('150');await p.keyboard.press('Enter');await p.waitForFunction(()=>S.dishes.at(-1).name==='มาม่าผัดฉ่า');assert.deepEqual(await p.evaluate(()=>S.dishes.at(-1).vs.map(v=>v.price)),[55,60,150]);
    // PIN
    await p.click('[data-a=setPin]');await p.fill('#askin','1234');await tap('#ask button[value=ok]');await p.waitForFunction(()=>S.pin==='1234');
    await nav('สั่ง');await nav('จัดการ');await p.fill('#askin','9999');await tap('#ask button[value=ok]');await p.waitForTimeout(100);assert.equal(await p.evaluate(()=>view),'order');
    // ใช้ได้ตอนไม่มีเน็ต
    await p.evaluate(()=>navigator.serviceWorker.ready);srv.kill();await ctx.setOffline(true);await p.reload();await p.waitForSelector('.dish');assert(await p.locator('.dish',{hasText:'น้ำเปล่า'}).count());
    // มือถือ
    await p.setViewportSize({width:360,height:740});await tap('.dish',{hasText:'ข้าวผัด'});await shot('m2-pick');await tap('#dlg [data-a=v]');await p.click('#put');await shot('m1-order');
    for(const v of['order','kitchen','bills'])assert(await p.evaluate(async v=>{view=v;render();return document.documentElement.scrollWidth<=innerWidth&&main.scrollWidth<=main.clientWidth},v),'ล้นจอ '+v);
    await p.evaluate(()=>{view='manage';render()});assert(await p.evaluate(()=>main.scrollWidth<=main.clientWidth));await shot('m3-manage');
    await p.evaluate(()=>{view='order';render()});await p.click('#bar');await shot('m4-cart');
    await p.click('[data-a=cartClose]');await p.emulateMedia({colorScheme:'dark'});await shot('m5-dark');
    assert.deepEqual(errs,[]);console.log('ผ่านทั้งหมด');
  }finally{await br.close();srv.kill()}
})().catch(e=>{console.error(e);process.exit(1)});
