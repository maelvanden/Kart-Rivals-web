'use strict';
const $=s=>document.querySelector(s),endpoint='https://kart-rivals-discord.fadehost.app/kanban';
const cols={todo:'À faire',doing:'En cours',review:'À vérifier',done:'Terminé'};

const dialog=$('dialog'),form=$('#edit');
let key=sessionStorage.getItem('krStaff'),data,selected,drag,busy=false,request;
const id=()=> 'web-'+crypto.randomUUID().replaceAll('-','');
function el(tag,txt,cls){
  const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n;
}
function reset(){
  key=null;sessionStorage.removeItem('krStaff');data=null;selected=null;dialog.close();prefs.close();form.reset();
  for(const name of ['#tags','#steps','#lists','#filter','#lane','#boardTitle','#stats'])$(name).replaceChildren();
  $('#name').value='';document.body.className='';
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
const prefs=$('#prefs');
let compact=false,cover='';
function button(txt,fn,hint=txt){
  const b=el('button',txt);b.type='button';b.onclick=fn;b.title=hint;b.setAttribute('aria-label',hint);return b;
}
function field(type,value,hint){
  const n=el('input','');n.type=type;n.value=value;n.setAttribute('aria-label',hint);return n;
}
function choose(s,items,value){
  s.replaceChildren();
  for(const [k,v] of items)s.add(new Option(v,k,false,k===value));
}
function listRow(l){
  const row=el('div','','row'),name=field('text',l.name,'Nom de liste'),color=field('color',l.color,'Couleur de liste');
  name.required=true;name.maxLength=35;row.dataset.id=l.id;
  const status=el('select','');choose(status,Object.entries(cols),l.status);status.disabled=Object.hasOwn(cols,l.id);
  status.setAttribute('aria-label','Statut Discord');
  row.append(color,name,status,button('↑',()=>row.previousElementSibling?.before(row),'Monter'),button('↓',()=>row.nextElementSibling?.after(row),'Descendre'));
  if(!status.disabled)row.append(button('×',()=>row.remove(),'Retirer la liste'));
  $('#lists').append(row);return name;
}
function settings(add=false){
  if(busy)return;
  $('#name').value=data.title;$('#lists').replaceChildren();$('#themes').replaceChildren();
  $('#problem').textContent='';data.lists.forEach(listRow);
  for(const [k,v] of Object.entries({paddock:'Paddock',lagune:'Lagune',sunset:'Crépuscule',violet:'Néon'})){
    const label=el('label',v,k),radio=field('radio',k,v);radio.name='theme';radio.checked=k===data.theme;
    label.prepend(radio);$('#themes').append(label);
  }
  prefs.showModal();if(add)$('#more').click();
}
$('#more').onclick=()=>{
  if($('#lists').children.length>=14){$('#problem').textContent='14 listes maximum.';return;}
  listRow({id:id(),name:'',color:'#deff00',status:'todo'}).focus();
};
$('#settings').onclick=()=>settings();$('#cancel').onclick=()=>prefs.close();
$('#config').onsubmit=e=>{
  e.preventDefault();
  const lists=Array.from($('#lists').children,r=>({id:r.dataset.id,name:r.children[1].value,color:r.children[0].value,status:r.children[2].value}));
  write('configure',null,{lists,title:$('#name').value,theme:$('#themes :checked').value});
};
function count(){
  const all=[...$('#steps').children];
  $('#count').textContent=all.length?all.filter(r=>r.firstChild.checked).length+' / '+all.length:'';
}
function rowFor(kind,item={}){
  const tag=kind==='tags',target=$('#'+kind);
  if(target.children.length>=(tag?8:30)){$('#alert').textContent=tag?'8 étiquettes maximum.':'30 étapes maximum.';return;}
  const row=el('div','','row'),name=field('text',item.name||'',tag?'Étiquette':'Étape');
  const control=field(tag?'color':'checkbox',item.color||'#62bdff',tag?'Couleur':'Étape terminée');
  control.checked=!!item.done;control.onchange=count;
  name.maxLength=tag?25:120;name.placeholder=tag?'Ex. Android':'Ex. Tester sur téléphone';
  name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(name.value.trim())rowFor(kind);}};
  row.append(control,name,button('×',()=>{row.remove();count();},'Retirer'));target.append(row);
  count();if(!item.name)name.focus();
}
function rows(kind){
  return Array.from($('#'+kind).children,r=>({name:r.children[1].value.trim(),...(kind==='tags'?{color:r.firstChild.value}:{done:r.firstChild.checked})})).filter(t=>t.name);
}
function paint(c){
  cover=c;$('#paint').value=c||'#deff00';dialog.style.borderTop=c?'8px solid '+c:'';
  $('#clear').textContent=c?'Retirer':'Sans couleur';
}
$('#tag').onclick=()=>rowFor('tags');$('#step').onclick=()=>rowFor('steps');
$('#paint').oninput=e=>paint(e.target.value);$('#clear').onclick=()=>paint('');
$('#compact').onclick=()=>{compact=!compact;$('#board').classList.toggle('compact',compact);$('#compact').textContent=compact?'Vue détaillée':'Vue compacte';};
$('#filter').onchange=render;
function move(t,l,before=null){
  write('status',t,{lane:l.id,status:l.status,before});
}

