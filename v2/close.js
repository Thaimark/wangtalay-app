'use strict';
/* ปิดสิ้นวัน: เทียบเงินในลิ้นชักกับยอดเงินสดในแอป เก็บที่ close/{day} ไม่ล็อกบิล แต่เตือนถ้ายอดเปลี่ยนหลังปิด */
let C=new Map(), Z=null; // Z = วันที่กำลังปิด {d,key}
const readAmt=s=>{s=digits(s);if(!s)return null;const n=Number(s);return Number.isInteger(n)&&n>=0&&n<1e7?n:undefined};
// 7 วันล่าสุดโหลดใหม่ทุกครั้งที่เข้าหน้ายอดขาย เพราะอีกเครื่องอาจเพิ่งปิดวัน
async function loadClose(){const a=plus(day(),-7),s=await col('close').where('day','>=',a).get({source:'server'});for(const k of[...C.keys()])if(k>=a)C.delete(k);s.docs.forEach(d=>C.set(d.id,d.data()))}
const dayKey=r=>[r.sum,r.pay.cash||0,r.pay.transfer||0,r.pay.none||0].join('/');
const gapText=n=>n?`${n<0?'ขาด':'เกิน'} ${baht(Math.abs(n))}`:'ตรงพอดี';
const longDay=d=>fmt(d,{weekday:'long',day:'numeric',month:'short',year:'numeric'});
function closeCalc(){const r=real(Z.d),v=id=>readAmt($(id).value),float=v('#zfloat'),out=v('#zout'),got=v('#zgot'),bad=[float,out,got].includes(undefined),expect=(float||0)+(r.pay.cash||0)-(out||0);
  return {r,float:float||0,out:out||0,got,bad,expect,diff:got==null||bad?null:got-expect}}
// เงินขาดเท่ายอดบิลเงินสดใบเดียวพอดี มักเป็นเพราะลูกค้าโอนแต่กดเงินสด (และกลับกัน)
const suspect=(d,n)=>n&&d===day()?O.find(o=>o.day===d&&o.status==='paid'&&o.pay===(n<0?'cash':'transfer')&&due(o)===Math.abs(n)):null;
function syncClose(){const c=closeCalc(),s=c.diff&&suspect(Z.d,c.diff);$('#zexp').textContent=c.bad?'-':baht(c.expect);
  $('#zdiff').textContent=c.bad?'ใส่เป็นจำนวนเงินบาทเต็ม':c.diff===null?'':gapText(c.diff);$('#zdiff').className='big num'+(c.bad||c.diff<0?' red':'');
  $('#zhint').textContent=s?`เท่ากับบิล ${who(s)} ที่บันทึกเป็น${PAY[s.pay]}พอดี ตรวจว่าลูกค้าจ่ายแบบไหน`:'';
  const b=dlg.querySelector('[data-a=saveClose]');if(b)b.disabled=c.diff===null}
function drawClose(old){const d=Z.d,r=real(d),open=O.filter(o=>o.status==='open'&&o.day<=d),keepIn=id=>$(id)?.value,last=[...C.keys()].filter(k=>k<d).sort().pop(),val=(id,k,def='')=>h(keepIn(id)??old?.[k]??def);Z.key=dayKey(r);
  const f=val('#zfloat','float',C.get(last)?.float??''),o=val('#zout','out'),w=val('#zwhy','outWhy'),g=val('#zgot','got'),t=val('#znote','note'),row=(n,v,c='')=>`<div class="row ${c}"><span class="grow">${n}</span><b class="num">${v}</b></div>`;
  form('ปิดสิ้นวัน',`<p>${longDay(d)}${old?` · ปิดไว้แล้วเมื่อ ${time(old.at)} บันทึกใหม่จะแทนของเดิม`:''}</p>
  ${open.length?`<div class="need"><b class="red">ยังมีบิลเปิดอยู่ ${open.length} ใบ</b><div>${open.slice(0,8).map(x=>h(who(x))).join(', ')}${open.length>8?' …':''}</div><div class="dim">ควรคิดเงินให้ครบก่อน เงินของบิลนับเป็นวันที่เปิดบิล</div></div>`:''}
  <div class="sumup">${row('ยอดขาย '+r.bills+' บิล',baht(r.sum))}${row('เงินสด',baht(r.pay.cash||0),'in')}${row('โอน',baht(r.pay.transfer||0),'in')}${r.pay.none?row('ไม่ระบุวิธีจ่าย (ไม่นับเป็นเงินสด)',baht(r.pay.none),'in'):''}${r.disc?row('ส่วนลด '+r.discN+' บิล',baht(r.disc)):''}${r.voids?row('ยกเลิก',r.voids+' บิล'):''}</div>
  <h3>เงินในลิ้นชัก</h3><div class="weigh"><label class="field"><span>เงินทอนตั้งต้น</span><input id="zfloat" inputmode="numeric" autocomplete="off" value="${f}" placeholder="0"></label><label class="field"><span>จ่ายออกจากลิ้นชัก</span><input id="zout" inputmode="numeric" autocomplete="off" value="${o}" placeholder="0"></label></div>
  <label class="field"><span>จ่ายค่าอะไร (ไม่ใส่ก็ได้)</span><input id="zwhy" maxlength="100" autocomplete="off" value="${w}" placeholder="เช่น ซื้อน้ำแข็ง"></label>
  <div class="total" style="margin:12px 0 0"><span>ควรมีเงินสด</span><b class="big num" id="zexp"></b></div>
  <div class="need"><div class="field" style="margin:0"><div class="row"><label for="zgot" class="grow">นับได้จริง</label><b id="zdiff" role="status"></b></div><input id="zgot" inputmode="numeric" autocomplete="off" value="${g}"></div><p id="zhint" class="note" role="status"></p></div>
  <label class="field"><span>หมายเหตุ</span><input id="znote" maxlength="200" autocomplete="off" value="${t}"></label>`,`<button type="button" class="go grow" data-a="saveClose">บันทึกปิดสิ้นวัน</button>`);syncClose()}
