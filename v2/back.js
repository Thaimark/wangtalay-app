'use strict';
/* ข้อมูลย้อนหลัง: back/{YYYY-MM หรือ YYYY-MM-DD} หนึ่งช่วงเวลาต่อหนึ่งเอกสาร นำเข้าช่วงเดิมซ้ำจะแทนที่ ไม่บวกซ้ำ */
const MON=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
let B=new Map(), backLoaded=false;
async function loadBack(){if(backLoaded)return;await loadClose();B=new Map((await col('back').get({source:'server'})).docs.map(d=>[d.id,d.data()]));backLoaded=true}
const pName=k=>{const [y,m,d]=k.split('-').map(Number);return (d?d+' ':'')+MON[m-1]+' '+(y+543)};
const monthEnd=k=>range('month',k+'-01')[1];
// แปลงเป็นรูปแบบเดียวกับสรุปรายวัน ไม่มีจำนวนบิลและเวลา
function backSum(k){const b=B.get(k),r=blank(k);if(!b)return r;r.sum=r.back=b.sum;r.pay.none=b.sum;r.partial=b.partial?1:0;r.ings={...b.ings};
  for(const [id,i]of Object.entries(b.items)){up(r.cats,i.cat,i.a);up(r.ch,i.cat===FRESH?FRESH:'ไม่ระบุช่องทาง',i.a);r.items[id]={n:dishOf(id)?.name||i.n,c:0,q:i.q,kg:i.kg,a:i.a}}return r}
const monthsIn=(a,b)=>[...B.keys()].filter(k=>k.length===7&&k+'-01'>=a&&monthEnd(k)<=b);
const hidden=(a,b)=>[...B.keys()].filter(k=>k.length===7&&k+'-01'<=b&&monthEnd(k)>=a&&!(k+'-01'>=a&&monthEnd(k)<=b));
const pool=(a,b)=>addUp([...daysOf(a,b).map(one),...monthsIn(a,b).map(backSum)]);

/* ---------- อ่านไฟล์ .csv และ .xlsx ---------- */
function parseCsv(t){t=t.replace(/^\ufeff/,'');const first=t.split(/\r?\n/,1)[0],sep=['\t',';',','].find(s=>first.includes(s))||',';const rows=[[]];let f='',quoted=false;
  for(let i=0;i<t.length;i++){const c=t[i];if(quoted){if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else quoted=false}else f+=c}else if(c==='"')quoted=true;else if(c===sep){rows.at(-1).push(f);f=''}else if(c==='\n'){rows.at(-1).push(f.replace(/\r$/,''));f='';rows.push([])}else f+=c}
  rows.at(-1).push(f);return rows}
async function parseXlsx(buf){ // อ่านเฉพาะแผ่นแรก
  const v=new DataView(buf),u=new Uint8Array(buf),td=new TextDecoder();let e=u.length-22;while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw Error('zip');
  const ent={};for(let i=0,p=v.getUint32(e+16,true);i<v.getUint16(e+10,true);i++){const n=v.getUint16(p+28,true);ent[td.decode(u.subarray(p+46,p+46+n))]={m:v.getUint16(p+10,true),s:v.getUint32(p+20,true),o:v.getUint32(p+42,true)};p+=46+n+v.getUint16(p+30,true)+v.getUint16(p+32,true)}
  const xml=async n=>{const x=ent[n];if(!x)return null;const s=x.o+30+v.getUint16(x.o+26,true)+v.getUint16(x.o+28,true),raw=u.subarray(s,s+x.s);
    return new DOMParser().parseFromString(x.m?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text():td.decode(raw),'text/xml')};
  const all=(n,t)=>n?[...n.getElementsByTagNameNS('*',t)]:[],txt=n=>all(n,'t').filter(t=>t.parentNode.localName!=='rPh').map(t=>t.textContent).join('');
  const ss=all(await xml('xl/sharedStrings.xml'),'si').map(txt),sheet=await xml(ent['xl/worksheets/sheet1.xml']?'xl/worksheets/sheet1.xml':Object.keys(ent).filter(n=>/^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0]);
  return all(sheet,'row').map(r=>{const o=[];all(r,'c').forEach(c=>{const i=[...(c.getAttribute('r')||'').replace(/\d/g,'')].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)-1,t=c.getAttribute('t'),val=all(c,'v')[0]?.textContent??'';o[i<0?o.length:i]=t==='s'?ss[val]:t==='inlineStr'?txt(c):val});return Array.from(o,x=>x??'')})}
