'use strict';
/* มุมมองช่วยตัดสินใจ: แนวโน้ม สั่งคู่กัน และคัดเมนู */
const unit=i=>i?i.q+i.kg:0, monthAt=n=>{const d=toDate(day());return day(new Date(d.getFullYear(),d.getMonth()-n,1))};
// เทียบ 3 เดือนล่าสุดที่มียอดกับ 3 เดือนก่อนหน้า ไม่นับเดือนนี้เพราะยังไม่จบ คืน null ถ้ามียอดไม่ครบ 6 เดือน
function trend(){
  let n=1;while(n<8&&!pool(...range('month',monthAt(n))).sum)n++;
  const ms=Array.from({length:6},(_,i)=>range('month',monthAt(n+5-i))),ps=ms.map(m=>pool(...m));
  if(n===8||ps.some(p=>!p.sum))return null;
  const was=addUp(ps.slice(0,3)),now=addUp(ps.slice(3)),all=t=>Object.values(t.items).reduce((s,i)=>s+unit(i),0),shop=all(now)/all(was);
  return {shop,from:ms[0][0].slice(0,7),mid:ms[3][0].slice(0,7),to:ms[5][0].slice(0,7),of:id=>{const a=unit(was.items[id]),b=unit(now.items[id]);return {a,b,r:a?b/a:null}}}}
const falls=(t,id)=>{const x=t.of(id);return x.a>=5&&x.r<.8&&x.r<t.shop};
const qty=(d,n)=>n.toLocaleString('th-TH',{maximumFractionDigits:1})+(d.kg?' กก.':' จาน');
function vTrend(){const t=trend();if(!t)return '<section><h2>แนวโน้ม</h2><p class="dim">ต้องมียอดอย่างน้อย 6 เดือนติดกัน จึงจะเทียบว่าเมนูไหนขึ้นหรือลง</p></section>';
  const xs=S.dishes.map(d=>({d,...t.of(d.id)})).filter(x=>x.a>=5),list=(title,ys)=>`<h3>${title}</h3>${ys.map(x=>`<div class="line"><span class="grow">${h(x.d.name)}<div class="dim">${qty(x.d,x.a)} → ${qty(x.d,x.b)}</div></span><b class="num">${x.r>=1?'+':'−'}${Math.round(Math.abs(x.r-1)*100)}%</b></div>`).join('')||'<p class="dim">ไม่มี</p>'}`;
  return `<section><h2>แนวโน้ม</h2><p class="dim">จำนวนที่ขายได้ ${pName(t.mid)}–${pName(t.to)} เทียบกับ 3 เดือนก่อนหน้า ทั้งร้าน${t.shop>=1?'เพิ่มขึ้น':'ลดลง'} ${Math.round(Math.abs(t.shop-1)*100)}%</p>
  ${list('กำลังขึ้น',xs.filter(x=>x.r>1.2).sort((x,y)=>y.r-x.r).slice(0,5))}${list('กำลังลง',xs.filter(x=>x.r<.8).sort((x,y)=>x.r-y.r).slice(0,5))}</section>`}
const nameOf=(t,id)=>dishOf(id)?.name||t.items[id]?.n||id;
function vPairs(t){const ps=desc_(t.pairs).filter(([,n])=>n>1).slice(0,10);
  return `<section><h2>มักสั่งคู่กัน</h2>${ps.length?`<p class="dim">นับจากบิลในแอปช่วงนี้ ${t.bills.toLocaleString('th-TH')} บิล${t.bills<50?' ยังน้อยอยู่ ดูเป็นแนวทางเท่านั้น':''}</p>${ps.map(([k,n])=>{const [a,b]=k.split('|');return `<div class="line"><span class="grow">${h(nameOf(t,a))} + ${h(nameOf(t,b))}</span><b class="num">${n.toLocaleString('th-TH')} บิล</b></div>`}).join('')}`:'<p class="dim">จะเห็นเมื่อรับออเดอร์ผ่านแอปไปสักระยะ ยอดจาก Excel ไม่รู้ว่าเมนูไหนอยู่บิลเดียวกัน</p>'}</section>`}

/* ---------- คัดเมนู ---------- */
// "น้อย" = ต่ำกว่า 70% ของค่าเฉลี่ยต่อเมนู ตามหลัก menu engineering เทียบของชั่งกิโลแยกจากอาหารจาน
function review(t){
  const sell=S.dishes.filter(d=>!d.off),fresh=d=>d.at&&Date.now()-d.at<60*864e5,tr=trend(),pairOk=t.bills>=50,mean={},i0={q:0,kg:0,a:0,c:0};
  for(const kg of[true,false]){const g=sell.filter(d=>!!d.kg===kg&&!fresh(d)),n=g.length||1,it=d=>t.items[d.id]||i0;mean[kg]={u:.7*g.reduce((s,d)=>s+unit(it(d)),0)/n,a:.7*g.reduce((s,d)=>s+it(d).a,0)/n}}
  const good=new Set(sell.filter(d=>(t.items[d.id]?.a||0)>=mean[!!d.kg].a/.7).map(d=>d.id)),best={};
  for(const [k,n]of Object.entries(t.pairs)){const [a,b]=k.split('|');if(good.has(b))best[a]=Math.max(best[a]||0,n);if(good.has(a))best[b]=Math.max(best[b]||0,n)}
  const g={cut:[],fix:[],keep:[],fresh:[],off:S.dishes.filter(d=>d.off).map(d=>({d,i:t.items[d.id]||i0,why:[]}))};
  for(const d of sell){const i=t.items[d.id]||i0,m=mean[!!d.kg],lowU=unit(i)<m.u,lowA=i.a<m.a,why=[];let known=2;
    if(lowU)why.push(unit(i)?'ขายได้น้อย':'ไม่มีคนสั่งเลย');if(lowA&&unit(i))why.push('ทำเงินน้อย');
    if(tr&&tr.of(d.id).a>=5){known++;if(falls(tr,d.id))why.push(`ยอดลดลง ${Math.round((1-tr.of(d.id).r)*100)}% ใน 3 เดือน`)}
    if(pairOk&&i.c){known++;if((best[d.id]||0)<i.c*.2)why.push('ไม่ค่อยสั่งคู่กับเมนูทำเงิน')}
    const x={d,i,why};
    if(fresh(d))g.fresh.push(x);else if(!unit(i)&&!i.a||lowU&&lowA&&why.length>=Math.min(3,known))g.cut.push(x);else if(why.length*2>=known)g.fix.push(x);else g.keep.push(x)}
  g.cut.sort((x,y)=>x.i.a-y.i.a);for(const k of['fix','keep'])g[k].sort((x,y)=>y.i.a-x.i.a);return g}
