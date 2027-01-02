'use strict';
/* หน้ายอดขาย: สรุปรายวันเก็บที่ daily/{day} เพื่อไม่ต้องอ่านทุกบิลใหม่ วันนี้คำนวณสดจากบิลที่มีอยู่ */
const SUMV=4; // เพิ่มเลขนี้เมื่อรูปแบบสรุปรายวันเปลี่ยน แอปจะคำนวณย้อนหลังใหม่ทั้งหมดเอง
const FRESH='ทะเลสด', DIFF='ต่างจากบิล', OFF='ส่วนลด', PAY={cash:'เงินสด',transfer:'โอน',none:'ไม่ระบุ'};
const KINDS=[['day','วัน'],['week','สัปดาห์'],['month','เดือน'],['quarter','ไตรมาส'],['year','ปี']];
const AGO={day:'วันเดียวกันสัปดาห์ก่อน',week:'สัปดาห์ก่อน',month:'เดือนก่อน',quarter:'ไตรมาสก่อน',year:'ปีก่อน'};
const toDate=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)}, plus=(s,n)=>{const d=toDate(s);d.setDate(d.getDate()+n);return day(d)};
const gap=(a,b)=>Math.round((toDate(b)-toDate(a))/864e5), daysOf=(a,b)=>Array.from({length:gap(a,b)+1},(_,i)=>plus(a,i));
function range(k,s){const d=toDate(s),y=d.getFullYear(),m=d.getMonth(),q=m-m%3;
  return k==='day'?[s,s]:k==='week'?[plus(s,-((d.getDay()+6)%7)),plus(s,6-(d.getDay()+6)%7)]:k==='month'?[day(new Date(y,m,1)),day(new Date(y,m+1,0))]:k==='quarter'?[day(new Date(y,q,1)),day(new Date(y,q+3,0))]:[y+'-01-01',y+'-12-31']}
// ช่วงก่อนหน้าที่ใช้เทียบ: รายวันเทียบวันเดียวกันของสัปดาห์ก่อน
const before=(k,s)=>range(k,plus(range(k,s)[0],k==='day'?-7:-1));
const up=(o,k,n)=>{o[k]=(o[k]||0)+n};
const blank=d=>({day:d,sum:0,bills:0,voids:0,disc:0,discN:0,hours:{},cats:{},ch:{},ings:{},pay:{},pairs:{},items:{}});
// วัตถุดิบหลักของรายการ: เนื้อที่ลูกค้าเปลี่ยน หรือเนื้อของตัวเลือกที่สั่ง
const meat=g=>g||'ไม่มีเนื้อสัตว์ / อื่นๆ';
function summarize(d,orders){
  const r=blank(d);
  for(const o of orders){
    if(o.status==='void'){if(!o.why?.startsWith('รวมกับบิล'))r.voids++;continue}
    if(o.status!=='paid')continue;
    const got=due(o);r.sum+=got;r.bills++;if(o.back)r.back=(r.back||0)+got;else up(r.hours,new Date(o.at).getHours(),got);up(r.pay,PAY[o.pay]?o.pay:'none',got);
    const met=new Set();
    for(const l of o.lines){if(l.void)continue;const a=each(l)*l.qty,dish=S.dishes.find(x=>x.id===l.dish),c=l.cat||dish?.cat||'ไม่ระบุหมวด',it=r.items[l.dish]??={n:dish?.name||l.name,c:0,q:0,kg:0,a:0};if(!met.has(l.dish)){met.add(l.dish);it.c++}
      up(r.cats,c,a);up(r.ings,dish||l.swap?meat(l.swap||dish.vs.find(v=>v.id===l.v)?.ing):'ไม่ได้แยก',a);up(r.ch,c===FRESH?FRESH:o.table==='กลับบ้าน'?'กลับบ้าน':'ทานที่ร้าน',a);it.a+=a;if(l.kg)it.kg=Math.round((it.kg+l.kg*l.qty)*1000)/1000;else it.q+=l.qty}
    // บิลที่ถูกแก้หลังรับเงิน: ให้ผลรวมทุกหมวดเท่ากับเงินที่รับจริงเสมอ
    const off=o.disc?.n||0;if(off){r.disc+=off;r.discN++;for(const k of['cats','ings','ch'])up(r[k],OFF,-off)}
    const x=got+off-total(o.lines);if(x){for(const k of['cats','ings','ch'])up(r[k],DIFF,x)}
    const ids=[...met].sort();ids.forEach((a,i)=>ids.slice(i+1).forEach(b=>up(r.pairs,a+'|'+b,1)));
  }
  return r;
}
function addUp(rs){const t=blank('');for(const r of rs){t.sum+=r.sum;t.bills+=r.bills;t.voids+=r.voids;t.disc+=r.disc||0;t.discN+=r.discN||0;t.back=(t.back||0)+(r.back||0);t.loose=(t.loose||0)+(r.bills?0:r.back||0);t.partial=(t.partial||0)+(r.partial||0);for(const k of['hours','cats','ings','ch','pay','pairs'])for(const [a,n]of Object.entries(r[k]||{}))up(t[k],a,n);
  for(const [id,i]of Object.entries(r.items)){const x=t.items[id]??={n:i.n,c:0,q:0,kg:0,a:0};x.n=i.n;x.c+=i.c;x.q+=i.q;x.kg=Math.round((x.kg+i.kg)*1000)/1000;x.a+=i.a}}return t}

