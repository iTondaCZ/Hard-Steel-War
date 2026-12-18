/* Shared community data uses the game's existing Supabase project and player session.
   No votes are fabricated or stored only on one device. See supabase/NEWS.md. */
(() => {
  'use strict';
  const I18N=globalThis.HSWNewsI18n;
  const LANGUAGE_KEY='hsw-news-language';
  let language='cs';
  const t=(source,values={})=>I18N?I18N.translate(source,language,values):source;
  const CONFIG = {url:'https://qbgneskwttgxmcktqkfr.supabase.co',key:'sb_publishable_ejODdODtHU4qry6db1s3Fw_myP001aW'};
  const SESSION_KEY = 'hsw-account-session:' + CONFIG.url;
  const categoryNames = {update:'Novinky',announcement:'Novinky',news:'Novinky',info:'Informace'};
  const states = {idea:'Námět k posouzení',planned:'Plánováno',in_progress:'Ve vývoji',done:'Ve hře',declined:'Nezařazeno'};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = value => new Intl.DateTimeFormat(language==='en'?'en-GB':'cs-CZ',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Prague'}).format(new Date(value.length === 10 ? value+'T12:00:00Z' : value));
  const readingTime = post => Math.max(1,Math.ceil([post.summary,...post.sections.flatMap(s=>[s.heading,s.text,...(s.items||[])])].join(' ').split(/\s+/).length/160));
  const filterPosts = (posts, category, query) => {
    const normalize = value => value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('cs');
    const term = normalize(query.trim());
    return posts.filter(p => (category==='all'||(category==='news'?['update','announcement','news'].includes(p.category):p.category===category))&&normalize([p.title,p.summary,...p.sections.flatMap(s=>[s.heading,s.text,...(s.items||[])])].join(' ')).includes(term)).sort((a,b)=>b.date.localeCompare(a.date));
  };
  const sortProposals = (rows, kind, sort) => rows.filter(r=>kind==='all'||r.kind===kind).slice().sort((a,b)=>sort==='newest'?b.created_at.localeCompare(a.created_at):b.votes-a.votes||b.created_at.localeCompare(a.created_at));
  const errors = {
    invalid_credentials:'Nesprávný e-mail nebo heslo.',
    email_not_confirmed:'Nejdřív potvrď svůj e-mail.',
    registered_account_required:'Přihlas se ke svému hráčskému účtu ve hře a potom se vrať sem.',
    account_deleted:'Tento účet čeká na smazání. Otevři správu účtu ve hře.',
    proposal_cooldown:'Další návrh můžeš poslat za 5 minut. Nejvýše 5 návrhů za den.',
    invalid_proposal:'Zkontroluj název (5–100 znaků), popis (30–3000 znaků) a specifikace (nejvýše 1200 znaků).',
    invalid_email:'Zadej platnou e-mailovou adresu.',
    invalid_comment:'Komentář musí mít 3–2000 znaků a přezdívka nejvýše 40 znaků.',
    comment_cooldown:'Další komentář můžeš poslat za 30 sekund. Nejvýše 20 komentářů za den.',
    proposal_unavailable:'Tento návrh už není dostupný. Obnov seznam návrhů.',
    session_expired:'Přihlášení vypršelo. Otevři přihlášení ve hře a potom se vrať sem.'
  };
  function contactEmail(value) {
    const email=String(value||'').trim().toLowerCase();
    if(email.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw Error(t(errors.invalid_email));
    return email;
  }
  function proposalRequest(input) {
    const request={p_kind:input.kind,p_email:contactEmail(input.email),p_title:String(input.title||'').trim(),p_description:String(input.description||'').trim(),p_specs:input.kind==='tank'?String(input.specs||'').trim():''};
    if(!['tank','feature'].includes(request.p_kind)||request.p_title.length<5||request.p_title.length>100||request.p_description.length<30||request.p_description.length>3000||request.p_specs.length>1200)throw Error(t(errors.invalid_proposal));
    return request;
  }
  function commentRequest(post,input) {
    const request={p_post:post,p_email:contactEmail(input.email),p_name:String(input.name||'').trim()||'Čtenář',p_body:String(input.body||'').trim()};
    if(!/^[a-z0-9][a-z0-9-]{0,99}$/.test(post)||request.p_name.length>40||request.p_body.length<3||request.p_body.length>2000)throw Error(t(errors.invalid_comment));
    return request;
  }
  class CommunityClient {
    constructor(storage, fetcher=globalThis.fetch.bind(globalThis)) { this.storage=storage; this.fetcher=fetcher;this.authEpoch=0; }
    session() { try { const s=JSON.parse(this.storage?.getItem(SESSION_KEY)||'null'); return s?.access_token&&s?.refresh_token&&s?.user?.id?s:null; } catch { return null; } }
    propose(input) { return this.request('/rest/v1/rpc/hsw_news_propose',proposalRequest(input)); }
    comment(post,input) { return this.request('/rest/v1/rpc/hsw_news_comment',commentRequest(post,input)); }
    comments(post) { return this.request('/rest/v1/rpc/hsw_news_comments',{p_post:post}); }
    async login(email,password){
      email=contactEmail(email);
      if(typeof password!=='string'||password.length<8||password.length>128)throw Error(t('Heslo musí mít 8–128 znaků.'));
      const before=this.storage?.getItem(SESSION_KEY);
      const epoch=++this.authEpoch;
      const session=await this.request('/auth/v1/token?grant_type=password',{email,password});
      if(!session?.access_token||!session.refresh_token||!session.user?.id)throw Error(t('Přihlášení se nezdařilo.'));
      const profile=await this.request('/rest/v1/rpc/hsw_account',{},session.access_token);
      const saved={access_token:session.access_token,refresh_token:session.refresh_token,expires_at:Date.now()/1000+(Number(session.expires_in)||3600),user:{id:session.user.id},meta:{username:profile.username,player:profile.player_id,revision:profile.revision}};
      if(epoch!==this.authEpoch||this.storage?.getItem(SESSION_KEY)!==before)throw Error(t('Relace byla změněna. Zkus přihlášení znovu.'));
      this.storage.setItem(SESSION_KEY,JSON.stringify(saved));return profile;
    }
    async logout(){
      this.authEpoch++;const session=this.session();this.storage?.removeItem(SESSION_KEY);
      if(session)await this.request('/auth/v1/logout?scope=local',{},session.access_token).catch(()=>{});
    }
    async request(path, body, token) {
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
      try {
        const headers={apikey:CONFIG.key,'Content-Type':'application/json'};
        if(token)headers.Authorization='Bearer '+token;
        const response=await this.fetcher(CONFIG.url+path,{method:'POST',headers,body:JSON.stringify(body),signal:controller.signal});
        const data=await response.json().catch(()=>null);
        if(!response.ok) {
          const reason=data?.error_code||data?.message||data?.code;
          const preparing=path.startsWith('/rest/v1/rpc/hsw_news_comment')?'Komentáře se připravují. Budou dostupné po připojení serverové části.':'Komunitní dílna se připravuje. Návrhy a hlasování budou dostupné po připojení serverové části.';
          const message=errors[reason]||(response.status===404||data?.code==='PGRST202'?preparing:response.status===401?'Přihlášení vypršelo. Přihlas se znovu ve hře.':response.status===429?'Příliš mnoho požadavků. Zkus to za chvíli.':'Server požadavek nepřijal. Zkus to znovu.');
          throw Object.assign(Error(t(message)),{status:response.status,code:reason});
        }
        return data;
      } catch(error) {
        if(error.status)throw error;
        throw Error(t("Server není dostupný. Zkontroluj připojení a zkus to znovu."));
      } finally { clearTimeout(timer); }
    }
    async token(force=false) {
      const original=this.session();
      if(!original)throw Error(t(errors.registered_account_required));
      if(!force&&original.expires_at>Date.now()/1000+60)return original.access_token;
      // Use the same Web Lock as PlayerAccount so two tabs never rotate the same token together.
      const refresh=async()=>{
        const latest=this.session();
        if(!latest||latest.user.id!==original.user.id)throw Error(t(errors.session_expired));
        if(latest.access_token!==original.access_token&&latest.expires_at>Date.now()/1000+60)return latest.access_token;
        const fresh=await this.request('/auth/v1/token?grant_type=refresh_token',{refresh_token:latest.refresh_token});
        if(!fresh?.access_token||!fresh?.refresh_token||fresh.user?.id!==original.user.id)throw Error(t(errors.session_expired));
        const current=this.session();
        if(!current||current.user.id!==original.user.id)throw Error(t(errors.session_expired));
        const next={access_token:fresh.access_token,refresh_token:fresh.refresh_token,expires_at:Date.now()/1000+(Number(fresh.expires_in)||3600),user:{id:fresh.user.id},meta:current.meta||{}};
        // Keep the rotated session in the same format as PlayerAccount.
        try { this.storage.setItem(SESSION_KEY,JSON.stringify(next)); }
        catch { throw Error(t("Pro obnovení přihlášení povol úložiště prohlížeče a přihlas se znovu ve hře.")); }
        return next.access_token;
      };
      return globalThis.navigator?.locks?globalThis.navigator.locks.request('hsw-account-refresh',refresh):refresh();
    }
    async rpc(name,body={},authenticated=false) {
      let token;
      if(authenticated)token=await this.token();
      else if(this.session()) { try { token=await this.token(); } catch { /* Public feed remains readable after sign-out/expiry. */ } }
      try { return await this.request('/rest/v1/rpc/'+name,body,token); }
      catch(error) {
        if(error.status!==401)throw error;
        if(!authenticated)return this.request('/rest/v1/rpc/'+name,body);
        return this.request('/rest/v1/rpc/'+name,body,await this.token(true));
      }
    }
  }
  const localizePost=(post,lang=language)=>I18N?I18N.localizePost(post,lang):post;
  const resolveLanguage=(search,stored)=>I18N?I18N.resolveLanguage(search,stored):'cs';
  globalThis.HSWNews={escape,filterPosts,sortProposals,readingTime,contactEmail,proposalRequest,commentRequest,CommunityClient,SESSION_KEY,LANGUAGE_KEY,translate:t,localizePost,resolveLanguage,getLanguage:()=>language,setLanguage:value=>{language=value==='en'?'en':'cs';}};
  if(typeof document==='undefined')return;
  const $=selector=>document.querySelector(selector), $$=selector=>[...document.querySelectorAll(selector)];
  let storage;try{storage=localStorage;}catch{}
  const client=new CommunityClient(storage),originalPosts=window.HSW_NEWS_POSTS;
  let posts=originalPosts,category='all',kind='all',proposals=[],loaded=false,loading=null,toastTimer,feedEpoch=0,voting=0,commentEpoch=0,activePost=null,comments=[];
  const text=(selector,value)=>{$(selector).textContent=t(value);};
  const notice=(message,error=false)=>{const el=$('#community-status');el.textContent=t(message);el.hidden=!message;el.classList.toggle('error',error);};
  const minutes=post=>readingTime(post)+' '+t('min čtení');
  const image=post=>post.id==='posily-v-hangaru' ? {src:'news-media/posily-v-hangaru.jpg',style:'',caption:'HSWAR.CZ · 11.–18. 12. 2026',alt:'11.–18. 12. 2026 / 6, 11, 6, 4, 16, 1, 3, 229'} : post.id==='nove-logo'
    ? {src:'icons/icon-512.png',style:'logo',caption:'Znak Hard Steel War'}
    : {src:`news-media/${post.id}.jpg`,style:'',caption:'Herní ilustrace · Hard Steel War'};
  const meta=post=>`<div class="meta"><span class="tag">${escape(t(categoryNames[post.category]))}</span><time datetime="${escape(post.date)}">${escape(date(post.date))}</time><span>${escape(minutes(post))}</span></div>`;
  function toast(message){text('#toast',message);$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,4500);}
  function applyStaticLanguage(){
    $$('[data-i18n]').forEach(el=>{const key=el.dataset.i18n||(el.dataset.i18n=el.textContent.trim());el.textContent=t(key);});
    $$('[data-i18n-placeholder]').forEach(el=>{const key=el.dataset.i18nPlaceholder||(el.dataset.i18nPlaceholder=el.getAttribute('placeholder'));el.setAttribute('placeholder',t(key));});
    $$('[data-i18n-aria]').forEach(el=>{const key=el.dataset.i18nAria||(el.dataset.i18nAria=el.getAttribute('aria-label'));el.setAttribute('aria-label',t(key));});
    $$('[data-language]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.language===language)));
    document.documentElement.lang=language;
    $('#edition-date').textContent=new Intl.DateTimeFormat(language==='en'?'en-GB':'cs-CZ',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Prague'}).format(new Date());
    const description=document.querySelector('meta[name="description"]');if(description)description.setAttribute('content',t('Novinky, oznámení a články o updatech Hard Steel War. Navrhni vlastní tank nebo funkci a hlasuj o komunitních nápadech.'));
    const og=document.querySelector('meta[property="og:description"]');if(og)og.setAttribute('content',t('Zprávy z vývoje. Nápady od hráčů. Budoucnost Hard Steel War.'));
    const locale=document.querySelector('meta[property="og:locale"]');if(locale)locale.setAttribute('content',language==='en'?'en_GB':'cs_CZ');
    ['#community-status','#comments-status','#comment-form-status','#proposal-form-status','#toast'].forEach(selector=>{const el=$(selector);if(el.textContent)el.textContent=t(el.textContent);});
  }
  function renderLead(){
    const featured=posts.find(p=>p.id==='plan-vyvoje'),art=image(featured);
    $('#featured-story').innerHTML=`<a class="featured" href="#post=${escape(featured.id)}"><div class="featured-image"><img src="${art.src}" width="1200" height="650" alt=""><span class="image-caption">${escape(t(art.caption))}</span></div><div class="featured-copy">${meta(featured)}<h2>${escape(featured.title)}</h2><p>${escape(featured.summary)}</p><span class="read-link">${escape(t('Číst celý článek →'))}</span></div></a>`;
    const latest=filterPosts(posts,'all','');
    $('#latest-headline').textContent=latest[0].title;$('#latest-headline').setAttribute('href','#post='+latest[0].id);
    $('#briefing-list').innerHTML=latest.filter(p=>p.id!==featured.id).slice(0,3).map(p=>`<a href="#post=${escape(p.id)}"><time datetime="${escape(p.date)}">${escape(date(p.date))}</time><h3>${escape(p.title)}</h3></a>`).join('');
  }
  function renderPosts(){
    const visible=filterPosts(posts,category,$('#post-search').value);
    $('#post-count').textContent=visible.length+' '+t(visible.length===1?'zpráva':visible.length>=2&&visible.length<=4?'zprávy':'zpráv');
    $('#post-list').innerHTML=visible.length?visible.map(p=>{const art=image(p);return `<a class="post-card" href="#post=${escape(p.id)}"><div class="post-visual ${art.style}"><img src="${art.src}" width="1000" height="560" loading="lazy" alt=""></div><div class="post-card-content">${meta(p)}<h3>${escape(p.title)}</h3><p>${escape(p.summary)}</p><span class="read-link">Hard Steel War · ${escape(t('Číst celý článek →'))}</span></div></a>`;}).join(''):`<p class="empty-state">${escape(t('Žádná zpráva neodpovídá hledání. Zkus jiný výraz nebo kategorii.'))}</p>`;
    $$('[data-category]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.category===category)));
    $$('[data-nav-category]').forEach(el=>el.setAttribute('aria-pressed',String(!$('#news-view').hidden&&el.dataset.navCategory===category)));
  }
  function renderProposals(){
    const rows=sortProposals(proposals,kind,$('#proposal-sort').value);
    $('#proposal-list').innerHTML=rows.length?rows.map(p=>`<article class="proposal-card" id="proposal-${escape(p.id)}"><div class="meta"><span class="tag">${escape(t(p.kind==='tank'?'Custom tank':'Custom funkce'))}</span><span class="proposal-state">${escape(t(states[p.status]||states.idea))}</span></div><h3>${escape(p.title)}</h3><p class="proposal-meta">${escape(['Komunitní návrh','Redakční námět'].includes(p.author)?t(p.author):p.author||t('Redakční námět'))} · ${escape(date(p.created_at))}</p><p class="proposal-description">${escape(p.description)}</p>${p.specs?`<details><summary>${escape(t('Specifikace tanku'))}</summary><p>${escape(p.specs)}</p></details>`:''}<div class="proposal-bottom"><button class="vote-button" data-vote="${escape(p.id)}" aria-pressed="${!!p.my_vote}" aria-label="${escape(t(p.my_vote?'Vzít zpět hlas pro':'Podpořit návrh'))} ${escape(p.title)}">${escape(t(p.my_vote?'✓ Podpořeno':'↑ Podpořit'))} <b>${Number(p.votes)||0}</b></button><span class="proposal-state">${escape(t(p.status==='idea'?'Hlasování otevřeno':states[p.status]||''))}</span></div></article>`).join(''):loaded?`<p class="empty-state">${escape(t('Zatím tu nejsou žádné návrhy v této kategorii. Přidej první nápad.'))}</p>`:'';
    const name=client.session()?.meta?.username;
    $('#account-help').textContent=name?t('Pro návrh stačí e-mail. Hlasuješ jako {name}.',{name}):t('Pro návrh stačí e-mail bez registrace. Pro hlasování použij svůj hráčský účet.');
    $$('[data-vote]').forEach(button=>{const p=proposals.find(row=>row.id===button.dataset.vote);if(p&&!['idea','planned','in_progress'].includes(p.status)&&!p.my_vote){button.disabled=true;button.textContent=t('Hlasování uzavřeno')+' · '+(Number(p.votes)||0);}});
  }
  async function loadCommunity(){
    if(voting)return;if(loading)return loading;const epoch=++feedEpoch;
    notice('Načítám komunitní návrhy…');$('#refresh-community').disabled=true;
    loading=(async()=>{try{const result=await client.rpc('hsw_news_feed');if(!Array.isArray(result))throw Error(t('Server vrátil neplatný seznam návrhů.'));if(epoch!==feedEpoch)return;proposals=result;loaded=true;renderProposals();notice('');}catch(error){if(epoch===feedEpoch)notice(error.message,true);}finally{$('#refresh-community').disabled=false;loading=null;}})();return loading;
  }
  function renderComments(){
    $('#comments-count').textContent=comments.length?String(comments.length):'';
    $('#comment-list').innerHTML=comments.map(c=>`<article class="comment"><div class="comment-meta"><strong>${escape(c.author==='Čtenář'?t('Čtenář'):c.author||t('Čtenář'))}</strong><time datetime="${escape(c.created_at)}">${escape(date(c.created_at))}</time></div><p>${escape(c.body)}</p></article>`).join('');
  }
  async function loadComments(post){
    const epoch=++commentEpoch;text('#comments-status','Načítám komentáře…');$('#refresh-comments').disabled=true;
    try{const rows=await client.comments(post);if(epoch!==commentEpoch||activePost!==post)return;if(!Array.isArray(rows))throw Error(t('Server vrátil neplatný seznam komentářů.'));comments=rows;renderComments();text('#comments-status',rows.length?'':'Zatím žádné komentáře. Přidej první.');}
    catch(error){if(epoch===commentEpoch)text('#comments-status',error.message);}finally{if(epoch===commentEpoch)$('#refresh-comments').disabled=false;}
  }
  function renderArticle(post){
    const art=post?image(post):null;
    $('#article-content').innerHTML=post?`${meta(post)}<h2 id="article-title" tabindex="-1">${escape(post.title)}</h2><p class="article-lead">${escape(post.summary)}</p><p class="byline">${escape(t('Hard Steel War · Redakce'))}</p><figure class="article-image ${art.style}"><img src="${art.src}" width="1000" height="560" alt="${escape(art.alt||'')}"><figcaption>${escape(t(art.caption))}</figcaption></figure>${post.sections.map(s=>`<section><h3>${escape(s.heading)}</h3><p>${escape(s.text)}</p>${s.items?'<ul>'+s.items.map(i=>'<li>'+escape(i)+'</li>').join('')+'</ul>':''}</section>`).join('')}`:`<h2 id="article-title" tabindex="-1">${escape(t('Zpráva nenalezena'))}</h2><p>${escape(t('Tento odkaz nevede na dostupný článek. Vrať se na přehled zpráv.'))}</p>`;
    $('#read-next').innerHTML=filterPosts(posts,'all','').filter(p=>p.id!==post?.id).slice(0,3).map(p=>`<a href="#post=${escape(p.id)}"><time datetime="${escape(p.date)}">${escape(date(p.date))}</time><h3>${escape(p.title)}</h3></a>`).join('');
  }
  function route(focus=false){
    const hash=location.hash,community=hash==='#community',roadmap=hash==='#roadmap',videos=hash==='#videos',isArticle=hash.startsWith('#post=');
    const post=isArticle?posts.find(p=>p.id===hash.slice(6)):null,nextPost=post?.id||null;
    if(activePost!==nextPost){activePost=nextPost;commentEpoch++;comments=[];renderComments();text('#comments-status','');text('#comment-form-status','');$('#comment-form').reset();if(activePost)loadComments(activePost);}
    $('#comments-section').hidden=!post;$('#news-view').hidden=community||roadmap||videos||isArticle;$('#article-view').hidden=!isArticle;$('#community-view').hidden=!community;
    $('#news-nav').setAttribute('aria-current',!community&&!roadmap&&!videos&&category==='all'?'page':'false');$('#community-nav').setAttribute('aria-current',community?'page':'false');
    $$('[data-nav-category]').forEach(el=>el.setAttribute('aria-pressed',String(!community&&!roadmap&&!videos&&!isArticle&&el.dataset.navCategory===category)));
    if(videos){document.title=t('Videa ze hry')+' – Hard Steel News';}
    else if(roadmap){document.title=t('Plán vývoje')+' – Hard Steel News';}
    else if(community){document.title=t('Komunitní dílna – Hard Steel News');if(!loaded)loadCommunity();if(focus)$('#community-title').focus({preventScroll:true});}
    else if(isArticle){renderArticle(post);document.title=(post?.title||t('Zpráva nenalezena'))+' – Hard Steel News';if(focus)$('#article-title').focus({preventScroll:true});}
    else document.title=t('Hard Steel News – novinky a komunita Hard Steel War');
    if(focus)window.scrollTo({top:0,behavior:'instant'});
  }
  function setLanguage(next,persist=true){
    language=next==='en'?'en':'cs';posts=originalPosts.map(p=>localizePost(p));
    if(persist){try{storage?.setItem(LANGUAGE_KEY,language);}catch{}if(typeof history!=='undefined'&&location.href){const url=new URL(location.href);url.searchParams.set('lang',language);history.replaceState(null,'',url.href);}}
    applyStaticLanguage();renderLead();renderPosts();renderProposals();renderComments();route();
    if(typeof window.dispatchEvent==='function')window.dispatchEvent(new Event('news-language-change'));
  }
  globalThis.HSWNews.setLanguage=setLanguage;
  $$('[data-language]').forEach(button=>button.addEventListener('click',()=>setLanguage(button.dataset.language)));
  $$('[data-category]').forEach(button=>button.addEventListener('click',()=>{category=button.dataset.category;renderPosts();route();}));
  $$('[data-nav-category]').forEach(button=>button.addEventListener('click',()=>{category=button.dataset.navCategory;renderPosts();if(location.hash!=='#news')location.hash='#news';else route();}));
  $('#news-nav').addEventListener('click',()=>{category='all';renderPosts();});
  $('#post-search').addEventListener('input',renderPosts);
  $$('[data-kind]').forEach(button=>button.addEventListener('click',()=>{kind=button.dataset.kind;$$('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));renderProposals();}));
  $('#proposal-sort').addEventListener('change',renderProposals);$('#refresh-community').addEventListener('click',loadCommunity);
  $('#new-proposal').addEventListener('click',()=>{text('#proposal-form-status','');$('#proposal-dialog').showModal();});
  $('#close-proposal').addEventListener('click',()=>$('#proposal-dialog').close());
  $('#proposal-kind').addEventListener('change',()=>{$('#tank-specs-label').hidden=$('#proposal-kind').value!=='tank';});
  $('#proposal-form').addEventListener('submit',async event=>{
    event.preventDefault();const button=$('#submit-proposal');if(button.disabled)return;const input=Object.fromEntries(new FormData(event.currentTarget));button.disabled=true;text('#proposal-form-status','Odesílám návrh…');
    try{await client.propose(input);$('#proposal-dialog').close();$('#proposal-form').reset();$('#tank-specs-label').hidden=false;toast('Návrh byl zveřejněn. Díky za nápad!');await loadCommunity();}catch(error){text('#proposal-form-status',error.message);}finally{button.disabled=false;}
  });
  $('#refresh-comments').addEventListener('click',()=>{if(activePost)loadComments(activePost);});
  $('#comment-form').addEventListener('submit',async event=>{
    event.preventDefault();const button=$('#submit-comment'),post=activePost;if(!post||button.disabled)return;const input=Object.fromEntries(new FormData(event.currentTarget));button.disabled=true;text('#comment-form-status','Odesílám komentář…');
    try{await client.comment(post,input);if(activePost===post){$('#comment-form [name="body"]').value='';text('#comment-form-status','Komentář byl přidán.');await loadComments(post);}}catch(error){if(activePost===post)text('#comment-form-status',error.message);}finally{button.disabled=false;}
  });
  $('#proposal-list').addEventListener('click',async event=>{
    const button=event.target.closest('[data-vote]');if(!button||button.disabled)return;button.disabled=true;if(loading)await loading;const proposal=proposals.find(p=>p.id===button.dataset.vote);if(!proposal)return;const user=client.session()?.user.id;voting++;
    try{const result=await client.rpc('hsw_news_vote',{p_proposal:proposal.id,p_support:!proposal.my_vote},true);if(client.session()?.user.id!==user)return;proposal.votes=result.votes;proposal.my_vote=result.my_vote;renderProposals();toast(proposal.my_vote?'Hlas uložen. Díky za podporu!':'Hlas byl odebrán.');}catch(error){toast(error.message);}finally{voting--;if(button.isConnected)button.disabled=false;}
  });
  $('#share-post').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(location.href);toast('Odkaz na článek zkopírován.');}catch{toast('Odkaz najdeš v adresním řádku prohlížeče.');}});
  $('.skip-link').addEventListener('click',event=>{event.preventDefault();$('#main').focus();});
  addEventListener('hashchange',()=>route(true));
  addEventListener('storage',event=>{if(event.key===LANGUAGE_KEY){setLanguage(event.newValue||'cs',false);return;}if(event.key===SESSION_KEY||event.key===null){loaded=false;proposals=[];feedEpoch++;renderProposals();if(location.hash==='#community'){if(loading)loading.finally(()=>loadCommunity());else loadCommunity();}}});
  addEventListener('focus',()=>{if(location.hash==='#community')loadCommunity();});
  addEventListener('news-auth-change',()=>{loaded=false;proposals=[];feedEpoch++;renderProposals();if(location.hash==='#community'){if(loading)loading.finally(()=>loadCommunity());else loadCommunity();}});
  let storedLanguage;try{storedLanguage=storage?.getItem(LANGUAGE_KEY)||storage?.getItem('hsw-language');}catch{}
  setLanguage(resolveLanguage(location.search||'',storedLanguage),false);
  window.HSWCookies?.start({url:CONFIG.url,publishableKey:CONFIG.key});
  if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
})();
