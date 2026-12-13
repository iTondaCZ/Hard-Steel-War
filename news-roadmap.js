(() => {
 'use strict';
 const api=globalThis.HSWNews,t=source=>api.translate(source),esc=api.escape;
 const statuses={todo:'Chceme udělat',doing:'Právě děláme',done:'Hotovo'};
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
 let items=[],canEdit=false,editing=null,epoch=0,loading=false,pending=new Set();
 const messages={roadmap_editor_required:'Tento účet nemá oprávnění upravovat plán.',invalid_roadmap_task:'Zkontroluj název, popis, stav a pořadí úkolu.',roadmap_conflict:'Úkol mezitím změnil druhý správce. Obnov plán a otevři úpravy znovu.',invalid_roadmap_rating:'Hodnocení musí být od 1 do 5.',roadmap_task_missing:'Úkol už není dostupný. Obnov plán.',invalid_roadmap_vote:'Hlas musí být upvote nebo downvote.',roadmap_content_rejected:'Text obsahuje nepovolený obsah nebo HTML.'};
 const errorText=e=>t(messages[e.code]||e.message);
 function render(){
  $('#roadmap-new').hidden=!canEdit;
  $('#roadmap-board').innerHTML=Object.entries(statuses).map(([status,label])=>`<section class="roadmap-column"><h3>${esc(t(label))} <small>${items.filter(i=>i.status===status).length}</small></h3>${items.filter(i=>i.status===status).map(item=>`<article class="roadmap-card"><h4>${esc(item.title)}</h4><p>${esc(item.description)}</p><div class="roadmap-votes" role="group" aria-label="${esc(t('Hlasování'))}"><button data-task="${esc(item.id)}" data-vote-value="1" aria-pressed="${item.my_vote===1}" aria-label="Upvote" ${pending.has(item.id)||!client.session()?'disabled':''}>↑ <span>${Number(item.upvotes)||0}</span></button><strong>${Number(item.score)||0}</strong><button data-task="${esc(item.id)}" data-vote-value="-1" aria-pressed="${item.my_vote===-1}" aria-label="Downvote" ${pending.has(item.id)||!client.session()?'disabled':''}>↓ <span>${Number(item.downvotes)||0}</span></button></div>${!client.session()?'<p class="vote-login-note">'+esc(t('Pro hlasování se přihlas.'))+'</p>':''}${canEdit?`<button class="text-button" data-edit-task="${esc(item.id)}">${esc(t('Upravit úkol'))} ↗</button>`:''}</article>`).join('')||`<p class="empty-state">${esc(t('Zatím žádné úkoly.'))}</p>`}</section>`).join('');
 }
 async function load(){
  loading=true;const ticket=++epoch;$('#roadmap-refresh').disabled=true;$('#roadmap-status').textContent=t('Načítám plán vývoje…');
  try{const data=await client.rpc('hsw_roadmap');if(ticket!==epoch)return;if(!Array.isArray(data?.items))throw Error(t('Plán se nepodařilo načíst.'));items=visibleTasks(data.items);canEdit=data.can_edit===true&&!!client.session();render();$('#roadmap-status').textContent='';}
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
 $('#roadmap-board').addEventListener('click',async e=>{
  const edit=e.target.closest('[data-edit-task]');if(edit){open(items.find(i=>i.id===edit.dataset.editTask));return;}
  const button=e.target.closest('[data-vote-value]');if(!button||button.disabled)return;const id=button.dataset.task,user=client.session()?.user.id;if(pending.has(id)||!client.session())return;
  pending.add(id);render();
  try{await client.rpc('hsw_roadmap_vote',voteRequest(id,items.find(i=>i.id===id)?.my_vote===Number(button.dataset.voteValue)?0:Number(button.dataset.voteValue)),true);if(client.session()?.user.id===user)await load();}
  catch(error){$('#roadmap-status').textContent=errorText(error);}finally{pending.delete(id);render();}
 });
 addEventListener('hashchange',route);addEventListener('news-language-change',()=>{render();$('#roadmap-status').textContent=t($('#roadmap-status').textContent);});
 addEventListener('storage',e=>{if(e.key===api.SESSION_KEY||e.key===null){epoch++;canEdit=false;items=[];render();$('#roadmap-dialog').close();if(location.hash==='#roadmap'){if(loading){loading=false;}load();}}});
 addEventListener('news-auth-change',()=>{epoch++;canEdit=false;items=[];render();$('#roadmap-dialog').close();loading=false;if(location.hash==='#roadmap')load();});
 addEventListener('focus',()=>{if(location.hash==='#roadmap')load();});
 render();route();
})();
