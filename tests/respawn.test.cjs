const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');

const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const context=vm.createContext({MODULES:{},URL,crypto,structuredClone});
for(const name of ['data','tactics','spatial','ballistics','simulation','appearance','leaderboard',
  'multiplayer-game','realtime','online-config','public-server','public-battle','cloud-room']){
  const start=html.indexOf(`MODULES["${name}.js"]=`);
  assert.ok(start>=0,name);
  vm.runInContext(html.slice(start,html.indexOf('\nMODULES[',start+1)),context);
}
const {Game}=context.MODULES['simulation.js'];
const {HostedBattle,ReplicaBattle,makeSnapshot}=context.MODULES['multiplayer-game.js'];
const {PublicBattle}=context.MODULES['public-battle.js'];
const {CloudRoom}=context.MODULES['cloud-room.js'];
const host={id:'host-profile',nick:'Host',tankId:'pz4f2'};
const guest={id:'guest-profile',nick:'Guest',tankId:'m4a1'};
const descriptor={id:'test-match',mapId:'valley',seed:9,host,guest};

test('solo respawn is immediate while a destroyed bot waits for its timer',()=>{
  const battle=new Game({seed:9,randomTerrain:false});
  const {player}=battle;
  const bot=battle.tanks.find(t=>t.team!==player.team);
  assert.equal(battle.respawnPlayer(),false);
  battle._destroy(bot,null,'Test');
  battle._destroy(player,null,'Test');
  const wait=bot.respawnIn;
  assert.ok(wait>=7&&wait<10);
  assert.ok(player.respawnIn>0);
  assert.equal(battle.respawnPlayer(),true);
  assert.equal(player.alive,true);
  assert.equal(bot.alive,false);
  battle.update(.05,{});
  assert.equal(bot.respawnIn,wait-.05);
  bot.respawnIn=.01;
  battle.update(.05,{});
  assert.equal(bot.alive,true);
});

test('the hosted authority accepts a dead guest’s replica command immediately',()=>{
  const battle=new HostedBattle(descriptor);
  const remote=battle.tanks.find(t=>t.id==='guest');
  const commands=[];
  const replica=new ReplicaBattle(descriptor,{onCommand:name=>{
    commands.push(name);
    assert.equal(battle.command('guest',name),true);
  }});
  battle._destroy(remote,null,'Test');
  assert.ok(remote.respawnIn>0);
  assert.equal(replica.receive(makeSnapshot(battle,1),1000),true);
  assert.equal(replica.player.alive,false);
  assert.equal(replica.respawnPlayer(),false);
  assert.deepEqual(commands,['respawn']);
  assert.equal(remote.alive,true);
  assert.equal(replica.player.alive,false);
  assert.equal(replica.receive(makeSnapshot(battle,2),1050),true);
  replica.advance(.05,{},1200);
  assert.equal(replica.player.alive,true);
  assert.equal(replica.respawnPlayer(),false);
  assert.deepEqual(commands,['respawn']);
  assert.equal(battle.command('guest','respawn'),false);
});

test('the cloud room forwards respawn to the public authority without a cooldown',()=>{
  const battle=new PublicBattle({mapId:'valley',seed:9});
  const room=new CloudRoom({profile:guest,now:()=>1000});
  const {tank}=battle.add(room.id,guest);
  const replica=new ReplicaBattle(battle.descriptorFor(room.id),{onCommand:name=>room.action(name)});
  Object.assign(room,{authority:battle,game:replica,peers:[{id:room.id}],phase:'battle',transport:{joined:true}});
  battle._destroy(tank,null,'Test');
  assert.ok(tank.respawnIn>0);
  assert.equal(replica.receive(battle.project(room.id,makeSnapshot(battle,1)),1000),true);
  replica.respawnPlayer();
  assert.equal(room.commandCounts.get(room.id).respawn,1);
  assert.equal(tank.alive,true);
});

test('the R key and respawn panel button share the respawn entry point',()=>{
  assert.match(html,/id="respawn-button"[^>]*>/);
  assert.match(html,/if\(b\.id==='respawn-button'.*?else respawn\(\);\}/);
  assert.match(html,/if\(e\.code==='KeyR'\)\{e\.preventDefault\(\);if\(!e\.repeat&&deploy!=='spent'\)respawn\(\)/);
  assert.match(html,/function respawn\(\)\{\s*if\(!game\?\.respawnPlayer\(game\.lineup\?deployChoice:undefined,spawnChoice\)\)return/);
});