async function readSheet(f){const buf=await f.arrayBuffer();if(new Uint8Array(buf,0,2).join()==='80,75')return parseXlsx(buf);
  try{return parseCsv(new TextDecoder('utf-8',{fatal:true}).decode(buf))}catch{return parseCsv(new TextDecoder('windows-874').decode(buf))}} // Excel ไทยบันทึก CSV เป็นรหัสเก่า

/* ---------- แบบฟอร์มและการแปลง ---------- */
function template(periods){
  const rows=[['รหัส (ห้ามแก้)','เมนู','หน่วย',...periods.flatMap(k=>[pName(k)+' จำนวน',pName(k)+' ยอดเงิน'])]],pad=periods.flatMap(()=>['','']);
  for(const d of S.dishes){if(d.vs.length>1)rows.push([d.id,d.name+' (รวมทุกแบบ)',d.kg?'กก.':'จาน',...pad]);d.vs.forEach(v=>rows.push([v.id,[d.name,v.label].filter(Boolean).join(' '),d.kg?'กก.':'จาน',...pad]))}
  return '\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')}
function parseBack(rows){
  const H=rows.findIndex(r=>String(r[0]).startsWith('รหัส')),bad=[],out={};if(H<0)return {out,bad:['ไม่พบหัวตาราง "รหัส" ใช้แบบฟอร์มที่ดาวน์โหลดจากแอป']};
  const re=new RegExp(`^(?:(\\d{1,2}) +)?(${MON.map(m=>m.replaceAll('.','\\.')).join('|')}) +(\\d{4}) +(จำนวน|ยอดเงิน)$`);
  const cols=rows[H].map((x,i)=>{const m=re.exec(String(x).trim());if(!m){if(i>2&&String(x).trim())bad.push(`หัวคอลัมน์ "${x}" อ่านไม่ได้`);return null}
    const y=+m[3]>2400?m[3]-543:+m[3],k=`${y}-${String(MON.indexOf(m[2])+1).padStart(2,'0')}`+(m[1]?'-'+m[1].padStart(2,'0'):'');
    if(m[1]&&day(toDate(k))!==k||(m[1]?k>=day():k>day().slice(0,7))){bad.push(`"${x}" ไม่ใช่ช่วงเวลาที่ผ่านมาแล้ว`);return null}return {k,q:m[4]==='จำนวน'}});
  const num=s=>{s=digits(s??'');if(!s)return null;const n=Number(s);return Number.isFinite(n)&&n>=0?n:undefined};
  for(const r of rows.slice(H+1)){const code=String(r[0]??'').trim(),name=String(r[1]??'').trim();if(!code&&!name)continue;
    const d=S.dishes.find(d=>d.id===code||d.vs.some(v=>v.id===code)),v=d?.vs.find(v=>v.id===code)||(d?.vs.length===1?d.vs[0]:null),got={};
    cols.forEach((c,i)=>{if(!c)return;const n=num(r[i]);if(n===undefined)bad.push(`${name} ${pName(c.k)}: "${r[i]}" ไม่ใช่ตัวเลข`);else if(n!==null)(got[c.k]??={})[c.q?'q':'a']=n});
    for(const [k,{q=0,a}]of Object.entries(got)){if(!q&&!a)continue;
      if(!d&&!name){bad.push(`รหัส ${code} ไม่มีในเมนู และไม่ได้ใส่ชื่อ`);break}
      if(a===undefined&&!v?.price){bad.push(`${name} ${pName(k)}: ต้องใส่ยอดเงิน เพราะ${d?'แถวนี้มีหลายราคาหรือยังไม่มีราคา':'ไม่มีเมนูนี้ในแอปแล้ว'}`);continue}
      const money=Math.round(a??q*v.price),id=d?.id||'x:'+name,o=out[k]??={items:{},ings:{},sum:0,est:0,estKg:0},it=o.items[id]??={n:d?.name||name,cat:d?.cat||'เมนูเก่า',q:0,kg:0,a:0};
      if(d?.kg){const g=q||(v?.price?kgOf(money,v.price):0);if(!q)o.estKg+=g;it.kg=Math.round((it.kg+g)*1000)/1000}else it.q+=q;it.a+=money;up(o.ings,v?meat(v.ing):'ไม่ได้แยก',money);o.sum+=money;if(a===undefined)o.est+=money}}
  return {out,bad}}
// ช่วงที่มียอดจากแหล่งอื่นอยู่แล้ว ถ้าบวกรวมอาจนับซ้ำ
async function overlaps(keys){await need([...keys.map(k=>k.length===7?k+'-01':k)].sort()[0]);if(St.err)throw Error('offline');
  return keys.filter(k=>k.length===7?daysOf(k+'-01',monthEnd(k)<day()?monthEnd(k):day()).some(d=>real(d).sum>0||B.has(d)||keys.includes(d)):real(k).sum>0||B.has(k.slice(0,7))||keys.includes(k.slice(0,7)))}