let D=new Map(), from0='', rolled='', St={k:'day',at:day(),tab:'sum',by:'cats',rank:'a',all:false,err:''};
// ปิดยอดวันที่ผ่านมา ต้องอ่านจากเซิร์ฟเวอร์เท่านั้น สำเนาในเครื่องอาจไม่ครบแล้วทำให้ยอดผิด
// shortcut: คำนวณย้อนหลังซ้ำแค่ 7 วัน เครื่องที่ค้างส่งตอนไม่มีเน็ตนานกว่านั้นจะไม่ถูกนับ ถ้าเกิดขึ้นให้ลบเอกสาร meta/stats เพื่อคำนวณใหม่ทั้งหมด
async function rollUp(){
  const today=day();if(rolled===today)return;
  const ref=col('meta').doc('stats'),meta=(await ref.get({source:'server'})).data(),upto=meta?.v===SUMV?meta.upto:'';
  let qy=col('orders').where('day','<',today);if(upto)qy=qy.where('day','>=',plus(upto<today?upto:today,-7));
  const by={};(await qy.get({source:'server'})).docs.map(fromDoc).forEach(o=>(by[o.day]??=[]).push(o));
  const rs=Object.entries(by).map(([d,os])=>summarize(d,os));
  for(let i=0;i<rs.length;i+=400){const b=fs.batch();rs.slice(i,i+400).forEach(r=>b.set(col('daily').doc(r.day),r));await b.commit()}
  await ref.set({upto:plus(today,-1),v:SUMV});rs.forEach(r=>D.set(r.day,r));rolled=today;
}
async function need(a){
  St.err='';
  try{await loadBack();await rollUp();if(!from0||a<from0){for(const [n,m]of[['daily',D],['close',C]]){const q=col(n).where('day','>=',a);(await(from0?q.where('day','<',from0):q).get({source:'server'})).docs.forEach(d=>m.set(d.id,d.data()))}from0=a}}
  catch(e){console.warn(e);St.err='ต้องต่อเน็ตจึงจะเห็นยอดย้อนหลังครบ ตอนนี้แสดงเท่าที่โหลดไว้'}
}
const real=d=>d===day()?summarize(d,O.filter(o=>o.day===d)):D.get(d)||blank(d);
const one=d=>B.has(d)?{...addUp([real(d),backSum(d)]),day:d}:real(d);
// ถ้าช่วงนี้ยังไม่จบ เทียบกับช่วงก่อนถึงวันและชั่วโมงเดียวกัน คืน null เมื่อเทียบไม่ได้ เพราะช่วงก่อนเป็นยอดคีย์รายเดือน ตัดให้ถึงวันเดียวกันไม่ได้
function compare(k,s){const [a,b]=range(k,s),[c,e]=before(k,s),t=day();
  if(t>b||t<a)return pool(c,e).sum;if(monthsIn(c,e).length)return null;
  const last=plus(c,gap(a,t)),hr=new Date().getHours();if(last>e)return addUp(daysOf(c,e).map(one)).sum;
  return addUp(daysOf(c,last).map(one)).sum-Object.entries(one(last).hours).reduce((n,[x,v])=>n+(+x>hr?v:0),0)}