// วันที่ขายได้ล่าสุดของทุกเมนู อ่านจากข้อมูลที่โหลดไว้
function lastSold(){const m={},put=(r,k)=>{for(const id in r.items)if(!m[id]||k>m[id])m[id]=k};D.forEach((r,k)=>put(r,k));B.forEach((r,k)=>put(r,k));put(real(day()),day());return m}
function vReview(t,a,b){
  if(St.k==='day'||St.k==='week')return '<div class="empty" style="padding:6vh 0"><h2>เลือกช่วงให้ยาวขึ้น</h2><p>ใช้เดือน ไตรมาส หรือปี ช่วงสั้นกว่านี้ตัดสินเมนูไม่ได้</p><button class="go" data-a="stKind" data-v="year">ดูทั้งปี</button></div>';
  const g=review(t),last=lastSold(),days=daysOf(a,b<day()?b:day()).filter(d=>one(d).sum>0).length+monthsIn(a,b).length*30,lose=g.cut.reduce((n,x)=>n+x.i.a,0);
  const row=(x,btn)=>`<div class="line"><span class="grow"><b>${h(x.d.name)}</b><div class="dim">${[amount(x.i),last[x.d.id]?'ขายล่าสุด '+pName(last[x.d.id]):'ไม่พบยอดขายในข้อมูลที่มี'].filter(Boolean).join(' · ')}</div>${x.why.length?`<div class="why">${x.why.join(', ')}</div>`:''}</span><span class="end"><b class="num">${baht(x.i.a)}</b>${btn}</span></div>`;
  const hold=x=>`<button data-a="offDish" data-v="${h(x.d.id)}">พักขาย</button>`;
  const box=(k,title,sub,btn=()=>'')=>g[k].length||k!=='fresh'&&k!=='off'?`<details class="grp"${k==='cut'||k==='off'?' open':''}><summary><b>${title}</b> ${g[k].length} เมนู <span class="dim">${sub}</span></summary><div class="cols">${g[k].map(x=>row(x,btn(x))).join('')||'<p class="dim">ไม่มี</p>'}</div></details>`:'';
  return `<section><h2>ช่วยคัดเมนู</h2>${days<28?`<p class="note">ช่วงนี้มียอดขายแค่ ${days} วัน ยังน้อยเกินไปที่จะตัดสินใจ กด ‹ เพื่อดูช่วงก่อนหน้าที่ข้อมูลครบกว่า</p>`:''}
  ${t.sum?`<p>ถ้าตัดเมนูกลุ่ม "พิจารณาคัดออก" ทั้งหมด ยอดขายที่หายไปไม่เกิน <b class="num">${baht(lose)}</b> (${lose&&lose/t.sum<.01?'น้อยกว่า 1':Math.round(lose/t.sum*100)}% ของช่วงนี้)</p>
  ${box('cut','พิจารณาคัดออก','พักขายดู 30 วันก่อน ถ้าลูกค้าไม่ถามหาค่อยลบ',hold)}${box('fix','ลองปรับ','ปรับราคาหรือโปรโมต แล้วดูใหม่อีก 1 เดือน',hold)}${box('keep','เก็บไว้','ขายได้ดี')}${box('fresh','เมนูใหม่','เพิ่มมาไม่ถึง 60 วัน ยังไม่ประเมิน')}`:'<p class="dim">ยังไม่มียอดขายในช่วงนี้ กด ‹ เพื่อดูช่วงก่อนหน้า</p>'}
  ${box('off','พักขายอยู่','ไม่ขึ้นในหน้าสั่งอาหาร',x=>`<span class="dim">พักมา ${gap(x.d.off,day())} วัน</span><button data-a="onDish" data-v="${h(x.d.id)}">กลับมาขาย</button>`)}
  <p class="dim">"น้อย" คือต่ำกว่า 70% ของค่าเฉลี่ยต่อเมนู โดยเทียบของชั่งกิโลแยกจากอาหารจาน ตัวเลขเป็นยอดขาย ไม่ใช่กำไร เมนูตามฤดูกาลหรือของหมดบ่อยอาจยังไม่ควรตัด</p></section>`}