let I=null;
async function importBack(f){
  if(!online)return toast('ต้องต่อเน็ตก่อนนำเข้าข้อมูล');
  let r;try{r=parseBack(await readSheet(f))}catch(e){console.warn(e);return toast('อ่านไฟล์ไม่ได้ ใช้ไฟล์ .xlsx หรือ .csv จากแบบฟอร์มของแอป')}
  const keys=Object.keys(r.out).sort();let over=[];try{if(keys.length)over=await overlaps(keys)}catch{return toast('ตรวจข้อมูลเดิมไม่ได้ ตรวจเน็ตแล้วลองใหม่')}
  I={...r,keys,over};const sum=ks=>ks.reduce((n,k)=>n+r.out[k].sum,0),est=keys.reduce((n,k)=>n+r.out[k].est,0),estKg=keys.reduce((n,k)=>n+r.out[k].estKg,0),same=keys.filter(k=>B.has(k)),clean=keys.filter(k=>!over.includes(k)),li=(a,n=8)=>`<ul>${a.slice(0,n).map(x=>`<li>${h(x)}</li>`).join('')}${a.length>n?`<li>และอีก ${a.length-n} รายการ</li>`:''}</ul>`;
  form('ตรวจก่อนนำเข้า',`${keys.length?`<p>${keys.length} ช่วง (${pName(keys[0])} ถึง ${pName(keys.at(-1))}) ยอดรวม <b class="num">${baht(sum(keys))}</b></p>`:'<p>ไม่พบตัวเลขที่นำเข้าได้</p>'}
  ${est?`<p class="dim">ในนี้ ${baht(est)} เป็นยอดประมาณ คิดจากราคาปัจจุบัน เพราะไม่ได้ใส่ยอดเงิน</p>`:''}${estKg?`<p class="dim">ในนี้ ${estKg.toLocaleString('th-TH',{maximumFractionDigits:2})} กก. เป็นน้ำหนักประมาณ คิดจากยอดเงินหารราคาต่อ กก. ปัจจุบัน</p>`:''}${same.length?`<p class="dim">${same.length} ช่วงเคยนำเข้าแล้ว จะถูกแทนที่ด้วยไฟล์นี้</p>`:''}
  ${r.bad.length?`<div class="need"><b class="red">${r.bad.length} จุดที่ต้องแก้ในไฟล์ก่อน</b>${li(r.bad)}</div>`:''}
  ${over.length?`<div class="need"><b class="red">${over.length} ช่วงมียอดอยู่ในระบบแล้ว อาจนับซ้ำ</b>${li(over.map(k=>`${pName(k)} (ในไฟล์ ${baht(r.out[k].sum)})`))}<p>เลือก "รวมทั้งหมด" เฉพาะเมื่อแน่ใจว่าเป็นคนละยอดกัน</p></div>`:''}`,
  r.bad.length||!keys.length?'':over.length?`<button type="button" class="bad grow" data-a="doImport" data-v="all">รวมทั้งหมด</button>${clean.length?`<button type="button" class="go grow" data-a="doImport" data-v="clean">ข้ามช่วงที่ซ้ำ</button>`:''}`:'<button type="button" class="go grow" data-a="doImport" data-v="all">นำเข้า</button>')}
