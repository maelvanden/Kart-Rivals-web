'use strict';
const $ = s => document.querySelector(s);
const form = $('form'), steps = [...form.querySelectorAll('fieldset')];
let index = 0, pending = false;
function show(i, focus=true) {
  index = i;
  steps.forEach((s,j) => { s.hidden = s.disabled = j !== i; });
  document.querySelectorAll('.track i').forEach((el,j)=>el.classList.toggle('done',j<=i));
  $('#lap').textContent = 'TOUR 0'+(i+1)+' / 03';
  $('#back').hidden = !i;
  $('#next').textContent = i === 2 ? 'Envoyer ma candidature' : 'Continuer';
  $('#error').textContent = '';
  if (focus) {
    steps[i].querySelector('legend').focus({preventScroll:true});
    $('.panel').scrollIntoView({block:'start'});
  }
}
form.hidden=false;
show(0,false);
if(location.hash==='#donnees') $('details').open=true;
$('#back').onclick=()=>{if(!pending && index)show(index-1)};
form.oninput=e=>{
  e.target.setCustomValidity('');
  if(e.target.name==='android') $('#feedback').textContent=e.target.value==='Oui'?
    'Parfait, tu pourras tester les versions au fil des mises à jour.' :
    'Tu peux continuer. Précise tes disponibilités à la prochaine étape.';
};
form.onsubmit=async e=>{
  e.preventDefault();
  if(pending)return;
  for(const field of steps[index].querySelectorAll('[required]')){
    if(!field.value.trim()){field.setCustomValidity('Complète ce champ.');field.reportValidity();return;}
  }
  if(index<2){show(index+1);return;}
  steps.forEach(s=>s.disabled=false);
  const data=Object.fromEntries(new FormData(form));
  steps.forEach(s=>s.disabled=true);
  pending=true;
  $('#error').textContent='';
  $('#next').disabled=$('#back').disabled=true;
  $('#next').textContent='Envoi en cours…';
  let message='Envoi non confirmé. Vérifie ta connexion ou écris à contact@kartrivals.fr.';
  try {
    const url='/api/recrutement.php';
    const token=await fetch(url,{cache:'no-store'});
    if(!token.ok)throw Error();
    data.csrf=(await token.json()).csrf;
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const result=await response.json();
    if(!response.ok||!result.ok){message=result.error||message;throw Error();}
    form.reset();form.hidden=true;
    $('#ref').textContent='Référence : '+result.reference;
    $('#success').hidden=false;$('#success').focus();
  } catch {
    show(index,false);$('#error').textContent=message;
  } finally {pending=false;$('#next').disabled=$('#back').disabled=false;}
};
