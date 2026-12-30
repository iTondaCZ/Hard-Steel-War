const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');

const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const context=vm.createContext({MODULES:{},URL,crypto,structuredClone,performance});
for(const name of ['data','tactics','spatial','ballistics','simulation','appearance','leaderboard','multiplayer-game','zombies']){
  const start=html.indexOf(`MODULES["${name}.js"]=`);
  assert.ok(start>=0,name);
  vm.runInContext(html.slice(start,html.indexOf('\nMODULES[',start+1)),context);
}
const {Game}=context.MODULES['simulation.js'];
const {HostedBattle,ReplicaBattle,makeSnapshot}=context.MODULES['multiplayer-game.js'];
const {ZombieGame}=context.MODULES['zombies.js'];

// A quiet battlefield: only the developer tank and one enemy that stands still.
function duel(mapId,distance,events=[]){
  const game=new Game({seed:9,mapId,randomTerrain:false,onEvent:e=>events.push(e)});
  const enemy=game.tanks.find(t=>t.team===1);
  game.tanks=[game.player,enemy];
  game._botControl=()=>{};
  assert.ok(game.enableDeveloperTank());
  const off=c=>Math.abs(Math.hypot(c.x-game.player.x,c.z-game.player.z)-distance);
  const cell=game._nav.cells.filter(c=>c.open).sort((a,b)=>off(a)-off(b)).find(c=>game._pathfind(game.player,c).length);
  Object.assign(enemy,{x:cell.x,z:cell.z,y:cell.height});
  return {game,enemy};
}
const run=(game,seconds,done=()=>false)=>{for(let t=0;t<seconds&&!done();t+=.1)game.update(.1,{});};

for(const mapId of context.MODULES['data.js'].MAPS.map(m=>m.id))test(`figures walk to the enemy and destroy it: ${mapId}`,()=>{
  const events=[],{game,enemy}=duel(mapId,150,events);
  assert.ok(game.devPower('fiveSahurs'));
  assert.ok(game.devPower('fivePatapims'));
  assert.equal(game.sahurs.length,10);
  run(game,150,()=>!enemy.alive);
  assert.equal(enemy.alive,false);
  assert.equal(game.player.alive,true);
  assert.equal(game.sahurs.length,9,'one figure is used up');
  assert.equal(events.filter(e=>e.figure).length,1);
  const kill=events.find(e=>e.type==='kill');
  assert.equal(kill.sourceId,'player');
  assert.match(kill.reason,/Sahur|Patapim/);
});

test('figures spare allies and ignore enemies they cannot touch',()=>{
  const {game,enemy}=duel('valley',150),ally={...enemy,id:'ally-9',team:0,x:game.player.x+6,z:game.player.z,y:game.player.y};
  game.tanks.push(ally);
  enemy.flight={x:0,y:50,z:0};
  assert.ok(game.devPower('fiveSahurs'));
  run(game,5);
  assert.equal(ally.alive,true);
  assert.equal(game.player.alive,true);
  assert.equal(game.sahurs.length,5);
});

test('an enemy beyond the blast survives, one inside it does not',()=>{
  const {game,enemy}=duel('valley',150);
  const near={...enemy,id:'enemy-8',x:enemy.x+7},far={...enemy,id:'enemy-9',x:enemy.x+60};
  game.tanks.push(near,far);
  game._addFigure('patapim',enemy.x-3,enemy.z,0,0,'player');
  run(game,1.2);
  assert.equal(enemy.alive,false);assert.equal(near.alive,false);assert.equal(far.alive,true);
});

test('in survival figures blow up zombies',()=>{
  const game=new ZombieGame({seed:9,mapId:'valley',randomTerrain:false});
  game.enableDeveloperTank();
  const z=game.zombies[0];
  game._addFigure('sahur',z.x+1,z.z,0,0,'player');
  const before=game.zombies.filter(z=>z.alive).length;
  run(game,2,()=>!game.sahurs.length);
  assert.equal(game.sahurs.length,0);
  assert.ok(game.zombies.filter(z=>z.alive).length<before);
});

test('online battles hunt the other team and share the figures with guests',()=>{
  const descriptor={id:'test-match',mapId:'valley',seed:9,host:{id:'host-profile',nick:'Host',tankId:'pz4f2'},guest:{id:'guest-profile',nick:'Guest',tankId:'m4a1'}};
  const host=new HostedBattle(descriptor),guest=host.tanks.find(t=>t.id==='guest');
  assert.ok(host.enableDeveloperTank(guest));
  assert.ok(host.devPower('fivePatapims',guest));
  assert.ok(host.sahurs.every(s=>s.team===guest.team&&s.owner==='guest'));
  host.update(.1,{});
  const replica=new ReplicaBattle(descriptor);
  assert.equal(replica.receive(JSON.parse(JSON.stringify(makeSnapshot(host,1)))),true);
  assert.equal(replica.sahurs.length,5);
  host._addFigure('sahur',host.player.x+3,host.player.z,0,guest.team,'guest');
  run(host,1.2);
  assert.equal(host.player.alive,false);
  assert.equal(guest.alive,true);
});