const fmt=(s,o)=>toDate(s).toLocaleDateString('th-TH',o);
function label(k,s){const [a,b]=range(k,s);return k==='day'?fmt(a,{weekday:'short',day:'numeric',month:'short',year:'2-digit'}):k==='week'?fmt(a,{day:'numeric',month:'short'})+' – '+fmt(b,{day:'numeric',month:'short',year:'2-digit'}):k==='month'?fmt(a,{month:'long',year:'numeric'}):k==='quarter'?`ไตรมาส ${Math.floor(toDate(a).getMonth()/3)+1} ${fmt(a,{year:'numeric'})}`:fmt(a,{year:'numeric'})}
function bins(k,s,t){const [a,b]=range(k,s);
  if(k==='day'){const hs=Object.keys(t.hours).map(Number),x=Math.min(10,...hs),y=Math.max(21,...hs);return Array.from({length:y-x+1},(_,i)=>({s:String(x+i),l:`${x+i}:00–${x+i+1}:00`,v:t.hours[x+i]||0}))}
  if(k==='week'||k==='month')return daysOf(a,b).map(d=>({s:k==='week'?fmt(d,{weekday:'short'}):String(toDate(d).getDate()),l:fmt(d,{weekday:'short',day:'numeric',month:'short'}),v:one(d).sum}));
  const m=new Map();daysOf(a,b).forEach(d=>{const key=d.slice(0,7);m.set(key,(m.get(key)||0)+one(d).sum)});monthsIn(a,b).forEach(x=>m.set(x,m.get(x)+B.get(x).sum));return [...m].map(([d,v])=>({s:fmt(d+'-01',{month:'short'}),l:fmt(d+'-01',{month:'long',year:'numeric'}),v}))}
const nice=n=>{if(n<=0)return 100;const p=10**Math.floor(Math.log10(n));return [1,2,2.5,5,10].map(x=>x*p).find(x=>x>=n)};
const amount=i=>[i.q&&i.q.toLocaleString('th-TH')+' รายการ',i.kg&&i.kg.toLocaleString('th-TH')+' กก.'].filter(Boolean).join(' + ');
const desc_=(o)=>Object.entries(o).filter(([,v])=>v).sort((a,b)=>b[1]-a[1]);
const pills=(act,list,on)=>`<div class="pills">${list.map(([x,n])=>`<button data-a="${act}" data-v="${x}" class="${x===on?'on':''}" aria-pressed="${x===on}">${n}</button>`).join('')}</div>`;
function chart(title,bs,note=''){const top=nice(Math.max(0,...bs.map(x=>x.v))),skip=Math.ceil(bs.length/(innerWidth<600?7:12));
  return `<section><div class="row"><h2 class="grow">${title}</h2><span class="tip num" role="status">แตะแท่งเพื่อดูยอด</span></div>
  <div class="chart"><span class="ax" style="top:0">${top.toLocaleString('th-TH')}</span><span class="ax" style="top:100px">${(top/2).toLocaleString('th-TH')}</span>
  <div class="bars">${bs.map(x=>`<button data-a="stTip" data-v="${h(x.l)}: ${baht(x.v)}" aria-label="${h(x.l)}: ${baht(x.v)}"><i style="height:${x.v/top*100}%"></i></button>`).join('')}</div><div class="xs">${bs.map((x,i)=>`<span>${i%skip?'':h(x.s)}</span>`).join('')}</div></div>${note?`<p class="dim">${note}</p>`:''}</section>`}
