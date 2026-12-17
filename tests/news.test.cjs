const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'news.js'),'utf8');
function setup(fetcher=async()=>({ok:true,json:async()=>[]})){
  const context=vm.createContext({window:{},fetch:fetcher,setTimeout,clearTimeout,AbortController,Intl,Date,URLSearchParams});
  vm.runInContext(fs.readFileSync(path.join(root,'news-data.js'),'utf8'),context);
  vm.runInContext(fs.readFileSync(path.join(root,'news-i18n.js'),'utf8'),context);
  vm.runInContext(source,context);
  const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  const api=context.HSWNews,client=new api.CommunityClient(storage,fetcher);
  const session={access_token:'valid',refresh_token:'refresh',expires_at:Date.now()/1000+3600,user:{id:'player'},meta:{username:'velitel',revision:42}};
  return {api,client,storage,session,posts:context.window.HSW_NEWS_POSTS,save:(s=session)=>storage.setItem(api.SESSION_KEY,JSON.stringify(s))};
}
const response=(data,status=200)=>({ok:status<400,status,json:async()=>data});
const proposal={kind:'tank',email:'  Player@Example.com ',title:'Průzkumný tank',description:'Pohyblivý tank určený k průzkumu a obchvatům protivníka.',specs:'Lehký pancíř'};

test('News login verifies the player profile and shares the game session without storing passwords',async()=>{
 const calls=[],s=setup(async(url,request)=>{calls.push({url,request});return response(url.includes('/auth/')?{access_token:'access',refresh_token:'refresh',expires_in:3600,user:{id:'player'}}:{username:'Velitel',player_id:'tank',revision:2});});
 await s.client.login('Player@Example.com','test-password');
 assert.equal(s.client.session().meta.username,'Velitel');assert.equal(calls[1].request.headers.Authorization,'Bearer access');
 assert.equal(s.storage.getItem(s.api.SESSION_KEY).includes('test-password'),false);
 await s.client.logout();assert.equal(s.client.session(),null);
});
test('rejected login does not overwrite an existing account',async()=>{
 const s=setup(async()=>response({error_code:'invalid_credentials'},400));s.save();
 await assert.rejects(s.client.login('player@example.com','test-password'),/Nesprávný/);
 assert.equal(s.client.session().access_token,'valid');
});
test('logout while login is pending cannot restore the account',async()=>{
 let release;const s=setup(url=>url.includes('/auth/')?new Promise(resolve=>{release=resolve;}):Promise.resolve(response({username:'Velitel'})));
 const pending=s.client.login('player@example.com','test-password');await s.client.logout();
 release(response({access_token:'access',refresh_token:'refresh',user:{id:'player'}}));
 await assert.rejects(pending,/Relace byla změněna/);assert.equal(s.client.session(),null);
});
test('every story has distinct artwork available offline',()=>{
  const {posts}=setup();
  const worker=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  const files=posts.map(({id})=>id==='nove-logo'?'icons/icon-512.png':`news-media/${id}.jpg`);
  const artwork=new Set();
  for(const file of files){
    assert.ok(worker.includes(`'./${file}'`),file);
    artwork.add(fs.readFileSync(path.join(root,file),'base64'));
  }
  assert.equal(artwork.size,posts.length);
});
test('two category filters cover the complete news archive',()=>{
 const {api,posts}=setup();const combined=[...api.filterPosts(posts,'news',''),...api.filterPosts(posts,'info','')];
 assert.equal(combined.length,posts.length);assert.equal(new Set(combined.map(p=>p.id)).size,posts.length);
});

test('news searches full article text without diacritics and combines category filters',()=>{
  const {api,posts}=setup();
  assert.ok(api.filterPosts(posts,'update','prubojnost').some(p=>p.id==='nove-stroje-heat'));
  assert.equal(api.filterPosts(posts,'info','prubojnost').length,0);
  assert.equal(api.filterPosts(posts,'all','NIC-TAKOVEHO-TU-NENI').length,0);
  const all=api.filterPosts(posts,'all','');
  assert.ok(all.every((p,i)=>!i||all[i-1].date>=p.date));
  assert.equal(new Set(posts.map(p=>p.id)).size,posts.length);
  assert.ok(posts.every(p=>api.readingTime(p)>=1));
});

