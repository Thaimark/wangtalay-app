'use strict';
const VERSION='1.1';
const $=s=>document.querySelector(s), main=$('#main'), dlg=$('#dlg');
const h=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const baht=n=>Number(n).toLocaleString('th-TH')+' ฿';
const day=(d=new Date())=>[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
const time=t=>new Date(t).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
// ราคา: '' = ยังไม่มีราคา (null), undefined = กรอกผิด
// รับเลขไทย, 1,150, "60 บาท" และตัดอักขระที่มองไม่เห็นซึ่งติดมากับคีย์บอร์ดหรือการวาง
const digits=s=>{s=String(s).normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu,'').replace(/[๐-๙]/g,c=>c.charCodeAt(0)-0xE50).trim().replace(/\s*(฿|บาท|\.-)$/,'');return /^\d{1,3}(,\d{3})+$/.test(s)?s.replace(/,/g,''):s};
const readPrice=s=>{s=digits(s);if(!s)return null;const n=Number(s);return Number.isInteger(n)&&n>0&&n<100000?n:undefined};
const readKg=s=>{s=digits(s);const n=Number(s);return n>0&&n<=100&&/^\d*\.?\d{1,3}$/.test(s)?n:undefined};
const each=l=>l.price+l.adds.reduce((s,a)=>s+a.price*a.n,0);
const total=ls=>ls.reduce((s,l)=>s+(l.void?0:each(l)*l.qty),0);
const inSandbox=!!self.claude||self!==self.top; // หน้าทดลองบน claude.ai ดาวน์โหลดไฟล์ไม่ได้

