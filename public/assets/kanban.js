'use strict';
const $=s=>document.querySelector(s),endpoint='https://kart-rivals-discord.fadehost.app/kanban';
const cols={todo:'À faire',doing:'En cours',review:'À vérifier',done:'Terminé'};
const colors=['#a9b2c2','#62bdff','#ff995e','#deff00'];
const dialog=$('dialog'),form=$('#edit');
let key=sessionStorage.getItem('krStaff'),data,selected,drag,busy=false,request;
const id=()=> 'web-'+crypto.randomUUID().replaceAll('-','');
function el(tag,txt,cls){
  const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n;
}
function reset(){
  key=null;sessionStorage.removeItem('krStaff');data=null;selected=null;dialog.close();form.reset();
  $('#lanes').replaceChildren();$('#search').value='';$('#owner').value='';$('#who').textContent='';
  $('#board').hidden=$('#exit').hidden=true;$('#gate').hidden=false;
}
async function call(body,auth=key){
  const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000)});
  if(r.status===401||r.status===403)reset();
  const result=await r.json().catch(()=>({}));
  if(!r.ok||!Object.keys(result).length&&body.action!=='logout')throw Error(result.error||'Le bot est indisponible. Réessaie dans un instant.');
  return result;
}
function notice(e){$('#notice').textContent=e instanceof TypeError||e.name==='TimeoutError'?'Connexion interrompue. Actualise le tableau pour vérifier la dernière modification.':e.message;}
function edit(t){
  if(busy)return;
  selected=t;request=id();form.reset();$('#alert').textContent='';
  $('#heading').textContent=t?'Tâche #'+t.id:'Nouvelle tâche';
  if(t)for(const k of ['title','description','priority','due'])form.elements[k].value=t[k]||'';
  dialog.showModal();form.elements.title.focus();
}
function card(t){
  const box=el('article','','card');box.draggable=true;
  box.ondragstart=e=>{drag=t;e.dataTransfer.setData('text/plain',String(t.id));};
  box.ondragend=()=>{drag=null;document.querySelectorAll('.over').forEach(l=>l.classList.remove('over'));};
  const meta=el('div','','meta');meta.append(el('span','#'+t.id),el('span',t.priority,t.priority));
  const title=el('button',t.title,'title');title.onclick=()=>edit(t);title.title='Modifier la tâche';
  const foot=el('div','','foot');
  if(t.owner)foot.append(el('span',data.owners[t.owner]));
  else {const take=el('button','Me l’attribuer');take.onclick=()=>write('claim',t);foot.append(take);}
  if(t.due)foot.append(el('time',t.due.split('-').reverse().join('/'),t.status!=='done'&&t.due<new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})?'late':''));
  const actions=el('div','','foot'),status=el('select','');
  status.setAttribute('aria-label','Statut de la tâche #'+t.id);
  for(const [k,v] of Object.entries(cols))status.add(new Option(v,k,false,t.status===k));
  status.onchange=()=>{const value=status.value;status.value=t.status;write('status',t,{status:value});};
  actions.append(status);
  if(t.message){const link=el('a','Discord');link.href='https://discord.com/channels/'+data.guild+'/'+data.channel+'/'+t.message;link.target='_blank';link.rel='noopener noreferrer';actions.append(link);}
  box.append(meta,title,el('p',t.description,'desc'),foot,actions);return box;
}
function render(){
  if(!data)return;
  const q=$('#search').value.trim().toLowerCase(),o=$('#owner').value;
  const tasks=data.tasks.filter(t=>(!o||(o==='me'?t.owner===data.actor:!t.owner))&&('#'+t.id+' '+t.title+' '+t.description+' '+(data.owners[t.owner]||'')).toLowerCase().includes(q));
  const lanes=$('#lanes');const scroll=lanes.scrollLeft;lanes.replaceChildren();
  Object.entries(cols).forEach(([k,label],i)=>{
    const lane=el('section','','lane'),items=tasks.filter(t=>t.status===k),h=el('h2',label);
    lane.style.setProperty('--dot',colors[i]);h.append(el('span',items.length));lane.append(h);
    for(const t of items)lane.append(card(t));
    if(!items.length)lane.append(el('div',q||o?'Aucun résultat':'Aucune tâche','empty'));
    lane.ondragover=e=>{if(drag){e.preventDefault();lane.classList.add('over');}};
    lane.ondragleave=e=>{if(!lane.contains(e.relatedTarget))lane.classList.remove('over');};
    lane.ondrop=e=>{e.preventDefault();lane.classList.remove('over');if(drag&&drag.status!==k)write('status',drag,{status:k});drag=null;};
    lanes.append(lane);
  });lanes.scrollLeft=scroll;
}
async function load(){
  const previous=data;data=await call({action:'list'});
  $('#gate').hidden=true;$('#board').hidden=$('#exit').hidden=false;
  $('#who').textContent='STAFF  /  '+data.name;
  $('#sync').textContent='Mis à jour à '+new Date().toLocaleTimeString('fr-FR');
  if(JSON.stringify(previous)!==JSON.stringify(data))render();
}
async function refresh(){
  if(busy||!key)return;
  busy=true;
  try{await load();$('#notice').textContent='';}catch(e){notice(e);}finally{busy=false;}
}
async function write(action,t,values={}){
  if(busy)return;
  busy=true;$('#save').disabled=true;$('#notice').textContent='Enregistrement…';
  try{
    const result=await call({action,id:t?.id,updated:t?.updated,request:dialog.open?request:id(),...values});
    dialog.close();$('#notice').textContent=result.warning||'';
    await load();
  }catch(e){
    notice(e);$('#alert').textContent=$('#notice').textContent;
    if(key&&!dialog.open)await load().catch(notice);
  }finally{busy=false;$('#save').disabled=false;}
}
form.onsubmit=e=>{e.preventDefault();write(selected?'edit':'create',selected,Object.fromEntries(new FormData(form)));};
$('#close').onclick=()=>dialog.close();$('#add').onclick=()=>edit(null);
$('#search').oninput=render;$('#owner').onchange=render;$('#refresh').onclick=refresh;
$('#exit').onclick=()=>{if(busy)return;call({action:'logout'}).catch(()=>{});reset();$('#notice').textContent='';};
$('#copy').onclick=async()=>{try{await navigator.clipboard.writeText('/taches web');$('#copy span').textContent='Copié !';}catch{$('#notice').textContent='Tape /taches web dans le salon suivi-staff.';}};
async function start(){
  const ticket=location.hash.slice(1);
  if(ticket)history.replaceState(null,'',location.pathname);
  if(/^[a-f0-9]{64}$/.test(ticket)){
    $('#notice').textContent='Vérification de ton accès Discord…';
    try{key=(await call({action:'login'},ticket)).session;sessionStorage.setItem('krStaff',key);}
    catch(e){notice(e);return;}
  }
  await refresh();
}
start();
setInterval(()=>{if(!document.hidden&&!dialog.open&&!drag&&!document.activeElement.closest('.card')&&key)refresh();},30000);