function edit(t,lane=t?.lane||'todo'){
  if(busy)return;
  selected=t;request=id();form.reset();$('#alert').textContent='';
  $('#heading').textContent=t?'Tâche #'+t.id:'Nouvelle tâche';
  if(t)for(const k of ['title','description','priority','due'])form.elements[k].value=t[k]||'';
  choose($('#lane'),data.lists.map(l=>[l.id,l.name]),lane);
  for(const kind of ['tags','steps']){
    $('#'+kind).replaceChildren();t?.[kind].forEach(item=>rowFor(kind,item));
  }
  paint(t?.cover||'');count();
  dialog.showModal();form.elements.title.focus();
}
function card(t){
  const box=el('article','','card');box.draggable=true;box.dataset.id=t.id;
  if(t.cover)box.style.borderTop='7px solid '+t.cover;
  if(t.tags.length){
    const tags=el('div','','chips');
    for(const tag of t.tags){
      const chip=button(tag.name,()=>{$('#filter').value=tag.name;render();});
      chip.style.setProperty('--tag',tag.color);tags.append(chip);
    }
    box.append(tags);
  }
  box.ondragstart=e=>{drag=t;e.dataTransfer.setData('text/plain',String(t.id));};
  box.ondragend=()=>{drag=null;clearDrag();};
  const meta=el('div','','meta');meta.append(el('span','#'+t.id),el('span',t.priority,t.priority));
  const title=el('button',t.title,'title');title.onclick=()=>edit(t);title.title='Modifier la tâche';
  const foot=el('div','','foot');
  if(t.owner)foot.append(el('span',data.owners[t.owner]));
  else {const take=el('button','Me l’attribuer');take.onclick=()=>write('claim',t);foot.append(take);}
  if(t.due)foot.append(el('time',t.due.split('-').reverse().join('/'),t.status!=='done'&&t.due<new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})?'late':''));
  const actions=el('div','','foot'),status=el('select','');
  status.setAttribute('aria-label','Statut de la tâche #'+t.id);
  choose(status,data.lists.map(l=>[l.id,l.name]),t.lane);
  status.onchange=()=>{const l=data.lists.find(l=>l.id===status.value);status.value=t.lane;move(t,l);};
  actions.append(status);
  if(t.message){const link=el('a','Discord');link.href='https://discord.com/channels/'+data.guild+'/'+data.channel+'/'+t.message;link.target='_blank';link.rel='noopener noreferrer';actions.append(link);}
  box.append(meta,title,el('p',t.description,'desc'),foot,actions);
  if(t.steps.length){
    const n=t.steps.filter(s=>s.done).length,progress=el('progress','');
    progress.max=t.steps.length;progress.value=n;
    const line=el('div','','progress');line.append(progress,el('small',n+' / '+t.steps.length));foot.before(line);
  }
  return box;
}
function clearDrag(){
  document.querySelectorAll('.over,.before').forEach(l=>l.classList.remove('over','before'));
}
function render(){
  if(!data)return;
  document.body.className=data.theme;
  $('#boardTitle').textContent=data.title;
  $('#stats').textContent=data.tasks.filter(t=>t.status==='done').length+' / '+data.tasks.length+' cartes terminées';
  const tags=[...new Set(data.tasks.flatMap(t=>t.tags.map(a=>a.name)))].sort();
  choose($('#filter'),[['','Toutes les étiquettes'],...tags.map(v=>[v,v])],$('#filter').value);
  const q=$('#search').value.trim().toLowerCase(),o=$('#owner').value,tag=$('#filter').value;
  const tasks=data.tasks.filter(t=>(!o||(o==='me'?t.owner===data.actor:!t.owner))&&(!tag||t.tags.some(a=>a.name===tag))&&
    ['#'+t.id,t.title,t.description,data.owners[t.owner],...t.tags.map(a=>a.name),...t.steps.map(a=>a.name)].join(' ').toLowerCase().includes(q));
  const lanes=$('#lanes');const scroll=lanes.scrollLeft;lanes.replaceChildren();
  data.lists.forEach(l=>{
    const lane=el('section','','lane'),items=tasks.filter(t=>t.lane===l.id),h=el('h2',l.name);
    lane.style.setProperty('--dot',l.color);h.append(el('span',items.length));lane.append(h);
    for(const t of items)lane.append(card(t));
    if(!items.length)lane.append(el('div',q||o||tag?'Aucun résultat':'Aucune carte','empty'));
    lane.append(button('＋ Ajouter une carte',()=>edit(null,l.id)));
    const target=e=>[...lane.querySelectorAll('.card')].find(c=>{
      const r=c.getBoundingClientRect();return Number(c.dataset.id)!==drag.id&&e.clientY<r.top+r.height/2;
    });
    lane.ondragover=e=>{
      if(!drag)return;
      e.preventDefault();clearDrag();lane.classList.add('over');target(e)?.classList.add('before');
      const r=lanes.getBoundingClientRect();
      if(e.clientX>r.right-55)lanes.scrollLeft+=22;
      if(e.clientX<r.left+55)lanes.scrollLeft-=22;
    };
    lane.ondragleave=e=>{if(!lane.contains(e.relatedTarget))clearDrag();};
    lane.ondrop=e=>{e.preventDefault();clearDrag();if(drag)move(drag,l,Number(target(e)?.dataset.id)||null);drag=null;};
    lanes.append(lane);
  });
  if(data.lists.length<14)lanes.append(button('＋ Ajouter une liste',()=>settings(true)));
  lanes.scrollLeft=scroll;
}
async function load(){
  const previous=data;const fresh=await call({action:'list'});
  if(!fresh.lists)throw Error('Mise à jour du bot en cours. Recharge la page dans un instant.');
  data=fresh;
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
    const result=await call({action,version:data.version,id:t?.id,updated:t?.updated,request:dialog.open?request:id(),...values});
    dialog.close();prefs.close();$('#notice').textContent=result.warning||'';
    await load();
  }catch(e){
    notice(e);$('#alert').textContent=$('#notice').textContent;
    $('#problem').textContent=e.message;
    if(key&&!dialog.open&&!prefs.open)await load().catch(notice);
  }finally{busy=false;$('#save').disabled=false;}
}
form.onsubmit=e=>{e.preventDefault();write(selected?'edit':'create',selected,{...Object.fromEntries(new FormData(form)),tags:rows("tags"),steps:rows("steps"),cover});};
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
setInterval(()=>{if(!document.hidden&&!dialog.open&&!prefs.open&&!drag&&!document.activeElement.closest('.card')&&key)refresh();},30000);
