/* Isolated PostgreSQL adversarial tests. Never connects to Supabase or production.
   npm install --prefix tmp/roadmap-security @electric-sql/pglite@0.6.3 */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const modulePath=fs.existsSync(path.join(__dirname,'../tmp/roadmap-security/node_modules/@electric-sql/pglite'))?'../tmp/roadmap-security/node_modules/@electric-sql/pglite':'../tmp/roadmap-security/package/dist/index.cjs';
const {PGlite}=require(modulePath);
const db=new PGlite();
const ids={admin:'00000000-0000-4000-8000-000000000001',second:'00000000-0000-4000-8000-000000000002',player:'00000000-0000-4000-8000-000000000003',other:'00000000-0000-4000-8000-000000000004'};
let passed=0;
async function check(name,run){await run();passed++;console.log('PASS '+name);}
async function as(role,id=null,extra={}){
 await db.exec('reset role');
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({...extra,sub:id,is_anonymous:!!extra.is_anonymous})]);
 await db.exec('set role '+role);
}
async function owner(query,params=[]){await db.exec('reset role');return db.query(query,params);}
async function feed(){return (await db.query('select public.hsw_roadmap() data')).rows[0].data;}
async function save(title='Nová mapa',status='todo',id=null,revision=null,description='Nové cesty a palebná stanoviště.'){
 return (await db.query('select public.hsw_roadmap_save($1,$2,$3,0,$4,$5) id',[title,description,status,id,revision])).rows[0].id;
}
(async()=>{
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
 create table public.hsw_accounts(user_id uuid primary key references auth.users(id),delete_requested_at timestamptz);
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub','')::uuid $$;
 grant usage on schema auth,public to anon,authenticated;
 create function public.hsw_current_account() returns public.hsw_accounts language plpgsql security definer set search_path='' as $$
 declare a public.hsw_accounts; begin
 if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'registered_account_required';end if;
 select * into a from public.hsw_accounts where user_id=auth.uid();
 if not found then raise exception 'registered_account_required';end if;
 if a.delete_requested_at is not null then raise exception 'account_deleted';end if;return a;end;$$;
 revoke all on function public.hsw_current_account() from public,anon,authenticated;`);
 for(const [name,id] of Object.entries(ids)){
  const email=name==='admin'?'matej.andrysek@gmail.com':name==='second'?'tondamajer2010@gmail.com':name+'@example.com';
  await db.query('insert into auth.users values($1,$2,now())',[id,email]);await db.query('insert into public.hsw_accounts values($1,null)',[id]);
 }
 await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/migrations/202612120003_roadmap.sql'),'utf8'));
 // An already-completed item predating the new migration must also expire.
 const old=(await db.query("insert into public.hsw_roadmap_tasks(title,description,status,updated_at) values('Starý úkol','Dokončeno před osmi dny.','done',now()-interval '8 days') returning id")).rows[0].id;
 await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/migrations/202612120004_roadmap_votes_security.sql'),'utf8'));
 await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/migrations/202612130001_roadmap_delete.sql'),'utf8'));
 let task;
 await check('guest feed is public but cannot edit, vote or read private tables',async()=>{
  await as('anon');assert.equal((await feed()).can_edit,false);
  await assert.rejects(save(),/permission denied/);
  await assert.rejects(db.query('select public.hsw_roadmap_vote($1,1)',[old]),/permission denied/);
  for(const table of ['hsw_roadmap_tasks','hsw_roadmap_votes','hsw_roadmap_editors','hsw_roadmap_audit'])await assert.rejects(db.query('select * from public.'+table),/permission denied/);
 });
 await check('ordinary player cannot impersonate an editor via user metadata',async()=>{
  await as('authenticated',ids.player,{email:'matej.andrysek@gmail.com',user_metadata:{email:'matej.andrysek@gmail.com',role:'admin',can_edit:true}});
  assert.equal((await feed()).can_edit,false);await assert.rejects(save(),/roadmap_editor_required/);
  await assert.rejects(db.query("insert into public.hsw_roadmap_editors values(1,'player@example.com')"),/permission denied/);
 });
 await check('both confirmed designated accounts can create and edit',async()=>{
  await as('authenticated',ids.admin);assert.equal((await feed()).can_edit,true);task=await save();
  await as('authenticated',ids.second);assert.equal((await feed()).can_edit,true);await save('Zimní mapa','doing',task,0);
 });
 await check('unconfirmed and anonymous editor identities are denied',async()=>{
  await owner('update auth.users set email_confirmed_at=null where id=$1',[ids.second]);
  await as('authenticated',ids.second);assert.equal((await feed()).can_edit,false);await assert.rejects(save(),/roadmap_editor_required/);
  await owner('update auth.users set email_confirmed_at=now() where id=$1',[ids.second]);
  await as('authenticated',ids.admin,{is_anonymous:true});assert.equal((await feed()).can_edit,false);await assert.rejects(save(),/roadmap_editor_required/);
 });
 await check('direct table writes, helper calls and retired rating API are denied',async()=>{
  await as('authenticated',ids.player);
  await assert.rejects(db.query("update public.hsw_roadmap_tasks set status='doing'"),/permission denied/);
  await assert.rejects(db.query('select public.hsw_roadmap_is_editor()'),/permission denied/);
  await assert.rejects(db.query('select public.hsw_roadmap_rate($1,$2,5)',[task,'want']),/permission denied/);
 });
 await check('arbitrary status strings are rejected even for editors',async()=>{
  await as('authenticated',ids.admin);
  for(const status of ['custom status','doing; DROP TABLE hsw_accounts','',null])await assert.rejects(save('Platný název',status),/invalid_roadmap_task/);
 });
 await check('HTML, script, SVG and prohibited content are rejected server-side',async()=>{
  await as('authenticated',ids.admin);
  for(const title of ['<script>alert(1)</script>','<img src=x onerror=alert(1)>','<svg onload=alert(1)>','CSAM','Dětský pornografický obsah','C\u200bSAM'])await assert.rejects(save(title),/roadmap_content_rejected/);
 });
 await check('parameterized SQL-looking text remains inert',async()=>{
  await as('authenticated',ids.admin);const id=await save("Map'); DROP TABLE public.hsw_accounts; --");
  assert.ok((await feed()).items.some(i=>i.id===id));assert.equal((await owner('select count(*) n from public.hsw_accounts')).rows[0].n,4);
 });
 await check('oversized, blank, null and invalid numeric task fields fail',async()=>{
  await as('authenticated',ids.admin);
  for(const title of ['  ',null,'x'.repeat(121)])await assert.rejects(save(title),/invalid_roadmap_task/);
  await assert.rejects(db.query('select public.hsw_roadmap_save($1,$2,$3,$4)', ['Valid title','Valid description','todo',-1]),/invalid_roadmap_task/);
 });
 await check('replayed saves cannot overwrite a newer revision',async()=>{
  await as('authenticated',ids.admin);const current=(await feed()).items.find(i=>i.id===task);
  await save('Nový název','doing',task,current.revision);
  await assert.rejects(save('Přepsaný název','todo',task,current.revision),/roadmap_conflict/);
  assert.equal((await feed()).items.find(i=>i.id===task).title,'Nový název');
 });
 await check('simultaneous same-revision updates allow exactly one writer',async()=>{
  await as('authenticated',ids.admin);const revision=(await feed()).items.find(i=>i.id===task).revision;
  const results=await Promise.allSettled([save('První úprava','doing',task,revision),save('Druhá úprava','doing',task,revision)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
 });
 await check('vote retries are idempotent and switching direction never creates two votes',async()=>{
  await as('authenticated',ids.player);
  await db.query('select public.hsw_roadmap_vote($1,1)',[task]);await db.query('select public.hsw_roadmap_vote($1,1)',[task]);
  let item=(await feed()).items.find(i=>i.id===task);assert.equal(item.score,1);assert.equal(item.upvotes,1);
  await db.query('select public.hsw_roadmap_vote($1,-1)',[task]);item=(await feed()).items.find(i=>i.id===task);assert.equal(item.score,-1);assert.equal(item.upvotes,0);assert.equal(item.downvotes,1);
  await db.query('select public.hsw_roadmap_vote($1,0)',[task]);assert.equal((await feed()).items.find(i=>i.id===task).score,0);
 });
 await check('invalid votes and another user ID parameter cannot be submitted',async()=>{
  await as('authenticated',ids.player);
  for(const value of [-2,2,100,null])await assert.rejects(db.query('select public.hsw_roadmap_vote($1,$2)',[task,value]),/invalid_roadmap_vote/);
  await assert.rejects(db.query('select public.hsw_roadmap_vote($1,1,$2)',[task,ids.admin]),/does not exist/);
 });
 await check('deleted accounts cannot edit or vote and stop contributing',async()=>{
  await as('authenticated',ids.player);await db.query('select public.hsw_roadmap_vote($1,1)',[task]);
  await owner('update public.hsw_accounts set delete_requested_at=now() where user_id in ($1,$2)',[ids.player,ids.admin]);
  await as('authenticated',ids.player);await assert.rejects(db.query('select public.hsw_roadmap_vote($1,1)',[task]),/account_deleted/);assert.equal((await feed()).items.find(i=>i.id===task).score,0);
  await as('authenticated',ids.admin);await assert.rejects(save(),/roadmap_editor_required/);
  await owner('update public.hsw_accounts set delete_requested_at=null');
 });
 await check('completed tasks disappear after a week and reject new votes',async()=>{
  await as('authenticated',ids.player);assert.equal((await feed()).items.some(i=>i.id===old),false);
  await assert.rejects(db.query('select public.hsw_roadmap_vote($1,1)',[old]),/roadmap_task_missing/);
 });
 await check('editing completed text does not reset completion time; reopening does',async()=>{
  await as('authenticated',ids.admin);let item=(await feed()).items.find(i=>i.id===task);await save('Dokončená mapa','done',task,item.revision);
  item=(await feed()).items.find(i=>i.id===task);const completed=item.completed_at;
  await save('Upravený popis mapy','done',task,item.revision);item=(await feed()).items.find(i=>i.id===task);assert.equal(item.completed_at,completed);
  await save('Znovu otevřená mapa','doing',task,item.revision);assert.equal((await feed()).items.find(i=>i.id===task).completed_at,null);
 });
 await check('only editors can delete, a stale revision is refused, and votes go with the task',async()=>{
  await as('authenticated',ids.admin);const doomed=await save('Smazaný úkol');
  await as('authenticated',ids.player);await db.query('select public.hsw_roadmap_vote($1,1)',[doomed]);
  await assert.rejects(db.query('select public.hsw_roadmap_delete($1,0)',[doomed]),/roadmap_editor_required/);
  await as('anon');await assert.rejects(db.query('select public.hsw_roadmap_delete($1,0)',[doomed]),/permission denied/);
  await as('authenticated',ids.second);await assert.rejects(db.query('select public.hsw_roadmap_delete($1,5)',[doomed]),/roadmap_conflict/);
  await assert.rejects(db.query('select public.hsw_roadmap_delete($1,null)',[doomed]),/invalid_roadmap_task/);
  await db.query('select public.hsw_roadmap_delete($1,0)',[doomed]);
  assert.equal((await feed()).items.some(i=>i.id===doomed),false);
  await assert.rejects(db.query('select public.hsw_roadmap_delete($1,0)',[doomed]),/roadmap_task_missing/);
  assert.equal((await owner('select count(*) n from public.hsw_roadmap_votes where task_id=$1',[doomed])).rows[0].n,0);
  const audit=(await owner('select before_data,after_data from public.hsw_roadmap_audit where task_id=$1 order by id desc limit 1',[doomed])).rows[0];
  assert.equal(audit.after_data,null);assert.equal(audit.before_data.title,'Smazaný úkol');
 });
 await check('editor audit exists but is not exposed publicly',async()=>{
  const rows=await owner('select * from public.hsw_roadmap_audit');assert.ok(rows.rows.length>=5);
  await as('anon');assert.equal(JSON.stringify(await feed()).includes('matej.andrysek'),false);assert.equal(JSON.stringify(await feed()).includes('editor_id'),false);
 });
 console.log('\n'+passed+' isolated PostgreSQL security scenarios passed. No live database was contacted.');
})().catch(error=>{console.error(JSON.stringify({message:error.message,code:error.code,detail:error.detail}));process.exitCode=1;}).finally(()=>db.close());

