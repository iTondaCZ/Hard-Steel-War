const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').replace(/\r\n/g,'\n');
const context=vm.createContext({MODULES:{},structuredClone});
for(const name of ['data','tactics','spatial','ballistics','simulation','zombies','accounts']){
  const start=html.indexOf(`MODULES["${name}.js"]=`);
  assert.ok(start>=0,name);
  vm.runInContext(html.slice(start,html.indexOf('\nMODULES[',start+1)),context);
}
const {getTank,normalizeLineup,lineupRank,LINEUP_SIZE}=context.MODULES['data.js'];
const {Game,VEHICLE_SPAWNS}=context.MODULES['simulation.js'];
const {ZombieGame}=context.MODULES['zombies.js'];
const {cloudProgress}=context.MODULES['accounts.js'];
const STARTERS=['pz4f2','m4a1','t341941','puma','m24','pt76'];
const battle=(lineup,options={})=>new Game({seed:9,randomTerrain:false,tankId:lineup[0],lineup,...options});
// Destroys the player and deploys `type`, as the deploy panel does.
function redeploy(game,type){
  game._destroy(game.player,null,'Test');
  return game.respawnPlayer(type);
}

test('a lineup keeps up to three different known vehicles of any nation',()=>{
  assert.equal(LINEUP_SIZE,3);
  assert.deepEqual([...normalizeLineup(['pz4f2','m4a1','pz4f2','nope','t341941','pt76'],'m24')],['pz4f2','m4a1','t341941']);
  assert.deepEqual([...normalizeLineup(['maus','m4a1'],'m24',STARTERS)],['m4a1'],'unresearched vehicles drop out');
  assert.deepEqual([...normalizeLineup(undefined,'m24')],['m24']);
  assert.deepEqual([...normalizeLineup('pz4f2','nope')],['pz4f2'],'an unknown fallback becomes the first vehicle');
  assert.equal(lineupRank(['pz4f2','tiger2','m4a1']),5);
});

test('cloud progress carries the lineup and keeps the selected vehicle in it',()=>{
  const saved=cloudProgress({unlocked:[...STARTERS,'tiger2'],selected:'tiger2',lineup:['pz4f2','tiger2','maus','m4a1']});
  assert.deepEqual([...saved.lineup],['pz4f2','tiger2','m4a1']);
  assert.equal(saved.selected,'tiger2');
  const old=cloudProgress({unlocked:STARTERS,selected:'m4a1'});
  assert.deepEqual([...old.lineup],['m4a1'],'saves from before lineups get the selected vehicle');
  const outside=cloudProgress({unlocked:STARTERS,selected:'m24',lineup:['pt76','puma']});
  assert.equal(outside.selected,'pt76','the hangar shows a lineup vehicle');
});

test('a battle with a choice of vehicles waits off the field for the first deployment',()=>{
  const game=battle(['pz4f2','m4a1','t341941']);
  assert.equal(game.awaitingDeploy,true);
  assert.equal(game.player.alive,false,'the player is not on the battlefield yet');
  assert.equal(game.outOfVehicles(),false);
  game.update(.5,{throttle:1});
  assert.equal(game.time,0,'the battle clock waits');
  assert.equal(game.respawnPlayer('tiger2'),false,'only lineup vehicles deploy');
  assert.equal(game.respawnPlayer('m4a1'),true);
  assert.equal(game.awaitingDeploy,false);
  assert.equal(game.player.type,'m4a1');
  assert.equal(game.player.alive,true);
  assert.equal(game.deploymentsLeft('m4a1'),VEHICLE_SPAWNS-1);
  assert.equal(game.deploymentsLeft('pz4f2'),VEHICLE_SPAWNS,'vehicles not deployed keep every deployment');
  assert.equal(game.respawnPlayer('pz4f2'),false,'no swapping while alive');
  game.update(.5,{});
  assert.ok(game.time>0);
});

test('a single-vehicle lineup deploys at once and counts as its first deployment',()=>{
  const game=battle(['m4a1']);
  assert.equal(game.awaitingDeploy,false);
  assert.equal(game.player.alive,true);
  assert.equal(game.deploymentsLeft('m4a1'),VEHICLE_SPAWNS-1);
});

