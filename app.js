'use strict';
const VERSION='2.12';
const $=s=>document.querySelector(s), main=$('#main'), dlg=$('#dlg');
const h=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const baht=n=>Number(n).toLocaleString('th-TH')+' ฿';
const time=t=>new Date(t).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
// รับเลขไทย, 1,150, "60 บาท" และตัดอักขระที่มองไม่เห็นซึ่งติดมากับคีย์บอร์ดหรือการวาง
const digits=s=>{s=String(s).normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu,'').replace(/[๐-๙]/g,c=>c.charCodeAt(0)-0xE50).trim().replace(/\s*(฿|บาท|\.-)$/,'');return /^\d{1,3}(,\d{3})+$/.test(s)?s.replace(/,/g,''):s};
const readPrice=s=>{s=digits(s);if(!s)return null;const n=Number(s);return Number.isInteger(n)&&n>0&&n<100000?n:undefined};
const readKg=s=>{s=digits(s);const n=Number(s);return n>0&&n<=100&&/^\d*\.?\d{1,3}$/.test(s)?n:undefined};
const each=l=>l.price+l.adds.reduce((s,a)=>s+a.price*a.n,0);
const total=ls=>ls.reduce((s,l)=>s+(l.void?0:each(l)*l.qty),0);
const due=o=>o.status==='paid'&&o.got!==undefined?o.got:total(o.lines);
const no=o=>'#'+h((o.dev||'')+o.no);

let view='order', cat='ทั้งหมด', q='', billDay=day(), past=[], unlocked=false;
const TODAY_OUT=()=>S.out.day===day()&&!L.cart.date?S.out:{day:day(),ings:[],dishes:[]};
const vOut=v=>!!v.ing&&TODAY_OUT().ings.includes(v.ing);
const dOut=d=>TODAY_OUT().dishes.includes(d.id)||d.vs.every(vOut)&&!d.swap.some(g=>!TODAY_OUT().ings.includes(g));
function flip(k,v){const o=TODAY_OUT(),F=firebase.firestore.FieldValue,ref=col('meta').doc('stock');
  write(b=>S.out.day===day()?b.update(ref,{[k]:o[k].includes(v)?F.arrayRemove(v):F.arrayUnion(v)}):b.set(ref,{...o,[k]:[v]}))}
const opens=t=>t&&t!=='กลับบ้าน'?O.filter(o=>o.status==='open'&&o.table===t):[], openBill=t=>opens(t)[0];
// กลับบ้านแยกลูกค้าด้วยเลขบิลและชื่อเรียก เลขจึงต้องเด่นเท่าเลขโต๊ะ
const AWAY='กลับบ้าน', who=o=>`${o.table} ${no(o)}${o.name?' · '+o.name:''}`;
const head=o=>o.table===AWAY?h(who(o)):`${h(o.table)} <span class="dim">${no(o)}</span>`;
const sameName=s=>(s=s?.trim())&&O.find(o=>o.status==='open'&&o.table===AWAY&&o.name===s);
const nameHint=()=>{const x=sameName(L.cart.name);$('#nhint').textContent=x?`มีชื่อนี้อยู่แล้ว (${no(x)}) ใส่ชื่อให้ต่างกัน หรือถ้าเป็นคนเดิมให้เลือก "สั่งเพิ่ม"`:''};
// บิลที่จะสั่งเพิ่ม: ระบุเลขบิล (กลับบ้านมีหลายคนพร้อมกัน) หรือบิลที่เปิดอยู่ของโต๊ะนั้น
const target=c=>c.bill?O.find(o=>o.id===c.bill&&o.status==='open'):openBill(c.table);
const waiting=()=>O.filter(o=>o.status!=='void').flatMap(o=>[...new Set(o.lines.map(l=>l.b))].map(b=>({o,b,ls:o.lines.filter(l=>l.b===b&&!l.void)})).filter(c=>c.ls.some(l=>l.st<2))).sort((a,b)=>a.b-b.b);

/* ---------- แถบแจ้งเตือน และการวาดใหม่เมื่อเครื่องอื่นแก้ข้อมูล ---------- */
const bars={};
function bar(k,html){bars[k]=html;$('#warn').innerHTML=Object.values(bars).filter(Boolean).map(x=>`<div>${x}</div>`).join('');$('#warn').hidden=!Object.values(bars).some(Boolean)}
let live=false, dirty=false, held=false, seen=null;
const busy=()=>held||main.contains(document.activeElement)&&/INPUT|SELECT/.test(document.activeElement.tagName);
function changed(){if(!live)return;chime();if(busy()){dirty=true;nav();if(view==='order')grid();return}refresh()}
function refresh(){dirty=false;const t=main.scrollTop;render();main.scrollTop=t}
document.addEventListener('pointerdown',()=>{held=true},true);for(const e of['pointerup','pointercancel'])document.addEventListener(e,()=>setTimeout(()=>held=false,350),true);
setInterval(()=>{if(!live)return;if(subDay!==day())subscribeDay();if(!busy()&&(dirty||view==='kitchen'&&Date.now()%3e4<1000))refresh()},1000);

/* ---------- จอครัว: เสียงเตือนและไม่ให้จอดับ ---------- */
let audio=null, lock=null;
function beep(){if(audio?.state!=='running')return;[0,.25,.5].forEach(t=>{const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=880;g.gain.setValueAtTime(.4,audio.currentTime+t);g.gain.exponentialRampToValueAtTime(.01,audio.currentTime+t+.2);o.connect(g).connect(audio.destination);o.start(audio.currentTime+t);o.stop(audio.currentTime+t+.2)})}
function chime(){const k=waiting().map(w=>w.o.id+w.b);if(L.kitchen&&seen&&k.some(x=>!seen.has(x))){beep();chime.n=(chime.n||0)+1}seen=new Set(k)}
async function awake(){if(L.kitchen&&!document.hidden)try{lock=await navigator.wakeLock?.request('screen')}catch(e){console.error(e)}}
document.addEventListener('visibilitychange',awake);
const needTap=()=>bar('tap',L.kitchen&&audio?.state!=='running'?'แตะหน้าจอ 1 ครั้งเพื่อเปิดเสียงเตือนออเดอร์ใหม่':'');
document.addEventListener('click',()=>{if(!L.kitchen||audio?.state==='running')return;audio??=new AudioContext();audio.resume().then(()=>{needTap();beep()});awake()});

