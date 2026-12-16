/* Verified sent Instagram reels from the connected Buffer archive, 2026-12-12.
   Add future published permalinks here. The archive is not an Instagram-wide feed. */
(() => {
 const videos=[
  {
    "platform": "instagram",
    "code": "DgyeJqLN9-N",
    "date": "2026-12-11",
    "cs": "Nový znak Hard Steel War",
    "en": "The new Hard Steel War emblem"
  },
  {
    "platform": "instagram",
    "code": "DgySyEghxvD",
    "date": "2026-12-11",
    "cs": "Tři verze Hard Steel War, jedna jízda",
    "en": "Three versions of Hard Steel War, one ride"
  },
  {
    "platform": "instagram",
    "code": "Dgw6vkvtAIb",
    "date": "2026-12-10",
    "cs": "Pět nových vozidel, kamery zásahů a výzkum",
    "en": "Five new vehicles, hit cameras and research"
  },
  {
    "platform": "tiktok",
    "code": "7717839066972114215",
    "date": "2026-12-11",
    "cs": "Nový znak Hard Steel War",
    "en": "The new Hard Steel War emblem"
  },
  {
    "platform": "tiktok",
    "code": "7717814884389424423",
    "date": "2026-12-11",
    "cs": "Tři verze Hard Steel War",
    "en": "Three versions of Hard Steel War"
  },
  {
    "platform": "tiktok",
    "code": "7717616879606500641",
    "date": "2026-12-10",
    "cs": "Nová vozidla a výzkumný strom",
    "en": "New vehicles and research tree"
  },
  {
    "platform": "tiktok",
    "code": "7707313851460619542",
    "date": "2026-11-12",
    "cs": "Zpráva z kabiny BMPT",
    "en": "A message from the BMPT cabin"
  },
  {
    "platform": "tiktok",
    "code": "7706131876473326870",
    "date": "2026-11-09",
    "cs": "Vyraz do bitvy",
    "en": "Head into battle"
  },
  {
    "platform": "tiktok",
    "code": "7704796205510970646",
    "date": "2026-11-05",
    "cs": "Ještě jedna bitva",
    "en": "One more battle"
  },
  {
    "platform": "tiktok",
    "code": "7704767440361786647",
    "date": "2026-11-05",
    "cs": "Cesta k bodu B",
    "en": "The road to point B"
  },
  {
    "platform": "tiktok",
    "code": "7704767082755493122",
    "date": "2026-11-05",
    "cs": "Tankové bitvy v prohlížeči",
    "en": "Tank battles in your browser"
  }
];
 const embedUrl=(code,platform='instagram')=>platform==='tiktok'?(/^\d{18,20}$/.test(code)?'https://www.tiktok.com/player/v1/'+code+'?autoplay=0&loop=0':null):platform==='instagram'&&/^[A-Za-z0-9_-]{5,40}$/.test(code)?'https://www.instagram.com/reel/'+code+'/embed/':null;
 const permalink=v=>v.platform==='tiktok'?'https://www.tiktok.com/@neplytegr.cz/video/'+v.code:'https://www.instagram.com/reel/'+v.code+'/';
 globalThis.HSWNewsVideos={videos,embedUrl,permalink};
 if(typeof document==='undefined')return;
 const api=globalThis.HSWNews,t=source=>api.translate(source),esc=api.escape,$=s=>document.querySelector(s);
 let renderedLanguage=null;
 function render(){
  if(renderedLanguage===api.getLanguage())return;renderedLanguage=api.getLanguage();
  $('#video-gallery').innerHTML=videos.map(v=>'<article class="video-card"><span class="tag">'+(v.platform==='tiktok'?'TikTok':'Instagram')+'</span><time datetime="'+v.date+'">'+esc(new Intl.DateTimeFormat(api.getLanguage()==='en'?'en-GB':'cs-CZ',{day:'numeric',month:'long',year:'numeric'}).format(new Date(v.date+'T12:00:00Z')))+'</time><h3>'+esc(v[api.getLanguage()])+'</h3><div data-video-container="'+v.code+'"></div><a class="text-button" href="'+permalink(v)+'" target="_blank" rel="noopener">'+esc(t('Otevřít původní video ↗'))+'</a></article>').join('');
  for(const video of videos){
   const url=embedUrl(video.code,video.platform);
   if(!url)continue;
   const box=document.querySelector('[data-video-container="'+video.code+'"]');
   const button=document.createElement('button');
   const label=t('Povolit jednou')+' · '+(video.platform==='tiktok'?'TikTok':'Instagram');
   button.type='button';
   button.className='button';
   button.textContent=label;
   box.append(button);
   button.addEventListener('click',()=>{
    const active=box.querySelector('iframe');
    if(active){active.remove();button.textContent=label;return;}
    const frame=document.createElement('iframe');
    frame.src=url;
    frame.title=video[api.getLanguage()];
    frame.className='video-frame';
    frame.allow='encrypted-media; fullscreen; picture-in-picture';
    frame.referrerPolicy='no-referrer';
    box.prepend(frame);
    button.textContent=t('Zavřít přehrávač');
   });
  }
 }
 function route(){const visible=location.hash==='#videos';$('#videos-view').hidden=!visible;$('#videos-nav').setAttribute('aria-current',visible?'page':'false');if(visible)render();else if(renderedLanguage){renderedLanguage=null;$('#video-gallery').replaceChildren();}}
 addEventListener('hashchange',route);addEventListener('news-language-change',()=>{if(location.hash==='#videos')render();});route();
})();