test('each lineup vehicle deploys at most twice, then the lineup is spent',()=>{
  assert.equal(VEHICLE_SPAWNS,2);
  const game=battle(['pz4f2','m4a1']);
  assert.equal(game.respawnPlayer('pz4f2'),true);
  assert.equal(redeploy(game,'pz4f2'),true);
  assert.equal(game.deploymentsLeft('pz4f2'),0);
  game._destroy(game.player,null,'Test');
  assert.equal(game.respawnPlayer('pz4f2'),false,'a third deployment of the same vehicle is refused');
  assert.equal(game.respawnPlayer(),false,'the default is the vehicle just lost');
  assert.equal(game.outOfVehicles(),false);
  assert.equal(game.respawnPlayer('m4a1'),true);
  assert.equal(game.player.type,'m4a1');
  assert.equal(game.player.health,100);
  assert.equal(getTank(game.player.type).nation,'us');
  assert.equal(redeploy(game,'m4a1'),true);
  game._destroy(game.player,null,'Test');
  assert.equal(game.outOfVehicles(),true);
  assert.equal(game.respawnPlayer('m4a1'),false);
  assert.equal(game.respawnPlayer('pz4f2'),false);
  game.update(.5,{});
  assert.equal(game.player.alive,false,'the team fights on without the player');
});

test('bots are matched to the highest rank in the lineup and the lead vehicle picks the side',()=>{
  const enemyRanks=lineup=>{
    const ranks=[];
    for(const seed of [1,2,3,4,5]){
      const game=battle(lineup,{seed,navigate:false});
      for(const t of game.tanks.filter(t=>!t.isPlayer)){
        const spec=getTank(t.type);
        assert.equal(spec.nation==='de',t.team===0,`${t.type} fights for the lead vehicle's side`);
        if(t.team===1)ranks.push(spec.rank);
      }
    }
    return ranks;
  };
  assert.ok(enemyRanks(['pz4f2']).every(rank=>rank<=2));
  const mixed=enemyRanks(['pz4f2','m4a1','maus']);
  assert.ok(mixed.some(rank=>rank>2),'a high-rank vehicle raises the enemy ranks');
  assert.ok(mixed.every(rank=>rank<=7));
});

test('the player picks one of the team\'s three spawn points and keeps it',()=>{
  const game=battle(['pz4f2','m4a1']);
  const points=game.spawnPoints();
  assert.deepEqual([...points.map(p=>p.lane)],[0,1,2]);
  assert.ok(points.every(p=>p.z===points[0].z&&p.z<0),'all on the player\'s side of the map');
  assert.ok(points[0].x<points[1].x&&points[1].x<points[2].x,'west to east');
  const at=point=>Math.hypot(game.player.x-point.x,game.player.z-point.z)<60;
  assert.equal(game.respawnPlayer('m4a1',0),true);
  assert.ok(at(points[0]),'deployed at the west spawn');
  game._destroy(game.player,null,'Test');
  assert.equal(game.respawnPlayer('m4a1'),true);
  assert.ok(at(points[0]),'the chosen spawn is kept');
  game._destroy(game.player,null,'Test');
  assert.equal(game.respawnPlayer('pz4f2',2),true);
  assert.ok(at(points[2]),'deployed at the east spawn');
  game._destroy(game.player,null,'Test');
  assert.equal(game.respawnPlayer('pz4f2',7),true,'an unknown spawn keeps the last one');
  assert.ok(at(points[2]));
});

test('without a lineup the player keeps one vehicle and respawns freely',()=>{
  const game=new Game({seed:9,randomTerrain:false,navigate:false,tankId:'m4a1'});
  assert.equal(game.lineup,null);
  assert.equal(game.awaitingDeploy,false);
  assert.deepEqual([...game.spawnPoints()],[],'online battles keep everyone at the centre spawn');
  for(let i=0;i<5;i++)assert.equal(redeploy(game,'m4a1'),true);
  game._destroy(game.player,null,'Test');
  assert.equal(game.respawnPlayer('pz4f2'),false,'no other vehicle without a lineup');
  assert.equal(game.outOfVehicles(),false);
  assert.equal(game.respawnPlayer('m4a1',0),true);
  assert.ok(Math.abs(game.player.x-game.map.lanes[1])<60,'the spawn choice is ignored');
});

test('survival lets the player pick the starting vehicle but never respawns',()=>{
  const game=new ZombieGame({seed:9,randomTerrain:false,mapId:'valley',tankId:'pz4f2',lineup:['pz4f2','m4a1']});
  assert.equal(game.awaitingDeploy,true);
  assert.deepEqual([...game.spawnPoints()],[],'survival always starts where the horde is built');
  assert.equal(game.respawnPlayer('m4a1'),true);
  assert.equal(game.player.type,'m4a1');
  game._destroy(game.player,null,'Test');
  assert.equal(game.respawnPlayer('pz4f2'),false);
});