/* ---------- ข้อมูล ---------- */
const emptyCart=()=>({table:'',note:'',allergy:'',lines:[]});
const fresh=()=>({v:1,dishes:structuredClone(SEED),addons:structuredClone(ADDONS),tables:10,cart:emptyCart(),out:{day:'',ings:[],dishes:[]},seq:{day:'',n:0},backup:'',pin:''});
let S=fresh(), O=[], db=null, view='order', cat='ทั้งหมด', q='', billDay=day(), past=[], unlocked=false;
const bc=self.BroadcastChannel?new BroadcastChannel('wangtalay'):null;
const wait=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const openDb=()=>new Promise((ok,no)=>{const r=indexedDB.open('wangtalay',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('kv');const o=r.result.createObjectStore('orders',{keyPath:'id'});o.createIndex('day','day');o.createIndex('status','status')};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const byDay=d=>db?wait(db.transaction('orders').objectStore('orders').index('day').getAll(d)):Promise.resolve(O.filter(o=>o.day===d));
async function load(){
  if(!db)return;
  const s=await wait(db.transaction('kv').objectStore('kv').get('state')); if(s)S=s;
  const open=await wait(db.transaction('orders').objectStore('orders').index('status').getAll('open'));
  O=[...new Map([...open,...await byDay(day())].map(o=>[o.id,o])).values()].sort((a,b)=>a.at-b.at);
}
// เขียนสถานะและออเดอร์ใน transaction เดียว ถ้าพลาดจะย้อนกลับไปตามที่บันทึกไว้ล่าสุด
async function save(...orders){
  if(!db)return true;
  try{
    await new Promise((ok,no)=>{const t=db.transaction(['kv','orders'],'readwrite');t.oncomplete=ok;t.onerror=t.onabort=()=>no(t.error);
      t.objectStore('kv').put(S,'state');orders.forEach(o=>t.objectStore('orders').put(o))});
    bc?.postMessage(1); return true;
  }catch(e){console.error(e);await load();render();toast('บันทึกไม่สำเร็จ ข้อมูลล่าสุดยังไม่ถูกเก็บ พื้นที่เครื่องอาจเต็ม');return false}
}
const outNow=()=>{if(S.out.day!==day())S.out={day:day(),ings:[],dishes:[]};return S.out};
const vOut=v=>!!v.ing&&outNow().ings.includes(v.ing);
const dOut=d=>outNow().dishes.includes(d.id)||d.vs.every(vOut)&&!d.swap.some(g=>!outNow().ings.includes(g));
const openBill=t=>t&&t!=='กลับบ้าน'?O.find(o=>o.status==='open'&&o.table===t):null;
const waiting=()=>O.filter(o=>o.status!=='void').flatMap(o=>[...new Set(o.lines.map(l=>l.b))].map(b=>({o,b,ls:o.lines.filter(l=>l.b===b&&!l.void)})).filter(c=>c.ls.some(l=>l.st<2))).sort((a,b)=>a.b-b.b);

/* ---------- หน้าจอ ---------- */
const VIEWS=[['order','สั่งอาหาร'],['kitchen','รอทำ'],['bills','บิล'],['manage','จัดการเมนู']];
function render(){
  const n={kitchen:waiting().length,bills:O.filter(o=>o.status==='open').length};
  $('#nav').innerHTML=VIEWS.map(([k,t])=>`<button data-a="go" data-v="${k}"${view===k?' aria-current="page"':''}>${t}${n[k]?`<i>${n[k]}</i>`:''}</button>`).join('');
  main.className=view; ({order:vOrder,kitchen:vKitchen,bills:vBills,manage:vManage})[view]();
}
function vOrder(){
  const open=$('#cart')?.classList.contains('open'), top=$('.grid')?.scrollTop, left=$('.tabs')?.scrollLeft;
  const cats=['ทั้งหมด',...new Set(S.dishes.map(d=>d.cat))], n=outNow().ings.length;
  if(!cats.includes(cat))cat='ทั้งหมด';
  main.innerHTML=`<div class="menu"><div class="tools"><input id="q" type="search" placeholder="ค้นหาเมนู" aria-label="ค้นหาเมนู" value="${h(q)}"><button data-a="stock">ของหมด${n?` (${n})`:''}</button></div>
  <div class="tabs">${cats.map(c=>`<button data-a="cat" data-v="${h(c)}" class="${c===cat?'on':''}" aria-pressed="${c===cat}">${h(c)}</button>`).join('')}</div><div class="grid"></div></div>
  <aside id="cart" class="${open?'open':''}" aria-label="ออเดอร์ใหม่"></aside>
  <button id="bar" class="sun" data-a="cartOpen"></button>`;
  grid(); cart(); if(top)$('.grid').scrollTop=top; if(left)$('.tabs').scrollLeft=left;
}
function grid(){
  const k=q.trim().toLowerCase();
  const ds=S.dishes.filter(d=>(k||cat==='ทั้งหมด'||d.cat===cat)&&(!k||[d.name,d.en,...d.vs.map(v=>d.name+v.label)].join(' ').toLowerCase().includes(k.replace(/\s+/g,' '))));
  $('.grid').innerHTML=ds.map(d=>{const p=d.vs.map(v=>v.price).filter(Boolean),a=Math.min(...p),b=Math.max(...p),o=dOut(d);
    return `<button class="dish${o?' out':''}" data-a="dish" data-v="${h(d.id)}"><b>${h(d.name)}</b><span class="dim">${h(d.en)}</span><span class="num">${o?'หมด':!p.length?'ใส่ราคาตอนสั่ง':a===b?baht(a):`${a.toLocaleString('th-TH')}–${baht(b)}`}${d.kg&&p.length&&!o?'/กก.':''}</span></button>`}).join('')||'<p class="dim">ไม่พบเมนูนี้</p>';
}
const desc=l=>`<b>${h(l.name)}</b>${l.adds.map(a=>`<div class="dim">+ ${h(a.name)}${a.n>1?' ×'+a.n:''}</div>`).join('')}${l.note?`<div class="note">${h(l.note)}</div>`:''}`;
function cart(){
  const c=S.cart, bill=openBill(c.table), n=c.lines.reduce((s,l)=>s+l.qty,0);
  $('#cart').innerHTML=`<div class="body"><div class="row"><h2 class="grow">ออเดอร์ใหม่</h2><button class="close" data-a="cartClose">กลับไปเมนู</button></div>
  <label class="field"><span>โต๊ะ</span><select id="table"><option value="">เลือกโต๊ะหรือกลับบ้าน</option>${['กลับบ้าน',...Array.from({length:S.tables},(_,i)=>'โต๊ะ '+(i+1))].map(t=>`<option${t===c.table?' selected':''} value="${t}">${t}${openBill(t)?' (มีบิลเปิดอยู่)':''}</option>`).join('')}</select></label>
  ${c.lines.map((l,i)=>`<button class="line" data-a="editLine" data-v="${i}"><span class="q">${l.qty}×</span><span class="grow">${desc(l)}</span><span class="num">${baht(each(l)*l.qty)}</span></button>`).join('')||'<p class="dim">แตะเมนูเพื่อเพิ่มรายการ</p>'}
  <label class="field"><span class="red">แพ้อาหาร</span><input id="allergy" maxlength="100" placeholder="เช่น แพ้กุ้ง" value="${h(c.allergy)}"></label>
  <label class="field"><span>หมายเหตุทั้งออเดอร์</span><input id="onote" maxlength="200" placeholder="เช่น เสิร์ฟพร้อมกัน" value="${h(c.note)}"></label></div>
  <div class="foot"><div class="total"><span>รวม ${n} รายการ</span><span class="big num">${baht(total(c.lines))}</span></div>
  <button class="go full" data-a="send"${c.lines.length?'':' disabled'}>${bill?`สั่งเพิ่มในบิล${h(c.table)}`:'ส่งออเดอร์'}</button></div>`;
  $('#bar').innerHTML=`<span>ออเดอร์ใหม่ ${n} รายการ</span><span class="num">${baht(total(c.lines))}</span>`; $('#bar').hidden=!n;
}
const ST=['รอทำ','กำลังทำ','เสร็จ'];
function vKitchen(){
  const w=waiting();
  main.innerHTML=w.length?`<div class="cards">${w.map(({o,b,ls})=>{const m=Math.floor((Date.now()-b)/6e4);
    return `<article class="card${m>=20?' late':''}"><div class="row"><h3 class="grow">${h(o.table)} <span class="dim">#${o.no}</span></h3><span class="num${m>=20?' red':''}">${time(b)} · ${m} นาที</span></div>
    ${o.allergy?`<div class="allergy">แพ้: ${h(o.allergy)}</div>`:''}${o.notes[b]?`<div class="note">${h(o.notes[b])}</div>`:''}
    ${ls.map(l=>`<div class="line"><span class="q">${l.qty}×</span><span class="grow">${desc(l)}</span><button class="st st${l.st}" data-a="next" data-o="${h(o.id)}" data-l="${h(l.id)}">${ST[l.st]}</button></div>`).join('')}
    <button class="full go" style="margin-top:10px" data-a="allDone" data-o="${h(o.id)}" data-b="${b}">เสร็จทั้งหมด</button></article>`}).join('')}</div>`
  :'<div class="empty"><h2>ไม่มีรายการรอทำ</h2><p>ออเดอร์ที่ส่งแล้วจะมาแสดงที่นี่ เรียงจากเก่าสุด</p></div>';
}
function vBills(){
  const open=O.filter(o=>o.status==='open'), list=(billDay===day()?O.filter(o=>o.day===billDay):past).filter(o=>o.status!=='open').reverse(), paid=list.filter(o=>o.status==='paid');
  main.innerHTML=`${!inSandbox&&S.seq.n&&S.backup!==day()?'<div class="need row" style="margin:0 0 16px"><span class="grow">วันนี้ยังไม่ได้สำรองข้อมูล</span><button data-a="backup">สำรองเป็นไฟล์</button></div>':''}
  <section><h2>บิลที่เปิดอยู่</h2>${open.length?`<div class="cards">${open.map(o=>`<article class="card"><div class="row"><h3 class="grow">${h(o.table)} <span class="dim">#${o.no}</span></h3><span class="dim">${time(o.at)}</span></div>
  ${o.allergy?`<div class="allergy">แพ้: ${h(o.allergy)}</div>`:''}
  ${o.lines.map(l=>`<div class="line${l.void?' void':''}"><span class="q">${l.qty}×</span><span class="grow">${desc(l)}<div class="dim">${l.void?'ยกเลิกแล้ว':ST[l.st]}</div></span><span class="num">${baht(each(l)*l.qty)}</span>${l.void?'':`<button class="flat bad" data-a="voidLine" data-o="${h(o.id)}" data-l="${h(l.id)}" aria-label="ยกเลิก ${h(l.name)}">ยกเลิก</button>`}</div>`).join('')}
  <div class="total" style="margin-top:10px"><span>รวม</span><span class="big num">${baht(total(o.lines))}</span></div>
  <div class="row">${o.table==='กลับบ้าน'?'':`<button data-a="more" data-v="${h(o.table)}">สั่งเพิ่ม</button>`}<button class="bad" data-a="voidBill" data-o="${h(o.id)}">ยกเลิกบิล</button><button class="go grow" data-a="pay" data-o="${h(o.id)}">คิดเงิน</button></div></article>`).join('')}</div>`:'<p class="dim">ไม่มีบิลค้าง</p>'}</section>
  <section><div class="row"><h2 class="grow">บิลที่ปิดแล้ว</h2><input id="billday" type="date" aria-label="เลือกวันที่" value="${billDay}" max="${day()}" style="width:170px"></div>
  <p>รับเงินแล้ว ${paid.length} บิล รวม <b class="num">${baht(paid.reduce((s,o)=>s+total(o.lines),0))}</b></p>
  ${list.map(o=>`<div class="line${o.status==='void'?' void':''}"><span class="q">#${o.no}</span><span class="grow">${h(o.table)} <span class="dim">${o.status==='void'?'ยกเลิก'+(o.why?': '+h(o.why):''):'ปิดบิล '+time(o.paidAt)}</span><div class="dim">${o.lines.filter(l=>!l.void).map(l=>h(l.name)+(l.qty>1?' ×'+l.qty:'')).join(', ')}</div></span><span class="num">${baht(total(o.lines))}</span>${billDay===day()?`<button class="flat" data-a="reopen" data-o="${h(o.id)}">เปิดใหม่</button>`:''}</div>`).join('')}</section>`;
}
function vManage(){
  const cats=[...new Set(S.dishes.map(d=>d.cat))], miss=S.dishes.flatMap(d=>d.vs).filter(v=>v.price===null).length;
  main.innerHTML=`<section><div class="row"><h2 class="grow">ราคาและเมนู</h2><button class="go" data-a="editDish">เพิ่มเมนู</button></div>
  <p class="dim">แก้ตัวเลขแล้วบันทึกทันที บิลที่สั่งไปแล้วยังเป็นราคาเดิม${miss?` · <span class="red">ยังไม่มีราคา ${miss} รายการ (กรอบแดง)</span>`:''}</p>
  ${cats.map(c=>`<h3 style="margin:18px 0 8px;font-size:21px">${h(c)}</h3><div class="cards">${S.dishes.filter(d=>d.cat===c).map(d=>`<div class="card"><div class="row"><b class="grow">${h(d.name)}</b><button class="flat" data-a="editDish" data-v="${h(d.id)}" aria-label="แก้ไข ${h(d.name)}">แก้ไข</button></div>
  ${d.vs.map(v=>`<label class="price"><span>${h(v.label||'ราคา')}${d.kg?' /กก.':''}</span><input class="${v.price===null?'nil':''}" inputmode="numeric" data-c="price" data-d="${h(d.id)}" data-v="${h(v.id)}" value="${v.price??''}" placeholder="ไม่มีราคา"></label>`).join('')}</div>`).join('')}</div>`).join('')}</section>
  <section><div class="row"><h2 class="grow">Add-on</h2><button data-a="editAdd">เพิ่ม add-on</button></div>${S.addons.map(a=>`<button class="line" data-a="editAdd" data-v="${h(a.id)}"><span class="grow"><b>${h(a.name)}</b><div class="dim">ใช้กับ: ${h(a.cats.join(', ')||'ยังไม่ได้เลือกหมวด')}</div></span><span class="num">+${baht(a.price)}</span></button>`).join('')}</section>
  <section><h2>ตั้งค่า</h2><div class="cards"><label class="field"><span>จำนวนโต๊ะ</span><input inputmode="numeric" data-c="tables" value="${S.tables}"></label>
  <div class="field"><span>PIN เจ้าของร้าน</span><div class="row"><button data-a="setPin">${S.pin?'เปลี่ยนหรือเอา PIN ออก':'ตั้ง PIN'}</button></div><p class="dim">ใช้เปิดหน้าจัดการเมนู กันพนักงานแก้ราคาโดยไม่ตั้งใจ</p></div>
  <div class="field"><span>สำรองข้อมูล</span>${inSandbox?'<p class="dim">ใช้ได้ในแอปที่ติดตั้งจริง หน้านี้เป็นหน้าทดลอง</p>':`<div class="row"><button data-a="backup">สำรองเป็นไฟล์</button><button data-a="restore">กู้คืนจากไฟล์</button></div><p class="dim">${S.backup?'สำรองล่าสุด '+h(S.backup):'ยังไม่เคยสำรอง'}</p><input id="file" type="file" accept=".json,application/json" hidden>`}</div></div><p class="dim">เวอร์ชัน ${VERSION}</p></section>`;
}

/* ---------- กล่องโต้ตอบ ---------- */
function toast(t,undo){const e=$('#toast');e.textContent=t;if(undo){const b=document.createElement('button');b.textContent='ย้อนกลับ';b.onclick=()=>{e.hidePopover();undo()};e.append(b)}
  if(e.matches(':popover-open'))e.hidePopover();e.showPopover(); // เปิดใหม่เพื่อให้อยู่เหนือ dialog
  clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidePopover(),undo?6000:3000)}
// คืนค่า null ถ้ายกเลิก, '' หรือข้อความถ้าตกลง
function ask(title,ok,{text='',input,type='text',bad}={}){
  const d=$('#ask');
  d.innerHTML=`<form method="dialog"><div class="body"><h2>${h(title)}</h2>${text?`<p>${h(text)}</p>`:''}${input!==undefined?`<input id="askin" type="${type}" inputmode="${type==='password'?'numeric':'text'}" maxlength="100" autocomplete="off" placeholder="${h(input)}" aria-label="${h(title)}">`:''}</div><div class="foot"><button class="${bad?'bad':'go'} grow" value="ok">${h(ok)}</button><button value="" class="grow">ไม่ใช่ตอนนี้</button></div></form>`;
  d.returnValue='';d.showModal();return new Promise(r=>d.onclose=()=>r(d.returnValue==='ok'?($('#askin')?.value.trim()??''):null));
}
let P=null; // จานที่กำลังเลือก
const CHIPS=['ไม่เผ็ด','เผ็ดน้อย','เผ็ดมาก','ไม่ใส่ผัก','ไม่ใส่ผงชูรส','แยกน้ำ'];
const dishOf=id=>S.dishes.find(d=>d.id===id);
function pickLine(){ // ประกอบเป็นรายการในออเดอร์
  const d=dishOf(P.dish), v=d.vs.find(v=>v.id===P.v), fixed=v?.price??null, rate=fixed??readPrice(P.price), kg=d.kg?readKg(P.kg):null, price=d.kg?(rate&&kg?Math.max(1,Math.round(rate*kg)):undefined):rate;
  const name=v?[d.name,v.label,kg&&kg+' กก.'].filter(Boolean).join(' '):d.vs.every(v=>!v.label)?`${d.name} เปลี่ยนเป็น${P.swap}`:`${d.name} ${P.swap}`;
  return {id:P.id,dish:d.id,v:P.v,swap:P.swap,name,price,rate,kg,fixed:fixed!==null,adds:S.addons.filter(a=>P.adds[a.id]).map(a=>({id:a.id,name:a.name,price:a.price,n:P.adds[a.id]})),qty:P.qty,note:P.note.trim()};
}
function drawPick(){
  const d=dishOf(P.dish), l=(P.v||P.swap)&&pickLine(), out=outNow(), adds=S.addons.filter(a=>a.cats.includes(d.cat)||P.adds[a.id]), top=dlg.querySelector('.body')?.scrollTop||0;
  dlg.innerHTML=`<form method="dialog"><div class="body"><div class="row"><h2 class="grow">${h(d.name)}</h2><button type="button" class="flat" data-a="dishOut">${out.dishes.includes(d.id)?'มีของแล้ว':'เมนูนี้หมด'}</button></div>
  ${d.vs.length>1||d.vs[0].label||d.swap.length?`<div class="pills" style="margin-top:8px">${d.vs.map(v=>`<button type="button" data-a="v" data-v="${h(v.id)}" class="${P.v===v.id?'on':''}" aria-pressed="${P.v===v.id}"${vOut(v)?' disabled':''}>${h(v.label||'ตามเมนู')} ${vOut(v)?'หมด':v.price===null?'ใส่ราคา':v.price}</button>`).join('')}</div>`:''}
  ${d.swap.length?`<h3>เปลี่ยนเนื้อสัตว์ (ใส่ราคาเอง)</h3><div class="pills ask">${d.swap.map(g=>`<button type="button" data-a="swap" data-v="${h(g)}" class="${P.swap===g?'on':''}" aria-pressed="${P.swap===g}"${out.ings.includes(g)?' disabled':''}>${h(g)}${out.ings.includes(g)?' หมด':''}</button>`).join('')}</div>`:''}
  ${l&&!l.fixed?`<label class="field need"><span>ราคา ${h(l.name)} (บาท${d.kg?' ต่อ กก.':''})</span><input id="pprice" inputmode="numeric" value="${h(P.price)}" placeholder="เช่น 60"></label>`:''}
  ${d.kg?`<label class="field need"><span>น้ำหนัก (กก.)</span><input id="pkg" inputmode="decimal" value="${h(P.kg)}" placeholder="เช่น 0.75"></label><div class="pills" style="margin-top:8px">${[.5,1,1.5,2].map(n=>`<button type="button" data-a="kg" data-v="${n}">${n} กก.</button>`).join('')}</div>`:''}
  ${adds.length?`<h3>เพิ่ม</h3>${adds.map(a=>`<div class="row"><span class="grow">${h(a.name)} <span class="dim">+${a.price}</span></span><span class="step"><button type="button" data-a="addn" data-v="${h(a.id)}" data-n="-1" aria-label="ลด ${h(a.name)}">−</button><b class="num">${P.adds[a.id]||0}</b><button type="button" data-a="addn" data-v="${h(a.id)}" data-n="1" aria-label="เพิ่ม ${h(a.name)}">+</button></span></div>`).join('')}`:''}
  <h3>หมายเหตุ</h3><div class="pills" style="margin-bottom:8px">${CHIPS.map(c=>`<button type="button" data-a="chip" data-v="${c}" class="${P.note.split(', ').includes(c)?'on':''}">${c}</button>`).join('')}</div><input id="pnote" maxlength="200" aria-label="หมายเหตุของจานนี้" placeholder="พิมพ์หมายเหตุเพิ่มเติม" value="${h(P.note)}">
  <div class="row" style="margin-top:14px"${d.kg?' hidden':''}><h3 class="grow" style="margin:0">จำนวน</h3><span class="step"><button type="button" data-a="qty" data-n="-1" aria-label="ลดจำนวน">−</button><b class="num">${P.qty}</b><button type="button" data-a="qty" data-n="1" aria-label="เพิ่มจำนวน">+</button></span></div></div>
  <div class="foot">${P.at!==undefined?'<button type="button" class="bad" data-a="dropLine">ลบ</button>':''}<button type="button" data-a="closeDlg">ปิด</button><button type="button" class="go grow" data-a="putLine" id="put"></button></div></form>`;
  putLabel(); dlg.querySelector('.body').scrollTop=top; if(!dlg.open)dlg.showModal();
}
function putLabel(){const l=(P.v||P.swap)&&pickLine(),b=$('#put');b.disabled=!l?.price;b.textContent=!l?'เลือกเนื้อสัตว์หรือขนาดก่อน':!l.rate?'ใส่ราคาก่อน':!l.price?'ใส่น้ำหนักก่อน':`${P.at!==undefined?'บันทึก':'เพิ่ม'} · ${baht(each(l)*l.qty)}`}
let E=null; // เมนูที่กำลังแก้
function syncE(){const f=dlg.querySelector('form');E.name=f.ename.value.trim();E.en=f.een.value.trim();E.cat=f.ecat.value.trim();E.kg=f.ekg.checked;
  f.querySelectorAll('.vrow').forEach((r,i)=>{const [a,b]=r.querySelectorAll('input');Object.assign(E.vs[i],{label:a.value.trim(),raw:b.value,ing:r.querySelector('select').value})});
  E.swap=[...f.querySelectorAll('[name=sw]:checked')].map(c=>c.value)}
function drawEdit(){
  const hist=E.vs.flatMap(v=>v.hist.map(x=>({...x,label:v.label}))).sort((a,b)=>b.at-a.at).slice(0,5);
  dlg.innerHTML=`<form method="dialog"><div class="body"><h2>${E.isNew?'เพิ่มเมนู':'แก้ไขเมนู'}</h2>
  <label class="field"><span>ชื่อเมนู</span><input name="ename" maxlength="60" value="${h(E.name)}"></label><label class="field"><span>ชื่ออังกฤษ</span><input name="een" maxlength="80" value="${h(E.en)}"></label>
  <label class="field"><span>หมวด (พิมพ์ชื่อใหม่เพื่อสร้างหมวด)</span><input name="ecat" list="cats" maxlength="30" value="${h(E.cat)}"><datalist id="cats">${[...new Set(S.dishes.map(d=>d.cat))].map(c=>`<option value="${h(c)}">`).join('')}</datalist></label>
  <label class="row" style="min-height:44px"><input type="checkbox" name="ekg"${E.kg?' checked':''}>ขายตามน้ำหนัก (ใส่ราคาต่อ กก.)</label>
  <h3>ตัวเลือกและราคา</h3><p class="dim">ถ้าตั้งวัตถุดิบไว้ เมื่อกด "ของหมด" ตัวเลือกนี้จะถูกปิดด้วย เมนูที่มีแบบเดียวให้เว้นชื่อว่าง</p>
  ${E.vs.map((v,i)=>`<div class="vrow"><input aria-label="ชื่อตัวเลือก" maxlength="40" placeholder="เช่น หมู" value="${h(v.label)}"><input aria-label="ราคา" inputmode="numeric" placeholder="ราคา" value="${h(v.raw??v.price??'')}"><select aria-label="วัตถุดิบ"><option value="">ไม่ระบุ</option>${INGS.map(g=>`<option${g===v.ing?' selected':''}>${g}</option>`).join('')}</select><button type="button" data-a="delV" data-v="${i}" aria-label="ลบตัวเลือก"${E.vs.length<2?' disabled':''}>ลบ</button></div>`).join('')}
  <button type="button" data-a="addV">เพิ่มตัวเลือก</button>
  <h3>เปลี่ยนเนื้อเป็นอะไรได้บ้าง</h3><div class="pills">${INGS.map(g=>`<label class="row" style="min-height:44px;padding-right:8px"><input type="checkbox" name="sw" value="${g}"${E.swap.includes(g)?' checked':''}>${g}</label>`).join('')}</div>
  ${hist.length?`<h3>ประวัติราคา</h3>${hist.map(x=>`<div class="dim">${new Date(x.at).toLocaleString('th-TH',{dateStyle:'short',timeStyle:'short'})} ${h(x.label)} ${x.from??'ไม่มีราคา'} → ${x.to??'ไม่มีราคา'}</div>`).join('')}`:''}</div>
  <div class="foot">${E.isNew?'':'<button type="button" class="bad" data-a="delDish">ลบเมนู</button>'}<button type="button" data-a="closeDlg">ปิด</button><button type="button" class="go grow" data-a="saveDish">บันทึก</button></div></form>`;
  if(!dlg.open)dlg.showModal();
}
// ชี้ช่องที่ผิดให้เห็น แทนการบอกรวมๆ
const badField=(e,msg)=>{e.classList.add('nil');e.scrollIntoView({block:'center'});e.focus();e.select();toast(msg)};
const setPrice=(v,p)=>{if(v.price!==p){v.hist=[...v.hist,{at:Date.now(),from:v.price,to:p}].slice(-20);v.price=p}};
const order=id=>O.find(o=>o.id===id);
const form=(title,body,foot)=>{dlg.innerHTML=`<form method="dialog"><div class="body"><h2>${title}</h2>${body}</div><div class="foot"><button type="button" data-a="closeDlg">ปิด</button>${foot}</div></form>`;if(!dlg.open)dlg.showModal()};

/* ---------- ปุ่ม ---------- */
const A={
  async go({v}){ if(v==='manage'&&S.pin&&!unlocked){const p=await ask('ใส่ PIN เจ้าของร้าน','เปิด',{input:'PIN',type:'password'});if(p===null)return;if(p!==S.pin)return toast('PIN ไม่ถูกต้อง')}
    unlocked=v==='manage'; view=v; if(v==='bills')billDay=day(); await load(); render(); main.scrollTop=0 },
  cat({v}){cat=v;q='';render();$('.grid').scrollTop=0}, cartOpen(){$('#cart').classList.add('open')}, cartClose(){$('#cart').classList.remove('open')}, closeDlg(){dlg.close()},
  stock(){form('ของหมดวันนี้','<p class="dim">แตะวัตถุดิบที่หมด เมนูที่ใช้จะสั่งไม่ได้ และกลับมาเป็นปกติเองในวันพรุ่งนี้</p><div class="pills">'+INGS.map(g=>`<button type="button" data-a="ing" data-v="${g}" class="${outNow().ings.includes(g)?'on':''}" aria-pressed="${outNow().ings.includes(g)}">${g}</button>`).join('')+'</div>','')},
  async ing({v}){const o=outNow();o.ings=o.ings.includes(v)?o.ings.filter(x=>x!==v):[...o.ings,v];await save();A.stock();render()},
  async dishOut(){const o=outNow(),id=P.dish;o.dishes=o.dishes.includes(id)?o.dishes.filter(x=>x!==id):[...o.dishes,id];await save();dlg.close();render()},
  dish({v}){const d=dishOf(v),ok=d.vs.filter(x=>!vOut(x));
    if(dOut(d)&&!outNow().dishes.includes(v))return toast('วัตถุดิบของเมนูนี้หมด แก้ได้ที่ปุ่ม "ของหมด"');
    P={id:uid(),dish:v,v:d.vs.length===1&&ok.length?ok[0].id:null,swap:null,price:'',kg:'',adds:{},qty:1,note:''};drawPick()},
  editLine({v}){const l=S.cart.lines[v],d=dishOf(l.dish);if(!d||l.v&&!d.vs.some(x=>x.id===l.v)){S.cart.lines.splice(v,1);save();render();return toast('เมนูนี้ถูกลบไปแล้ว จึงนำออกจากออเดอร์')}
    P={id:l.id,at:+v,dish:l.dish,v:l.v,swap:l.swap,price:String(l.rate),kg:String(l.kg??''),adds:Object.fromEntries(l.adds.map(a=>[a.id,a.n])),qty:l.qty,note:l.note};drawPick()},
  v({v}){P.v=v;P.swap=null;P.price='';drawPick()}, swap({v}){P.v=null;P.swap=v;P.price='';drawPick();$('#pprice').focus()},
  kg({v}){P.kg=v;drawPick()},
  addn({v,n}){P.adds[v]=Math.min(9,Math.max(0,(P.adds[v]||0)+ +n));drawPick()}, qty({n}){P.qty=Math.min(99,Math.max(1,P.qty+ +n));drawPick()},
  chip({v}){const a=P.note.split(', ').filter(Boolean);P.note=(a.includes(v)?a.filter(x=>x!==v):[...a,v]).join(', ');drawPick()},
  async putLine(){const l=pickLine();if(!l.price)return;if(outNow().dishes.includes(P.dish))return toast('เมนูนี้ตั้งว่าหมดอยู่');if(P.at!==undefined)S.cart.lines[P.at]=l;else S.cart.lines.push(l);dlg.close();await save();render()},
  async dropLine(){const i=P.at,l=S.cart.lines.splice(i,1)[0];dlg.close();await save();render();toast('ลบ '+l.name,async()=>{S.cart.lines.splice(i,0,l);await save();render()})},
  async send(){
    const c=S.cart;if(!c.lines.length)return;if(!c.table){$('#table').focus();return toast('เลือกโต๊ะหรือกลับบ้านก่อน')}
    const b=Date.now();let o=openBill(c.table);
    if(!o){if(S.seq.day!==day())S.seq={day:day(),n:0};o={id:uid(),no:++S.seq.n,day:day(),at:b,table:c.table,status:'open',allergy:'',notes:{},lines:[]};O.push(o)}
    if(c.allergy.trim()&&!o.allergy.includes(c.allergy.trim()))o.allergy=[o.allergy,c.allergy.trim()].filter(Boolean).join(', ');
    if(c.note.trim())o.notes[b]=c.note.trim();
    o.lines.push(...c.lines.map(l=>({...l,b,st:0})));S.cart=emptyCart();
    if(await save(o)){A.cartClose();render();toast(`ส่งออเดอร์ ${o.table} แล้ว (#${o.no})`)}},
  async next({o,l}){const x=order(o),n=x.lines.find(y=>y.id===l),was=n.st;n.st=(n.st+1)%3;await save(x);render();if(n.st===2)toast(n.name+' เสร็จแล้ว',async()=>{n.st=was;await save(x);render()})},
  async allDone({o,b}){const x=order(o),was=x.lines.map(l=>l.st);x.lines.forEach(l=>{if(l.b===+b)l.st=2});await save(x);render();toast(x.table+' เสร็จทั้งหมด',async()=>{x.lines.forEach((l,i)=>l.st=was[i]);await save(x);render()})},
  async more({v}){S.cart.table=v;await save();view='order';unlocked=false;render()},
  async voidLine({o,l}){const x=order(o),n=x.lines.find(y=>y.id===l);if(await ask(`ยกเลิก ${n.name}?`,'ยกเลิกรายการ',{text:`${x.table} · จำนวน ${n.qty} · ${baht(each(n)*n.qty)}`,bad:1})===null)return;n.void=true;await save(x);render()},
  async voidBill({o}){const x=order(o),why=await ask(`ยกเลิกบิล ${x.table} #${x.no}?`,'ยกเลิกบิล',{text:'บิลจะยังอยู่ในรายการของวันนี้ แต่ไม่นับยอด',input:'เหตุผล (ไม่บังคับ)',bad:1});if(why===null)return;x.status='void';x.why=why;await save(x);render()},
  pay({o}){const x=order(o),t=total(x.lines);form(`คิดเงิน ${h(x.table)} #${x.no}`,`<div class="total" style="margin-top:12px"><span>ยอดรวม</span><span class="big num">${baht(t)}</span></div><label class="field"><span>รับเงินสด (ไม่ใส่ก็ได้ถ้าโอน)</span><input id="cash" inputmode="numeric" data-t="${t}"></label><div class="pills">${[100,500,1000].filter(n=>n>=t).map(n=>`<button type="button" data-a="cash" data-v="${n}">${n}</button>`).join('')}</div><p class="big num" id="change" style="font-size:24px"></p>`,`<button type="button" class="go grow" data-a="paid" data-o="${h(x.id)}">รับเงินแล้ว ปิดบิล</button>`)},
  cash({v}){$('#cash').value=v;change()},
  async paid({o}){const x=order(o);x.status='paid';x.paidAt=Date.now();dlg.close();await save(x);render();toast(`ปิดบิล ${x.table} แล้ว`,()=>A.reopen({o}))},
  async reopen({o}){const x=order(o);x.status='open';delete x.paidAt;delete x.why;await save(x);render()},
  editDish({v}){E=v?structuredClone(dishOf(v)):{isNew:1,id:uid(),name:'',en:'',cat:S.dishes[0]?.cat||'ข้าว',kg:false,vs:[{id:uid(),label:'',price:null,ing:'',hist:[]}],swap:[]};drawEdit()},
  addV(){syncE();E.vs.push({id:uid(),label:'',price:null,ing:'',hist:[]});drawEdit()}, delV({v}){syncE();E.vs.splice(v,1);drawEdit()},
  async saveDish(){syncE();const ps=E.vs.map(v=>readPrice(v.raw));
    const f=dlg.querySelector('form'),cell=(i,n)=>f.querySelectorAll('.vrow')[i].querySelectorAll('input')[n],i1=ps.indexOf(undefined),i2=E.vs.length>1?E.vs.findIndex(v=>!v.label):-1;
    if(!E.name)return badField(f.ename,'ใส่ชื่อเมนูก่อน');if(!E.cat)return badField(f.ecat,'ใส่หมวดก่อน');if(i2>=0)return badField(cell(i2,0),`ใส่ชื่อตัวเลือกแถวที่ ${i2+1}`);
    if(i1>=0)return badField(cell(i1,1),`ราคา "${E.vs[i1].label||'แถวที่ '+(i1+1)}" ใช้ไม่ได้: "${E.vs[i1].raw}" ใส่เป็นตัวเลขล้วน เช่น 60`);
    E.vs.forEach((v,i)=>{delete v.raw;setPrice(v,ps[i])});E.swap=E.swap.filter(g=>!E.vs.some(v=>v.ing===g));
    const i=S.dishes.findIndex(d=>d.id===E.id);delete E.isNew;if(i<0)S.dishes.push(E);else S.dishes[i]=E;dlg.close();if(await save())toast('บันทึก '+E.name+' แล้ว');render()},
  async delDish(){if(await ask(`ลบเมนู ${E.name}?`,'ลบเมนู',{text:'บิลเก่าที่เคยสั่งเมนูนี้ไม่เปลี่ยน',bad:1})===null)return;S.dishes=S.dishes.filter(d=>d.id!==E.id);S.cart.lines=S.cart.lines.filter(l=>l.dish!==E.id);dlg.close();await save();render()},
  editAdd({v}){const a=S.addons.find(a=>a.id===v)||{id:'',name:'',price:'',cats:[]};
    form(v?'แก้ไข add-on':'เพิ่ม add-on',`<label class="field"><span>ชื่อ</span><input id="aname" maxlength="40" value="${h(a.name)}"></label><label class="field"><span>บวกเพิ่ม (บาท)</span><input id="aprice" inputmode="numeric" value="${a.price}"></label><h3>ใช้กับหมวด</h3><div class="pills">${[...new Set(S.dishes.map(d=>d.cat))].map(c=>`<label class="row" style="min-height:44px;padding-right:8px"><input type="checkbox" name="ac" value="${h(c)}"${a.cats.includes(c)?' checked':''}>${h(c)}</label>`).join('')}</div>`,
    `${v?`<button type="button" class="bad" data-a="delAdd" data-v="${h(v)}">ลบ</button>`:''}<button type="button" class="go grow" data-a="saveAdd" data-v="${h(a.id)}">บันทึก</button>`)},
  async saveAdd({v}){const name=$('#aname').value.trim(),price=readPrice($('#aprice').value);if(!name||!price)return toast('ใส่ชื่อ และราคาเป็นจำนวนเต็มมากกว่า 0');
    const a={id:v||uid(),name,price,cats:[...dlg.querySelectorAll('[name=ac]:checked')].map(c=>c.value)},i=S.addons.findIndex(x=>x.id===v);if(i<0)S.addons.push(a);else S.addons[i]=a;dlg.close();await save();render()},
  async delAdd({v}){const i=S.addons.findIndex(a=>a.id===v),a=S.addons.splice(i,1)[0];dlg.close();await save();render();toast('ลบ '+a.name,async()=>{S.addons.splice(i,0,a);await save();render()})},
  // shortcut: PIN กันกดพลาดเท่านั้น คนที่เปิดเครื่องมือนักพัฒนาได้จะอ่านได้ ถ้าต้องกันจริงให้ย้ายไปมีเซิร์ฟเวอร์
  async setPin(){const p=await ask('ตั้ง PIN เจ้าของร้าน','บันทึก',{text:'ใช้ตัวเลข 4-8 หลัก เว้นว่างเพื่อเอา PIN ออก ถ้าลืม PIN ต้องล้างข้อมูลแอปแล้วกู้คืนจากไฟล์สำรอง',input:'PIN ใหม่',type:'password'});if(p===null)return;if(p&&!/^\d{4,8}$/.test(p))return toast('PIN ต้องเป็นตัวเลข 4-8 หลัก');S.pin=p;await save();render();toast(p?'ตั้ง PIN แล้ว':'เอา PIN ออกแล้ว')},
  async backup(){const orders=db?await wait(db.transaction('orders').objectStore('orders').getAll()):O,{pin,...state}=S;
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({app:'wangtalay',v:1,at:Date.now(),state,orders})],{type:'application/json'}));a.download=`วังทะเล-สำรอง-${day()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);S.backup=day();await save();render();toast('สร้างไฟล์สำรองแล้ว ดูในโฟลเดอร์ดาวน์โหลด')},
  restore(){$('#file').click()}, update(){location.reload()},
};
function change(){const e=$('#cash'),n=Number(digits(e.value)),t=+e.dataset.t;$('#change').textContent=!e.value?'':!Number.isFinite(n)?'ใส่ตัวเลขเท่านั้น':n<t?`ขาดอีก ${baht(t-n)}`:`เงินทอน ${baht(n-t)}`}
// ไฟล์สำรองมาจากภายนอก ตรวจชนิดข้อมูลก่อนเขียนทับ
function validBackup(b){
  const str=(...x)=>x.every(v=>typeof v==='string'),num=(...x)=>x.every(Number.isFinite),arr=Array.isArray,s=b?.state;
  const line=l=>l&&str(l.id,l.name,l.note)&&num(l.price,l.qty)&&arr(l.adds)&&l.adds.every(a=>a&&str(a.name)&&num(a.price,a.n));
  return b?.app==='wangtalay'&&b.v===1&&s&&num(s.tables,s.seq?.n)&&str(s.backup,s.seq?.day,s.out?.day,s.cart?.table,s.cart?.note,s.cart?.allergy)&&arr(s.out.ings)&&arr(s.out.dishes)&&arr(s.cart.lines)&&s.cart.lines.every(line)
  &&arr(s.dishes)&&s.dishes.every(d=>d&&str(d.id,d.name,d.en,d.cat)&&arr(d.swap)&&arr(d.vs)&&d.vs.length&&d.vs.every(v=>v&&str(v.id,v.label,v.ing)&&(v.price===null||num(v.price))&&arr(v.hist)&&v.hist.every(x=>x&&num(x.at)&&[x.from,x.to].every(p=>p===null||num(p)))))
  &&arr(s.addons)&&s.addons.every(a=>a&&str(a.id,a.name)&&num(a.price)&&arr(a.cats))
  &&arr(b.orders)&&b.orders.every(o=>o&&str(o.id,o.day,o.table,o.allergy)&&['open','paid','void'].includes(o.status)&&num(o.no,o.at)&&o.notes&&typeof o.notes==='object'&&arr(o.lines)&&o.lines.every(l=>line(l)&&num(l.b)&&[0,1,2].includes(l.st)));
}
async function restoreFile(f){
  let b;try{b=JSON.parse(await f.text())}catch{}
  if(!validBackup(b))return toast('ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอป หรือไฟล์เสีย ข้อมูลเดิมไม่เปลี่ยน');
  if(await ask('กู้คืนจากไฟล์นี้?','เขียนทับข้อมูลในเครื่อง',{text:`ไฟล์วันที่ ${new Date(b.at).toLocaleString('th-TH')} มี ${b.state.dishes.length} เมนู ${b.orders.length} บิล ข้อมูลในเครื่องนี้จะถูกแทนที่ทั้งหมด`,bad:1})===null)return;
  try{await new Promise((ok,no)=>{const t=db.transaction(['kv','orders'],'readwrite');t.oncomplete=ok;t.onerror=t.onabort=()=>no(t.error);t.objectStore('orders').clear();b.orders.forEach(o=>t.objectStore('orders').put(o));t.objectStore('kv').put({...b.state,pin:S.pin},'state')});
    bc?.postMessage(1);await load();render();toast('กู้คืนข้อมูลแล้ว')}catch(e){console.error(e);toast('กู้คืนไม่สำเร็จ ข้อมูลเดิมไม่เปลี่ยน')}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled)A[b.dataset.a](b.dataset)});
document.addEventListener('submit',e=>{if(e.target.closest('#dlg'))e.preventDefault()});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.target.matches('#dlg input:not([type=checkbox])')){e.preventDefault();dlg.querySelector('.go')?.click()}});
document.addEventListener('input',e=>{const t=e.target;if(t.closest('#dlg'))t.classList.remove('nil');
  if(t.id==='q'){q=t.value;grid()}else if(t.id==='pnote')P.note=t.value;else if(t.id==='pprice'){P.price=t.value;putLabel()}else if(t.id==='pkg'){P.kg=t.value;putLabel()}else if(t.id==='cash')change();
  else if(t.id==='allergy'||t.id==='onote'){S.cart[t.id==='onote'?'note':'allergy']=t.value;save()}});
document.addEventListener('change',async e=>{const t=e.target,c=t.dataset.c;
  if(t.id==='table'){S.cart.table=t.value;await save();cart()}
  else if(t.id==='billday'){billDay=t.value||day();past=await byDay(billDay);render()}
  else if(t.id==='file'&&t.files[0]){const f=t.files[0];t.value='';restoreFile(f)}
  else if(c==='price'){const d=dishOf(t.dataset.d),v=d.vs.find(v=>v.id===t.dataset.v),p=readPrice(t.value);if(p===undefined){t.value=v.price??'';return toast('ราคาต้องเป็นจำนวนเต็มมากกว่า 0 ราคาเดิมไม่เปลี่ยน')}
    setPrice(v,p);t.value=p??'';t.classList.toggle('nil',p===null);if(await save())toast(`${d.name} ${v.label} ${p===null?'ไม่มีราคา':baht(p)}`)}
  else if(c==='tables'){const n=readPrice(t.value);if(!n||n>200){t.value=S.tables;return toast('จำนวนโต๊ะต้องเป็น 1-200')}S.tables=n;if(await save())toast('บันทึกจำนวนโต๊ะแล้ว')}});
bc&&(bc.onmessage=async()=>{await load();if(!dlg.open&&!/INPUT|TEXTAREA/.test(document.activeElement.tagName))render()});
setInterval(()=>{if(view==='kitchen'&&!dlg.open)render()},3e4);

(async()=>{
  try{db=await openDb();await load()}catch(e){console.error(e);db=null;$('#warn').textContent='เครื่องนี้เก็บข้อมูลไม่ได้ (อาจเปิดแบบไม่ระบุตัวตน) ปิดแอปแล้วออเดอร์จะหาย';$('#warn').hidden=false}
  if(inSandbox&&db){$('#warn').textContent='หน้าทดลอง ลองกดได้เต็มที่ แต่อย่าใช้ขายจริง เพราะข้อมูลอาจหายและสำรองไม่ได้';$('#warn').hidden=false}
  render(); navigator.storage?.persist?.().catch(()=>{});
  const sw=!inSandbox&&navigator.serviceWorker;if(!sw)return;
  const had=sw.controller; // ติดตั้งครั้งแรกไม่ต้องแจ้ง
  sw.addEventListener('controllerchange',()=>{if(!had)return;$('#warn').innerHTML='<div class="row"><span class="grow">มีเวอร์ชันใหม่ ออเดอร์และเมนูที่บันทึกแล้วไม่หาย</span><button class="sun" data-a="update">อัปเดต</button></div>';$('#warn').hidden=false});
  try{const r=await sw.register('sw.js');document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})})}catch(e){console.error(e)}
})();
