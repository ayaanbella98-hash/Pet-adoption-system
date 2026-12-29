const hex=buffer=>Array.from(new Uint8Array(buffer),c=>c.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const enc=new TextEncoder();
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',enc.encode(value)));
async function hashPassword(pass,salt){
 const key=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:100000,hash:'SHA-512'},key,256));
}

const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store'}});
const bad=(error,status=400)=>json({error},status);
const ok=()=>json({ok:true});
const denied=()=>bad('Permission denied.',403);
const conflict=()=>bad('This record has changed or already exists. Refresh and check its status.',409);
const changed=result=>result.meta.changes?ok():conflict();
const str=(s,max)=>typeof s==='string'&&s.trim().length<=max?s.trim():'';
const reserved="SELECT pet FROM requests WHERE status IN ('Approved','Adopted')";
const pending="SELECT pet FROM requests WHERE status IN ('Pending','Approved')";
const timestamp=()=>new Date().toISOString();
async function session(db,id){
 const token=random();
 await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await digest(token),id,Date.now()+86400000).run();
 return json({token});
}
async function access(db,action,d,env,ip){
 const email=str(d.email,150).toLowerCase(),pass=d.password;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof pass!=='string'||pass.length>128||pass.length<10||!/[a-zA-Z]/.test(pass))return bad('Use an email and a password of 10–128 characters including letters.');
 const bucket=Math.floor(Date.now()/600000);
 await db.batch([db.prepare("DELETE FROM limits_ph WHERE expires<=?").bind(bucket),db.prepare("DELETE FROM sessions WHERE expires<=?").bind(Date.now())]);
 for(const [k,cap] of [[email,15],[ip,100]]){
  const hit=await db.prepare('INSERT INTO limits_ph VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits').bind(await digest(k+':'+bucket),bucket+1).first();
  if(hit.hits>cap)return bad('Too many attempts. Try again in 10 minutes.',429);
 }
 if(action==='login'){
  const u=await db.prepare('SELECT * FROM members WHERE email=?').bind(email).first();
  const hash=await hashPassword(pass,u?.salt||random());
  if(!u||u.secret!==hash)return bad('Email or password incorrect.',403);
  return session(db,u.id);
 }
 const name=str(d.name,60),setup=action==='setup';
 if(name.length<2)return bad('Enter your full name.');
 if(setup&&(!env.SETUP_DIGEST||await digest(str(d.key,100))!==env.SETUP_DIGEST))return bad('Invalid setup code.',403);
 const id=crypto.randomUUID(),salt=random();
 const result=await db.prepare('INSERT OR IGNORE INTO members VALUES(?,?,?,?,?,?)').bind(id,name,email,salt,await hashPassword(pass,salt),setup?'manager':'adopter').run();
 if(!result.meta.changes)return bad('Email or manager account already registered. Sign in instead.',409);
 return session(db,id);
}
async function state(db,u){
 if(!(await db.prepare('SELECT id FROM animals LIMIT 1').first())){
  await db.batch(pets.map((p,i)=>db.prepare('INSERT OR IGNORE INTO animals(id,name,species,breed,months,sex,area,story,photo) VALUES(?,?,?,?,?,?,?,?,?)').bind(i+1,...p,'/static/'+(i+1)+'.webp')));
 }
 const id=u?.id||'',staff=Number(!!u&&u.role!=='adopter');
 const [list,apps,people]=await db.batch([
  db.prepare(`SELECT a.id,name,species,breed,months,sex,area,story,hidden,
   CASE WHEN photo LIKE '/static/%' THEN photo ELSE '/photo/'||a.id||'/' END AS photo,
   CASE WHEN hidden=1 THEN 'Hidden' ELSE COALESCE((SELECT CASE status WHEN 'Approved' THEN 'Reserved' ELSE 'Adopted' END FROM requests WHERE pet=a.id AND status IN ('Approved','Adopted')),'Available') END AS status,
   EXISTS(SELECT 1 FROM saved WHERE pet=a.id AND member=?) AS saved
   FROM animals a WHERE hidden=0 OR ?=1 OR EXISTS(SELECT 1 FROM requests WHERE pet=a.id AND applicant=?) ORDER BY CASE WHEN a.id>9 THEN -a.id ELSE a.id END`).bind(id,staff,id),
  db.prepare('SELECT r.*,m.name,m.email FROM requests r JOIN members m ON m.id=r.applicant WHERE ?=1 OR applicant=? ORDER BY updated DESC,id DESC').bind(staff,id),
  db.prepare('SELECT id,name,email,role FROM members WHERE ?=1 ORDER BY name').bind(Number(u?.role==='manager'))
 ]);
 return json({user:u||null,pets:list.results,apps:apps.results,people:people.results});
}
async function mutate(db,u,action,d){
 const staff=u.role!=='adopter',id=Number(d.id),now=timestamp();
 if(action==='role'){
  if(u.role!=='manager'||!['staff','adopter'].includes(d.role))return denied();
  return changed(await db.prepare(`UPDATE members SET role=? WHERE id=? AND role<>'manager' AND NOT EXISTS(SELECT 1 FROM requests WHERE applicant=members.id AND status IN ('Pending','Approved'))`).bind(d.role,String(d.id)).run());
 }
 if(action==='add'||action==='edit'){
  if(!staff)return denied();
  const info=[str(d.name,45),d.species,str(d.breed,60),Number(d.months),d.sex,str(d.area,70),str(d.story,900)];
  if(!info.every(Boolean)||!['Dog','Cat','Rabbit'].includes(d.species)||!['Male','Female'].includes(d.sex)||!Number.isInteger(info[3])||info[3]<1||info[3]>480)return bad('Check pet details.');
  const img=str(d.photo,280000);
  if((img&&!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(img))||(!img&&action==='add'))return bad('Upload a smaller photo.');
  if(action==='add')return changed(await db.prepare('INSERT INTO animals(name,species,breed,months,sex,area,story,photo) VALUES(?,?,?,?,?,?,?,?)').bind(...info,img).run());
  if(!Number.isSafeInteger(id))return bad('Invalid pet.');
  return changed(await db.prepare(`UPDATE animals SET name=?,species=?,breed=?,months=?,sex=?,area=?,story=?,photo=coalesce(nullif(?,''),photo) WHERE id=? AND id NOT IN (${reserved})`).bind(...info,img,id).run());
 }
 if(!Number.isSafeInteger(id)||id<1)return bad('Invalid record.');
 if(action==='hide'||action==='restore'){
  if(!staff)return denied();
  return changed(await db.prepare(`UPDATE animals SET hidden=? WHERE id=? AND id NOT IN (${pending}) AND id NOT IN (${reserved})`).bind(Number(action==='hide'),id).run());
 }
 if(action==='save'||action==='unsave'){
  if(u.role!=='adopter')return denied();
  if(action==='save')await db.prepare('INSERT OR IGNORE INTO saved SELECT ?,id FROM animals WHERE id=? AND hidden=0').bind(u.id,id).run();
  else await db.prepare('DELETE FROM saved WHERE member=? AND pet=?').bind(u.id,id).run();
  return ok();
 }
 if(action==='apply'){
  if(staff)return denied();
  const phone=str(d.phone,20).replace(/[\s-]/g,''),reason=str(d.reason,900),home=str(d.home,40);
  if(!/^\+?\d{7,15}$/.test(phone)||reason.length<10||!home)return bad('Provide a phone number, home type and care plan (at least 10 characters).');
  return changed(await db.prepare(`INSERT INTO requests(pet,applicant,phone,home,reason,status,created,updated) SELECT id,?,?,?,?,'Pending',?,? FROM animals WHERE id=? AND hidden=0 AND id NOT IN (${reserved}) AND EXISTS(SELECT 1 FROM members WHERE id=? AND role='adopter')`).bind(u.id,phone,home,reason,now,now,id,u.id).run());
 }
 if(action==='book'||action==='unbook'){
  const visit=action==='book'?str(d.visit,16):null;
  if(action==='book'){
   const slot=Date.parse(visit+':00+03:00'),time=Date.now();
   if(!/^\d{4}-\d{2}-\d{2}T(09|1[0-6]):(00|30)$/.test(visit)||!Number.isFinite(slot)||
      new Date(slot+10800000).toISOString().slice(0,16)!==visit||slot<=time||slot>time+30*86400000)
     return bad('Choose a future half-hour slot from 09:00 to 16:30 within 30 days.');
  }
  try{
   return changed(await db.prepare("UPDATE requests SET visit=?,updated=? WHERE id=? AND status='Approved' AND (applicant=? OR ?=1) AND coalesce(visit,'')=?").bind(visit,now,id,u.id,Number(staff),str(d.previous,16)).run());
  }catch(e){
   if(/unique constraint/i.test(String(e)))return bad('That slot is booked. Please choose another time.',409);
   throw e;
  }
 }
 if(action==='withdraw')return changed(await db.prepare("UPDATE requests SET status='Withdrawn',visit=NULL,updated=?,note='' WHERE id=? AND applicant=? AND status IN ('Pending','Approved')").bind(now,id,u.id).run());
 if(!staff)return denied();
 const note=str(d.note,500);
 if(action==='approve'||action==='decline'){
  if(!note)return bad('Add a message for the applicant.');
  return changed(await db.prepare(`UPDATE requests SET status=?,note=?,updated=? WHERE id=? AND applicant<>? AND status='Pending' ${action==='approve'?'AND pet NOT IN ('+reserved+')':''}`).bind(action==='approve'?'Approved':'Declined',note,now,id,u.id).run());
 }
 if(action==='complete'){
  const [r]=await db.batch([
   db.prepare("UPDATE requests SET status='Adopted',visit=NULL,updated=? WHERE id=? AND status='Approved' AND applicant<>?").bind(now,id,u.id),
   db.prepare("UPDATE requests SET status='Declined',note='This pet has been adopted by another family.',updated=? WHERE status='Pending' AND pet=(SELECT pet FROM requests WHERE id=? AND status='Adopted')").bind(now,id)
  ]);
  return changed(r);
 }
 return bad('Unknown action.',404);
}
async function handle(req,env){
 const {pathname:path,origin}=new URL(req.url),db=env.DB;
 if(req.method==='GET'){
  if(path==='/')return new Response(html,{headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-cache','content-security-policy':"default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'"}});
  if(Object.hasOwn(assets,path)){
   const [type,data]=assets[path];
   return new Response(Uint8Array.from(atob(data),c=>c.charCodeAt(0)),{headers:{'content-type':type,'cache-control':'no-cache'}});
  }
  if(/^\/photo\/\d+\/$/.test(path)){
   const r=await db.prepare('SELECT photo FROM animals WHERE id=? AND hidden=0').bind(Number(path.split('/')[2])).first();
   if(r?.photo.startsWith('data:'))return new Response(Uint8Array.from(atob(r.photo.split(',')[1]),c=>c.charCodeAt(0)),{headers:{'content-type':'image/jpeg','x-content-type-options':'nosniff','cache-control':'no-store'}});
  }
  return bad('Not found',404);
 }
 if(req.method!=='POST'||req.headers.get('origin')!==origin||req.headers.get('x-paw')!=='1')return denied();
 const action=path.match(/^\/api\/([a-z]+)\/$/)?.[1];
 if(!action||Number(req.headers.get('content-length'))>310000)return bad('Invalid request.');
 const d=await req.json();
 if(['register','login','setup'].includes(action))return access(db,action,d,env,req.headers.get('cf-connecting-ip')||'local');
 const raw=req.headers.get('x-session'),token=raw?await digest(raw):'';
 const u=token?await db.prepare('SELECT id,name,email,role FROM members JOIN sessions ON member=id WHERE token=? AND expires>?').bind(token,Date.now()).first():null;
 if(action==='state')return state(db,u);
 if(action==='logout'){
  await db.prepare('DELETE FROM sessions WHERE token=?').bind(token).run();
  return ok();
 }
 if(!u)return bad('Please sign in again.',401);
 return mutate(db,u,action,d);
}
export default {async fetch(req,env){
 try{return await handle(req,env)}catch(e){
  if(/unique constraint/i.test(String(e)))return conflict();
  if(e instanceof SyntaxError)return bad('Invalid data.');
  return bad('Could not process this request. Please retry.',500);
 }
}};