function vKpi(t,a,b){const {k,at}=St,prev=compare(k,at),pc=prev?Math.round((t.sum-prev)/prev*100):null;
  return `<div class="kpi"><div class="lead"><span>ยอดขาย</span><b class="big num">${baht(t.sum)}</b><span class="dim">${prev===null?'ช่วงก่อนเป็นยอดคีย์รายเดือน จึงเทียบระหว่างเดือนไม่ได้':pc===null?'ยังไม่มียอดช่วงก่อนให้เทียบ':`${pc>0?'เพิ่มขึ้น':pc<0?'ลดลง':'เท่ากับ'}${pc?' '+Math.abs(pc)+'%':''} ${pc?'เทียบกับ':''}${AGO[k]}${day()>=a&&day()<=b?' ณ เวลาเดียวกัน':''} (${baht(prev)})`}</span></div>
  <div><span>จำนวนบิล</span><b class="big num">${t.bills?t.bills.toLocaleString('th-TH'):'-'}</b><span class="dim">ยกเลิก ${t.voids} บิล</span></div><div><span>เฉลี่ยต่อบิล</span><b class="big num">${t.bills?baht(Math.round((t.sum-t.loose)/t.bills)):'-'}</b>${t.loose?'<span class="dim">ไม่รวมยอดจาก Excel</span>':''}</div>
  ${t.disc?`<div><span>ส่วนลดรวม</span><b class="big num">${baht(t.disc)}</b><span class="dim">${t.discN.toLocaleString('th-TH')} บิล</span></div>`:''}
  ${Object.entries(PAY).filter(([p])=>p!=='none'||t.pay.none).map(([p,n])=>`<div><span>${n}</span><b class="big num">${baht(t.pay[p]||0)}</b></div>`).join('')}</div>`}
function vParts(t){const parts=desc_(t[St.by]),big=Math.max(1,...parts.map(p=>Math.abs(p[1])));
  return `<section><div class="row"><h2 class="grow">แยกประเภท</h2>${pills('stBy',[['cats','หมวดเมนู'],['ings','เนื้อสัตว์'],['ch','ช่องทาง']],St.by)}</div><div class="cols">${parts.map(([n,v])=>`<div class="hb"><div class="row"><span class="grow">${h(n)}</span><span class="num">${baht(v)} <span class="dim">${Math.abs(v/t.sum)<.01?'&lt;1':Math.round(v/t.sum*100)}%</span></span></div>${v>0?`<i style="width:${v/big*100}%"></i>`:''}</div>`).join('')}</div></section>`}
function vRank(t){const units=i=>St.rank==='q'?i.q+i.kg:i[St.rank],all=Object.values(t.items).sort((x,y)=>units(y)-units(x)||y.a-x.a),items=St.all?all:all.slice(0,10);
  return `<section><div class="row"><h2 class="grow">${St.all?'ทุกเมนูที่ขายได้':'ขายดี 10 อันดับ'}</h2>${pills('stRank',[['a','ยอดเงิน'],['c','ความถี่'],['q','จำนวน']],St.rank)}</div><p class="dim" style="margin:6px 0 0">${{a:'เรียงตามยอดเงิน'+(t.disc?' ก่อนหักส่วนลด':''),c:'เรียงตามจำนวนบิลที่สั่งเมนูนั้น'+(t.loose?' ไม่รวมยอดจาก Excel เพราะไม่รู้จำนวนบิล':''),q:'เรียงตามจำนวนจาน หรือกิโลกรัมสำหรับของชั่ง'}[St.rank]}</p><ol class="rank">${items.map(i=>`<li><span>${h(i.n)}<small class="dim">${[St.rank!=='a'&&baht(i.a),St.rank!=='c'&&i.c&&`สั่ง ${i.c.toLocaleString('th-TH')} บิล`,St.rank!=='q'&&amount(i)].filter(Boolean).join(' · ')}</small></span><b class="num">${St.rank==='a'?baht(i.a):St.rank==='q'?amount(i)||'-':i.c.toLocaleString('th-TH')+' บิล'}</b></li>`).join('')}</ol>${all.length>10?`<button class="flat" data-a="stAll">${St.all?'ดูแค่ 10 อันดับ':`ดูทั้งหมด ${all.length} เมนู`}</button>`:''}</section>`}