/* ---------- หน้าจอ ---------- */
const VIEWS=[['order','สั่งอาหาร'],['kitchen','รอทำ'],['bills','บิล'],['stats','ยอดขาย'],['manage','จัดการเมนู']];
function render(){nav();main.className=view+(L.kitchen?' big-screen':''); ({order:vOrder,kitchen:vKitchen,bills:vBills,stats:vStats,manage:vManage})[view]()}
function nav(){
  const n={kitchen:waiting().length,bills:O.filter(o=>o.status==='open').length};
  $('#nav').innerHTML=VIEWS.map(([k,t])=>`<button data-a="go" data-v="${k}"${view===k?' aria-current="page"':''}>${t}${n[k]?`<i>${n[k]}</i>`:''}</button>`).join('');
}
function vOrder(){
  const open=$('#cart')?.classList.contains('open'), top=$('.grid')?.scrollTop, left=$('.tabs')?.scrollLeft;
  const cats=['ทั้งหมด',...new Set(S.dishes.filter(d=>!d.off).map(d=>d.cat))], n=TODAY_OUT().ings.length;
  if(!cats.includes(cat))cat='ทั้งหมด';
  main.innerHTML=`<div class="menu"><div class="tools"><input id="q" type="search" placeholder="ค้นหาเมนู" aria-label="ค้นหาเมนู" value="${h(q)}"><button data-a="stock"${L.cart.date?' hidden':''}>ของหมด${n?` (${n})`:''}</button></div>
  <div class="tabs">${cats.map(c=>`<button data-a="cat" data-v="${h(c)}" class="${c===cat?'on':''}" aria-pressed="${c===cat}">${h(c)}</button>`).join('')}</div><div class="grid"></div></div>
  <aside id="cart" class="${open?'open':''}" aria-label="ออเดอร์ใหม่"></aside>
  <button id="bar" class="sun" data-a="cartOpen"></button>`;
  grid(); cart(); if(top)$('.grid').scrollTop=top; if(left)$('.tabs').scrollLeft=left;
}
function grid(){
  const k=q.trim().toLowerCase();
  const ds=S.dishes.filter(d=>!d.off&&(k||cat==='ทั้งหมด'||d.cat===cat)&&(!k||[d.name,d.en,...d.vs.map(v=>d.name+v.label)].join(' ').toLowerCase().includes(k.replace(/\s+/g,' '))));
  $('.grid').innerHTML=ds.map(d=>{const p=d.vs.map(v=>v.price).filter(Boolean),a=Math.min(...p),b=Math.max(...p),o=dOut(d);
    return `<button class="dish${o?' out':''}" data-a="dish" data-v="${h(d.id)}"><b>${h(d.name)}</b><span class="dim">${h(d.en)}</span><span class="num">${o?'หมด':!p.length?'ใส่ราคาตอนสั่ง':a===b?baht(a):`${a.toLocaleString('th-TH')}–${baht(b)}`}${d.kg&&p.length&&!o?'/กก.':''}</span></button>`}).join('')||'<p class="dim">ไม่พบเมนูนี้</p>';
}
const desc=l=>`<b>${h(l.name)}</b>${l.adds.map(a=>`<div class="dim">+ ${h(a.name)}${a.n>1?' ×'+a.n:''}</div>`).join('')}${l.note?`<div class="note">${h(l.note)}</div>`:''}`;
function cart(){
  const c=L.cart, bill=target(c), away=c.date?[]:O.filter(o=>o.status==='open'&&o.table==='กลับบ้าน'), n=c.lines.reduce((s,l)=>s+l.qty,0);
  $('#cart').innerHTML=`<div class="body"><div class="row"><h2 class="grow">${c.date?'คีย์บิลย้อนหลัง':'ออเดอร์ใหม่'}</h2><button class="close" data-a="cartClose">กลับไปเมนู</button></div>
  ${c.date?`<div class="need row"><span class="grow">วันที่ <b>${fmt(c.date,{day:'numeric',month:'short',year:'numeric'})}</b><br><span class="dim">ไม่ส่งเข้าครัว</span></span><button data-a="backStop">เลิกคีย์ย้อนหลัง</button></div>`:''}
  <label class="field"><span>โต๊ะ</span><select id="table"><option value="">เลือกโต๊ะหรือกลับบ้าน</option><option value="กลับบ้าน"${c.table==='กลับบ้าน'&&!bill?' selected':''}>กลับบ้าน${away.length?' (บิลใหม่)':''}</option>${away.map(o=>`<option value="#${h(o.id)}"${o===bill?' selected':''}>${h(who(o))} (สั่งเพิ่ม)</option>`).join('')}${Array.from({length:S.tables},(_,i)=>'โต๊ะ '+(i+1)).map(t=>`<option${t===c.table?' selected':''} value="${t}">${t}${openBill(t)?' (มีบิลเปิดอยู่)':''}</option>`).join('')}</select></label>
  ${c.table===AWAY&&!bill&&!c.date?`<label class="field"><span>ชื่อเรียกลูกค้า (ไม่ใส่ก็ได้)</span><input id="cname" maxlength="30" autocomplete="off" placeholder="เช่น คุณนก เสื้อแดง" value="${h(c.name||'')}"></label><p id="nhint" class="note" role="status"></p>`:''}
  ${c.lines.map((l,i)=>`<button class="line" data-a="editLine" data-v="${i}"><span class="q">${l.qty}×</span><span class="grow">${desc(l)}</span><span class="num">${baht(each(l)*l.qty)}</span></button>`).join('')||'<p class="dim">แตะเมนูเพื่อเพิ่มรายการ</p>'}
  <label class="field"><span class="red">แพ้อาหาร</span><input id="allergy" maxlength="100" placeholder="เช่น แพ้กุ้ง" value="${h(c.allergy)}"></label>
  <label class="field"><span>หมายเหตุทั้งออเดอร์</span><input id="onote" maxlength="200" placeholder="เช่น เสิร์ฟพร้อมกัน" value="${h(c.note)}"></label></div>
  <div class="foot"><div class="total"><span>รวม ${n} รายการ</span><span class="big num">${baht(total(c.lines))}</span></div>
  <button class="go full" data-a="send"${c.lines.length?'':' disabled'}>${c.date?'บันทึกบิลย้อนหลัง':bill?`สั่งเพิ่มในบิล${h(c.table)} ${no(bill)}`:'ส่งออเดอร์'}</button></div>`;
  $('#bar').innerHTML=`<span>ออเดอร์ใหม่ ${n} รายการ</span><span class="num">${baht(total(c.lines))}</span>`; $('#bar').hidden=!n;if($('#nhint'))nameHint();
}
const ST=['รอทำ','กำลังทำ','เสร็จ'];
// ชุดที่เพิ่งเสร็จ undo[b] จำสถานะก่อนกดครั้งสุดท้าย จึงดึงกลับได้ตรงเดิมแม้แถบย้อนกลับหายไปแล้ว
const justDone=()=>O.filter(o=>o.status!=='void').flatMap(o=>Object.entries(o.undo||{}).map(([b,u])=>({o,b:+b,u,ls:o.lines.filter(l=>l.b===+b&&!l.void)}))).filter(c=>c.ls.length&&c.ls.every(l=>l.st===2)&&c.ls.some(l=>l.id in c.u.st)).sort((a,b)=>b.u.at-a.u.at).slice(0,10);
function vKitchen(){
  const w=waiting(), dn=justDone();
  main.innerHTML=w.length?`<div class="cards">${w.map(({o,b,ls})=>{const m=Math.floor((Date.now()-b)/6e4);
    return `<article class="card${m>=20?' late':''}"><div class="row"><h3 class="grow">${head(o)}</h3><span class="num${m>=20?' red':''}">${time(b)} · ${m} นาที</span></div>
    ${o.allergy?`<div class="allergy">แพ้: ${h(o.allergy)}</div>`:''}${o.notes[b]?`<div class="note">${h(o.notes[b])}</div>`:''}
    ${ls.map(l=>`<div class="line"><span class="q">${l.qty}×</span><span class="grow">${desc(l)}</span><button class="st st${l.st}" data-a="next" data-o="${h(o.id)}" data-l="${h(l.id)}">${ST[l.st]}</button></div>`).join('')}
    <button class="full go" style="margin-top:10px" data-a="allDone" data-o="${h(o.id)}" data-b="${b}">เสร็จทั้งหมด</button></article>`}).join('')}</div>`
  :'<div class="empty"><h2>ไม่มีรายการรอทำ</h2><p>ออเดอร์ที่ส่งแล้วจะมาแสดงที่นี่ เรียงจากเก่าสุด</p></div>';
  if(dn.length)main.insertAdjacentHTML('beforeend',`<section class="done"><h2>เพิ่งเสร็จ</h2><p class="dim">กดผิดให้กด "เอากลับมาทำ" สถานะจะกลับไปเหมือนก่อนกดเสร็จ</p>${dn.map(({o,b,u,ls})=>`<div class="line"><span class="grow"><b>${head(o)}</b><div>${ls.map(l=>`${l.qty}× ${h(l.name)}`).join(', ')}</div><div class="dim">เสร็จ ${time(u.at)}${o.status==='paid'?' · คิดเงินแล้ว':''}</div></span><button data-a="recall" data-o="${h(o.id)}" data-b="${b}">เอากลับมาทำ</button></div>`).join('')}</section>`);
}
function vBills(){
  const open=O.filter(o=>o.status==='open'), list=(billDay===day()?O.filter(o=>o.day===billDay):past).filter(o=>o.status!=='open').reverse(), paid=list.filter(o=>o.status==='paid');
  main.innerHTML=`  <section><h2>บิลที่เปิดอยู่</h2>${open.length?`<div class="cards">${open.map(o=>`<article class="card"><div class="row"><h3 class="grow">${head(o)}</h3><span class="dim">${time(o.at)}</span></div>
  ${o.allergy?`<div class="allergy">แพ้: ${h(o.allergy)}</div>`:''}
  ${o.lines.map(l=>`<div class="line${l.void?' void':''}"><span class="q">${l.qty}×</span><span class="grow">${desc(l)}<div class="dim">${l.void?'ยกเลิกแล้ว':ST[l.st]}</div></span><span class="num">${baht(each(l)*l.qty)}</span>${l.void?'':`<button class="flat bad" data-a="voidLine" data-o="${h(o.id)}" data-l="${h(l.id)}" aria-label="ยกเลิก ${h(l.name)}">ยกเลิก</button>`}</div>`).join('')}
  <div class="total" style="margin-top:10px"><span>รวม</span><span class="big num">${baht(total(o.lines))}</span></div>
  <div class="row"><button data-a="more" data-o="${h(o.id)}">สั่งเพิ่ม</button>${opens(o.table)[0]&&opens(o.table)[0]!==o?`<button class="sun" data-a="merge" data-o="${h(o.id)}">รวมกับบิล ${no(opens(o.table)[0])}</button>`:''}<button class="bad" data-a="voidBill" data-o="${h(o.id)}">ยกเลิกบิล</button><button class="go grow" data-a="pay" data-o="${h(o.id)}">คิดเงิน</button></div></article>`).join('')}</div>`:'<p class="dim">ไม่มีบิลค้าง</p>'}</section>
  <section><div class="row"><h2 class="grow">บิลที่ปิดแล้ว</h2><input id="billday" type="date" aria-label="เลือกวันที่" value="${billDay}" max="${day()}" style="width:170px"></div>
  <p>รับเงินแล้ว ${paid.length} บิล รวม <b class="num">${baht(paid.reduce((s,o)=>s+due(o),0))}</b></p>
  ${list.map(o=>`<div class="line${o.status==='void'?' void':''}"><span class="q">${no(o)}</span><span class="grow">${h(o.table)}${o.name?' · '+h(o.name):''} <span class="dim">${o.status==='void'?'ยกเลิก'+(o.why?': '+h(o.why):''):(o.back?'คีย์ย้อนหลัง':'ปิดบิล '+time(o.paidAt))+(PAY[o.pay]?' · '+PAY[o.pay]:'')}</span>${o.disc&&o.status==='paid'?`<div class="off"><b>ลด ${baht(o.disc.n)}</b>${o.disc.mode==='pct'?` (${h(o.disc.v)}%${o.disc.fresh?' รวมทะเลสด':''})`:''} จาก ${baht(due(o)+o.disc.n)}${o.disc.why?' · '+h(o.disc.why):''}</div>`:''}${o.status==='paid'&&!o.back&&total(o.lines)-(o.disc?.n||0)!==due(o)?`<div class="note">มีรายการเปลี่ยนหลังปิดบิล ยอดตอนนี้ ${baht(total(o.lines))} กด "เปิดใหม่" เพื่อคิดเงินอีกครั้ง</div>`:''}<div class="dim">${o.lines.filter(l=>!l.void).map(l=>h(l.name)+(l.qty>1?' ×'+l.qty:'')).join(', ')}</div></span><span class="num">${baht(due(o))}</span>${o.back?`<button class="flat bad" data-a="backDel" data-o="${h(o.id)}">ลบ</button>`:''}${billDay===day()?`<button class="flat" data-a="reopen" data-o="${h(o.id)}">เปิดใหม่</button>`:''}</div>`).join('')}</section>`;
}
function vManage(){
  const cats=[...new Set(S.dishes.map(d=>d.cat))], miss=S.dishes.flatMap(d=>d.vs).filter(v=>v.price===null).length;
  main.innerHTML=`<section><div class="row"><h2 class="grow">ราคาและเมนู</h2><button class="go" data-a="editDish">เพิ่มเมนู</button></div>
  <p class="dim">แก้ตัวเลขแล้วบันทึกทันที ทุกเครื่องเปลี่ยนตามทันที บิลที่สั่งไปแล้วยังเป็นราคาเดิม${miss?` · <span class="red">ยังไม่มีราคา ${miss} รายการ (กรอบแดง)</span>`:''}</p>
  ${cats.map(c=>`<h3 style="margin:18px 0 8px;font-size:21px">${h(c)}</h3><div class="cards">${S.dishes.filter(d=>d.cat===c).map(d=>`<div class="card"><div class="row"><b class="grow">${h(d.name)}${d.off?' <span class="note">พักขาย</span>':''}</b><button class="flat" data-a="editDish" data-v="${h(d.id)}" aria-label="แก้ไข ${h(d.name)}">แก้ไข</button></div>
  ${d.vs.map(v=>`<label class="price"><span>${h(v.label||'ราคา')}${d.kg?' /กก.':''}</span><input class="${v.price===null?'nil':''}" inputmode="numeric" data-c="price" data-d="${h(d.id)}" data-v="${h(v.id)}" value="${v.price??''}" placeholder="ไม่มีราคา"></label>`).join('')}</div>`).join('')}</div>`).join('')}</section>
  <section><div class="row"><h2 class="grow">Add-on</h2><button data-a="editAdd">เพิ่ม add-on</button></div>${S.addons.map(a=>`<button class="line" data-a="editAdd" data-v="${h(a.id)}"><span class="grow"><b>${h(a.name)}</b><div class="dim">ใช้กับ: ${h(a.cats.join(', ')||'ยังไม่ได้เลือกหมวด')}</div></span><span class="num">+${baht(a.price)}</span></button>`).join('')}</section>
  <section><h2>ตั้งค่า</h2><div class="cards"><label class="field"><span>จำนวนโต๊ะ</span><input inputmode="numeric" data-c="tables" value="${S.tables}"></label>
  <div class="field"><span>PIN เจ้าของร้าน</span><div class="row"><button data-a="setPin">${S.pin?'เปลี่ยนหรือเอา PIN ออก':'ตั้ง PIN'}</button></div><p class="dim">ใช้เปิดหน้าจัดการเมนู กันพนักงานแก้ราคาโดยไม่ตั้งใจ</p></div>
  <div class="field"><span>สำรองข้อมูล</span><div class="row"><button data-a="backup">สำรองเป็นไฟล์</button><button data-a="restore">กู้คืนจากไฟล์</button></div><p class="dim">เมนูทั้งหมดและบิล 90 วันล่าสุด ไม่รวมยอดจาก Excel (เก็บไฟล์ Excel ไว้เอง) และรายการปิดสิ้นวัน</p><div class="row" style="margin-top:8px"><button class="bad" data-a="clearSales">ล้างบิลและประวัติการขาย</button></div><p class="dim">สำรองไฟล์ให้ก่อน แล้วถามยืนยันอีกครั้ง เมนูและราคาไม่หาย</p><input id="file" type="file" accept=".json,application/json" hidden></div>
  <div class="field"><span>เครื่องนี้ (รหัส ${h(L.dev||'-')})</span><div class="row"><button data-a="kitchenMode">${L.kitchen?'เลิกใช้เป็นจอครัว':'ใช้เป็นจอครัว'}</button><button data-a="logout">ออกจากระบบ</button></div><p class="dim">จอครัว: ตัวหนังสือใหญ่ มีเสียงเตือน และจอไม่ดับเอง</p></div></div><p class="dim">เวอร์ชัน ${VERSION}${TRIAL?' (ข้อมูลทดลอง)':''} · ${online?'เชื่อมต่อแล้ว':'ไม่ได้เชื่อมต่อ'}</p><button data-a="checkUpdate">ตรวจหาเวอร์ชันใหม่</button></section>`;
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
// ของชั่ง: ใส่กิโลหรือยอดเงินอย่างใดอย่างหนึ่ง อีกช่องคำนวณจากราคาต่อ กก. ยอดเงินที่พิมพ์ใช้ตามนั้นเป๊ะ ส่วนกิโลปัด 3 ตำแหน่ง
const kgOf=(baht,rate)=>Math.max(.001,Math.round(baht/rate*1000)/1000);
function weigh(rate){
  if(P.by==='baht'){const b=readPrice(P.baht),kg=rate&&b?kgOf(b,rate):undefined;return kg<=100?{kg,price:b}:{}}
  const kg=readKg(P.kg);return {kg,price:rate&&kg?Math.max(1,Math.round(rate*kg)):undefined}}
// เติมอีกช่องขณะพิมพ์ โดยไม่แตะช่องที่กำลังพิมพ์อยู่
function syncWeigh(){const a=$('#pkg');if(a){const l=(P.v||P.swap)&&pickLine();if(P.by==='baht')a.value=l?.kg??'';else $('#pbaht').value=l?.price??''}putLabel()}
function pickLine(){ // ประกอบเป็นรายการในออเดอร์
  const d=dishOf(P.dish), v=d.vs.find(v=>v.id===P.v), fixed=v?.price??null, rate=fixed??readPrice(P.price), {kg,price}=d.kg?weigh(rate):{kg:null,price:rate};
  const name=v?[d.name,v.label,kg&&kg+' กก.'].filter(Boolean).join(' '):d.vs.every(v=>!v.label)?`${d.name} เปลี่ยนเป็น${P.swap}`:`${d.name} ${P.swap}`;
  return {id:P.id,dish:d.id,v:P.v,swap:P.swap,name,price,rate,kg,fixed:fixed!==null,adds:S.addons.filter(a=>P.adds[a.id]).map(a=>({id:a.id,name:a.name,price:a.price,n:P.adds[a.id]})),qty:P.qty,note:P.note.trim()};
}
function drawPick(){
  const d=dishOf(P.dish);if(!d){dlg.close();return toast('เมนูนี้ถูกลบจากเครื่องอื่นแล้ว')}
  const l=(P.v||P.swap)&&pickLine(), out=TODAY_OUT(), adds=S.addons.filter(a=>a.cats.includes(d.cat)||P.adds[a.id]), top=dlg.querySelector('.body')?.scrollTop||0;
  dlg.innerHTML=`<form method="dialog"><div class="body"><div class="row"><h2 class="grow">${h(d.name)}</h2><button type="button" class="flat" data-a="dishOut">${out.dishes.includes(d.id)?'มีของแล้ว':'เมนูนี้หมด'}</button></div>
  ${d.vs.length>1||d.vs[0].label||d.swap.length?`<div class="pills" style="margin-top:8px">${d.vs.map(v=>`<button type="button" data-a="v" data-v="${h(v.id)}" class="${P.v===v.id?'on':''}" aria-pressed="${P.v===v.id}"${vOut(v)?' disabled':''}>${h(v.label||'ตามเมนู')} ${vOut(v)?'หมด':v.price===null?'ใส่ราคา':v.price}</button>`).join('')}</div>`:''}
  ${d.swap.length?`<h3>เปลี่ยนเนื้อสัตว์ (ใส่ราคาเอง)</h3><div class="pills ask">${d.swap.map(g=>`<button type="button" data-a="swap" data-v="${h(g)}" class="${P.swap===g?'on':''}" aria-pressed="${P.swap===g}"${out.ings.includes(g)?' disabled':''}>${h(g)}${out.ings.includes(g)?' หมด':''}</button>`).join('')}</div>`:''}
  ${l&&!l.fixed?`<label class="field need"><span>ราคา ${h(l.name)} (บาท${d.kg?' ต่อ กก.':''})</span><input id="pprice" inputmode="numeric" value="${h(P.price)}" placeholder="เช่น 60"></label>`:''}
  ${d.kg?`<div class="need"><p>ใส่ช่องใดช่องหนึ่ง อีกช่องคำนวณให้${l?.rate?` · กก.ละ <b>${baht(l.rate)}</b>`:''}</p><div class="weigh"><label class="field"><span>น้ำหนัก (กก.)</span><input id="pkg" inputmode="decimal" autocomplete="off" value="${h(P.by==='baht'?l?.kg??'':P.kg)}" placeholder="เช่น 0.75"></label><label class="field"><span>ยอดเงิน (บาท)</span><input id="pbaht" inputmode="numeric" autocomplete="off" value="${h(P.by==='baht'?P.baht:l?.price??'')}" placeholder="เช่น 200"></label>
  <div class="pills">${[.5,1,1.5,2].map(n=>`<button type="button" data-a="kg" data-v="${n}">${n} กก.</button>`).join('')}</div><div class="pills">${[100,200,300,500].map(n=>`<button type="button" data-a="baht" data-v="${n}">${n} ฿</button>`).join('')}</div></div></div>`:''}
  ${adds.length?`<h3>เพิ่ม</h3>${adds.map(a=>`<div class="row"><span class="grow">${h(a.name)} <span class="dim">+${a.price}</span></span><span class="step"><button type="button" data-a="addn" data-v="${h(a.id)}" data-n="-1" aria-label="ลด ${h(a.name)}">−</button><b class="num">${P.adds[a.id]||0}</b><button type="button" data-a="addn" data-v="${h(a.id)}" data-n="1" aria-label="เพิ่ม ${h(a.name)}">+</button></span></div>`).join('')}`:''}
  <h3>หมายเหตุ</h3><div class="pills" style="margin-bottom:8px">${CHIPS.map(c=>`<button type="button" data-a="chip" data-v="${c}" class="${P.note.split(', ').includes(c)?'on':''}">${c}</button>`).join('')}</div><input id="pnote" maxlength="200" aria-label="หมายเหตุของจานนี้" placeholder="พิมพ์หมายเหตุเพิ่มเติม" value="${h(P.note)}">
  <div class="row" style="margin-top:14px"${d.kg?' hidden':''}><h3 class="grow" style="margin:0">จำนวน</h3><span class="step"><button type="button" data-a="qty" data-n="-1" aria-label="ลดจำนวน">−</button><b class="num">${P.qty}</b><button type="button" data-a="qty" data-n="1" aria-label="เพิ่มจำนวน">+</button></span></div></div>
  <div class="foot">${P.at!==undefined?'<button type="button" class="bad" data-a="dropLine">ลบ</button>':''}<button type="button" data-a="closeDlg">ปิด</button><button type="button" class="go grow" data-a="putLine" id="put"></button></div></form>`;
  putLabel(); dlg.querySelector('.body').scrollTop=top; if(!dlg.open)dlg.showModal();
}
function putLabel(){const l=(P.v||P.swap)&&pickLine(),b=$('#put');b.disabled=!l?.price;b.textContent=!l?'เลือกเนื้อสัตว์หรือขนาดก่อน':!l.rate?'ใส่ราคาก่อน':!l.price?'ใส่น้ำหนักหรือยอดเงินก่อน':`${P.at!==undefined?'บันทึก':'เพิ่ม'} · ${baht(each(l)*l.qty)}`}
/* ---------- คิดเงินและส่วนลด ---------- */
let T=null; // บิลที่กำลังคิดเงิน {o,mode:''|'baht'|'pct',val,fresh,why,sum}
const isFresh=l=>(l.cat||dishOf(l.dish)?.cat)===FRESH;
// % ไม่คิดกับทะเลสดเว้นแต่ติ๊กรวม ส่วนลดเป็นบาทหักจากทั้งบิล ปัดเป็นบาทเต็ม
function payOf(x){
  const sum=total(x.lines),fresh=total(x.lines.filter(isFresh)),v=readPrice(T.val),base=T.fresh?sum:sum-fresh,r={sum,fresh,base,v,off:0,key:sum+'/'+fresh,err:''};
  if(T.mode==='baht'){if(!v)r.err='ใส่จำนวนเงินที่ลดเป็นบาทเต็ม';else if(v>sum)r.err='ลดเกินยอดบิลไม่ได้';else r.off=v}
  else if(T.mode==='pct'){if(!v||v>100)r.err='ใส่ส่วนลด 1–100 %';else if(!base)r.err='บิลนี้มีแต่ทะเลสด ถ้าจะลดให้ติ๊ก "รวมทะเลสด"';else r.off=Math.round(base*v/100)}
  r.due=sum-r.off;return r}
function drawPay(){const x=order(T.o),r=payOf(x),cash=$('#cash')?.value||'';T.sum=r.key;
  form(`คิดเงิน ${h(who(x))}`,`<div class="total" style="margin-top:12px"><span>ยอดรวม</span><b class="num">${baht(r.sum)}</b></div>
  <div class="row"><span class="grow">ส่วนลด</span><div class="pills">${[['baht','บาท'],['pct','%']].map(([k,n])=>`<button type="button" data-a="disc" data-v="${k}" class="${T.mode===k?'on':''}" aria-pressed="${T.mode===k}">ลดเป็น ${n}</button>`).join('')}</div></div>
  ${T.mode?`<div class="need"><label class="field"><span>${T.mode==='pct'?'ลดกี่ %':'ลดกี่บาท'}</span><input id="dval" inputmode="numeric" autocomplete="off" value="${h(T.val)}"></label><div class="pills" style="margin-top:8px">${(T.mode==='pct'?[5,10,15,20]:[10,20,50,100]).map(n=>`<button type="button" data-a="dval" data-v="${n}">${n}${T.mode==='pct'?'%':' ฿'}</button>`).join('')}</div>
  ${T.mode==='pct'&&r.fresh?`<label class="row" style="min-height:44px;margin-top:6px"><input type="checkbox" id="dfresh"${T.fresh?' checked':''}>รวมทะเลสด (${baht(r.fresh)})</label>`:''}
  <label class="field"><span>เหตุผล (ไม่ใส่ก็ได้)</span><input id="dwhy" maxlength="60" autocomplete="off" placeholder="เช่น ลูกค้าประจำ" value="${h(T.why)}"></label></div>`:''}
  <p id="doff" role="status"></p><div class="total"><span>ต้องจ่าย</span><span class="big num" id="due"></span></div>
  <div class="field"><div class="row"><label for="cash" class="grow">รับเงินสด (ไม่ใส่ก็ได้ถ้าโอน)</label><b class="big num" id="change" role="status"></b></div><input id="cash" inputmode="numeric" value="${h(cash)}"></div><div class="pills" id="notes" style="margin-top:8px"></div>`,
  `<button type="button" class="go grow" data-a="paid" data-v="cash" data-o="${h(x.id)}">เงินสด</button><button type="button" class="sun grow" data-a="paid" data-v="transfer" data-o="${h(x.id)}">โอน / พร้อมเพย์</button>`);syncPay()}
function syncPay(){const x=order(T.o);if(!x)return;const r=payOf(x),bad=r.err&&T.val;
  $('#doff').className=bad?'red':'';$('#doff').textContent=bad?r.err:r.off?`ส่วนลด${T.mode==='pct'?` ${r.v}%${r.fresh?T.fresh?' รวมทะเลสด':` ของ ${baht(r.base)} ไม่รวมทะเลสด`:''}`:''} −${baht(r.off)}`:'';
  $('#due').textContent=baht(r.due);$('#cash').dataset.t=r.due;$('#notes').innerHTML=[100,500,1000].filter(n=>n>=r.due).map(n=>`<button type="button" data-a="cash" data-v="${n}">${n}</button>`).join('');
  dlg.querySelectorAll('[data-a=paid]').forEach(b=>b.disabled=!!r.err);change()}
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
  <div class="foot">${E.isNew?'':`<button type="button" class="bad" data-a="delDish">ลบเมนู</button><button type="button" data-a="${E.off?'onDish':'offDish'}" data-v="${h(E.id)}">${E.off?'กลับมาขาย':'พักขาย'}</button>`}<button type="button" data-a="closeDlg">ปิด</button><button type="button" class="go grow" data-a="saveDish">บันทึก</button></div></form>`;
  if(!dlg.open)dlg.showModal();
}
// ชี้ช่องที่ผิดให้เห็น แทนการบอกรวมๆ
const badField=(e,msg)=>{e.classList.add('nil');e.scrollIntoView({block:'center'});e.focus();e.select();toast(msg)};
const setPrice=(v,p)=>{if(v.price!==p){v.hist=[...v.hist,{at:Date.now(),from:v.price,to:p}].slice(-20);v.price=p}};
const order=id=>O.find(o=>o.id===id);
const form=(title,body,foot)=>{dlg.innerHTML=`<form method="dialog"><div class="body"><h2>${title}</h2>${body}</div><div class="foot"><button type="button" data-a="closeDlg">ปิด</button>${foot}</div></form>`;if(!dlg.open)dlg.showModal()};

/* ---------- ปุ่ม ---------- */
let goUpdate=false; // ผู้ใช้กดอัปเดตแล้ว รอสลับชุดเสร็จจึงโหลดใหม่
const MOVED='บิลนี้เปลี่ยนจากเครื่องอื่นแล้ว ตรวจอีกครั้ง';
const live_=(o,s='open')=>{const x=order(o);if(x?.status===s)return x;toast(MOVED);refresh()};
function backupFile(orders){const state={v:1,dishes:S.dishes,addons:S.addons,tables:S.tables,cart:emptyCart(),out:TODAY_OUT(),seq:{day:'',n:0},backup:day()};
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({app:'wangtalay',v:1,at:Date.now(),state,orders})],{type:'application/json'}));a.download=`วังทะเล-สำรอง-${day()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
const A={
  async go({v}){ const own=v==='manage'||v==='stats';if(own&&S.pin&&!unlocked){const p=await ask('ใส่ PIN เจ้าของร้าน','เปิด',{input:'PIN',type:'password'});if(p===null)return;if(p!==S.pin)return toast('PIN ไม่ถูกต้อง')}
    unlocked=own; view=v; if(v==='bills')billDay=day(); render(); main.scrollTop=0; if(v==='stats'){St.at=day();backLoaded=false;goStats()} },
  cat({v}){cat=v;q='';render();$('.grid').scrollTop=0}, cartOpen(){$('#cart').classList.add('open')}, cartClose(){$('#cart')?.classList.remove('open')}, closeDlg(){dlg.close()},
  stock(){form('ของหมดวันนี้','<p class="dim">แตะวัตถุดิบที่หมด ทุกเครื่องจะสั่งเมนูที่ใช้ไม่ได้ และกลับมาเป็นปกติเองในวันพรุ่งนี้</p><div class="pills">'+INGS.map(g=>`<button type="button" data-a="ing" data-v="${g}" class="${TODAY_OUT().ings.includes(g)?'on':''}" aria-pressed="${TODAY_OUT().ings.includes(g)}">${g}</button>`).join('')+'</div>','')},
  ing({v},e){const on=!TODAY_OUT().ings.includes(v);flip('ings',v);e.classList.toggle('on',on);e.setAttribute('aria-pressed',on)},
  dishOut(){flip('dishes',P.dish);dlg.close()},
  dish({v}){const d=dishOf(v),ok=d.vs.filter(x=>!vOut(x));
    if(dOut(d)&&!TODAY_OUT().dishes.includes(v))return toast('วัตถุดิบของเมนูนี้หมด แก้ได้ที่ปุ่ม "ของหมด"');
    P={id:uid(),dish:v,v:d.vs.length===1&&ok.length?ok[0].id:null,swap:null,price:'',kg:'',baht:'',by:'kg',adds:{},qty:1,note:''};drawPick()},
  editLine({v}){const l=L.cart.lines[v],d=dishOf(l.dish);if(!d||l.v&&!d.vs.some(x=>x.id===l.v)){L.cart.lines.splice(v,1);keep();render();return toast('เมนูนี้ถูกลบไปแล้ว จึงนำออกจากออเดอร์')}
    P={id:l.id,at:+v,dish:l.dish,v:l.v,swap:l.swap,price:String(l.rate),kg:String(l.kg??''),baht:String(l.price),by:l.kg&&Math.max(1,Math.round(l.rate*l.kg))!==l.price?'baht':'kg',adds:Object.fromEntries(l.adds.map(a=>[a.id,a.n])),qty:l.qty,note:l.note};drawPick()},
  v({v}){P.v=v;P.swap=null;P.price='';drawPick()}, swap({v}){P.v=null;P.swap=v;P.price='';drawPick();$('#pprice').focus()},
  kg({v}){P.kg=v;P.by='kg';drawPick()}, baht({v}){P.baht=v;P.by='baht';drawPick()},
  addn({v,n}){P.adds[v]=Math.min(9,Math.max(0,(P.adds[v]||0)+ +n));drawPick()}, qty({n}){P.qty=Math.min(99,Math.max(1,P.qty+ +n));drawPick()},
  chip({v}){const a=P.note.split(', ').filter(Boolean);P.note=(a.includes(v)?a.filter(x=>x!==v):[...a,v]).join(', ');drawPick()},
  putLine(){if(!dishOf(P.dish))return drawPick();const l=pickLine();if(!l.price)return;if(TODAY_OUT().dishes.includes(P.dish))return toast('เมนูนี้ตั้งว่าหมดอยู่');if(P.at!==undefined)L.cart.lines[P.at]=l;else L.cart.lines.push(l);dlg.close();keep();render()},
  dropLine(){const i=P.at,l=L.cart.lines.splice(i,1)[0];dlg.close();keep();render();toast('ลบ '+l.name,()=>{L.cart.lines.splice(i,0,l);keep();render()})},
  send(){
    const c=L.cart;if(!c.lines.length)return;if(!c.table){$('#table').focus();return toast('เลือกโต๊ะหรือกลับบ้านก่อน')}
    if(c.date)return backPay();
    if(c.bill&&!target(c)){delete c.bill;keep();cart();return toast('บิลเดิมปิดไปแล้ว ถ้ากดส่งอีกครั้งจะเปิดเป็นบิลใหม่')}
    if(!L.dev){claimDevice().catch(()=>{});return toast('กำลังเชื่อมต่อครั้งแรก ต่อเน็ตแล้วกดส่งอีกครั้ง')}
    const b=Date.now(),o=target(c),note=c.note.trim(),al=c.allergy.trim(),nm=c.table===AWAY?(c.name||'').trim():'',ls=c.lines.map((l,i)=>({...l,cat:dishOf(l.dish)?.cat||'',b,i,st:0}));let n;
    if(o){const f=Object.fromEntries(ls.map(l=>['lines.'+l.id,l]));if(note)f['notes.'+b]=note;if(al&&!o.allergy.includes(al))f.allergy=[o.allergy,al].filter(Boolean).join(', ');patchOrder(o.id,f);n=no(o)}
    else{if(L.seq.day!==day())L.seq={day:day(),n:0};const x={...(nm?{name:nm}:{}),dev:L.dev,no:++L.seq.n,day:day(),at:b,table:c.table,status:'open',allergy:al,notes:note?{[b]:note}:{},lines:toMap(ls)};write(w=>w.set(col('orders').doc(uid()),x));n=no(x)}
    const t=c.table,away=t===AWAY&&(o||{table:t,name:nm}).name;L.cart=emptyCart();keep();A.cartClose();render();toast((t===AWAY?`ส่งแล้ว แจ้งลูกค้าว่าเลข ${n}${away?' · '+away:''}`:`ส่งออเดอร์ ${t} แล้ว (${n})`)+`${online?'':' รอส่งเมื่อเน็ตกลับมา'}`)},
  next({o,l}){const x=order(o),n=x?.lines.find(y=>y.id===l);if(!n)return toast(MOVED);const was=n.st,set=s=>patchOrder(o,{['lines.'+l+'.st']:s,...(s===2?{['undo.'+n.b]:{at:Date.now(),st:{[l]:was}}}:{})});set((was+1)%3);if(was===1)toast(n.name+' เสร็จแล้ว',()=>set(was))},
  allDone({o,b}){const x=order(o),ls=x?.lines.filter(l=>l.b===+b&&!l.void)||[];if(!ls.length)return toast(MOVED);const left=ls.filter(l=>l.st<2);if(!left.length)return refresh();patchOrder(o,{...Object.fromEntries(left.map(l=>['lines.'+l.id+'.st',2])),['undo.'+b]:{at:Date.now(),st:Object.fromEntries(left.map(l=>[l.id,l.st]))}});toast((x.table===AWAY?who(x):x.table)+' เสร็จทั้งหมด',()=>A.recall({o,b}))},
  recall({o,b}){const x=order(o),u=x?.undo?.[b],ls=x?.lines.filter(l=>l.b===+b&&!l.void&&u&&l.id in u.st)||[];if(x?.status==='void'||!ls.length)return toast(MOVED);patchOrder(o,{...Object.fromEntries(ls.map(l=>['lines.'+l.id+'.st',u.st[l.id]])),['undo.'+b]:DEL()});toast('เอา '+(x.table===AWAY?who(x):x.table)+' กลับมาทำแล้ว')},
  more({o}){const x=live_(o);if(!x)return;if(L.cart.date){if(L.cart.lines.length)return toast('กำลังคีย์บิลย้อนหลังอยู่ บันทึกหรือเลิกคีย์ก่อน');L.cart=emptyCart()}L.cart.table=x.table;L.cart.bill=x.id;keep();view='order';unlocked=false;render()},
  async voidLine({o,l}){const x=live_(o),n=x?.lines.find(y=>y.id===l);if(!n||await ask(`ยกเลิก ${n.name}?`,'ยกเลิกรายการ',{text:`${who(x)} · จำนวน ${n.qty} · ${baht(each(n)*n.qty)}`,bad:1})===null||!live_(o))return;patchOrder(o,{['lines.'+l+'.void']:true})},
  async voidBill({o}){const x=live_(o);if(!x)return;const why=await ask(`ยกเลิกบิล ${who(x)}?`,'ยกเลิกบิล',{text:'บิลจะยังอยู่ในรายการของวันนี้ แต่ไม่นับยอด',input:'เหตุผล (ไม่บังคับ)',bad:1});if(why===null||!live_(o))return;patchOrder(o,{status:'void',why})},
  merge({o}){const x=live_(o),t=x&&opens(x.table)[0];if(!t||t===x)return;
    const f=Object.fromEntries(x.lines.map(l=>['lines.'+l.id,l]));Object.entries(x.notes).forEach(([b,n])=>f['notes.'+b]=t.notes[b]?t.notes[b]+', '+n:n);Object.entries(x.undo||{}).forEach(([b,u])=>f['undo.'+b]=u);if(x.allergy)f.allergy=[t.allergy,x.allergy].filter(Boolean).join(', ');
    write(b=>{b.update(col('orders').doc(t.id),f);b.update(col('orders').doc(o),{status:'void',why:`รวมกับบิล #${t.dev||''}${t.no}`})});toast('รวมบิล '+x.table+' แล้ว')},
  pay({o}){const x=live_(o);if(!x)return;T={o,mode:'',val:'',fresh:false,why:''};drawPay()},
  cash({v}){$('#cash').value=v;change()},
  disc({v}){T.mode=T.mode===v?'':v;T.val='';drawPay();if(T.mode)$('#dval').focus()}, dval({v}){T.val=v;$('#dval').value=v;syncPay()},
  paid({o,v}){const x=order(o),was=T.sum;if(!live_(o))return dlg.close();const r=payOf(x);
    if(r.key!==was){drawPay();return toast('ยอดเปลี่ยนเพราะมีการแก้บิลจากเครื่องอื่น ตรวจยอดใหม่ก่อนรับเงิน')}
    if(r.err)return toast(r.err);dlg.close();
    patchOrder(o,{status:'paid',paidAt:Date.now(),got:r.due,pay:v,...(r.off?{disc:{n:r.off,mode:T.mode,v:r.v,fresh:T.fresh,why:T.why.trim()}}:{})});toast(`ปิดบิล ${x.table===AWAY?who(x):x.table} แล้ว (${PAY[v]})`,()=>A.reopen({o}))},
  reopen({o}){patchOrder(o,{status:'open',paidAt:DEL(),why:DEL(),got:DEL(),pay:DEL(),disc:DEL()})},
  editDish({v}){E=v?structuredClone(dishOf(v)):{isNew:1,id:uid(),name:'',en:'',cat:S.dishes[0]?.cat||'ข้าว',kg:false,vs:[{id:uid(),label:'',price:null,ing:'',hist:[]}],swap:[]};drawEdit()},
  addV(){syncE();E.vs.push({id:uid(),label:'',price:null,ing:'',hist:[]});drawEdit()}, delV({v}){syncE();E.vs.splice(v,1);drawEdit()},
  async saveDish(){syncE();const ps=E.vs.map(v=>readPrice(v.raw));
    const f=dlg.querySelector('form'),cell=(i,n)=>f.querySelectorAll('.vrow')[i].querySelectorAll('input')[n],i1=ps.indexOf(undefined),i2=E.vs.length>1?E.vs.findIndex(v=>!v.label):-1;
    if(!E.name)return badField(f.ename,'ใส่ชื่อเมนูก่อน');if(!E.cat)return badField(f.ecat,'ใส่หมวดก่อน');if(i2>=0)return badField(cell(i2,0),`ใส่ชื่อตัวเลือกแถวที่ ${i2+1}`);
    if(i1>=0)return badField(cell(i1,1),`ราคา "${E.vs[i1].label||'แถวที่ '+(i1+1)}" ใช้ไม่ได้: "${E.vs[i1].raw}" ใส่เป็นตัวเลขล้วน เช่น 60`);
    E.vs.forEach((v,i)=>{delete v.raw;setPrice(v,ps[i])});E.swap=E.swap.filter(g=>!E.vs.some(v=>v.ing===g));
    const {id,isNew,...x}=E;if(isNew)x.at=Date.now();x.ord??=1+Math.max(-1,...S.dishes.map(d=>d.ord));dlg.close();write(b=>b.set(col('dishes').doc(id),x));toast('บันทึก '+x.name+' แล้ว')},
  async delDish(){if(await ask(`ลบเมนู ${E.name}?`,'ลบเมนู',{text:'บิลเก่าที่เคยสั่งเมนูนี้ไม่เปลี่ยน',bad:1})===null)return;L.cart.lines=L.cart.lines.filter(l=>l.dish!==E.id);keep();dlg.close();write(b=>b.delete(col('dishes').doc(E.id)))},
  editAdd({v}){const a=S.addons.find(a=>a.id===v)||{id:'',name:'',price:'',cats:[]};
    form(v?'แก้ไข add-on':'เพิ่ม add-on',`<label class="field"><span>ชื่อ</span><input id="aname" maxlength="40" value="${h(a.name)}"></label><label class="field"><span>บวกเพิ่ม (บาท)</span><input id="aprice" inputmode="numeric" value="${a.price}"></label><h3>ใช้กับหมวด</h3><div class="pills">${[...new Set(S.dishes.map(d=>d.cat))].map(c=>`<label class="row" style="min-height:44px;padding-right:8px"><input type="checkbox" name="ac" value="${h(c)}"${a.cats.includes(c)?' checked':''}>${h(c)}</label>`).join('')}</div>`,
    `${v?`<button type="button" class="bad" data-a="delAdd" data-v="${h(v)}">ลบ</button>`:''}<button type="button" class="go grow" data-a="saveAdd" data-v="${h(a.id)}">บันทึก</button>`)},
  async saveAdd({v}){const name=$('#aname').value.trim(),price=readPrice($('#aprice').value);if(!name||!price)return toast('ใส่ชื่อ และราคาเป็นจำนวนเต็มมากกว่า 0');
    const a={name,price,cats:[...dlg.querySelectorAll('[name=ac]:checked')].map(c=>c.value),ord:S.addons.find(x=>x.id===v)?.ord??1+Math.max(-1,...S.addons.map(x=>x.ord))};dlg.close();write(b=>b.set(col('addons').doc(v||uid()),a))},
  async delAdd({v}){const {id,...a}=S.addons.find(a=>a.id===v);dlg.close();write(b=>b.delete(col('addons').doc(id)));toast('ลบ '+a.name,()=>write(b=>b.set(col('addons').doc(id),a)))},
  // shortcut: PIN กันกดพลาดเท่านั้น ทุกคนที่ล็อกอินได้มีสิทธิ์เท่ากัน ถ้าต้องแยกสิทธิ์จริงให้เพิ่มบัญชีเจ้าของใน firestore.rules
  async setPin(){const p=await ask('ตั้ง PIN เจ้าของร้าน','บันทึก',{text:'ใช้ตัวเลข 4-8 หลัก เว้นว่างเพื่อเอา PIN ออก ใช้ PIN เดียวกันทุกเครื่อง',input:'PIN ใหม่',type:'password'});if(p===null)return;if(p&&!/^\d{4,8}$/.test(p))return toast('PIN ต้องเป็นตัวเลข 4-8 หลัก');write(b=>b.update(col('meta').doc('settings'),{pin:p}));toast(p?'ตั้ง PIN แล้ว':'เอา PIN ออกแล้ว')},
  // shortcut: สำรองบิล 90 วัน เพราะการอ่านทุกบิลกินโควตาฟรีรายวัน ถ้าต้องการนานกว่านี้ให้แบ่งดาวน์โหลดเป็นช่วง
  async backup(){const from=day(new Date(Date.now()-90*864e5));let orders;try{orders=(await col('orders').where('day','>=',from).get({source:'server'})).docs.map(fromDoc)}catch{return toast('ต้องต่อเน็ตก่อนสำรองข้อมูล')}
    backupFile(orders);toast('สร้างไฟล์สำรองแล้ว ดูในโฟลเดอร์ดาวน์โหลด')},
  async clearSales(){
    if(!online)return toast('ต้องต่อเน็ตก่อนล้างข้อมูลขาย');toast('กำลังเตรียมไฟล์สำรอง');
    let x;try{x=await salesDocs()}catch(e){console.error(e);return toast('อ่านข้อมูลเดิมไม่ได้ ยังไม่ได้ลบอะไร')}
    const os=x.orders.map(fromDoc),open=os.filter(o=>o.status==='open').length,ex=x.back.length,cl=x.close.length;if(!os.length&&!ex&&!cl)return toast('ไม่มีบิลหรือยอดขายให้ล้าง');
    if(os.length)backupFile(os);
    const w=await ask('ล้างบิลและประวัติการขายทั้งหมด?','ล้างถาวร',{text:`จะลบ ${os.length.toLocaleString('th-TH')} บิล${open?` รวมบิลที่ยังเปิดอยู่ ${open} บิล`:''}${ex?` และยอดจาก Excel ${ex} ช่วง (ไม่อยู่ในไฟล์สำรอง ต้องนำเข้าใหม่จาก Excel)`:''}${cl?` และรายการปิดสิ้นวัน ${cl} วัน (ไม่อยู่ในไฟล์สำรอง)`:''} ของทุกเครื่อง เมนู ราคา จำนวนโต๊ะ และ PIN ยังอยู่ ${os.length?'ตรวจว่าไฟล์สำรองดาวน์โหลดแล้ว จากนั้น':''}พิมพ์คำว่า ล้าง เพื่อยืนยัน`,input:'พิมพ์ ล้าง',bad:1});
    if(w===null)return;if(w.trim()!=='ล้าง')return toast('พิมพ์ไม่ตรง ยังไม่ได้ลบอะไร');
    try{await clearSales(x);past=[];toast('ล้างบิลและประวัติการขายแล้ว');refresh()}catch(e){console.error(e);toast('ล้างไม่ครบ ตรวจเน็ตแล้วกดล้างอีกครั้ง')}},
  async back(){try{await loadBack()}catch{return toast('ต้องต่อเน็ตก่อนดูข้อมูลย้อนหลัง')}backMenu()},
  backBill(){const d=$('#bkday').value;if(!d||d>=day()||d<'2015')return badField($('#bkday'),'เลือกวันที่ที่ผ่านมาแล้ว');if(L.cart.lines.length)return toast('มีออเดอร์ที่ยังไม่ส่งอยู่ ส่งหรือลบก่อน');L.cart={...emptyCart(),date:d};keep();dlg.close();view='order';unlocked=false;render()},
  async backStop(){if(L.cart.lines.length&&await ask('เลิกคีย์บิลนี้?','เลิกคีย์',{text:'รายการที่ยังไม่บันทึกจะหายไป',bad:1})===null)return;L.cart=emptyCart();keep();A.cartClose();render()},
  backSave({v}){backBillSave(v)},
  async backDel({o}){const x=past.find(y=>y.id===o);if(!x||await ask(`ลบบิลย้อนหลัง ${no(x)}?`,'ลบบิล',{text:`${x.table} · ${baht(due(x))} ลบแล้วเรียกคืนไม่ได้`,bad:1})===null)return;try{await rewriteDay(x.day,(os,b)=>{b.delete(col('orders').doc(o));return os.filter(y=>y.id!==o)});past=past.filter(y=>y.id!==o);render();toast('ลบบิลแล้ว')}catch(e){console.error(e);toast('ลบไม่สำเร็จ ตรวจเน็ตแล้วลองใหม่')}},
  bkTpl({v}){const y=$('#bkyear').value,m=$('#bkmonth').value;if(v==='month'&&!m)return toast('เลือกเดือนก่อน');const ps=v==='year'?MON.map((_,i)=>`${y}-${String(i+1).padStart(2,'0')}`).filter(k=>k<=day().slice(0,7)):daysOf(m+'-01',monthEnd(m)).filter(d=>d<day());if(!ps.length)return toast('ช่วงนี้ยังไม่มีวันที่ผ่านมาแล้ว');saveFile(`วังทะเล-แบบฟอร์ม-${v==='year'?'รายเดือน-'+(+y+543):'รายวัน-'+m}.csv`,template(ps));toast('ดาวน์โหลดแล้ว เปิดด้วย Excel')},
  bkPick(){$('#bkfile').click()},
  async doImport({v}){const ks=v==='all'?I.keys:I.keys.filter(k=>!I.over.includes(k));dlg.querySelectorAll('.foot button').forEach(x=>x.disabled=true);
    try{for(let i=0;i<ks.length;i+=100){const b=fs.batch();ks.slice(i,i+100).forEach(k=>b.set(col('back').doc(k),{...I.out[k],partial:B.get(k)?.partial||false,at:Date.now()}));await b.commit();ks.slice(i,i+100).forEach(k=>B.set(k,{...I.out[k],partial:B.get(k)?.partial||false}))}
      toast(`นำเข้า ${ks.length} ช่วงแล้ว`);backMenu();refresh()}catch(e){console.error(e);toast('นำเข้าไม่ครบ ตรวจเน็ตแล้วนำเข้าไฟล์เดิมอีกครั้ง ยอดจะไม่ซ้ำ');backLoaded=false;dlg.close()}},
  async bkDel({v}){if(await ask(`ลบยอดย้อนหลัง ${pName(v)}?`,'ลบ',{text:baht(B.get(v).sum)+' นำเข้าไฟล์เดิมอีกครั้งได้',bad:1})===null)return;B.delete(v);write(b=>b.delete(col('back').doc(v)));backMenu();refresh()},
  offDish({v}){const d=dishOf(v);if(!d)return;dlg.close();write(b=>b.update(col('dishes').doc(v),{off:day()}));toast('พักขาย '+d.name+' แล้ว',()=>A.onDish({v}))},
  onDish({v}){const d=dishOf(v);if(!d)return;dlg.close();write(b=>b.update(col('dishes').doc(v),{off:DEL()}));toast(d.name+' กลับมาขายแล้ว')},
  async closeDay(){const d=St.k==='day'?St.at:day();if(!online)return toast('ต้องต่อเน็ตก่อนปิดสิ้นวัน จะได้เห็นบิลของทุกเครื่อง');
    let old;try{old=(await col('close').doc(d).get({source:'server'})).data()}catch(e){console.error(e);return toast('อ่านข้อมูลไม่ได้ ตรวจเน็ตแล้วลองใหม่')}if(old)C.set(d,old);Z={d};dlg.innerHTML='';drawClose(old)},
  async saveClose(){const c=closeCalc(),r=c.r,d=Z.d;if(c.diff===null)return;if(dayKey(r)!==Z.key){drawClose();return toast('ยอดเพิ่งเปลี่ยนจากเครื่องอื่น ตรวจใหม่ก่อนบันทึก')}
    const x={day:d,at:Date.now(),dev:L.dev,key:Z.key,sum:r.sum,bills:r.bills,voids:r.voids,disc:r.disc||0,discN:r.discN||0,cash:r.pay.cash||0,transfer:r.pay.transfer||0,none:r.pay.none||0,float:c.float,out:c.out,outWhy:$('#zwhy').value.trim(),expect:c.expect,got:c.got,diff:c.diff,note:$('#znote').value.trim()},b=dlg.querySelector('[data-a=saveClose]');b.disabled=true;
    try{await col('close').doc(d).set(x);C.set(d,x);dlg.close();refresh();toast(`ปิดสิ้นวันแล้ว ${x.diff?'เงิน':''}${gapText(x.diff)}`)}catch(e){console.error(e);b.disabled=false;toast('บันทึกไม่สำเร็จ ตรวจเน็ตแล้วลองใหม่')}},
  async copyClose({v}){try{await navigator.clipboard.writeText(closeText(v,C.get(v)));toast('คัดลอกแล้ว วางในไลน์ได้เลย')}catch(e){console.error(e);form('สรุปยอด',`<p style="white-space:pre-wrap;user-select:all">${h(closeText(v,C.get(v)))}</p>`,'')}},
  openDay({v}){St.k='day';St.at=v;goStats();main.scrollTop=0},
  stTab({v}){St.tab=v;refresh();main.scrollTop=0}, stAll(){St.all=!St.all;refresh()},
  stKind({v}){St.k=v;St.at=day();goStats()}, stBy({v}){St.by=v;refresh()}, stRank({v}){St.rank=v;refresh()},
  stStep({n}){const [a,b]=range(St.k,St.at);St.at=n<0?plus(a,-1):plus(b,1);if(St.at>day())St.at=day();goStats()},
  stTip({v},e){const s=e.closest('section');s.querySelector('.tip').textContent=v;s.querySelectorAll('.bars .sel').forEach(x=>x.classList.remove('sel'));e.classList.add('sel')},
  stCsv(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv()],{type:'text/csv'}));a.download=`วังทะเล-ยอดขาย-${range(St.k,St.at).join('_')}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);toast('สร้างไฟล์แล้ว ดูในโฟลเดอร์ดาวน์โหลด')},
  kitchenMode(){L.kitchen=!L.kitchen;keep();if(L.kitchen){view='kitchen';unlocked=false;audio??=new AudioContext();audio.resume().then(needTap);awake()}else{lock?.release();lock=null}needTap();render()},
  async logout(){if(!online||pendingWrites)return toast('ยังออกไม่ได้ ต้องต่อเน็ตและรอให้ออเดอร์ส่งครบก่อน');if(await ask('ออกจากระบบเครื่องนี้?','ออกจากระบบ',{text:'ต้องใส่อีเมลและรหัสผ่านร้านใหม่เมื่อจะใช้อีกครั้ง',bad:1})===null)return;
    live=false;stop();await auth.signOut();await fs.terminate();await fs.clearPersistence().catch(console.error);location.reload()},
  async useV1(){const b=await readV1();if(!b||!validBackup(b))return toast('ไม่พบข้อมูลเวอร์ชัน 1.1 ในเครื่องนี้');setup(b)},
  async useSeed(){if(await ask('เริ่มจากเมนูตั้งต้น?','เริ่มใช้เมนูตั้งต้น',{text:'เมนูที่เพิ่มเองและบิลเก่าจะไม่ถูกนำมา'})!==null)setup({state:{dishes:SEED,addons:ADDONS,tables:10},orders:[]})},
  logoutSetup(){auth.signOut().then(()=>location.reload())},
  restore(){$('#file').click()}, async update(){const r=await navigator.serviceWorker.getRegistration();if(!r?.waiting)return location.reload();goUpdate=true;r.waiting.postMessage('skip');setTimeout(()=>location.reload(),4000)},
  async checkUpdate(){toast('กำลังตรวจ');try{const r=await navigator.serviceWorker.getRegistration();await r.update();const w=r.installing||r.waiting;toast(w||bars.upd?'พบเวอร์ชันใหม่ กด "อัปเดต" ที่แถบด้านบนเมื่อขึ้น':`เป็นเวอร์ชันล่าสุดแล้ว (${VERSION})`)}catch(e){console.error(e);toast('ตรวจไม่ได้ ตรวจเน็ตแล้วลองใหม่')}},
};
function change(){const e=$('#cash'),n=Number(digits(e.value)),t=+e.dataset.t;$('#change').textContent=!e.value?'':!Number.isFinite(n)?'ใส่ตัวเลขเท่านั้น':n<t?`ขาดอีก ${baht(t-n)}`:`เงินทอน ${baht(n-t)}`}
// ไฟล์สำรองมาจากภายนอก ตรวจชนิดข้อมูลก่อนเขียนทับ
function validBackup(b){
  const str=(...x)=>x.every(v=>typeof v==='string'),num=(...x)=>x.every(Number.isFinite),arr=Array.isArray,s=b?.state;
  const line=l=>l&&str(l.id,l.name,l.note)&&num(l.price,l.qty)&&arr(l.adds)&&l.adds.every(a=>a&&str(a.name)&&num(a.price,a.n));
  return b?.app==='wangtalay'&&b.v===1&&s&&num(s.tables,s.seq?.n)&&str(s.backup,s.seq?.day,s.out?.day,s.cart?.table,s.cart?.note,s.cart?.allergy)&&arr(s.out.ings)&&arr(s.out.dishes)&&arr(s.cart.lines)&&s.cart.lines.every(line)
  &&arr(s.dishes)&&s.dishes.every(d=>d&&str(d.id,d.name,d.en,d.cat)&&(d.off===undefined||/^\d{4}-\d\d-\d\d$/.test(d.off))&&(d.at===undefined||num(d.at))&&arr(d.swap)&&arr(d.vs)&&d.vs.length&&d.vs.every(v=>v&&str(v.id,v.label,v.ing)&&(v.price===null||num(v.price))&&arr(v.hist)&&v.hist.every(x=>x&&num(x.at)&&[x.from,x.to].every(p=>p===null||num(p)))))
  &&arr(s.addons)&&s.addons.every(a=>a&&str(a.id,a.name)&&num(a.price)&&arr(a.cats))
  &&arr(b.orders)&&b.orders.every(o=>o&&str(o.id,o.day,o.table,o.allergy)&&['open','paid','void'].includes(o.status)&&num(o.no,o.at)&&(o.dev===undefined||str(o.dev))&&(o.name===undefined||str(o.name))&&(o.disc===undefined||o.disc&&num(o.disc.n,o.disc.v)&&str(o.disc.mode,o.disc.why))&&o.notes&&typeof o.notes==='object'&&arr(o.lines)&&o.lines.every(l=>line(l)&&num(l.b)&&[0,1,2].includes(l.st)));
}
async function restoreFile(f){
  let b;try{b=JSON.parse(await f.text())}catch{}
  if(!validBackup(b))return toast('ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอป หรือไฟล์เสีย ข้อมูลเดิมไม่เปลี่ยน');
  if(!live)return setup(b);
  if(await ask('กู้คืนจากไฟล์นี้?','ใช้ข้อมูลจากไฟล์',{text:`ไฟล์วันที่ ${new Date(b.at).toLocaleString('th-TH')} มี ${b.state.dishes.length} เมนู ${b.orders.length} บิล เมนูและราคาของทุกเครื่องจะถูกแทนที่ บิลที่ไม่มีในไฟล์จะยังอยู่`,bad:1})===null)return;
  try{await importData(b);toast('กู้คืนข้อมูลแล้ว')}catch(e){console.error(e);toast('กู้คืนไม่ครบ ตรวจเน็ตแล้วกู้คืนจากไฟล์เดิมอีกครั้ง')}
}
async function setup(b){main.innerHTML='<div class="empty"><h2>กำลังย้ายข้อมูลขึ้นฐานข้อมูลกลาง</h2><p>อย่าปิดหน้านี้</p></div>';
  try{await importData(b)}catch(e){console.error(e);toast('ย้ายข้อมูลไม่ครบ ตรวจเน็ตแล้วลองใหม่ ข้อมูลในเครื่องนี้ไม่หาย');vSetup()}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled)A[b.dataset.a](b.dataset,b)});
document.addEventListener('pointerover',e=>{const b=e.pointerType==='mouse'&&e.target.closest('.bars button');if(b)A.stTip(b.dataset,b)});
document.addEventListener('submit',e=>{if(e.target.closest('#dlg'))e.preventDefault();if(e.target.id==='login'){e.preventDefault();login(e.target)}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.target.matches('#dlg input:not([type=checkbox])')){e.preventDefault();dlg.querySelector('.go')?.click()}});
document.addEventListener('input',e=>{const t=e.target;if(t.closest('#dlg'))t.classList.remove('nil');
  if(t.id==='q'){q=t.value;grid()}else if(t.id==='pnote')P.note=t.value;else if(t.id==='pprice'){P.price=t.value;syncWeigh()}else if(t.id==='pkg'){P.kg=t.value;P.by='kg';syncWeigh()}else if(t.id==='pbaht'){P.baht=t.value;P.by='baht';syncWeigh()}else if(t.id==='cash')change();else if(t.id==='dval'){T.val=t.value;syncPay()}else if(t.id==='dwhy')T.why=t.value;else if(['zfloat','zout','zgot'].includes(t.id))syncClose();
  else if(t.id==='cname'){L.cart.name=t.value;keep();nameHint()}
  else if(t.id==='allergy'||t.id==='onote'){L.cart[t.id==='onote'?'note':'allergy']=t.value;keep()}});
document.addEventListener('change',async e=>{const t=e.target,c=t.dataset.c;
  if(t.id==='dfresh'){T.fresh=t.checked;syncPay()}
  else if(t.id==='table'){const x=t.value[0]==='#'&&order(t.value.slice(1));L.cart.table=x?x.table:t.value;if(x)L.cart.bill=x.id;else delete L.cart.bill;keep();cart()}
  else if(t.id==='billday'){billDay=t.value||day();past=billDay===day()?[]:await pastDay(billDay);render()}
  else if(t.id==='file'&&t.files[0]){const f=t.files[0];t.value='';restoreFile(f)}
  else if(c==='price'){const {id,...d}=structuredClone(dishOf(t.dataset.d)||{}),v=d.vs?.find(v=>v.id===t.dataset.v),p=readPrice(t.value);if(!v)return toast('เมนูนี้เปลี่ยนจากเครื่องอื่นแล้ว เปิดหน้านี้ใหม่');if(p===undefined){t.value=v.price??'';return toast('ราคาต้องเป็นจำนวนเต็มมากกว่า 0 ราคาเดิมไม่เปลี่ยน')}
    setPrice(v,p);t.value=p??'';t.classList.toggle('nil',p===null);write(b=>b.set(col('dishes').doc(id),d));toast(`${d.name} ${v.label} ${p===null?'ไม่มีราคา':baht(p)}`)}
  else if(t.id==='bkfile'&&t.files[0]){const f=t.files[0];t.value='';importBack(f)}
  else if(c==='partial'){B.get(t.dataset.v).partial=t.checked;write(b=>b.update(col('back').doc(t.dataset.v),{partial:t.checked}));refresh()}
  else if(c==='tables'){const n=readPrice(t.value);if(!n||n>200){t.value=S.tables;return toast('จำนวนโต๊ะต้องเป็น 1-200')}write(b=>b.update(col('meta').doc('settings'),{tables:n}));toast('บันทึกจำนวนโต๊ะแล้ว')}});

/* ---------- เริ่มต้น: ล็อกอิน → ตั้งค่าครั้งแรก → ใช้งาน ---------- */
const plain=html=>{live=false;main.className='';$('#nav').innerHTML='';main.innerHTML=html};
const vLogin=()=>plain('<form id="login" class="gate"><h2>เข้าสู่ระบบร้าน</h2><p class="dim">ทำครั้งเดียวต่อเครื่อง และต้องต่อเน็ต</p><label class="field"><span>อีเมล</span><input name="email" type="email" autocomplete="username" required></label><label class="field"><span>รหัสผ่าน</span><input name="pass" type="password" autocomplete="current-password" required></label><p id="lerr" class="note" role="alert"></p><button class="go full">เข้าสู่ระบบ</button></form>');
async function login(f){const b=f.querySelector('button');b.disabled=true;$('#lerr').textContent='';
  try{await auth.signInWithEmailAndPassword(f.email.value.trim(),f.pass.value)}catch(e){console.warn(e.code);b.disabled=false;$('#lerr').textContent={'auth/network-request-failed':'ต่อเน็ตไม่ได้ ตรวจสัญญาณแล้วลองใหม่','auth/too-many-requests':'ใส่รหัสผิดหลายครั้ง รอสักครู่แล้วลองใหม่'}[e.code]||'อีเมลหรือรหัสผ่านไม่ถูกต้อง'}}
async function vSetup(){const b=await readV1();
  plain(`<div class="gate"><h2>ตั้งค่าครั้งแรก</h2><p>ยังไม่มีข้อมูลร้านบนฐานข้อมูลกลาง ให้ทำขั้นนี้ที่<b>คอมพิวเตอร์เครื่องหลัก</b>เครื่องเดียว เครื่องอื่นจะเห็นข้อมูลเองหลังทำเสร็จ</p>
  ${b?`<button class="go full" data-a="useV1">ใช้ข้อมูลในเครื่องนี้ (${b.state.dishes.length} เมนู ${b.orders.length} บิล)</button>`:'<p class="dim">ไม่พบข้อมูลเวอร์ชัน 1.1 ในเครื่องนี้</p>'}
  <button class="full" data-a="restore">ใช้ไฟล์สำรอง</button><button class="full" data-a="useSeed">เริ่มจากเมนูตั้งต้น</button><button class="flat full" data-a="logoutSetup">ออกจากระบบ</button><input id="file" type="file" accept=".json,application/json" hidden></div>`)}
(async()=>{
  $('header h1').insertAdjacentHTML('beforeend',` <small>${TRIAL?'ทดลอง ':''}${VERSION}</small>`);
  registerSw();
  if(!FB)return plain('<div class="empty"><h2>ยังไม่ได้เชื่อมฐานข้อมูล</h2><p>ต้องใส่ค่าจาก Firebase ใน config.js ก่อน</p></div>');
  plain('<div class="empty"><h2>กำลังเชื่อมต่อ</h2></div>');
  await connect();
  auth.onAuthStateChanged(u=>{
    if(!u){stop();return vLogin()}
    subscribe(ok=>{if(!ok)return vSetup();live=true;seen=null;if(L.kitchen)view='kitchen';chime();needTap();awake();render();claimDevice().then(render).catch(e=>console.warn('รหัสเครื่อง',e.code))});
  });
})();
async function registerSw(){
  const sw=navigator.serviceWorker;if(!sw)return;
  const show=()=>bar('upd','<div class="row"><span class="grow">มีเวอร์ชันใหม่ ข้อมูลที่บันทึกแล้วไม่หาย</span><button class="sun" data-a="update">อัปเดต</button></div>');
  let had=!!sw.controller;sw.addEventListener('controllerchange',()=>{if(goUpdate)return location.reload();if(had)show();had=true}); // อีกแท็บกดอัปเดตไปแล้ว
  try{const r=await sw.register('sw.js'),watch=w=>w?.addEventListener('statechange',()=>{if(w.state==='installed'&&r.active&&r.waiting===w)show()});
    if(r.waiting)show();watch(r.installing);r.addEventListener('updatefound',()=>watch(r.installing));
    setInterval(()=>r.update().catch(()=>{}),36e5);document.addEventListener('visibilitychange',()=>{if(!document.hidden)r.update().catch(()=>{})})}catch(e){console.error(e)}
}
