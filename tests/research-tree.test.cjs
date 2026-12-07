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
    assert.ok(parent.rank<t.rank,t.id+' requires a lower rank');
  }
  assert.equal(byId.get('m18').line,'td');
  assert.equal(byId.get('bmpt').line,'td');
  assert.equal(byId.get('btr80a').line,'light');
});

test('research tree renders one nation with rank bands and line columns',()=>{
  const source=html.slice(html.indexOf('function researchTree('),html.indexOf('function researchTabs('));
  assert.match(source,/research-band/);
  assert.match(source,/grid-row:\$\{r\+1\}/);
  assert.match(html,/data-research-nation="\$\{n\.id\}"/);
  assert.match(html,/if\(b\.dataset\.researchNation\)switchResearchNation\(b\.dataset\.researchNation\);/);
});
