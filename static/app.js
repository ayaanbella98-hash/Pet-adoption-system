'use strict';
const $=s=>document.querySelector(s), dialog=$('dialog'), panel=$('#panel');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const heart='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3.6 12.6C-2 6 6 0 12 6.3 18 0 26 6 20.4 12.6Z"/></svg>';
const pin='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
let state={user:null,apps:[],people:[],pets:[]},species='',tab='',statusFilter='',timer,busy=false;
const staff=()=>state.user&&state.user.role!=='adopter';
const pet=id=>state.pets.find(x=>x.id===Number(id));
const age=m=>m<12?m+' mo':Math.floor(m/12)+' yr'+(m%12?' '+m%12+' mo':'');
const date=s=>new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const button=(label,action,id='',cls='soft')=>`<button class="${cls}" data-cmd="${action}" data-id="${esc(id)}">${label}</button>`;
const badge=s=>`<span class="badge ${esc(s)}">${esc(s)}</span>`;
const field=(title,name,type='text',value='',props='')=>`<label>${title}<input type="${type}" name="${name}" value="${esc(value)}" ${props} required></label>`;
const area=(label,name,v='',max=900)=>`<label>${label}<textarea name="${name}" maxlength="${max}" required>${esc(v)}</textarea></label>`;
const select=(label,name,values,v)=>`<label>${label}<select name="${name}" required>${values.map(o=>`<option ${v===o?'selected':''}>${esc(o)}</option>`).join('')}</select></label>`;
function toast(msg){
 clearTimeout(timer);$('#toast').textContent=msg;$('#toast').hidden=false;
 timer=setTimeout(()=>$('#toast').hidden=true,3600);
}
function modal(title,content){
 panel.innerHTML=`<h2 id="dialogTitle">${esc(title)}</h2>${content}<p role="alert" class="error"></p>`;
 if(!dialog.open)dialog.showModal();
 dialog.scrollTop=0;
}
function report(e){
 if(dialog.open)panel.querySelector('.error').textContent=e.message;
 else toast(e.message);
}
$('.close').onclick=()=>dialog.close();
dialog.addEventListener('click',e=>{
 const r=dialog.getBoundingClientRect();
 if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();
});
async function api(action,data={}){
 const csrf=document.cookie.split('; ').find(x=>x.startsWith('csrftoken='))?.split('=')[1]||'';
 const res=await fetch('/api/'+action+'/',{method:'POST',body:JSON.stringify(data),headers:{
  'Content-Type':'application/json','X-CSRFToken':csrf,'X-Paw':'1','X-Session':sessionStorage.getItem('ph_session')||''
 }});
 const out=await res.json().catch(()=>({error:'Reload and try again.'}));
 if(!res.ok||out.error)throw new Error(out.error||'Try again.');
 if(out.token)sessionStorage.setItem('ph_session',out.token);
 return out;
}
function form(title,content,submit,callback,more=''){
 modal(title,'<form>'+content+'<button type="submit" class="btn">'+esc(submit)+'</button></form>'+more);
 panel.querySelector('form').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  const f=e.target,b=f.querySelector('[type=submit]');
  busy=true;b.disabled=true;
  try{await callback(Object.fromEntries(new FormData(f)))}catch(e){report(e)}
  finally{busy=false;b.disabled=false}
 };
}
function auth(mode='login',resume){
 const setup=mode==='setup',signup=mode!=='login';
 const title=setup?'Set up the manager':signup?'Create an account':'Sign in';
 form(title,(setup?'<p>Use your private one-time setup key.</p>':'')+
 (signup?field('Full name','name','text','','minlength="2" maxlength="60" autocomplete="name"'):'')+
 field('Email','email','email','','maxlength="150" autocomplete="email"')+
 field('Password','password','password','',`minlength="10" maxlength="128" autocomplete="${signup?'new':'current'}-password"`)+
 (signup?'<small>Use at least 10 characters including letters. Use a unique password for this demo.</small>':'')+
 (setup?field('One-time setup key','key','password','','autocomplete="off"'):''),
 title,async d=>{
  await api(mode,d);tab='';dialog.close();await refresh();
  if(resume)await resume();else go('dashboard');
 },`<p>${signup?'Already registered?':'New to PawHaven?'} <button id="swap" class="link">${signup?'Sign in':'Create account'}</button></p>`);
 $('#swap').onclick=()=>auth(signup?'login':'register',resume);
}
function requireUser(fn){
 if(!state.user)return auth('login',fn);
 return fn();
}
function go(route){
 if(location.hash==='#'+route)renderPage(true);else location.hash=route;
}
$('#menu').onclick=()=>{
 const open=$('header').classList.toggle('expanded');
 $('#menu').setAttribute('aria-expanded',String(open));
 $('#menu').setAttribute('aria-label',open?'Close navigation':'Open navigation');
 };
 $('nav').onclick=()=>{if($('header').classList.contains('expanded'))$('#menu').click()};
 $('#more').onclick=()=>{
  $('#tools').hidden=!$('#tools').hidden;
  $('#more').setAttribute('aria-expanded',String(!$('#tools').hidden));
  if(!$('#tools').hidden)$('#q').focus();
 };
 function head(){
 $('#account').innerHTML=(staff()?'':`<a class="heart" href="#saved" aria-label="Saved pets">${heart}</a>`)+
 (state.user?`<a class="btn" href="#dashboard">Dashboard</a>${button('Sign out','logout','','')}`:
 button('Sign in','login','','')+button('Sign up','register','','btn'));
}
function saveButton(p){
 return staff()?'':`<button class="heart ${p.saved?'on':''}" data-cmd="save" data-id="${p.id}" aria-pressed="${!!p.saved}" aria-label="${p.saved?'Unsave':'Save'} ${esc(p.name)}">${heart}</button>`;
}
function cards(list,msg){
 return list.map(p=>`<article class="pet"><button class="petlink" data-cmd="view" data-id="${p.id}">
 <div class="portrait"><img src="${esc(p.photo)}" alt="${esc(p.breed)}" loading="lazy"></div>
 <div class="petbody"><strong>${esc(p.name)}</strong> ${p.status==='Available'?'':badge(p.status)}
 <p>${esc(p.breed)} · ${age(p.months)} · ${p.sex}</p><small>${pin}${esc(p.area)}</small></div>
 </button>${saveButton(p)}</article>`).join('')||'<p class="empty">'+msg+'</p>';
}
const faces={
  Dog:'<path d="M8 5Q4 0 2 12q1 4 4 1M16 5q4-5 6 7-1 4-4 1M7 5q5-3 10 0l2 9c1 10-15 10-14 0Z"/><path d="M9 11v1m6-1v1m-4 3h2l-1 1z"/>',
  Cat:'<path d="M4 10V3l5 4q3-1 6 0l5-4v7C27 26-3 26 4 10ZM8 12v1m8-1v1m-5 3h2M2 15l4 1m12 0 4-1"/>',
  Rabbit:'<path d="M7 11C-1-2 10-1 11 10h2C14-1 25-2 17 11c10 14-20 14-10 0ZM9 14v1m6-1v1m-4 3h2"/>'
 };
 function catalog(){
 $('#filters').innerHTML=['','Dog','Cat','Rabbit'].map(s=>button(s?'<svg aria-hidden="true" viewBox="0 0 24 24">'+faces[s]+'</svg>'+s+'s':'All pets','filter',s,'pill'+(s===species?' active':''))).join('');
 const q=$('#q').value.toLowerCase().trim(),sex=$('#sex').value,a=$('#age').value;
 $('#catalog').innerHTML=cards(state.pets.filter(p=>!p.hidden&&p.status!=='Adopted'&&
 (!species||p.species===species)&&(!sex||p.sex===sex)&&
 (a===''||Number(a)===(p.months<12?0:p.months<84?1:2))&&
 [p.name,p.breed,p.area,p.species].join(' ').toLowerCase().includes(q)),'No matching pets. Try a different filter.');
}
$('#q').oninput=$('#sex').onchange=$('#age').onchange=catalog;
$('#reset').onclick=()=>{species=$('#q').value=$('#age').value=$('#sex').value='';catalog()};
function detail(p){
 if(!p||p.hidden){dialog.close();return toast('This pet is unavailable.')}
 const active=state.apps.some(a=>a.pet===p.id&&['Pending','Approved','Adopted'].includes(a.status));
 modal(p.name,`<img class="detail" src="${esc(p.photo)}" alt="${esc(p.name)}">
 ${badge(p.status)} <small>${p.id<=9?'Sample profile · ':''}${esc(p.area)}</small>
 <p><b>${esc(p.breed)} · ${age(p.months)} · ${p.sex}</b></p><p>${esc(p.story)}</p>
 <div class="actions">${staff()?button('Manage pets','pets'):active?button('My applications','apps'):p.status==='Available'?button('Apply to adopt','apply',p.id,'btn'):''}
 ${saveButton(p)}${button('Copy link','share',p.id,'link')}</div>`);
}
function apply(p){
 if(staff())return detail(p);
 form('Adopt '+p.name,`<small>${p.id<=9?'Sample pet. Use test contact details. ':''}Your application is shared with shelter staff.</small>`+
 field('Contact number','phone','tel','','maxlength="20" placeholder="+252…"')+
 select('Home type','home',['Apartment','House','Other'])+
 area('How will you care for this pet? (10+ characters)','reason'),'Submit application',async d=>{
  await change('apply',{...d,id:p.id},'Application submitted');tab='Applications';statusFilter='';go('applications');
 });
}
async function jpeg(file){
 if(!file?.size)return '';
 if(file.size>8000000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPG, WebP or PNG smaller than 8 MB.');
 const img=await createImageBitmap(file),c=document.createElement('canvas'),k=Math.min(1,700/Math.max(img.width,img.height));
 c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();
 const data=c.toDataURL('image/jpeg',.78);
 if(data.length>280000)throw Error('Try a smaller image.');
 return data;
}
function edit(p={}){
 form(p.id?'Edit profile':'Add a pet',
 field('Pet name','name','text',p.name,'maxlength="45"')+
 select('Species','species',['Dog','Cat','Rabbit'],p.species)+field('Breed','breed','text',p.breed,'maxlength="60"')+
 field('Age in months','months','number',p.months,'min="1" max="480"')+select('Sex','sex',['Female','Male'],p.sex)+
 field('District','area','text',p.area,'maxlength="70"')+area('Personality and care needs','story',p.story)+
 `<label>Photo ${p.id?'(optional)':''}<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" ${p.id?'':'required'}></label>`,
 'Save profile',async d=>change(p.id?'edit':'add',{...d,id:p.id,photo:await jpeg(d.photo)},'Pet profile saved'));
}
const empty=label=>'<p class="empty">'+label+'</p>';
function requests(){
 const rows=state.apps.filter(a=>!statusFilter||a.status===statusFilter);
 return '<div class="toolbar">'+select('Status','status',['All statuses','Pending','Approved','Adopted','Declined','Withdrawn'],statusFilter)+'</div><div class="stack">'+
 (rows.map(a=>{const p=pet(a.pet);return `<article class="record"><img alt="" src="${p.hidden?'/static/paw.svg':esc(p.photo)}"><div><h3>${esc(p.name)}</h3>
 <small>#${a.id} · ${staff()?esc(a.name)+' · ':''}${date(a.created)}</small></div>${badge(a.status)}
 ${button(staff()&&a.status==='Pending'?'Review':'View details','review',a.id)}</article>`}).join('')||empty('No applications here yet.'))+'</div>';
}
function visitTime(a){
 return a.visit?a.visit.replace('T',' · ')+' EAT':'No visit scheduled';
}
function schedule(){
 const appointments=state.apps.filter(a=>a.status==='Approved').sort((x,y)=>(x.visit||'z').localeCompare(y.visit||'z'));
 return '<p class="note">Visits last 30 minutes. All times are local to Mogadishu (UTC+3).</p><br><div class="stack">'+(appointments.map(a=>`<article class="record">
 <div><h3>${esc(pet(a.pet).name)}</h3><small>${esc(a.name)} · #${a.id}</small></div>
 <strong>${esc(visitTime(a))}</strong><div class="actions">${button(a.visit?'Reschedule':'Book visit','book',a.id,'btn')}${button('Details','review',a.id)}${a.visit?button('Cancel visit','unbook',a.id,'soft danger'):''}</div></article>`).join('')||empty('Approved applications will appear here. For past adoptions, open <a class="link" href="#applications">Applications</a>.'))+'</div>';
}
function book(a){
 const today=new Date(Date.now()+10800000);
 const start=today.toISOString().slice(0,10);
 const end=new Date(today.getTime()+30*86400000).toISOString().slice(0,10);
 const hours=Array.from({length:16},(_,i)=>String(9+Math.floor(i/2)).padStart(2,'0')+(i%2?':30':':00'));
 form('Visit '+pet(a.pet).name,`<p>Choose a 30-minute appointment in Mogadishu time (UTC+3).</p>${field('Visit date','day','date',a.visit?.slice(0,10)||'',`min="${start}" max="${end}"`)}${select('Start time','time',hours,a.visit?.slice(11))}`,'Confirm visit',async d=>{
 await change('book',{id:a.id,visit:d.day+'T'+d.time,previous:a.visit||''},'Visit booked');
 go('visits');
 });
}
function review(a){
 const p=pet(a.pet),open=['Pending','Approved'].includes(a.status);
 let actions='';
 if(!staff()&&open)actions=button('Withdraw','withdraw',a.id,'soft danger');
 if(staff()&&a.status==='Pending')actions=(p.status==='Available'?button('Approve','approve',a.id,'btn'):'<small>Already reserved</small>')+button('Decline','decline',a.id,'soft danger');
 if(staff()&&a.status==='Approved')actions=button('Confirm handover','complete',a.id,'btn');
 if(a.status==='Approved')actions=button(a.visit?'Reschedule':'Book visit','book',a.id,'btn')+(a.visit?button('Cancel visit','unbook',a.id):'')+actions;
 if(a.status==='Adopted')actions=button('Print confirmation','print','','btn');
 modal(a.status==='Adopted'?'Adoption confirmation':'Application #'+a.id,
 `<p>PawHaven · ${p.id<=9?'Sample · ':''}#${a.id} · ${date(a.updated)}</p><p>${badge(a.status)}</p><br>
 <h3>${esc(p.name)}</h3><p>${esc(p.breed)} · ${p.sex} · ${esc(p.area)}</p>
 <p><b>Applicant</b><br>${esc(a.name)} · ${esc(a.email)}<br>${esc(a.phone)} · ${esc(a.home)}</p>
 <p><b>Care plan</b><br>${esc(a.reason)}</p>
 ${a.note?`<p class="note"><b>Shelter message</b><br>${esc(a.note)}</p>`:''}
 ${a.visit?`<p><b>Visit</b> ${esc(visitTime(a))}</p>`:""}<div class="actions">${actions}</div>`);
}
function animals(){
 return '<div class="stack">'+state.pets.map(p=>`<article class="record"><img src="${p.hidden?'/static/paw.svg':esc(p.photo)}" alt=""><div><h3>${esc(p.name)}</h3><small>${esc(p.breed)} · ${esc(p.area)}</small></div>${badge(p.status)}
 <div class="actions">${p.hidden?button('Restore','restore',p.id):button('View','view',p.id)}
 ${p.status==='Available'?button('Edit','edit',p.id)+(state.apps.some(a=>a.pet===p.id&&a.status==='Pending')?'':button('Hide','hide',p.id,'soft danger')):''}</div></article>`).join('')+'</div>';
}
function people(){
 return '<p class="note">Verify the person before granting staff access. Staff can view applicant contacts and make adoption decisions. Accounts with open applications cannot switch roles.</p><br><div class="stack">'+state.people.map(u=>`<article class="record"><div><strong>${esc(u.name)}</strong><small>${esc(u.email)}</small></div>${badge(u.role)}${u.role==='manager'?'':button(u.role==='staff'?'Remove staff access':'Make staff','role',u.id)}</article>`).join('')+'</div>';
}
function dashboard(){
 const u=state.user,m=u.role==='manager';
 const tabs=staff()?['Applications','Visits','Pets',...(m?['People']:[])]:['Applications','Visits','Saved'];
 if(!tabs.includes(tab))tab=tabs[0];
 const saved=state.pets.filter(p=>p.saved&&!p.hidden);
 const metrics=[['Pending',state.apps.filter(a=>a.status==='Pending').length],['Approved',state.apps.filter(a=>a.status==='Approved').length],['Adopted',state.apps.filter(a=>a.status==='Adopted').length]];
 if(m)metrics.push(['Accounts',state.people.length],['Staff',state.people.filter(x=>x.role==='staff').length],['Available pets',state.pets.filter(x=>x.status==='Available').length]);
 $('#workspace').innerHTML=`<div class="row"><div><h1>${m?'Manager dashboard':staff()?'Shelter dashboard':'My dashboard'}</h1><p>${esc(u.name)} · ${esc(u.email)}</p></div><div class="actions">${button('Refresh','refresh')}${staff()?button('Add a pet','add','','btn'):button('Find a pet','browse','','btn')}</div></div>
 <div class="numbers">${metrics.map(([l,n])=>`<div>${l}<b>${n}</b></div>`).join('')}</div><div class="tabs">${tabs.map(t=>button(!staff()&&t==='Applications'?'My applications':t,'tab',t,'pill'+(t===tab?' active':''))).join('')}</div>
 ${tab==='Saved'?'<div class="grid">'+cards(saved,'Select a heart to save a pet.')+'</div>':tab==='Visits'?schedule():tab==='Pets'?animals():tab==='People'?people():requests()}`;
 const filter=$('#workspace select');
 if(filter)filter.onchange=()=>{statusFilter=filter.selectedIndex?filter.value:'';dashboard()};
}
function renderPage(scroll=false){
 let route=location.hash.slice(1)||'home';
 const dash=['saved','dashboard','visits','applications'].includes(route)&&!!state.user;
 $('#workspace').hidden=!dash;$('#front').hidden=dash;
 if(dash){if(scroll&&route!=='dashboard'){tab=route[0].toUpperCase()+route.slice(1);statusFilter=''}dashboard()}
 else catalog();
 if(!scroll)return;
 if(dialog.open)dialog.close();
 if(route==='setup'){auth('setup');return}
 if(!state.user&&['saved','dashboard','visits','applications'].includes(route)){auth('login',()=>go(route));return}
 if(route.startsWith('pet/'))return detail(pet(route.slice(4)));
 if(['browse','process','faq'].includes(route))document.getElementById(route).scrollIntoView();
 else window.scrollTo(0,0);
}
async function refresh(scroll=false){
 state=await api('state');head();renderPage(scroll);
}
async function change(action,data,message){
 await api(action,data);if(dialog.open)dialog.close();
 await refresh();toast(message);
}
function confirmStep(title,msg,fn){
 form(title,'<p>'+esc(msg)+'</p>',title,fn);
}
async function command(action,id){
 const p=pet(id);
 switch(action){
 case 'filter':species=id;return catalog();
 case 'view':return detail(p);
 case 'share':{
  const url=location.origin+'/#pet/'+id;
  try{await navigator.clipboard.writeText(url);panel.querySelector('[data-cmd=share]').textContent='Copied'}
  catch{modal('Share pet',field('Copy this link','url','text',url,'readonly'))}
  return;
 }
 case 'login':case 'register':return auth(action);
 case 'logout':await api('logout');sessionStorage.removeItem('ph_session');tab=statusFilter='';history.replaceState(null,'','/');return refresh(true);
 case 'apply':return requireUser(()=>apply(pet(id)));
 case 'save':return requireUser(async()=>{
  const current=pet(id),opened=dialog.open;
  if(staff()||!current)return toast('Only adopters can save pets.');
  await change(current.saved?'unsave':'save',{id},current.saved?'Removed from saved':'Pet saved');
  if(opened)detail(pet(id));
 });
 case 'book':return book(state.apps.find(a=>a.id===Number(id)));
 case 'unbook':{
  const a=state.apps.find(a=>a.id===Number(id));
  return confirmStep('Cancel visit','Release this appointment? The adoption will remain approved.',()=>change('unbook',{id,previous:a.visit},'Visit cancelled'));
 }
 case 'review':return review(state.apps.find(a=>a.id===Number(id)));
 case 'pets':case 'apps':case 'tab':tab=action==='tab'?id:action==='pets'?'Pets':'Applications';statusFilter='';dialog.close();return go(['Visits','Saved','Applications'].includes(tab)?tab.toLowerCase():'dashboard');
 case 'refresh':await refresh();return toast('Dashboard updated');
 case 'browse':return go('browse');
 case 'add':case 'edit':return edit(p);
 case 'hide':case 'restore':case 'complete':case 'withdraw':{
  const messages={hide:['Hide pet','Remove this profile from public browsing? You can restore it later.'],restore:['Restore pet','Publish this pet profile again?'],complete:['Confirm handover','Confirm that the pet has left with this adopter. Other pending applications will be declined. This closes the adoption.'],withdraw:['Withdraw application','This releases any reservation for this application.']};
  return confirmStep(...messages[action],()=>change(action,{id},'Status updated'));
 }
 case 'approve':case 'decline':{
  const yes=action==='approve';
  return form(yes?'Approve application':'Decline application',area(yes?'Meeting instructions for the applicant':'Reason for the applicant','note','',500),
   yes?'Approve and reserve':'Decline application',()=>change(action,{id,note:panel.querySelector('textarea').value},'Decision recorded'));
 }
 case 'role':{
  const u=state.people.find(x=>String(x.id)===id),role=u.role==='staff'?'adopter':'staff';
  return confirmStep('Change role','Change '+u.email+' to '+role+'?',()=>change('role',{id,role},'Access updated'));
 }
 case 'print':return window.print();
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-cmd]');
 if(!b||busy)return;
 command(b.dataset.cmd,b.dataset.id).catch(report);
});
window.addEventListener('hashchange',()=>renderPage(true));
window.addEventListener('pageshow',e=>{if(e.persisted)refresh().catch(report)});
window.setInterval(()=>{if(!dialog.open&&!document.hidden&&!busy&&state.user&&!$('#workspace').hidden)refresh().catch(report)},30000);
refresh(true).catch(e=>{$('#catalog').innerHTML=empty('Could not load pets. '+button('Reload','refresh'));report(e)});