test('proposal text is escaped and sorting never mutates shared vote data',()=>{
  const {api}=setup();
  assert.equal(api.escape('<img src=x onerror="alert(1)"> & \'x\''),'&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;x&#39;');
  const rows=[{id:'a',kind:'tank',votes:1,created_at:'2026-12-10'},{id:'b',kind:'feature',votes:4,created_at:'2026-12-09'},{id:'c',kind:'tank',votes:2,created_at:'2026-12-11'}];
  assert.equal(api.sortProposals(rows,'all','popular')[0].id,'b');
  assert.equal(api.sortProposals(rows,'tank','newest')[0].id,'c');
  assert.equal(rows[0].id,'a');
});

test('guest can read public feed but cannot vote without a player account',async()=>{
  const calls=[],s=setup(async(url,request)=>{calls.push({url,request});return response([]);});
  await s.client.rpc('hsw_news_feed');
  assert.equal(calls[0].request.headers.Authorization,undefined);
  await assert.rejects(s.client.rpc('hsw_news_vote',{p_proposal:'x',p_support:true},true),/Přihlas se/);
  assert.equal(calls.length,1);
});

test('authenticated votes send desired state to shared server and preserve cooldown errors',async()=>{
  const calls=[],s=setup(async(url,request)=>{calls.push({url,request});return url.endsWith('hsw_news_propose')?response({message:'proposal_cooldown'},400):response({votes:1,my_vote:true});});
  s.save();
  const result=await s.client.rpc('hsw_news_vote',{p_proposal:'x',p_support:true},true);
  assert.equal(result.my_vote,true);
  assert.equal(calls[0].request.headers.Authorization,'Bearer valid');
  assert.deepEqual(JSON.parse(calls[0].request.body),{p_proposal:'x',p_support:true});
  await assert.rejects(s.client.propose(proposal),/5 minut/);
});

test('an email is enough to submit a proposal, even with an expired game session',async()=>{
  const calls=[],s=setup(async(url,request)=>{calls.push({url,request});return response('proposal-id');});
  assert.equal(await s.client.propose(proposal),'proposal-id');
  s.save({...s.session,expires_at:0});
  await s.client.propose({...proposal,kind:'feature'});
  assert.equal(calls.length,2,'no sign-in or refresh request is needed');
  assert.ok(calls.every(c=>c.request.headers.Authorization===undefined));
  const sent=JSON.parse(calls[0].request.body);
  assert.equal(sent.p_email,'player@example.com');
  assert.equal(sent.p_specs,proposal.specs);
  assert.equal(JSON.parse(calls[1].request.body).p_specs,'');
});

test('email-only proposals validate address and content before making a request',()=>{
  let calls=0;const s=setup(async()=>{calls++;return response('id');});
  assert.throws(()=>s.client.propose({...proposal,email:'neplatny-email'}),/e-mailovou/);
  assert.throws(()=>s.client.propose({...proposal,email:''}),/e-mailovou/);
  assert.throws(()=>s.client.propose({...proposal,title:'  '}),/název/);
  assert.equal(calls,0);
});

test('comments use email without sign-in and remain scoped to their article',async()=>{
  const calls=[],s=setup(async(url,request)=>{calls.push({url,request});return response('comment-id');});
  await s.client.comment('nove-logo',{email:' Reader@Example.com ',name:'',body:'  Líbí se mi nový znak!  '});
  assert.equal(calls[0].request.headers.Authorization,undefined);
  assert.deepEqual(JSON.parse(calls[0].request.body),{p_post:'nove-logo',p_email:'reader@example.com',p_name:'Čtenář',p_body:'Líbí se mi nový znak!'});
  await s.client.comments('nove-stroje-heat');
  assert.deepEqual(JSON.parse(calls[1].request.body),{p_post:'nove-stroje-heat'});
  assert.throws(()=>s.client.comment('nove-logo',{email:'bad',body:'Komentář'}),/e-mailovou/);
  assert.throws(()=>s.client.comment('nove-logo',{email:'a@example.com',body:' '}),/3–2000/);
  assert.throws(()=>s.client.comment('../unknown',{email:'a@example.com',body:'Komentář'}),/3–2000/);
});

test('server comment cooldown is shown to the reader',async()=>{
  const s=setup(async()=>response({message:'comment_cooldown'},400));
  await assert.rejects(s.client.comment('nove-logo',{email:'a@example.com',body:'Komentář'}),/30 sekund/);
});

