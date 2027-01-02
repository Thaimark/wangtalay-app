// ยอดขายทุกช่วงต้องเท่ากับผลรวมบิลจริง (ใช้ Firebase Emulator เดียวกับ app.test.cjs แต่คนละ project จึงรันพร้อมกันได้)
const {chromium}=require('playwright'),{spawn}=require('child_process'),assert=require('assert'),fs=require('fs'),path=require('path'),os=require('os');
const root=path.join(__dirname,'..'),PROJ='demo-wtl-stats',PORT=8132,shots=process.env.SHOTS;
(async()=>{
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${PROJ}/databases/(default)/documents`,{method:'DELETE'});
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJ}/accounts`,{method:'DELETE'});
  await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJ}/accounts`,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer owner'},body:JSON.stringify({localId:'SHOP_UID',email:'shop@example.com',password:'secret123'})});
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'wts-'));fs.cpSync(root,d,{recursive:true,filter:f=>!f.includes('.git')});
  fs.writeFileSync(d+'/config.js',`const FB={apiKey:'x',projectId:'${PROJ}',authDomain:'x',appId:'x',emulator:true};`);
  const srv=spawn('python3',['-m','http.server',String(PORT),'-d',d],{stdio:'ignore'});await new Promise(r=>setTimeout(r,700));
  const br=await chromium.launch(),errs=[];
  try{
    const c=await br.newContext({viewport:{width:1180,height:1000},acceptDownloads:true,timezoneId:'Asia/Bangkok'}),p=await c.newPage();p.setDefaultTimeout(8000);p.on('pageerror',e=>errs.push(e.message));
    // ตรึงเวลาไว้กลางไตรมาส ให้มีทั้งช่วงที่จบแล้วและยังไม่จบ
    await p.clock.setFixedTime(new Date('2027-08-18T15:30:00+07:00'));
    await p.goto(`http://localhost:${PORT}/`);await p.fill('[name=email]','shop@example.com');await p.fill('[name=pass]','secret123');await p.click('#login .go');await p.waitForSelector('[data-a=useSeed]');
    // ขอบเขตช่วงเวลา
    assert.deepEqual(await p.evaluate(()=>[range('week','2027-08-18'),range('week','2027-08-15'),range('month','2028-02-10'),range('quarter','2027-08-18'),range('year','2027-08-18'),before('day','2027-08-18'),before('week','2027-08-18'),before('month','2027-01-31'),before('quarter','2027-02-01'),before('year','2027-08-18')]),
      [['2027-08-16','2027-08-22'],['2027-08-09','2027-08-15'],['2028-02-01','2028-02-29'],['2027-07-01','2027-09-30'],['2027-01-01','2027-12-31'],['2027-08-11','2027-08-11'],['2027-08-09','2027-08-15'],['2026-12-01','2026-12-31'],['2026-10-01','2026-12-31'],['2026-01-01','2026-12-31']]);
    // บิลสุ่มแบบคงที่ 420 วัน
    await p.evaluate(async()=>{let r=7;const rnd=n=>(r=(r*48271)%2147483647)%n,orders=[];
      for(let i=420;i>=0;i--){const dd=plus(day(),-i),n=i%17===3?0:1+rnd(3);
        for(let j=0;j<n;j++){const at=toDate(dd).getTime()+(10+rnd(i?12:5))*36e5,ls=Array.from({length:1+rnd(3)},(_,x)=>{const s=SEED[rnd(SEED.length)],v=s.vs[0],kg=s.kg?(1+rnd(8))/4:null,rate=v.price||50;return {id:uid()+x,dish:s.id,v:v.id,swap:null,name:s.name,rate,kg,price:kg?Math.round(rate*kg):rate,adds:rnd(4)?[]:[{id:'A1',name:'พิเศษ',price:10,n:1}],qty:kg?1:1+rnd(2),note:'',b:at,i:x,st:2,...(rnd(9)?{}:{void:true}),...(rnd(2)?{cat:s.cat}:{})}});
          const k=rnd(20),o={id:'o'+i+'x'+j,dev:'A',no:j+1,day:dd,at,table:rnd(3)?'โต๊ะ '+(1+rnd(9)):'กลับบ้าน',allergy:'',notes:{},lines:ls,status:'paid',paidAt:at+18e5,got:total(ls),pay:['cash','transfer'][rnd(2)]};
          if(k===0){o.status='void';o.why='ลูกค้ากลับ';delete o.got}if(k===1){o.status='void';o.why='รวมกับบิล #A1';delete o.got}if(k===2)delete o.pay;if(k===3)o.got+=25;if(k===4&&o.got>20){o.got-=20;o.disc={n:20,mode:'baht',v:20,fresh:false,why:''}}
          orders.push(o)}}
      self.ALL=orders;await importData({state:{dishes:SEED.map(x=>({...x})),addons:ADDONS,tables:10},orders})});
    await p.waitForSelector('.dish');const ok=s=>console.log('✓',s);
    await p.locator('#nav button',{hasText:'ยอดขาย'}).click();await p.waitForFunction(()=>view==='stats'&&rolled===day()&&!St.busy);
    const check=()=>p.evaluate(()=>{const [a,b]=range(St.k,St.at),os=ALL.filter(o=>o.day>=a&&o.day<=b),paid=os.filter(o=>o.status==='paid'),sum=paid.reduce((n,o)=>n+o.got,0),t=addUp(daysOf(a,b).map(one)),tot=o=>Object.values(o).reduce((x,y)=>x+y,0);
      // ช่วงก่อนหน้า ตัดถึงวันและชั่วโมงเดียวกัน คำนวณจากบิลตรงๆ
      const [c,e]=before(St.k,St.at),now=day()>=a&&day()<=b,cut=now?plus(c,gap(a,day())):e,pv=ALL.filter(o=>o.status==='paid'&&o.day>=c&&o.day<=e&&(!now||o.day<cut||o.day===cut&&new Date(o.at).getHours()<=new Date().getHours()||cut>e)).reduce((n,o)=>n+o.got,0);
      return {disc:[paid.reduce((n,o)=>n+(o.disc?.n||0),0),t.disc],k:St.k,a,sum,got:[t.sum,tot(t.cats),tot(t.ings),tot(t.ch),tot(t.pay),tot(t.hours),bins(St.k,St.at,t).reduce((n,x)=>n+x.v,0)],bills:[paid.length,t.bills],voids:[os.filter(o=>o.status==='void'&&o.why==='ลูกค้ากลับ').length,t.voids],prev:[pv,compare(St.k,St.at)],shown:document.querySelector('.kpi .big').textContent}});
    let seen=0;
    for(const k of['day','week','month','quarter','year'])for(const steps of[0,1,k==='year'?1:3]){
      await p.click(`[data-a=stKind][data-v=${k}]`);for(let i=0;i<steps;i++)await p.click('[data-a=stStep][data-n="-1"]');await p.waitForFunction(()=>!St.busy);
      const r=await check();for(const g of r.got)assert.equal(g,r.sum,JSON.stringify(r));assert.equal(...r.bills);assert.equal(...r.disc);assert.equal(...r.voids);assert.equal(r.prev[0],r.prev[1],JSON.stringify(r));assert.equal(r.shown,r.sum.toLocaleString('th-TH')+' ฿');seen+=r.sum>0}
    assert(seen>=10);ok('ยอดทุกช่วง (วัน สัปดาห์ เดือน ไตรมาส ปี) ตรงกับผลรวมบิล ทั้งแยกหมวด ช่องทาง วิธีจ่าย และยอดเทียบ');
    // อันดับตามความถี่ = จำนวนบิลที่มีเมนูนั้น (สั่งซ้ำในบิลเดียวนับครั้งเดียว)
    await p.click('[data-a=stKind][data-v=month]');await p.waitForFunction(()=>!St.busy);await p.click('[data-a=stTab][data-v=menu]');await p.click('[data-a=stRank][data-v=c]');
    const rk=await p.evaluate(()=>{const [a,b]=range(St.k,St.at),m={};for(const o of ALL.filter(o=>o.status==='paid'&&o.day>=a&&o.day<=b)){const met=new Set();for(const l of o.lines)if(!l.void){const x=m[l.dish]??={c:0,a:0};x.a+=each(l)*l.qty;if(!met.has(l.dish)){met.add(l.dish);x.c++}}}
      return {want:Object.entries(m).sort((x,y)=>y[1].c-x[1].c||y[1].a-x[1].a).slice(0,10).map(([,x])=>x.c+' บิล'),got:[...document.querySelectorAll('.rank b')].map(e=>e.textContent)}});assert.deepEqual(rk.got,rk.want);if(shots)await p.screenshot({path:shots+'/st-rank.png',fullPage:true});
    await p.click('[data-a=stRank][data-v=a]');assert.match(await p.locator('.rank b').first().innerText(),/฿/);ok('อันดับขายดีทั้งตามยอดเงินและความถี่');
    // สั่งคู่กัน = จำนวนบิลที่มีทั้งสองเมนู
    assert(await p.evaluate(()=>{const [a,b]=range(St.k,St.at),m={};for(const o of ALL.filter(o=>o.status==='paid'&&o.day>=a&&o.day<=b)){const s=[...new Set(o.lines.filter(l=>!l.void).map(l=>l.dish))].sort();s.forEach((x,i)=>s.slice(i+1).forEach(y=>m[x+'|'+y]=(m[x+'|'+y]||0)+1))}
      const t=pool(a,b).pairs;return Object.keys(m).length>5&&Object.keys(m).length===Object.keys(t).length&&Object.keys(m).every(k=>m[k]===t[k])}));ok('สั่งคู่กันตรงกับบิล');
    await p.click('[data-a=stTab][data-v=sum]');
    // สรุปรูปแบบเก่า (ก่อนมีความถี่) ต้องถูกคำนวณใหม่เอง
    await p.evaluate(async()=>{await col('meta').doc('stats').set({upto:plus(day(),-1)});await col('daily').doc('2026-09-01').set({...blank('2026-09-01'),sum:1});rolled=from0='';D.clear();await need('2026-08-01')});
    assert.equal(await p.evaluate(()=>one('2026-09-01').sum),await p.evaluate(()=>ALL.filter(o=>o.status==='paid'&&o.day==='2026-09-01').reduce((n,o)=>n+o.got,0)));ok('คำนวณสรุปเก่าใหม่เอง');
    // เปิดครั้งถัดไปไม่อ่านบิลทั้งหมดใหม่
    const reads=await p.evaluate(async()=>{const q=firebase.firestore.Query.prototype,g=q.get;let n=0;q.get=async function(...a){const s=await g.apply(this,a);n+=s.size;return s};rolled=from0='';D.clear();await need(before('year',day())[0]);q.get=g;return [n,ALL.length]});
    assert(reads[0]<460,'อ่านมากไป '+reads);ok(`ดูทั้งปีอ่าน ${reads[0]} เอกสาร แทน ${reads[1]} บิล`);
    await p.click('[data-a=stKind][data-v=month]');await p.waitForFunction(()=>!St.busy);await p.locator('.bars button').nth(4).click();assert.match(await p.locator('.tip').innerText(),/฿/);if(shots)await p.screenshot({path:shots+'/st-month.png',fullPage:true});
    await p.click('[data-a=stBy][data-v=ch]');assert.match(await p.locator('.cols').innerText(),/ทานที่ร้าน[\s\S]*กลับบ้าน|กลับบ้าน[\s\S]*ทานที่ร้าน/);
    const [dl]=await Promise.all([p.waitForEvent('download'),p.click('[data-a=stCsv]')]);await dl.saveAs(d+'/x.csv');const t=fs.readFileSync(d+'/x.csv','utf8').split('\r\n');assert(t[0].startsWith('\ufeffวันที่,ยอดขาย'));assert.equal(Number(t.find(l=>l.startsWith('รวม')).split(',')[1]),await p.evaluate(()=>addUp(daysOf(...range('month',day())).map(one)).sum));
    assert.deepEqual(await p.evaluate(()=>['=1+1','-5','@x','a,b'].map(cell)),["'=1+1",'-5',"'@x",'"a,b"']);ok('ดาวน์โหลด Excel');
    // ปิดบิลเงินสดแล้วยอดวันนี้ขึ้นทันที
    await p.click('[data-a=stKind][data-v=day]');const b0=await p.evaluate(()=>one(day()).pay.cash||0);
    await p.locator('#nav button',{hasText:'สั่ง'}).click();await p.locator('.dish').filter({has:p.locator('b:text-is("ตำไทยปู")')}).click();await p.click('#put');await p.selectOption('#table','กลับบ้าน');await p.click('[data-a=send]');
    await p.locator('#nav button',{hasText:'บิล'}).click();await p.click('[data-a=pay]');if(shots)await p.screenshot({path:shots+'/st-pay.png'});await p.click('[data-a=paid][data-v=cash]');
    await p.waitForFunction(b=>one(day()).pay.cash===b+30&&O.find(o=>o.pay==='cash'&&o.got===30).lines[0].cat==='ตำ',b0);await p.locator('#nav button',{hasText:'ยอดขาย'}).click();await p.waitForFunction(()=>view==='stats');ok('ปิดบิลแล้วยอดวันนี้ขึ้นทันที');
    // PIN
    await p.evaluate(()=>write(b=>b.update(col('meta').doc('settings'),{pin:'1234'})));await p.waitForFunction(()=>S.pin==='1234');await p.locator('#nav button',{hasText:'รอทำ'}).click();await p.locator('#nav button',{hasText:'ยอดขาย'}).click();await p.fill('#askin','1');await p.locator('#ask button[value=ok]').click();await p.waitForTimeout(100);assert.equal(await p.evaluate(()=>view),'kitchen');
    await p.locator('#nav button',{hasText:'ยอดขาย'}).click();await p.fill('#askin','1234');await p.locator('#ask button[value=ok]').click();await p.waitForFunction(()=>view==='stats');ok('ต้องใส่ PIN');
    // ไม่มีเน็ต: แจ้งเตือน ไม่เขียนสรุปผิดทับ
    await p.evaluate(()=>{rolled=from0='';D.clear()});await c.setOffline(true);await p.click('[data-a=stKind][data-v=year]');await p.waitForFunction(()=>/ต้องต่อเน็ต/.test(St.err),null,{timeout:15000});await c.setOffline(false);await p.waitForFunction(()=>online&&!St.err&&!St.busy&&rolled===day(),null,{timeout:25000});ok('ไม่มีเน็ตแล้วแจ้งเตือน และโหลดเองเมื่อเน็ตกลับมา');await p.click('[data-a=stKind][data-v=month]');await p.waitForFunction(()=>!St.busy&&!St.err);
    await p.setViewportSize({width:360,height:760});await p.evaluate(()=>{refresh();main.scrollTop=0});
    for(const k of['day','month','year'])for(const tab of['menu','time','cut','sum']){await p.click(`[data-a=stKind][data-v=${k}]`);await p.click(`[data-a=stTab][data-v=${tab}]`);await p.waitForFunction(()=>!St.busy);assert(await p.evaluate(()=>main.scrollWidth<=main.clientWidth&&main.getBoundingClientRect().bottom<=document.querySelector('#nav').getBoundingClientRect().top+1&&document.querySelector('#nav').scrollWidth<=innerWidth),'ล้นจอ '+k+tab)}
    if(shots){await p.evaluate(()=>document.querySelector('#toast').hidePopover());await p.screenshot({path:shots+'/st-m1.png'});await p.evaluate(()=>main.scrollTop=520);await p.emulateMedia({colorScheme:'dark'});await p.screenshot({path:shots+'/st-m2.png'})}
    assert.deepEqual(errs,[]);console.log('ผ่านทั้งหมด');
  }catch(e){console.error(errs);throw e}finally{await br.close();srv.kill();fs.rmSync(d,{recursive:true})}
})().catch(e=>{console.error(e);process.exit(1)});