function vTimes(t,a,b){const wd=Array.from({length:7},()=>({n:0,v:0}));daysOf(a,b<day()?b:day()).forEach(d=>{const s=one(d).sum;if(s>0){const w=wd[(toDate(d).getDay()+6)%7];w.n++;w.v+=s}});
  const hs=Object.keys(t.hours).map(Number),x=Math.min(10,...hs),y=Math.max(21,...hs),W=[['จ.','จันทร์'],['อ.','อังคาร'],['พ.','พุธ'],['พฤ.','พฤหัส'],['ศ.','ศุกร์'],['ส.','เสาร์'],['อา.','อาทิตย์']],got=wd.some(w=>w.n);
  return `${St.k==='day'?'':got?chart('วันไหนของสัปดาห์ขายดี',wd.map((w,i)=>({s:W[i][0],l:`วัน${W[i][1]} เฉลี่ย`,v:w.n?Math.round(w.v/w.n):0})),'ยอดเฉลี่ยต่อวันที่มีการขาย ไม่รวมวันหยุด'):'<section><h2>วันไหนของสัปดาห์ขายดี</h2><p class="dim">ช่วงนี้มีแต่ยอดรายเดือน จึงแยกเป็นวันไม่ได้</p></section>'}
  ${hs.length?chart('ชั่วโมงไหนขายดี',Array.from({length:y-x+1},(_,i)=>({s:String(x+i),l:`${x+i}:00–${x+i+1}:00`,v:t.hours[x+i]||0})),'ยอดรวมตามเวลาที่เปิดบิล นับเฉพาะบิลที่รับผ่านแอป'):'<section><h2>ชั่วโมงไหนขายดี</h2><p class="dim">จะเห็นเมื่อเริ่มรับออเดอร์ผ่านแอป ยอดจาก Excel ไม่มีเวลา</p></section>'}`}