function backMenu(){
  const ks=[...B.keys()].sort().reverse(),y=new Date().getFullYear(),now=day().slice(0,7),yest=plus(day(),-1);
  form('ข้อมูลย้อนหลัง',`<h3>คีย์ทีละบิล</h3><p class="dim">สำหรับบิลที่ลืมลงไม่กี่ใบ</p><div class="row"><input id="bkday" type="date" max="${yest}" value="${yest}" aria-label="วันที่ของบิล" style="flex:1"><button type="button" class="go" data-a="backBill">เริ่มคีย์บิล</button></div>
  <h3>นำเข้าจาก Excel</h3><p class="dim">1. ดาวน์โหลดแบบฟอร์ม 2. กรอกจำนวนที่ขายและยอดเงิน เว้นช่องที่ไม่มีได้ ของชั่งใส่แค่กิโลหรือแค่ยอดเงินก็ได้ 3. นำเข้าไฟล์ เมนูที่เลิกขายแล้วให้เพิ่มแถวใหม่ เว้นรหัส และใส่ชื่อกับยอดเงิน</p>
  <div class="row"><select id="bkyear" aria-label="ปีของแบบฟอร์มรายเดือน" style="flex:1">${[y,y-1,y-2].map(x=>`<option value="${x}"${x===y-1?' selected':''}>รายเดือน ปี ${x+543}</option>`).join('')}</select><button type="button" data-a="bkTpl" data-v="year">ดาวน์โหลด</button></div>
  <div class="row" style="margin-top:8px"><input id="bkmonth" type="month" max="${now}" value="${plus(now+'-01',-1).slice(0,7)}" aria-label="เดือนของแบบฟอร์มรายวัน" style="flex:1"><button type="button" data-a="bkTpl" data-v="month">รายวัน</button></div>
  <button type="button" class="go full" style="margin-top:10px" data-a="bkPick">นำเข้าไฟล์ที่กรอกแล้ว</button><input id="bkfile" type="file" accept=".xlsx,.csv" hidden>
  <h3>นำเข้าแล้ว</h3>${ks.length?ks.map(k=>`<div class="line"><span class="grow"><b>${pName(k)}</b><div class="dim">${baht(B.get(k).sum)}${B.get(k).est?' มียอดประมาณ':''}</div></span><label class="row"><input type="checkbox" data-c="partial" data-v="${k}"${B.get(k).partial?' checked':''}>ไม่ครบ</label><button type="button" class="flat bad" data-a="bkDel" data-v="${k}" aria-label="ลบ ${pName(k)}">ลบ</button></div>`).join(''):'<p class="dim">ยังไม่มี</p>'}`,'')}
const saveFile=(name,text)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/csv'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)};

/* ---------- บิลย้อนหลังทีละใบ ---------- */
// แก้บิลของวันเก่าและสรุปยอดวันนั้นพร้อมกันในครั้งเดียว ยอดจึงไม่คลาดจากบิล
async function rewriteDay(d,fn){const os=(await col('orders').where('day','==',d).get({source:'server'})).docs.map(fromDoc),b=fs.batch(),next=fn(os,b),r=summarize(d,next);b.set(col('daily').doc(d),r);await b.commit();D.set(d,r)}
async function backBillSave(pay){const c=L.cart,d=c.date,got=readPrice($('#bkgot').value);if(!got)return badField($('#bkgot'),'ใส่ยอดที่รับจริงเป็นตัวเลข');if(!online||!L.dev)return toast('ต้องต่อเน็ตก่อนบันทึกบิลย้อนหลัง');
  const at=toDate(d).getTime()+432e5,ls=c.lines.map((l,i)=>({...l,cat:dishOf(l.dish)?.cat||'',b:at,i,st:2})),btns=dlg.querySelectorAll('.foot button');btns.forEach(x=>x.disabled=true);
  try{let n;await rewriteDay(d,(os,b)=>{n=1+Math.max(0,...os.filter(o=>o.back&&o.dev==='ย'+L.dev).map(o=>o.no));const o={dev:'ย'+L.dev,no:n,day:d,at,table:c.table,status:'paid',paidAt:Date.now(),got,back:true,allergy:'',notes:c.note.trim()?{[at]:c.note.trim()}:{},lines:toMap(ls),...(pay==='none'?{}:{pay})};b.set(col('orders').doc(uid()),o);return [...os,{...o,lines:ls}]});
    L.cart={...emptyCart(),date:d,table:c.table};keep();dlg.close();render();toast(`บันทึกบิลวันที่ ${fmt(d,{day:'numeric',month:'short',year:'2-digit'})} แล้ว (#ย${L.dev}${n})`)}
  catch(e){console.error(e);btns.forEach(x=>x.disabled=false);toast('บันทึกไม่สำเร็จ ตรวจเน็ตแล้วลองใหม่ รายการยังอยู่')}}
function backPay(){const c=L.cart,t=total(c.lines);form('บันทึกบิลย้อนหลัง',`<p>${fmt(c.date,{weekday:'long',day:'numeric',month:'long',year:'numeric'})} · ${h(c.table)}</p><label class="field"><span>ยอดที่รับจริง (ราคาปัจจุบันรวม ${baht(t)})</span><input id="bkgot" inputmode="numeric" value="${t}"></label><p class="dim">ถ้าตอนนั้นราคาต่างจากตอนนี้ ให้แก้เป็นยอดตามบิลกระดาษ</p>`,
  Object.entries({cash:'เงินสด',transfer:'โอน',none:'ไม่ทราบ'}).map(([k,n])=>`<button type="button" class="${k==='cash'?'go ':''}grow" data-a="backSave" data-v="${k}">${n}</button>`).join(''))}

