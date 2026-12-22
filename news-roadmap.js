(() => {
 'use strict';
 const api=globalThis.HSWNews,t=source=>api.translate(source),esc=api.escape;
 const statuses={todo:'Chceme udělat',doing:'Právě děláme',done:'Hotovo'};
 const hints={todo:'Ještě jsme nezačali. Hlasuj, co má přijít dřív.',doing:'Na tomhle teď pracujeme.',done:'Dokončeno za posledních 7 dní.'};
 const icons={todo:'○',doing:'◐',done:'✓'};
 function taskRequest(input,current=null){
  const result={p_title:String(input.title||'').trim(),p_description:String(input.description||'').trim(),p_status:input.status,p_position:Number(input.position),p_id:current?.id||null,p_revision:current?.revision??null};
  if(result.p_title.length<3||result.p_title.length>120||result.p_description.length<10||result.p_description.length>3000||!Object.hasOwn(statuses,result.p_status)||!Number.isInteger(result.p_position)||result.p_position<0||result.p_position>10000)throw Error(t('Zkontroluj název, popis, stav a pořadí úkolu.'));
  return result;
 }
 function voteRequest(task,value){
  if(!Number.isInteger(value)||![-1,0,1].includes(value))throw Error(t('Hlas musí být upvote nebo downvote.'));
  return {p_task:task,p_value:value};
 }
 function deleteRequest(current){
  if(!current?.id||!Number.isInteger(current.revision))throw Error(t('Úkol už není dostupný. Obnov plán.'));
  return {p_id:current.id,p_revision:current.revision};
 }
 function visibleTasks(rows,now=Date.now()){return rows.filter(i=>Object.hasOwn(statuses,i.status)&&(i.status!=='done'||Number.isFinite(Date.parse(i.completed_at))&&Date.parse(i.completed_at)>now-7*86400000));}
 globalThis.HSWRoadmap={taskRequest,voteRequest,deleteRequest,visibleTasks};
 if(typeof document==='undefined')return;
 const $=s=>document.querySelector(s);
 let storage;try{storage=localStorage;}catch{}
 const client=new api.CommunityClient(storage);
 let items=[],canEdit=false,editing=null,epoch=0,loading=false,loaded=false,pending=new Set(),shown='todo',translations=new Map(),originals=new Set(),translationEpoch=0;
 const messages={roadmap_editor_required:'Tento účet nemá oprávnění upravovat plán.',invalid_roadmap_task:'Zkontroluj název, popis, stav a pořadí úkolu.',roadmap_conflict:'Úkol mezitím změnil druhý správce. Obnov plán a otevři úpravy znovu.',invalid_roadmap_rating:'Hodnocení musí být od 1 do 5.',roadmap_task_missing:'Úkol už není dostupný. Obnov plán.',invalid_roadmap_vote:'Hlas musí být upvote nebo downvote.',roadmap_content_rejected:'Text obsahuje nepovolený obsah nebo HTML.'};
 const errorText=e=>t(messages[e.code]||e.message);
 function render(){
  $('#roadmap-new').hidden=!canEdit;
  const choice=(item,value,label,count)=>`<button type="button" class="vote" data-task="${esc(item.id)}" data-vote-value="${value}" aria-pressed="${item.my_vote===value}" ${pending.has(item.id)?'disabled':''}>${esc(t(label))} <b>${Number(count)||0}</b></button>`;
  const card=item=>{
   const translated=translation(item),original=originals.has(item.id),text=translated&&!original?translated:item;
   const from=translated&&languages[translated.source]?t(languages[translated.source]):translated?.source.toUpperCase();
   const note=translated?`<p class="translated">${esc(original?t('Původní text'):t('Automaticky přeloženo')+' · '+from)} <button type="button" class="text-button" data-original="${esc(item.id)}">${esc(t(original?'Zobrazit překlad':'Zobrazit originál'))}</button></p>`:'';
   return `<article class="card"><h3>${esc(text.title)}</h3><p class="entry-text">${esc(text.description)}</p>${note}<div class="votes" role="group" aria-label="${esc(t('Hlasování')+': '+text.title)}">${choice(item,1,'Chci',item.upvotes)}${choice(item,-1,'Nechci',item.downvotes)}</div>${canEdit?`<button type="button" class="text-button" data-edit-task="${esc(item.id)}">${esc(t('Upravit úkol'))}</button>`:''}</article>`;
  };
  const rowsOf=status=>items.filter(i=>i.status===status);
  // Phones show one column at a time; these buttons switch between them.
  const tabs=Object.entries(statuses).map(([status,label])=>`<button type="button" class="board-tab ${status}" data-show="${status}" aria-pressed="${status===shown}"><span aria-hidden="true">${icons[status]}</span> ${esc(t(label))} <b>${rowsOf(status).length}</b></button>`).join('');
  $('#roadmap-board').innerHTML=!loaded?'':`<div class="board-tabs" role="group" aria-label="${esc(t('Stav'))}">${tabs}</div><div class="board">`+Object.entries(statuses).map(([status,label])=>`<section class="column ${status}${status===shown?' shown':''}"><header><h2><span aria-hidden="true">${icons[status]}</span> ${esc(t(label))} <b>${rowsOf(status).length}</b></h2><p>${esc(t(hints[status]))}</p></header>${rowsOf(status).map(card).join('')||`<p class="empty">${esc(t('Zatím žádné úkoly.'))}</p>`}</section>`).join('')+'</div>';
 }
 const languages={cs:'z češtiny',en:'z angličtiny',sk:'ze slovenštiny',de:'z němčiny',pl:'z polštiny'};
 const translation=item=>{const found=translations.get(api.getLanguage()+item.id);return found?.revision===item.revision?found:null;};
 // Originals appear at once; translations replace them when ready. translate.php runs on news.hswar.cz
 // and translates each text only once (scripts/news-translate.php).
 async function translateItems(){
  const lang=api.getLanguage(),ticket=++translationEpoch;
  try{
   const response=await fetch('translate.php?lang='+lang),data=response.ok?await response.json():null;
   if(ticket!==translationEpoch||!Array.isArray(data?.translations))return;
   for(const row of data.translations)translations.set(lang+row.id,row);
   render();
  }catch{/* Without a translation the original text stays readable. */}
 }
 async function load(){
  loading=true;const ticket=++epoch;$('#roadmap-refresh').disabled=true;$('#roadmap-status').textContent=t('Načítám plán vývoje…');
  try{const data=await client.rpc('hsw_roadmap');if(ticket!==epoch)return;if(!Array.isArray(data?.items))throw Error(t('Plán se nepodařilo načíst.'));items=visibleTasks(data.items);loaded=true;canEdit=data.can_edit===true&&!!client.session();render();$('#roadmap-status').textContent='';void translateItems();}
  catch(e){if(ticket===epoch){canEdit=false;render();$('#roadmap-status').textContent=e.status===404||e.code==='PGRST202'?t('Plán vývoje čeká na připojení databáze.'):errorText(e);}}
  finally{if(ticket===epoch){loading=false;$('#roadmap-refresh').disabled=false;}}
 }
 function route(){const visible=location.hash==='#roadmap';$('#roadmap-view').hidden=!visible;$('#roadmap-nav').setAttribute('aria-current',visible?'page':'false');if(visible)load();}
 function open(item=null){if(!canEdit)return;editing=item;const form=$('#roadmap-form');form.reset();for(const key of ['title','description','status','position'])form.elements[key].value=item?.[key]??(key==='status'?'todo':key==='position'?0:'');$('#roadmap-delete').hidden=!item;$('#roadmap-form-status').textContent='';$('#roadmap-dialog').showModal();}
 $('#roadmap-new').addEventListener('click',()=>open());$('#roadmap-close').addEventListener('click',()=>$('#roadmap-dialog').close());$('#roadmap-refresh').addEventListener('click',load);
 $('#roadmap-form').addEventListener('submit',async e=>{
  e.preventDefault();const button=$('#roadmap-save');if(button.disabled||!canEdit)return;button.disabled=true;
  try{const request=taskRequest(Object.fromEntries(new FormData(e.currentTarget)),editing);await client.rpc('hsw_roadmap_save',request,true);$('#roadmap-dialog').close();await load();}
  catch(error){$('#roadmap-form-status').textContent=errorText(error);}finally{button.disabled=false;}
 });
 $('#roadmap-delete').addEventListener('click',async()=>{
  const button=$('#roadmap-delete');if(button.disabled||!canEdit||!editing)return;
  if(!confirm(`${t('Smazat úkol')}: ${editing.title}\n\n${t('Hlasy u úkolu se smažou taky. Nejde to vrátit.')}`))return;
  button.disabled=true;
  try{await client.rpc('hsw_roadmap_delete',deleteRequest(editing),true);$('#roadmap-dialog').close();await load();}
  catch(error){$('#roadmap-form-status').textContent=errorText(error);}finally{button.disabled=false;}
 });
 async function vote(id,value){
  const user=client.session()?.user.id;if(pending.has(id)||!user)return;
  pending.add(id);render();
  try{await client.rpc('hsw_roadmap_vote',voteRequest(id,value),true);if(client.session()?.user.id===user)await load();}
  catch(error){$('#roadmap-status').textContent=errorText(error);}finally{pending.delete(id);render();}
 }
 $('#roadmap-board').addEventListener('click',async e=>{
  const tab=e.target.closest('[data-show]');if(tab){shown=tab.dataset.show;render();$(`[data-show="${shown}"]`).focus();return;}
  const original=e.target.closest('[data-original]');if(original){const id=original.dataset.original;if(!originals.delete(id))originals.add(id);render();$(`[data-original="${id}"]`)?.focus();return;}
  const edit=e.target.closest('[data-edit-task]');if(edit){open(items.find(i=>i.id===edit.dataset.editTask));return;}
  const button=e.target.closest('[data-vote-value]');if(!button||button.disabled)return;const id=button.dataset.task,value=Number(button.dataset.voteValue);
  // Guests sign in first; the choice they clicked is then sent.
  if(!client.session()){api.requireLogin(async()=>{await load();const item=items.find(i=>i.id===id);if(item&&item.my_vote!==value)await vote(id,value);});return;}
  await vote(id,items.find(i=>i.id===id)?.my_vote===value?0:value);
 });
 addEventListener('hashchange',route);addEventListener('news-language-change',()=>{render();$('#roadmap-status').textContent=t($('#roadmap-status').textContent);if(loaded)void translateItems();});
 addEventListener('storage',e=>{if(e.key===api.SESSION_KEY||e.key===null){epoch++;canEdit=false;loaded=false;items=[];render();$('#roadmap-dialog').close();if(location.hash==='#roadmap'){if(loading){loading=false;}load();}}});
 addEventListener('news-auth-change',()=>{epoch++;canEdit=false;loaded=false;items=[];render();$('#roadmap-dialog').close();loading=false;if(location.hash==='#roadmap')load();});
 addEventListener('focus',()=>{if(location.hash==='#roadmap')load();});
 render();route();
})();