const TABS=[['sum','ภาพรวม'],['menu','เมนู'],['time','เวลา'],['cut','คัดเมนู']];
function vStats(){
  const {k,at,tab}=St,[a,b]=range(k,at),t=pool(a,b),far=hidden(a,b),bs=tab==='sum'?bins(k,at,t):[],off=t.sum-bs.reduce((n,x)=>n+x.v,0);
  main.innerHTML=`<div class="sales"><div class="sec" role="group" aria-label="มุมมอง">${TABS.map(([x,n])=>`<button data-a="stTab" data-v="${x}" aria-pressed="${x===tab}">${n}</button>`).join('')}</div>
  <div class="row"><div class="pills" role="group" aria-label="ช่วงเวลา">${KINDS.map(([x,n])=>`<button data-a="stKind" data-v="${x}" class="${x===k?'on':''}" aria-pressed="${x===k}">${n}</button>`).join('')}</div>
  <div class="when"><button data-a="stStep" data-n="-1" aria-label="ก่อนหน้า">‹</button><b>${label(k,at)}</b><button data-a="stStep" data-n="1" aria-label="ถัดไป"${b>=day()?' disabled':''}>›</button></div></div>
  ${St.busy?'<p class="dim" role="status">กำลังโหลดยอดย้อนหลัง…</p>':St.err?`<p class="note" role="alert">${St.err}</p>`:''}
  ${tab==='sum'?vKpi(t,a,b)+(St.busy||St.err?'':vClose(a,b)):''}
  ${t.partial?'<p class="note">ข้อมูลย้อนหลังในช่วงนี้บางส่วนยังไม่ครบ</p>':''}${far.length?`<p class="note">มียอดรายเดือนของ ${far.map(pName).join(', ')} ดูได้เมื่อเลือกเดือน ไตรมาส หรือปี</p>`:''}
  ${!t.sum&&!t.bills&&tab!=='cut'?'<div class="empty" style="padding:6vh 0"><h2>ยังไม่มียอดขายในช่วงนี้</h2><p>กด ‹ เพื่อดูช่วงก่อนหน้า หรือนำเข้ายอดเก่าที่ปุ่ม "ข้อมูลย้อนหลัง"</p></div>':
  tab==='sum'?chart('ยอดขาย'+(k==='day'?'รายชั่วโมง':k==='week'||k==='month'?'รายวัน':'รายเดือน'),bs,off?`ยอดจาก Excel ${baht(off)} ไม่มี${k==='day'?'เวลา':'วันที่'} จึงไม่อยู่ในกราฟ`:'')+vParts(t):tab==='menu'?`<div class="two">${vRank(t)}<div>${vTrend()}${vPairs(t)}</div></div>`:tab==='time'?vTimes(t,a,b):vReview(t,a,b)}
  <div class="row">${t.sum||t.bills?'<button data-a="stCsv">ดาวน์โหลดเปิดใน Excel (.csv)</button>':''}<button data-a="back">ข้อมูลย้อนหลัง</button></div></div>`;
}
// โหลดอย่างน้อย 13 เดือน เพราะแนวโน้มและวันที่ขายล่าสุดต้องใช้
const wantFrom=()=>[before(St.k,St.at)[0],plus(range('month',day())[0],-400)].sort()[0], loaded=()=>rolled===day()&&backLoaded&&from0&&from0<=wantFrom();
// โหลดทีละรอบ ถ้าระหว่างโหลดมีเครื่องอื่นล้าง/กู้คืนข้อมูล หรือเปลี่ยนช่วงเวลา ให้ทิ้งแล้วโหลดใหม่
async function goStats(){if(St.busy)return refresh();if(loaded()){St.err='';return refresh()}
  St.busy=true;refresh();let g;do{g=gen;await need(wantFrom());if(g!==gen)wipe()}while(g!==gen||!St.err&&!loaded());St.busy=false;if(view==='stats')refresh()}
const cell=s=>{s=String(s);if(/^[=+\-@\t]/.test(s)&&isNaN(s))s="'"+s;return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}; // กันชื่อเมนูถูก Excel ตีความเป็นสูตร
function csv(){const [a,b]=range(St.k,St.at),ms=monthsIn(a,b),rs=[...daysOf(a,b<day()?b:day()).map(one),...ms.map(k=>({...backSum(k),day:k+' (ทั้งเดือน)'}))],t=addUp(rs),cs=Object.keys(t.cats),hs=Object.keys(t.ch),gs=Object.keys(t.ings),f=r=>[r.sum,r.disc||0,r.discN||0,r.bills,r.voids,...Object.keys(PAY).map(p=>r.pay[p]||0),...hs.map(c=>r.ch[c]||0),...cs.map(c=>r.cats[c]||0),...gs.map(c=>r.ings?.[c]||0)];
  return '\ufeff'+[['วันที่','ยอดขาย','ส่วนลด','บิลที่ลด','จำนวนบิล','บิลยกเลิก',...Object.values(PAY),...hs.map(c=>'ช่องทาง: '+c),...cs.map(c=>'หมวด: '+c),...gs.map(c=>'เนื้อสัตว์: '+c)],...rs.map(r=>[r.day,...f(r)]),['รวม',...f(t)],[],['เมนู','จำนวนบิลที่สั่ง','จำนวน','น้ำหนัก (กก.)','ยอดเงิน'],...Object.values(t.items).sort((x,y)=>y.a-x.a).map(i=>[i.n,i.c,i.q,i.kg,i.a])].map(r=>r.map(cell).join(',')).join('\r\n')}
