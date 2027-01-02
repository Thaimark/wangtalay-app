// ทดสอบหลายเครื่องกับ Firebase Emulator (auth 9099, firestore 8080, project demo-wtl)
// เปิดก่อน: firebase emulators:start --project demo-wtl --only auth,firestore  โดยใช้ v2/firestore.rules แล้วรัน node v2/test/app.test.cjs
const {chromium}=require('playwright'),{spawn}=require('child_process'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os');
const v2=path.join(__dirname,'..'),root=path.join(v2,'..'),sw=fs.readFileSync(v2+'/sw.js','utf8'),shots=process.env.SHOTS;
const files=eval(sw.match(/F=(\[.*?\])/)[1]).filter(f=>f!=='./'),sha=require('crypto').createHash('sha256');
files.forEach(f=>sha.update(fs.readFileSync(path.join(v2,f))));const want=sha.digest('hex').slice(0,8);
if(!sw.includes(`HASH='${want}'`)){console.error('แก้ HASH ใน v2/sw.js เป็น '+want);process.exit(1)}
const J={'content-type':'application/json',authorization:'Bearer owner'},PROJ='demo-wtl',PORT=8131,URL_=`http://localhost:${PORT}`;
const step=s=>console.log('✓',s);
(async()=>{
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJ}/databases/(default)/documents`,{method:'DELETE'});
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/accounts`,{method:'DELETE'});
  for(const [localId,email] of[['SHOP_UID','shop@example.com'],['OTHER','other@example.com']])await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts`,{method:'POST',headers:J,body:JSON.stringify({localId,email,password:'secret123'})});
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'wt2-'));fs.cpSync(root,d,{recursive:true,filter:f=>!f.includes('.git')});
  fs.writeFileSync(d+'/v2/config.js',`const FB={apiKey:'x',projectId:'${PROJ}',authDomain:'x',appId:'x',emulator:true};`);
  const srv=spawn('python3',['-m','http.server',String(PORT),'-d',d],{stdio:'ignore'});await new Promise(r=>setTimeout(r,700));
  const br=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});const errs=[];
  const open=async(name,w,hh)=>{const c=await br.newContext({viewport:{width:w,height:hh},acceptDownloads:true}),p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(name+': '+e.message));p.name=name;return p};
  const login=async(p,email='shop@example.com')=>{await p.goto(URL_+'/v2/');await p.fill('[name=email]',email);await p.fill('[name=pass]','secret123');await p.click('#login .go')};
  const nav=async(p,t)=>{await p.locator('#nav button',{hasText:t}).click();await p.waitForFunction(t=>document.querySelector('#nav [aria-current]')?.textContent.includes(t),t)};
  const until=(p,f,a)=>p.waitForFunction(f,a).catch(e=>{throw Error(p.name+' รอไม่สำเร็จ: '+f)});
  const shot=(p,n)=>shots&&p.screenshot({path:`${shots}/v2-${n}.png`});
  const add=async(p,dish,opt)=>{await p.locator('.dish').filter({has:p.locator(`b:text-is("${dish}")`)}).click();if(opt)await p.locator('#dlg [data-a=v]',{hasText:opt}).first().click();await p.click('#put');await p.waitForFunction(()=>!document.querySelector('#dlg').open)};
  const send=async(p,t)=>{const n=await p.evaluate(()=>L.cart.lines.length);assert(n);if((await p.viewportSize()).width<860)await p.click('#bar');await p.selectOption('#table',t);await p.click('[data-a=send]');await until(p,()=>L.cart.lines.length===0)};
  try{
    const pc=await open('คอม',1180,800),ph=await open('มือถือ',360,740),tb=await open('ครัว',1024,768);
    // ข้อมูลจริงใน 1.1 บนคอม
    await pc.goto(URL_+'/');await pc.waitForSelector('.dish');
    await pc.evaluate(async()=>{S.dishes.push({id:uid(),cat:'เส้น',name:'มาม่าผัดฉ่า',en:'',kg:false,vs:[{id:uid(),label:'หมู',price:55,ing:'หมู',hist:[]}],swap:[]});S.dishes[0].vs[0].price=48;S.tables=12;
      const b=Date.now();await save({id:uid(),no:1,day:day(),at:b,table:'โต๊ะ 1',status:'paid',paidAt:b,allergy:'',notes:{},lines:[{id:uid(),dish:'D1',v:'M001',swap:null,name:'ข้าวผัด หมู',price:48,rate:48,kg:null,fixed:true,adds:[],qty:1,note:'',b,st:2}]})});
    await pc.evaluate(()=>navigator.serviceWorker.ready);
    // มือถือล็อกอินก่อน: ยังว่าง ต้องไม่สร้างฐาน 1.1 เปล่า
    await login(ph,'other@example.com');await until(ph,()=>/ไม่มีสิทธิ์/.test(document.querySelector('#warn').textContent));await ph.evaluate(()=>auth.signOut());await ph.reload();
    step('บัญชีอื่นที่สมัครเองอ่านข้อมูลไม่ได้');
    assert.equal((await fetch(`http://127.0.0.1:8080/v1/projects/${PROJ}/databases/(default)/documents/spaces/trial/dishes`)).status,403);
    await ph.fill('[name=email]','shop@example.com');await ph.fill('[name=pass]','wrong-one');await ph.click('#login .go');await until(ph,()=>/ไม่ถูกต้อง/.test(document.querySelector('#lerr').textContent));await shot(ph,'login');
    await ph.fill('[name=pass]','secret123');await ph.click('#login .go');await ph.waitForSelector('[data-a=useSeed]');assert.equal(await ph.locator('[data-a=useV1]').count(),0);
    await login(pc);await pc.waitForSelector('[data-a=useV1]');await shot(pc,'setup');await pc.click('[data-a=useV1]');await pc.waitForSelector('.dish');await ph.waitForSelector('.dish');
    for(const p of[pc,ph])assert.deepEqual(await p.evaluate(()=>[S.dishes.length,S.dishes[0].vs[0].price,S.tables,S.dishes.at(-1).name]),[52,48,12,'มาม่าผัดฉ่า']);
    step('ย้ายเมนูและบิลจาก 1.1 แล้วเครื่องอื่นเห็นเอง');
    await login(tb);await tb.waitForSelector('.dish');for(const p of[pc,ph,tb])await until(p,()=>L.dev);assert.equal(new Set(await Promise.all([pc,ph,tb].map(p=>p.evaluate(()=>L.dev)))).size,3);
    await nav(tb,'จัดการ');await tb.click('[data-a=kitchenMode]');await until(tb,()=>view==='kitchen'&&audio?.state==='running');
    await add(ph,'ข้าวผัด','หมูกรอบ');await send(ph,'โต๊ะ 3');
    await until(tb,()=>document.querySelectorAll('.card').length===1&&chime.n===1);await shot(tb,'kitchen');step('ออเดอร์จากมือถือขึ้นจอครัวพร้อมเสียงเตือน');
    // แก้ราคาที่คอม มือถือเปลี่ยนตาม โดยช่องค้นหาที่กำลังพิมพ์ไม่หลุด
    await ph.fill('#q','กะเพรา');await nav(pc,'จัดการ');const pr=pc.locator('input[data-v=M006]');await pr.fill('๕๐');await pr.blur();
    await until(ph,()=>S.dishes[1].vs[0].price===50&&/50–60/.test(document.querySelector('.grid').textContent));assert.deepEqual(await ph.evaluate(()=>[document.activeElement.id,document.activeElement.value]),['q','กะเพรา']);
    step('แก้ราคาแล้วทุกเครื่องเปลี่ยนตาม ไม่รบกวนคนที่กำลังพิมพ์');await ph.fill('#q','');
    // ครัวเปลี่ยนสถานะพร้อมกับคอมสั่งเพิ่ม
    await nav(pc,'สั่ง');await add(pc,'ตำไทยปู');await pc.selectOption('#table','โต๊ะ 3');
    await Promise.all([pc.click('[data-a=send]'),tb.locator('[data-a=next]').first().click()]);
    for(const p of[pc,ph,tb])await until(p,()=>{const o=O.find(o=>o.table==='โต๊ะ 3');return o?.lines.length===2&&o.lines[0].st===1});
    step('ครัวกดสถานะพร้อมกับอีกเครื่องสั่งเพิ่ม ไม่ทับกัน');
    // ครัวเผลอกดเสร็จทั้งหมด: แถบย้อนกลับหายแล้วก็ยังดึงกลับได้ สถานะเดิมทุกจาน และเห็นเหมือนกันทุกเครื่อง
    await nav(pc,'สั่ง');for(const x of['ข้าวผัด','ข้าวคะน้า','สุกี้'])await add(pc,x,'หมู');await send(pc,'โต๊ะ 9');const t9=p=>p.evaluate(()=>O.find(o=>o.table==='โต๊ะ 9')?.lines.map(l=>l.st).join()),st9=(p,s)=>until(p,s=>O.find(o=>o.table==='โต๊ะ 9')?.lines.map(l=>l.st).join()===s,s);
    await st9(tb,'0,0,0');const card=tb.locator('.card',{hasText:'โต๊ะ 9'});await card.locator('.st').nth(0).click();await st9(tb,'1,0,0');await tb.waitForTimeout(400);await card.locator('.st').nth(0).click();await st9(tb,'2,0,0');await tb.waitForTimeout(400);await card.locator('.st').nth(1).click();await st9(tb,'2,1,0');await tb.waitForTimeout(400);
    await card.locator('[data-a=allDone]').click();await st9(pc,'2,2,2');await until(tb,()=>!/โต๊ะ 9/.test(document.querySelector('.cards')?.innerText||''));await tb.evaluate(()=>document.querySelector('#toast').hidePopover());await tb.reload();await tb.waitForSelector('.done');await shot(tb,'undo');
    await tb.locator('.done .line',{hasText:'โต๊ะ 9'}).locator('[data-a=recall]').click();await st9(pc,'2,1,0');await until(tb,()=>/โต๊ะ 9/.test(document.querySelector('.cards').innerText)&&!/โต๊ะ 9/.test(document.querySelector('.done')?.innerText||''));
    await pc.evaluate(()=>col('orders').doc(O.find(o=>o.table==='โต๊ะ 9').id).delete());await until(tb,()=>!O.some(o=>o.table==='โต๊ะ 9'));await tb.click('header h1');step('ครัวกดเสร็จผิด ดึงกลับมาได้สถานะเดิม');
    // ยอดเปลี่ยนระหว่างคิดเงิน
    await nav(pc,'บิล');await pc.click('[data-a=pay]');await add(ph,'ตำไทยปู');await send(ph,'โต๊ะ 3');await until(pc,()=>O.find(o=>o.table==='โต๊ะ 3').lines.length===3);
    await pc.click('[data-a=paid][data-v=transfer]');await until(pc,()=>/ยอดเปลี่ยน/.test(document.querySelector('#toast').textContent)&&document.querySelector('#cash')?.dataset.t==='115');assert.equal(await pc.evaluate(()=>O.find(o=>o.table==='โต๊ะ 3').status),'open');
    await pc.click('[data-a=paid][data-v=transfer]');await until(ph,()=>O.find(o=>o.table==='โต๊ะ 3').status==='paid'&&O.find(o=>o.table==='โต๊ะ 3').pay==='transfer');await shot(pc,'bills');step('กันรับเงินผิดเมื่อยอดเปลี่ยนจากเครื่องอื่น');
    // ส่วนลด: อาหาร 90 + ทะเลสด 310 (กุ้งขาว 1 กก.)
    await nav(pc,'สั่ง');await add(pc,'ข้าวผัด','หมู');await add(pc,'ข้าวคะน้า','หมู');await pc.locator('.dish').filter({has:pc.locator('b:text-is("กุ้งขาวสด")')}).click();await pc.fill('#pkg','1');await pc.click('#put');await send(pc,'โต๊ะ 8');const t8=f=>pc.evaluate(f=>{const o=O.find(o=>o.table==='โต๊ะ 8');return f?o[f]:total(o.lines)},f);await until(pc,()=>O.some(o=>o.table==='โต๊ะ 8'));
    const sum=await t8(),food=sum-310;assert.equal(food,93);await nav(pc,'บิล');const payBtn=()=>pc.locator('.card',{hasText:'โต๊ะ 8'}).locator('[data-a=pay]').click(),dueIs=async n=>assert.equal(await pc.locator('#due').innerText(),n.toLocaleString('th-TH')+' ฿'),cashOff=()=>pc.locator('[data-a=paid][data-v=cash]').isDisabled();
    await payBtn();await dueIs(403);await pc.click('[data-a=disc][data-v=pct]');assert(await cashOff());await pc.fill('#dval','๑๐');await dueIs(403-9);await pc.check('#dfresh');await dueIs(403-40);await pc.uncheck('#dfresh');for(const b of['0','101','abc','-5']){await pc.fill('#dval',b);assert(await cashOff(),b)}
    await pc.click('[data-a=disc][data-v=baht]');await pc.fill('#dval','404');assert(await cashOff());await pc.fill('#dval','403');await dueIs(0);await pc.click('[data-a=dval][data-v="50"]');await dueIs(353);await pc.fill('#cash','500');assert.equal(await pc.locator('#change').innerText(),'เงินทอน 147 ฿');
    await pc.click('[data-a=disc][data-v=pct]');await pc.click('[data-a=dval][data-v="10"]');await pc.fill('#dwhy','ลูกค้าประจำ <i>');assert.equal(await pc.locator('#change').innerText(),'เงินทอน 106 ฿');await shot(pc,'disc');
    await ph.evaluate(()=>{const o=O.find(o=>o.table==='โต๊ะ 8');patchOrder(o.id,{['lines.'+o.lines[0].id+'.void']:true})});await until(pc,()=>total(O.find(o=>o.table==='โต๊ะ 8').lines)===355);await pc.click('[data-a=paid][data-v=cash]');await until(pc,()=>/ยอดเปลี่ยน/.test(document.querySelector('#toast').textContent));await dueIs(355-5);assert.equal(await t8('status'),'open');
    await pc.click('[data-a=paid][data-v=cash]');await until(ph,()=>{const o=O.find(o=>o.table==='โต๊ะ 8');return o.status==='paid'&&o.got===350&&o.disc.n===5&&o.disc.v===10&&!o.disc.fresh});await until(pc,()=>/ลด 5 ฿ \(10%\) จาก 355 ฿ · ลูกค้าประจำ <i>/.test(document.querySelector('#main').innerText));await shot(pc,'disc-bill');assert(!/มีรายการเปลี่ยนหลังปิดบิล/.test(await pc.locator('#main').innerText()));
    assert.deepEqual(await ph.evaluate(()=>{const t=summarize(day(),O.filter(o=>o.table==='โต๊ะ 8')),s=o=>Object.values(o).reduce((a,b)=>a+b,0);return [t.sum,t.disc,t.discN,t.pay.cash,s(t.cats),s(t.ings),s(t.ch),t.cats['ส่วนลด'],t.cats['ทะเลสด']]}),[350,5,1,350,350,350,350,-5,310]);
    await pc.evaluate(()=>A.reopen({o:O.find(o=>o.table==='โต๊ะ 8').id}));await until(ph,()=>{const o=O.find(o=>o.table==='โต๊ะ 8');return o.status==='open'&&!o.disc&&o.got===undefined});await ph.evaluate(()=>{A.pay({o:O.find(o=>o.table==='โต๊ะ 8').id});A.disc({v:'pct'});A.dval({v:10})});await shot(ph,'disc-m');assert(await ph.evaluate(()=>{const b=document.querySelector('#dlg .body');return b.scrollWidth<=b.clientWidth}),'กล่องคิดเงินล้นจอ');await ph.click('#dlg [data-a=closeDlg]');await pc.evaluate(()=>col('orders').doc(O.find(o=>o.table==='โต๊ะ 8').id).delete());await until(ph,()=>!O.some(o=>o.table==='โต๊ะ 8'));step('ส่วนลดบาทและ % ไม่รวมทะเลสด ยอดขายตรงเงินที่รับ และเปิดบิลใหม่แล้วส่วนลดหาย');
    // เน็ตหลุด: มือถือเปิดโต๊ะ 5 ขณะที่คอมก็เปิดโต๊ะ 5
    await ph.evaluate(()=>navigator.serviceWorker.ready);await until(ph,()=>navigator.serviceWorker.controller?.scriptURL.includes('/v2/'));await ph.context().setOffline(true);await until(ph,()=>!online);await ph.waitForSelector('#warn:not([hidden])');
    await add(ph,'ข้าวคะน้า','หมู');await send(ph,'โต๊ะ 5');await shot(ph,'offline');
    await nav(pc,'สั่ง');await add(pc,'สุกี้','ปลา');await send(pc,'โต๊ะ 5');await until(pc,()=>opens('โต๊ะ 5').length===1);
    await ph.reload();await ph.waitForSelector('.dish');await until(ph,()=>opens('โต๊ะ 5').length===1);step('ปิดเปิดแอปตอนไม่มีเน็ตแล้วออเดอร์ยังอยู่');
    await ph.context().setOffline(false);await pc.waitForFunction(()=>opens('โต๊ะ 5').length===2,null,{timeout:25000});
    const nos=await pc.evaluate(()=>O.map(o=>(o.dev||'')+o.no));assert.equal(new Set(nos).size,nos.length,nos.join());
    await nav(pc,'บิล');await shot(pc,'merge');await pc.click('[data-a=merge]');await until(ph,()=>opens('โต๊ะ 5').length===1&&total(opens('โต๊ะ 5')[0].lines)===115);
    step('เน็ตกลับมาแล้วส่งเอง เลขบิลไม่ซ้ำ และรวมบิลได้');
    // กลับบ้าน 2 คนพร้อมกัน: สั่งเพิ่มต้องเข้าบิลที่เลือกเท่านั้น
    const sent=()=>until(pc,()=>L.cart.lines.length===0);
    for(const x of['สุกี้','ข้าวคะน้า']){await nav(pc,'สั่ง');await add(pc,x,'หมู');await pc.selectOption('#table','กลับบ้าน');await pc.fill('#cname','คุณนก');assert.equal(/มีชื่อนี้อยู่แล้ว/.test(await pc.locator('#nhint').innerText()),x!=='สุกี้');if(x!=='สุกี้'){await shot(pc,'name');await pc.fill('#cname','เสื้อแดง <b>')}await pc.click('[data-a=send]');await sent()}
    await until(pc,()=>O.filter(o=>o.table==='กลับบ้าน'&&o.status==='open').length===2);await until(pc,w=>O.filter(o=>o.table==='กลับบ้าน'&&o.status==='open').map(o=>o.lines.length).join()===w,String([1,1]));
    const ids=await pc.evaluate(()=>O.filter(o=>o.table==='กลับบ้าน'&&o.status==='open').map(o=>o.id));
    assert.match(await pc.locator('#toast').innerText(),/แจ้งลูกค้าว่าเลข #\w+ · เสื้อแดง <b>/);await until(tb,()=>/กลับบ้าน #\w+ · คุณนก/.test(document.querySelector('#main').innerText)&&/· เสื้อแดง <b>/.test(document.querySelector('#main').innerText));await shot(tb,'away-kitchen');
    await nav(pc,'บิล');await shot(pc,'away-bills');await pc.click(`[data-a=more][data-o="${ids[1]}"]`);assert.equal(await pc.locator('#cname').count(),0);assert.match(await pc.locator('#table option:checked').innerText(),/เสื้อแดง <b> \(สั่งเพิ่ม\)/);await add(pc,'ตำไทยปู');if(shots)await shot(pc,'away');assert.match(await pc.locator('[data-a=send]').innerText(),/สั่งเพิ่มในบิลกลับบ้าน #/);await pc.click('[data-a=send]');await sent();await until(tb,i=>O.find(o=>o.id===i)?.lines.length===2,ids[1]);await until(pc,w=>O.filter(o=>o.table==='กลับบ้าน'&&o.status==='open').map(o=>o.lines.length).join()===w,String([1,2]));
    await add(pc,'ตำไทยปู');await pc.selectOption('#table','#'+ids[0]);await pc.click('[data-a=send]');await sent();await until(pc,w=>O.filter(o=>o.table==='กลับบ้าน'&&o.status==='open').map(o=>o.lines.length).join()===w,String([2,2]));
    // อีกเครื่องปิดบิลไปก่อน: ต้องเตือน ไม่เปิดบิลใหม่เงียบๆ
    await nav(pc,'บิล');await pc.click(`[data-a=more][data-o="${ids[0]}"]`);await add(pc,'ตำไทยปู');await ph.evaluate(ids=>ids.forEach(i=>patchOrder(i,{status:'void',why:''})),ids);await until(pc,()=>!O.some(o=>o.table==='กลับบ้าน'&&o.status==='open'));await pc.click('[data-a=send]');await until(pc,()=>/บิลเดิมปิดไปแล้ว/.test(document.querySelector('#toast').textContent)&&L.cart.lines.length===1);
    await pc.evaluate(async ids=>{L.cart=emptyCart();keep();render();await Promise.all(ids.map(i=>col('orders').doc(i).delete()))},ids);await until(ph,()=>!O.some(o=>o.table==='กลับบ้าน'));step('สั่งเพิ่มบิลกลับบ้านเข้าถูกบิล และเตือนเมื่อบิลถูกปิดไปก่อน');
    // ของหมด
    await nav(pc,'สั่ง');await pc.click('[data-a=stock]');await pc.locator('[data-a=ing]',{hasText:'ปู'}).click();await pc.locator('[data-a=ing]',{hasText:'หอย'}).click();await until(ph,()=>TODAY_OUT().ings.length===2);await pc.locator('[data-a=ing]',{hasText:'ปู'}).click();await until(ph,()=>TODAY_OUT().ings.join()==='หอย');await pc.click('#dlg [data-a=closeDlg]');step('ของหมดขึ้นทุกเครื่อง');
    // เมนูถูกลบระหว่างที่อีกเครื่องเปิดอยู่
    await ph.locator('.dish').filter({has:ph.locator('b:text-is("ผัดฉ่า")')}).click();await pc.evaluate(()=>write(b=>b.delete(col('dishes').doc('D14'))));await until(ph,()=>S.dishes.length===51);await ph.locator('#dlg [data-a=v]').first().click();await until(ph,()=>!document.querySelector('#dlg').open);step('เมนูที่ถูกลบจากเครื่องอื่นไม่ทำให้แอปค้าง');
    // สำรอง/กู้คืน
    await nav(pc,'จัดการ');const [dl]=await Promise.all([pc.waitForEvent('download'),pc.click('[data-a=backup]')]),f=d+'/b.json';await dl.saveAs(f);assert.equal(JSON.parse(fs.readFileSync(f)).orders.length,4);
    await pc.locator('input[data-v=M006]').fill('11');await pc.locator('input[data-v=M006]').blur();await until(ph,()=>S.dishes[1].vs[0].price===11);
    await pc.setInputFiles('#file',f);await pc.locator('#ask button[value=ok]').click();await until(ph,()=>S.dishes[1].vs[0].price===50&&O.length===4);step('สำรองและกู้คืน');
    // ปิดสิ้นวัน: วันนี้ขาย 163 (เงินสด 0 โอน 115 ไม่ระบุ 48)
    await nav(pc,'ยอดขาย');await until(pc,()=>rolled===day()&&!St.busy);await pc.evaluate(()=>write(b=>b.update(col('orders').doc(O.find(o=>o.table==='โต๊ะ 3').id),{pay:'cash'})));await until(pc,()=>real(day()).pay.cash===115);
    await pc.click('[data-a=closeDay]');await pc.waitForSelector('#zgot');assert(/ยังมีบิลเปิดอยู่ 1 ใบ/.test(await pc.locator('#dlg').innerText()));assert(await pc.locator('[data-a=saveClose]').isDisabled());
    await pc.fill('#zfloat','1,000');await pc.fill('#zout','๑๐๐');await pc.fill('#zwhy','น้ำแข็ง <b>');assert.equal(await pc.locator('#zexp').innerText(),'1,015 ฿');await pc.fill('#zgot','x');assert(await pc.locator('[data-a=saveClose]').isDisabled());
    await pc.fill('#zgot','900');assert.equal(await pc.locator('#zdiff').innerText(),'ขาด 115 ฿');assert(/โต๊ะ 3 #\w+ ที่บันทึกเป็นเงินสดพอดี/.test(await pc.locator('#zhint').innerText()));await shot(pc,'close');
    await ph.evaluate(()=>write(b=>b.update(col('orders').doc(O.find(o=>o.table==='โต๊ะ 3').id),{pay:'transfer'})));await until(pc,()=>!real(day()).pay.cash);await pc.click('[data-a=saveClose]');await until(pc,()=>/ยอดเพิ่งเปลี่ยน/.test(document.querySelector('#toast').textContent));assert.deepEqual(await pc.evaluate(()=>['#zfloat','#zout','#zgot','#zexp','#zdiff'].map(s=>document.querySelector(s).value??document.querySelector(s).textContent)),['1,000','๑๐๐','900','900 ฿','ตรงพอดี']);
    await pc.click('[data-a=saveClose]');await until(pc,()=>C.get(day())?.diff===0&&/ปิดสิ้นวันแล้ว/.test(document.querySelector('.sales').innerText));await shot(pc,'closed');
    assert.match(await pc.evaluate(()=>closeText(day(),C.get(day()))),/ยอดขาย 163 ฿ \(2 บิล\)\nเงินสด 0 ฿ · โอน 115 ฿ · ไม่ระบุ 48 ฿\n[\s\S]*จ่ายออก 100 ฿ \(น้ำแข็ง <b>\)\nควรมี 900 ฿ · นับได้ 900 ฿ · ตรงพอดี/);
    await nav(ph,'ยอดขาย');await until(ph,()=>C.get(day())?.diff===0);await pc.evaluate(()=>{const t=O.find(o=>o.table==='โต๊ะ 1');patchOrder(t.id,{pay:'cash'})});await until(ph,()=>/ยอดเปลี่ยนหลังปิดวัน/.test(document.querySelector('.sales').innerText));await shot(ph,'moved');
    await ph.evaluate(()=>{const o=O.find(o=>o.table==='โต๊ะ 1');patchOrder(o.id,{pay:DEL()})});await pc.click('[data-a=closeDay]');await pc.waitForSelector('#zgot');assert.equal(await pc.inputValue('#zgot'),'900');await pc.fill('#zgot','880');await pc.click('[data-a=saveClose]');await pc.click('[data-a=stKind][data-v=month]');await until(pc,()=>/เงินไม่ตรง 1 วัน รวม ขาด 20 ฿/.test(document.querySelector('.sales').innerText));await nav(pc,'จัดการ');step('ปิดสิ้นวัน เทียบเงินสด เตือนเมื่อยอดเปลี่ยน และเห็นทุกเครื่อง');
    // ล้างบิล: ต้องพิมพ์ยืนยัน มีไฟล์สำรอง ล้างทุกเครื่อง เมนูอยู่ และกู้คืนได้
    await nav(ph,'ยอดขาย');await until(ph,()=>rolled===day()&&!St.busy);
    for(const word of['ไม่','ล้าง']){const [b]=await Promise.all([pc.waitForEvent('download'),pc.click('[data-a=clearSales]')]);await b.saveAs(f);await pc.fill('#askin',word);await pc.locator('#ask button[value=ok]').click();if(word==='ไม่'){await until(pc,()=>/ยังไม่ได้ลบ/.test(document.querySelector('#toast').textContent));assert.equal(await ph.evaluate(()=>O.length),4)}}
    for(const p of[pc,ph,tb])await until(p,()=>O.length===0&&S.dishes.length===51&&S.tables===12);await until(ph,()=>!St.busy&&rolled===day()&&pool(day(),day()).sum===0&&D.size===0);
    assert.equal(await pc.evaluate(async()=>{const x=await salesDocs();return x.orders.length+x.daily.length+x.back.length+x.close.length+C.size}),0);assert.equal(JSON.parse(fs.readFileSync(f)).orders.length,4);
    await pc.setInputFiles('#file',f);await pc.locator('#ask button[value=ok]').click();await until(ph,()=>O.length===4&&!St.busy&&rolled===day()&&pool(day(),day()).sum===163);step('ล้างบิลทุกเครื่องโดยเมนูไม่หาย และกู้คืนจากไฟล์สำรองได้');
    // PIN และเพิ่มเมนูใช้ร่วมกัน
    await pc.click('[data-a=setPin]');await pc.fill('#askin','1234');await pc.locator('#ask button[value=ok]').click();await until(ph,()=>S.pin==='1234');
    await pc.locator('[data-a=editDish]',{hasText:'เพิ่มเมนู'}).click();await pc.fill('[name=ename]','น้ำเปล่า');await pc.fill('[name=ecat]','เครื่องดื่ม');await pc.locator('.vrow input').nth(1).fill('10');await pc.keyboard.press('Enter');await until(ph,()=>S.dishes.at(-1).name==='น้ำเปล่า');step('PIN และเมนูใหม่ใช้ร่วมกันทุกเครื่อง');
    for(const v of['order','kitchen','bills','stats','manage'])assert(await ph.evaluate(v=>{view=v;render();return main.scrollWidth<=main.clientWidth&&document.documentElement.scrollWidth<=innerWidth},v),'ล้นจอ '+v);
    // 1.1 ต้องไม่ถูกแตะ
    await pc.goto(URL_+'/');await pc.waitForSelector('.dish');assert.deepEqual(await pc.evaluate(async()=>[VERSION,S.dishes.length,S.dishes[0].vs[0].price,O.length,(await caches.keys()).some(k=>k.startsWith('wangtalay-'))]),['1.1',52,48,1,true]);step('เวอร์ชัน 1.1 และข้อมูลเดิมไม่เปลี่ยน');
    assert.deepEqual(errs,[]);console.log('ผ่านทั้งหมด');
  }catch(e){for(const c of br.contexts())for(const p of c.pages()){console.error(p.name,await p.evaluate(()=>[typeof got!=='undefined'&&JSON.stringify(got),typeof live!=='undefined'&&live,document.querySelector('#warn').textContent,document.querySelector('#toast').textContent,document.querySelector('#main').innerText.slice(0,150)]).catch(x=>x.message))}console.error(errs);throw e}finally{await br.close();srv.kill();fs.rmSync(d,{recursive:true})}
})().catch(e=>{console.error(e);process.exit(1)});