test('switching articles ignores an older comment response and escapes public text',async()=>{
  const nodes=new Map(),events=new Map(),requests=[];
  const node=selector=>{
    if(!nodes.has(selector))nodes.set(selector,{value:'',innerHTML:'',textContent:'',firstChild:{textContent:''},classList:{toggle(){}},addEventListener(){},setAttribute(){},focus(){},reset(){}});
    return nodes.get(selector);
  };
  const context=vm.createContext({window:{scrollTo(){}},location:{hash:'#post=nove-logo'},navigator:{},
    document:{documentElement:{},querySelector:node,querySelectorAll:()=>[]},addEventListener:(name,fn)=>events.set(name,fn),
    fetch:(url,request)=>new Promise(resolve=>requests.push({post:JSON.parse(request.body).p_post,resolve})),
    setTimeout,clearTimeout,AbortController,Intl,Date,URLSearchParams});
  vm.runInContext(fs.readFileSync(path.join(root,'news-data.js'),'utf8'),context);
  vm.runInContext(fs.readFileSync(path.join(root,'news-i18n.js'),'utf8'),context);
  vm.runInContext(source,context);
  assert.equal(requests[0].post,'nove-logo');
  context.location.hash='#post=nove-stroje-heat';events.get('hashchange')();
  assert.equal(requests[1].post,'nove-stroje-heat');
  requests[1].resolve(response([{id:'b',author:'Nový čtenář',body:'<script>alert(1)</script>',created_at:'2026-12-12T12:00:00Z'}]));
  await new Promise(resolve=>setImmediate(resolve));
  requests[0].resolve(response([{id:'a',author:'Starý čtenář',body:'Starší článek',created_at:'2026-12-12T12:00:00Z'}]));
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(node('#comment-list').innerHTML,/Nový čtenář/);
  assert.match(node('#comment-list').innerHTML,/&lt;script&gt;/);
  assert.doesNotMatch(node('#comment-list').innerHTML,/Starý čtenář|<script>/);
  assert.equal(node('#comments-count').textContent,'1');
});

test('missing backend stays explicitly unavailable instead of inventing local votes',async()=>{
  const s=setup(async()=>response({code:'PGRST202'},404));
  await assert.rejects(s.client.rpc('hsw_news_feed'),/Komunitní dílna se připravuje/);
  assert.equal(s.storage.getItem(s.api.SESSION_KEY),undefined);
});

test('refresh keeps game account metadata and persists the rotated token for the game',async()=>{
  const calls=[],s=setup(async(url,request)=>{calls.push({url,request});return response({access_token:'fresh',refresh_token:'rotated',expires_in:3600,user:{id:'player'}});});
  s.save({...s.session,expires_at:0});
  assert.equal(await s.client.token(),'fresh');
  const saved=JSON.parse(s.storage.getItem(s.api.SESSION_KEY));
  assert.deepEqual(saved.meta,s.session.meta);
  assert.equal(saved.refresh_token,'rotated');
  assert.equal(calls[0].url.endsWith('grant_type=refresh_token'),true);
  assert.equal(await s.client.token(),'fresh');
  assert.equal(calls.length,1);
});

test('sign-out during refresh cannot restore a signed-out account',async()=>{
  let release;
  const s=setup(()=>new Promise(resolve=>{release=resolve;}));
  s.save({...s.session,expires_at:0});
  const pending=s.client.token();
  s.storage.setItem(s.api.SESSION_KEY,'null');
  release(response({access_token:'fresh',refresh_token:'rotated',expires_in:3600,user:{id:'player'}}));
  await assert.rejects(pending,/vypršelo/);
  assert.equal(s.client.session(),null);
});

test('a rejected access token refreshes and retries the same idempotent vote once',async()=>{
  const calls=[],s=setup(async(url,request)=>{
    calls.push({url,request});
    if(url.includes('/auth/'))return response({access_token:'fresh',refresh_token:'rotated',expires_in:3600,user:{id:'player'}});
    return request.headers.Authorization==='Bearer valid'?response({message:'expired'},401):response({votes:1,my_vote:true});
  });
  s.save();
  const result=await s.client.rpc('hsw_news_vote',{p_proposal:'x',p_support:true},true);
  assert.equal(result.votes,1);
  assert.equal(calls.length,3);
  assert.equal(calls[0].request.body,calls[2].request.body);
  assert.equal(calls[2].request.headers.Authorization,'Bearer fresh');
});
