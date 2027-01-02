'use strict';
// ข้อมูลกลางบน Firestore: spaces/{SPACE}/{dishes,addons,meta,orders}
// ข้อมูลขายจริงอยู่ที่ spaces/trial เพราะร้านใช้ต่อจากช่วงทดลองโดยไม่ย้ายข้อมูล ห้ามเปลี่ยนชื่อนี้
// โฟลเดอร์ /next/ สำหรับทดลองเวอร์ชันหน้า ใช้ข้อมูลแยก
const TRIAL=location.pathname.includes('/next/'), SPACE=TRIAL?'next':'trial';
const day=(d=new Date())=>[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
// cart.date มีค่าเฉพาะตอนคีย์บิลย้อนหลัง
const emptyCart=()=>({table:'',note:'',allergy:'',lines:[]});
let S={dishes:[],addons:[],tables:10,pin:'',out:{day:'',ings:[],dishes:[]}}, O=[], online=false, pendingWrites=false;

/* เฉพาะเครื่องนี้: ตะกร้าที่ยังไม่ส่ง รหัสเครื่อง เลขบิลล่าสุด โหมดจอครัว */
const LKEY='wtl2-'+SPACE;
let L={cart:emptyCart(),dev:'',seq:{day:'',n:0},kitchen:false};
try{L={...L,...JSON.parse(localStorage.getItem(LKEY)||'{}')}}catch(e){console.error(e)}
const keep=()=>{try{localStorage.setItem(LKEY,JSON.stringify(L))}catch(e){console.error(e);toast('เครื่องนี้เก็บข้อมูลไม่ได้ ออเดอร์ที่ยังไม่ส่งจะหายเมื่อปิดแอป')}};

let fs=null, auth=null;
const col=n=>fs.collection('spaces').doc(SPACE).collection(n), DEL=()=>firebase.firestore.FieldValue.delete();
function connect(){
  firebase.initializeApp(FB);auth=firebase.auth();fs=firebase.firestore();fs.settings({ignoreUndefinedProperties:true,merge:true});
  if(FB.emulator){auth.useEmulator('http://127.0.0.1:9099',{disableWarnings:true});fs.useEmulator('127.0.0.1',8080)}
  // เก็บสำเนาในเครื่อง: เปิดแอปและจดออเดอร์ได้ตอนไม่มีเน็ต แล้วส่งเองเมื่อเน็ตกลับมา
  return fs.enablePersistence({synchronizeTabs:true}).catch(e=>{console.error(e);bar('store','เครื่องนี้ทำงานตอนไม่มีเน็ตไม่ได้ ใช้ Chrome หรือ Edge แบบปกติ (ไม่ใช่โหมดไม่ระบุตัวตน)')});
}
// ไม่ await: ตอนไม่มีเน็ตงานจะรอในคิวของเครื่อง หน้าจออัปเดตทันทีจากสำเนาในเครื่อง
const write=fn=>{const b=fs.batch();fn(b);b.commit().catch(e=>{console.error(e);toast(e.code==='permission-denied'?'บันทึกไม่ได้ บัญชีนี้ไม่มีสิทธิ์':'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง')})};
const patchOrder=(id,f)=>write(b=>b.update(col('orders').doc(id),f));
// รายการในบิลเก็บเป็น map เพื่อให้ครัวเปลี่ยนสถานะพร้อมกับที่อีกเครื่องสั่งเพิ่มได้โดยไม่ทับกัน
const toMap=ls=>Object.fromEntries(ls.map((l,i)=>[l.id,{...l,i:l.i??i}]));
const fromDoc=d=>{const o=d.data();return {...o,id:d.id,lines:Object.values(o.lines||{}).sort((a,b)=>a.b-b.b||a.i-b.i)}};

let subs=[], daySub=null, subDay='', parts={open:[],today:[]}, got={}, onReady=()=>{};
const ok=()=>{if(got.dishes&&got.addons&&got.set&&got.open&&got.today&&!got.done){got.done=1;onReady(true)}};
function mergeOrders(){O=[...new Map([...parts.open,...parts.today].map(o=>[o.id,o])).values()].sort((a,b)=>a.at-b.at)}
const fail=e=>{console.error(e);bar('perm',e.code==='permission-denied'?'บัญชีนี้ไม่มีสิทธิ์ใช้ข้อมูลร้าน ตรวจ UID ใน Firestore Rules':'อ่านข้อมูลกลางไม่ได้: '+e.code)};
function subscribeDay(){daySub?.();subDay=day();daySub=col('orders').where('day','==',subDay).onSnapshot(s=>{parts.today=s.docs.map(fromDoc);got.today=1;mergeOrders();ok();changed()},fail)}
// เรียก ready(true) เมื่อมีข้อมูลร้านแล้ว, ready(false) เมื่อเซิร์ฟเวอร์ยืนยันว่ายังว่าง
function subscribe(ready){
  stop();got={};onReady=ready;
  const list=(n,k)=>col(n).onSnapshot(s=>{S[k]=s.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>a.ord-b.ord);got[k]=1;ok();changed()},fail);
  subs=[list('dishes','dishes'),list('addons','addons'),
    col('meta').doc('settings').onSnapshot(d=>{if(d.exists){const c=d.data().cleared||0;if(got.set&&c!==cleared)forget();cleared=c;Object.assign(S,{tables:d.data().tables,pin:d.data().pin||''});got.set=1;ok();changed()}else if(!d.metadata.fromCache){got.done=0;ready(false)}},fail),
    col('meta').doc('stock').onSnapshot(d=>{S.out=d.data()||{day:'',ings:[],dishes:[]};changed()},fail),
    col('orders').where('status','==','open').onSnapshot({includeMetadataChanges:true},s=>{
      const back=!online;online=!s.metadata.fromCache;if(back&&online&&live&&view==='stats'&&St.err)goStats();pendingWrites=s.metadata.hasPendingWrites;
      bar('net',got.done&&!online?'ไม่ได้เชื่อมต่อเน็ต ออเดอร์เก็บในเครื่องนี้ก่อน ครัวและเครื่องอื่นจะยังไม่เห็น':'');
      parts.open=s.docs.map(fromDoc);got.open=1;mergeOrders();ok();changed()},fail)];
  subscribeDay();
}
function stop(){subs.forEach(f=>f());daySub?.();subs=[];daySub=null}
const pastDay=async d=>(await col('orders').where('day','==',d).get()).docs.map(fromDoc).sort((a,b)=>a.at-b.at);

