const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8').replace(/\r\n/g,'\n');

function loadData(){
  const ctx=vm.createContext({MODULES:{},console});
  const start=html.indexOf('MODULES["data.js"]=');
  vm.runInContext(html.slice(start,html.indexOf('\nMODULES[',start+1)),ctx);
  return vm.runInContext(`({LINES:MODULES['data.js'].LINES,TANKS:MODULES['data.js'].TANKS,NATIONS:MODULES['data.js'].NATIONS})`,ctx);
}

test('every tank sits in a research line and requires an earlier tank of its nation',()=>{
  const {LINES,TANKS,NATIONS}=loadData();
  assert.deepEqual(Array.from(LINES,l=>l.id),['light','medium','heavy','td']);
  const lines=new Set(LINES.map(l=>l.id)),nations=new Set(NATIONS.map(n=>n.id)),byId=new Map(TANKS.map(t=>[t.id,t]));
  for(const t of TANKS){
    assert.ok(lines.has(t.line),t.id+' has a known line');
    assert.ok(nations.has(t.nation),t.id+' has a known nation');
    if(!t.requires)continue;
    const parent=byId.get(t.requires);
    assert.ok(parent,t.id+' requires an existing tank');
    assert.equal(parent.nation,t.nation,t.id+' requires a tank of its own nation');
    // Two tanks of one line may share a rank, the earlier one first (Tiger H1, then E).
    assert.ok(parent.rank<t.rank||parent.rank===t.rank&&parent.line===t.line&&TANKS.indexOf(parent)<TANKS.indexOf(t),t.id+' requires a lower rank or the tank just before it');
  }
  assert.equal(byId.get('m18').line,'td');
  assert.deepEqual([byId.get('bmpt').line,byId.get('bmpt').rank],['light',7]);
  assert.deepEqual([byId.get('tigerh1').rank,byId.get('tigere').rank,byId.get('tigere').requires],[4,4,'tigerh1']);
  // One path to the German tank destroyers, and the Tiger only after the Panther.
  assert.deepEqual(['sturer','jagdpanther','jagdtiger','tigerh1'].map(id=>[byId.get(id).rank,byId.get(id).requires]),
    [[3,'pz4h'],[4,'sturer'],[5,'jagdpanther'],[4,'panther']]);
  assert.deepEqual([byId.get('m18').rank,byId.get('m18').requires,byId.get('m18').cost>0],[3,null,true],'the M18 can be researched from the start');
  assert.equal(byId.get('btr80a').line,'light');
  assert.equal(byId.get('btr80a').requires,'pt76','the BTR-80A is researched straight from the PT-76');
});

test('the Puma, M24 and PT-76 are free rank I light starters; Panther and M36 sit behind the Pz IV H and M18',()=>{
  const {TANKS}=loadData(),byId=new Map(TANKS.map(t=>[t.id,t]));
  for(const [id,nation] of [['puma','de'],['m24','us'],['pt76','ussr']]){
    const t=byId.get(id);
    assert.ok(t,id+' exists');
    assert.deepEqual([t.nation,t.rank,t.line,t.cost,t.requires],[nation,1,'light',0,null],id+' is a free rank I light starter');
  }
  assert.deepEqual(['nation','rank','line','requires'].map(k=>byId.get('panther')[k]),['de',3,'medium','pz4h']);
  assert.deepEqual(['nation','rank','line','requires'].map(k=>byId.get('m36')[k]),['us',4,'td','m18']);
  assert.equal(byId.get('pt76').ammo,'heat');
  for(const id of ['puma','m24','pt76'])assert.match(html,new RegExp(String.raw`defaults=\{[^}]*unlocked:\[[^\]]*'${id}'`),id+' is unlocked in a new save');
  assert.match(html,/const STARTERS=\[[^\]]*'puma'[^\]]*'m24'[^\]]*'pt76'/,'cloud saves unlock the new starters too');
});

test('vehicle cards run from the lowest rank to the highest',()=>{
  const {TANKS,NATIONS}=loadData(),source=/const tanks=(TANKS\.filter\(t=>t\.nation===progress\.nation\)[^;]*);/.exec(html)[1];
  for(const n of NATIONS){
    const cards=new Function('TANKS','progress','return '+source)(TANKS,{nation:n.id}),ranks=Array.from(cards,t=>t.rank);
    assert.equal(cards.length,TANKS.filter(t=>t.nation===n.id).length);
    assert.deepEqual(ranks,[...ranks].sort((a,b)=>a-b),n.id);
  }
});

test('research tree renders one nation with rank bands and line columns',()=>{
  const source=html.slice(html.indexOf('function researchTree('),html.indexOf('function researchTabs('));
  assert.match(source,/research-band/);
  assert.match(source,/grid-row:\$\{r\+1\}/);
  assert.match(html,/data-research-nation="\$\{n\.id\}"/);
  assert.match(html,/if\(b\.dataset\.researchNation\)switchResearchNation\(b\.dataset\.researchNation\);/);
});