const closeText=(d,c)=>[`สรุปยอด ${longDay(d)}`,`ยอดขาย ${baht(c.sum)} (${c.bills} บิล)`,`เงินสด ${baht(c.cash)} · โอน ${baht(c.transfer)}${c.none?' · ไม่ระบุ '+baht(c.none):''}`,c.disc?`ส่วนลด ${baht(c.disc)} (${c.discN} บิล)`:'',c.voids?`ยกเลิก ${c.voids} บิล`:'',
  `เงินตั้งต้น ${baht(c.float)}${c.out?` · จ่ายออก ${baht(c.out)}${c.outWhy?` (${c.outWhy})`:''}`:''}`,`ควรมี ${baht(c.expect)} · นับได้ ${baht(c.got)} · ${gapText(c.diff)}`,c.note?'หมายเหตุ: '+c.note:''].filter(Boolean).join('\n');
// กล่องสถานะในหน้าภาพรวม: วันเดียวแสดงผลการปิด ช่วงยาวแสดงเฉพาะวันที่เงินไม่ตรงและวันที่ยังไม่ปิด
function vClose(a,b){
  if(St.k==='day'){const c=C.get(a),r=real(a);if(!c)return r.bills||a===day()?`<section class="row"><span class="grow">${a===day()?'วันนี้ยังไม่ได้ปิดสิ้นวัน':'วันที่เลือกยังไม่ได้ปิดสิ้นวัน'}</span><button class="go" data-a="closeDay">ปิดสิ้นวัน</button></section>`:'';
    const moved=c.key!==dayKey(r);return `<section><div class="row"><div class="grow" style="flex-basis:240px"><b>ปิดสิ้นวันแล้ว ${time(c.at)} · <span class="${c.diff<0?'red':''}">${c.diff?'เงิน':''}${gapText(c.diff)}</span></b><div class="dim">ควรมี ${baht(c.expect)} นับได้ ${baht(c.got)}${c.outWhy?' · จ่ายออก: '+h(c.outWhy):''}${c.note?' · '+h(c.note):''}</div></div><button data-a="copyClose" data-v="${a}">คัดลอกสรุป</button><button data-a="closeDay">${moved?'ปิดใหม่':'แก้ไข'}</button></div>${moved?`<p class="note">ยอดเปลี่ยนหลังปิดวัน จากขาย ${baht(c.sum)} (เงินสด ${baht(c.cash)}) เป็น ${baht(r.sum)} (เงินสด ${baht(r.pay.cash||0)}) ควรตรวจแล้วปิดใหม่</p>`:''}</section>`}
  const ds=daysOf(a,b<day()?b:day()),closed=ds.filter(d=>C.has(d));if(!closed.length)return '';
  const off=closed.filter(d=>C.get(d).diff),miss=ds.filter(d=>d<day()&&d>closed[0]&&!C.has(d)&&real(d).bills),net=off.reduce((n,d)=>n+C.get(d).diff,0);
  return `<section><h2>ปิดสิ้นวัน</h2><p>ปิดแล้ว ${closed.length} วัน เงินไม่ตรง ${off.length} วัน${off.length?` รวม <b class="${net<0?'red':''}">${gapText(net)}</b>`:''}${miss.length?` · ลืมปิด ${miss.length} วัน`:''}</p><div class="cols">${[...off,...miss].sort().reverse().slice(0,31).map(d=>{const c=C.get(d);return `<button class="line" data-a="openDay" data-v="${d}"><span class="grow">${fmt(d,{weekday:'short',day:'numeric',month:'short'})}${c?.note?`<div class="dim">${h(c.note)}</div>`:''}</span><b class="num ${c?.diff<0?'red':''}">${c?gapText(c.diff):'ลืมปิด'}</b></button>`}).join('')}</div></section>`}
