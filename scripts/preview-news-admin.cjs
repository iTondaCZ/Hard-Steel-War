/* Local visual demo only. Never contacts Supabase or changes production roles. */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),port=4187,base='http://127.0.0.1:'+port;
const token='local-preview-admin',uid='00000000-0000-4000-8000-000000000001';
let items=[
 {id:'demo-map',title:'Zimní mapa',description:'Nové trasy, krytí a zasněžené bojiště. Ladíme podobu další mapy.',status:'todo',position:0,revision:1,upvotes:38,downvotes:2,score:36,my_vote:0},
 {id:'demo-tank',title:'Custom tanky',description:'Připravujeme pravidla a editor pro vlastní tankové sestavy.',status:'doing',position:1,revision:1,upvotes:64,downvotes:3,score:61,my_vote:0},
 {id:'demo-hit',title:'Lepší odezva zásahů',description:'Přehlednější potvrzení zásahu a zpětná vazba během bitvy.',status:'done',position:2,revision:1,completed_at:new Date().toISOString(),upvotes:26,downvotes:1,score:25,my_vote:0}
];
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon'};
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const send=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
 const url=new URL(req.url,base),isAdmin=req.headers.authorization==='Bearer '+token;
 if(req.method==='POST'){
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>16000){send({},413);return;}}
  let body;try{body=JSON.parse(raw||'{}');}catch{send({},400);return;}
  if(url.pathname==='/auth/v1/token'&&body.email==='admin@example.test'&&body.password==='preview-only')return send({access_token:token,refresh_token:token,expires_in:3600,user:{id:uid}});
  if(url.pathname==='/auth/v1/logout')return send({});
  if(url.pathname==='/rest/v1/rpc/hsw_account'&&isAdmin)return send({username:'Ukázka admina',player_id:uid,revision:1});
  if(url.pathname==='/rest/v1/rpc/hsw_roadmap')return send({can_edit:isAdmin,items:items.map(i=>({...i,my_vote:isAdmin?i.my_vote:0}))});
  if(url.pathname==='/rest/v1/rpc/hsw_roadmap_save'&&isAdmin){
   let item=items.find(i=>i.id===body.p_id);if(item&&item.revision!==body.p_revision)return send({message:'roadmap_conflict'},409);
   if(!['todo','doing','done'].includes(body.p_status))return send({},400);
   if(!item){item={id:'demo-'+Date.now(),revision:0,upvotes:0,downvotes:0,score:0,my_vote:0};items.push(item);}
   Object.assign(item,{title:body.p_title,description:body.p_description,status:body.p_status,position:body.p_position,revision:item.revision+1,completed_at:body.p_status==='done'?item.completed_at||new Date().toISOString():null});return send(item);
  }
  if(url.pathname==='/rest/v1/rpc/hsw_roadmap_delete'&&isAdmin){
   const item=items.find(i=>i.id===body.p_id);if(!item)return send({message:'roadmap_task_missing'},400);if(item.revision!==body.p_revision)return send({message:'roadmap_conflict'},409);
   items=items.filter(i=>i!==item);return send(null);
  }
  if(url.pathname==='/rest/v1/rpc/hsw_roadmap_vote'&&isAdmin){const item=items.find(i=>i.id===body.p_task);if(!item||![-1,0,1].includes(body.p_value))return send({},400);if(item.my_vote===1)item.upvotes--;if(item.my_vote===-1)item.downvotes--;item.my_vote=body.p_value;if(item.my_vote===1)item.upvotes++;if(item.my_vote===-1)item.downvotes++;item.score=item.upvotes-item.downvotes;return send({});}
  return send({message:'Demo: tato operace není dostupná.'},403);
 }
 let name;try{name=decodeURIComponent(url.pathname);}catch{res.writeHead(400).end();return;}
 if(name==='/')name='/news.html';
 // Only public news assets are served, never repository metadata or arbitrary files.
 if(!/^\/(?:news(?:-[a-z]+)?\.(?:html|css|js)|news-media\/[a-z-]+\.svg|icons\/[a-z0-9-]+\.png)$/.test(name)){res.writeHead(404).end();return;}
 let data;try{data=fs.readFileSync(path.join(root,name));}catch{res.writeHead(404).end();return;}
 if(name==='/news.js')data=data.toString().replace('https://qbgneskwttgxmcktqkfr.supabase.co',base);
 if(name==='/news.html')data=data.toString().replace('<body>','<body><aside class="admin-preview-note">LOKÁLNÍ UKÁZKA ADMINA · Testovací úkoly a hlasy. Bez přístupu k živé databázi.</aside>');
 res.writeHead(200,{'Content-Type':types[path.extname(name)]||'application/octet-stream'});res.end(data);
}).listen(port,'127.0.0.1',()=>console.log(base+'/news.html#roadmap — demo login: admin@example.test / preview-only'));