// รหัสเครื่อง A, B, C… แจกครั้งแรกที่ล็อกอิน เพื่อให้เลขบิลไม่ซ้ำแม้ออกตอนไม่มีเน็ต
async function claimDevice(){
  if(L.dev)return;
  const ref=col('meta').doc('devices'),n=await fs.runTransaction(async t=>{const d=await t.get(ref),n=(d.data()?.n||0)+1;t.set(ref,{n});return n});
  let s='';for(let k=n;k>0;k=Math.floor((k-1)/26))s=String.fromCharCode(65+(k-1)%26)+s;
  L.dev=s;keep();
}
// เมื่อมีเครื่องใดล้างหรือกู้คืนข้อมูล ทุกเครื่องต้องทิ้งสรุปยอดที่จำไว้
let cleared=0;
let gen=0;
const wipe=()=>{rolled=from0='';D.clear();B.clear();C.clear();backLoaded=false};
const forget=()=>{gen++;wipe();if(live&&view==='stats')goStats()};
const salesDocs=async()=>{const [orders,daily,back,close]=await Promise.all(['orders','daily','back','close'].map(n=>col(n).get({source:'server'})));return {orders:orders.docs,daily:daily.docs,back:back.docs,close:close.docs}};
// ลบเฉพาะรายการที่อ่านและสำรองไว้แล้ว บิลที่เข้ามาระหว่างยืนยันจึงไม่หายโดยไม่มีสำรอง
async function clearSales({orders,daily,back,close}){
  await col('meta').doc('stats').delete();const ds=[...orders,...daily,...back,...close];
  for(let i=0;i<ds.length;i+=400){const b=fs.batch();ds.slice(i,i+400).forEach(d=>b.delete(d.ref));await b.commit()}
  await col('meta').doc('settings').update({cleared:Date.now()});forget();
}
// แทนเมนูทั้งชุด และเพิ่ม/ทับบิลตามรหัส บิลอื่นที่มีอยู่ไม่ถูกลบ
async function importData({state,orders}){
  const ops=[],ids=k=>new Set(state[k].map(x=>x.id));
  for(const k of['dishes','addons']){const keepIds=ids(k);(await col(k).get({source:'server'})).docs.forEach(d=>{if(!keepIds.has(d.id))ops.push(b=>b.delete(d.ref))});
    state[k].forEach(({id,...x},i)=>ops.push(b=>b.set(col(k).doc(id),{...x,ord:i})))}
  orders.forEach(({id,...o})=>ops.push(b=>b.set(col('orders').doc(id),{...o,lines:toMap(o.lines)})));
  for(let i=0;i<ops.length;i+=400){const b=fs.batch();ops.slice(i,i+400).forEach(f=>f(b));await b.commit()}
  await col('meta').doc('stats').delete(); // บิลที่นำเข้าอาจเป็นวันเก่า ให้คำนวณสรุปใหม่ทั้งหมด
  forget();
  // เขียนตัวนี้ท้ายสุด เครื่องอื่นจึงเริ่มใช้ได้เมื่อข้อมูลครบแล้วเท่านั้น
  await col('meta').doc('settings').set({tables:state.tables,pin:state.pin||S.pin||'',cleared:Date.now()});
}
// อ่านข้อมูลเวอร์ชัน 1.1 ที่อยู่ในเครื่องนี้ (อ่านอย่างเดียว) คืน null ถ้าไม่มี
const readV1=()=>new Promise(ok=>{
  const r=indexedDB.open('wangtalay');
  r.onupgradeneeded=()=>r.transaction.abort(); // ไม่เคยใช้ 1.1 ในเครื่องนี้ อย่าสร้างฐานเปล่าทิ้งไว้
  r.onerror=()=>ok(null);
  r.onsuccess=()=>{const d=r.result;try{const t=d.transaction(['kv','orders']),a=t.objectStore('kv').get('state'),b=t.objectStore('orders').getAll();
    t.oncomplete=()=>{d.close();ok(a.result?{app:'wangtalay',v:1,at:Date.now(),state:a.result,orders:b.result}:null)};t.onerror=()=>{d.close();ok(null)}}catch{d.close();ok(null)}};
});
