const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
function helpers(){
 const ctx=vm.createContext({window:{},fetch:async()=>{},setTimeout,clearTimeout,AbortController,Intl,Date,URLSearchParams});
 for(const name of ['news-data.js','news-i18n.js','news.js','news-roadmap.js','news-videos.js'])vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),ctx);
 return ctx;
}
test('editing tasks retains the server revision to prevent lost updates',()=>{
 const api=helpers().HSWRoadmap;
 const input={title:'  Nová mapa  ',description:'Zimní mapa s novými trasami.',status:'doing',position:'3'};
 const request=api.taskRequest(input,{id:'task-id',revision:7});
 assert.deepEqual(JSON.parse(JSON.stringify(request)),{p_title:'Nová mapa',p_description:input.description,p_status:'doing',p_position:3,p_id:'task-id',p_revision:7});
 const fresh=api.taskRequest(input);
 assert.equal(fresh.p_id,null);assert.equal(fresh.p_revision,null);
 assert.throws(()=>api.taskRequest({...input,status:'unknown'}));
 assert.throws(()=>api.taskRequest({...input,position:'-1'}));
 assert.throws(()=>api.taskRequest({...input,title:' '}));
});
test('deleting a task sends its id and the revision the editor saw',()=>{
 const api=helpers().HSWRoadmap;
 assert.deepEqual(JSON.parse(JSON.stringify(api.deleteRequest({id:'task-id',revision:4,title:'x'}))),{p_id:'task-id',p_revision:4});
 for(const item of [null,{id:'task-id'},{revision:1},{id:'task-id',revision:'1'}])assert.throws(()=>api.deleteRequest(item));
});
test('one upvote or downvote can be switched or withdrawn',()=>{
 const api=helpers().HSWRoadmap;
 for(const value of [-1,0,1])assert.deepEqual(JSON.parse(JSON.stringify(api.voteRequest('task',value))),{p_task:'task',p_value:value});
 for(const value of [null,6,2.5,'1',NaN])assert.throws(()=>api.voteRequest('task',value));
});
test('guests cannot send roadmap writes through authenticated client operations',async()=>{
 const ctx=helpers();let requests=0;
 const client=new ctx.HSWNews.CommunityClient({getItem:()=>null},async()=>{requests++;});
 await assert.rejects(client.rpc('hsw_roadmap_save',{},true),/Přihlas se/);
 await assert.rejects(client.rpc('hsw_roadmap_vote',{},true),/Přihlas se/);
 await assert.rejects(client.rpc('hsw_roadmap_delete',{},true),/Přihlas se/);
 assert.equal(requests,0);
});
test('public roadmap is readable while editor controls stay hidden without server permission',async()=>{
 const ctx=helpers(),nodes=new Map(),events=new Map(),requests=[];
 const node=id=>{
  if(!nodes.has(id))nodes.set(id,{hidden:false,innerHTML:'',textContent:'',disabled:false,events:new Map(),setAttribute(){},addEventListener(name,fn){this.events.set(name,fn);},close(){},reset(){},showModal(){this.open=true;}});
  return nodes.get(id);
 };
 ctx.document={querySelector:node};ctx.location={hash:'#roadmap'};ctx.addEventListener=(name,fn)=>events.set(name,fn);
 ctx.fetch=async(url,request)=>{requests.push({url,request});return {ok:true,json:async()=>({can_edit:false,items:[{id:'one',title:'Mapa',description:'Veřejný popis mapy',status:'todo',want_count:0,excited_count:0}]})};};
 vm.runInContext(fs.readFileSync(path.join(root,'news-roadmap.js'),'utf8'),ctx);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(node('#roadmap-new').hidden,true);
 assert.match(node('#roadmap-board').innerHTML,/Veřejný popis mapy/);
 assert.doesNotMatch(node('#roadmap-board').innerHTML,/data-edit-task/);
 node('#roadmap-new').events.get('click')();assert.notEqual(node('#roadmap-dialog').open,true);
 await node('#roadmap-form').events.get('submit')({preventDefault(){}});
 assert.ok(requests.every(r=>/\/hsw_roadmap$|^translate\.php\?lang=cs$/.test(r.url)),'guests only read');
 assert.equal(requests[0].request.headers.Authorization,undefined);
});
test('tasks show the translation for the chosen language and fall back to the original after an edit',async()=>{
 const run=async revision=>{
  const ctx=helpers(),nodes=new Map(),node=id=>{
   if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',setAttribute(){},addEventListener(){},close(){}});
   return nodes.get(id);
  };
  ctx.document={querySelector:node};ctx.location={hash:'#roadmap'};ctx.addEventListener=()=>{};
  ctx.fetch=async url=>{return {ok:true,json:async()=>url.endsWith('hsw_roadmap')?{items:[{id:'one',revision:3,title:'Winter map',description:'New routes',status:'doing'}]}:{translations:[{id:'one',revision,source:'en',title:'Zimní mapa',description:'<b>Nové trasy</b>'}]}};};
  vm.runInContext(fs.readFileSync(path.join(root,'news-roadmap.js'),'utf8'),ctx);
  for(let i=0;i<5;i++)await new Promise(resolve=>setImmediate(resolve));
  return node('#roadmap-board').innerHTML;
 };
 const current=await run(3);
 assert.match(current,/Zimní mapa/);assert.match(current,/Automaticky přeloženo · z angličtiny/);assert.match(current,/&lt;b&gt;Nové/);
 const stale=await run(2);
 assert.match(stale,/Winter map/);assert.doesNotMatch(stale,/Zimní mapa/);
});
test('video embeds validate both providers and include published TikTok videos',()=>{
 const {videos,embedUrl}=helpers().HSWNewsVideos;
 assert.equal(videos.length,11);assert.equal(new Set(videos.map(v=>v.code)).size,videos.length);
 assert.equal(videos.filter(v=>v.platform==='tiktok').length,8);
 for(const video of videos)assert.ok(embedUrl(video.code,video.platform).startsWith(video.platform==='tiktok'?'https://www.tiktok.com/player/v1/':'https://www.instagram.com/reel/'));
 for(const input of ['javascript:alert(1)','x/../../x','https://evil.example/','<iframe>'])assert.equal(embedUrl(input),null);
});
test('completed tasks expire exactly seven days after completion',()=>{
 const {visibleTasks}=helpers().HSWRoadmap,now=Date.parse('2026-12-12T12:00:00Z');
 const rows=[{id:1,status:'done',completed_at:'2026-12-05T12:00:00Z'},{id:2,status:'done',completed_at:'2026-12-05T12:00:01Z'},{id:3,status:'doing'},{id:4,status:'done',completed_at:null},{id:5,status:'injected'}];
 assert.deepEqual(Array.from(visibleTasks(rows,now),i=>i.id),[2,3]);
});
