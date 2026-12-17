const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const context=vm.createContext({MODULES:{}});
for(const name of ['data.js','tactics.js','spatial.js','ballistics.js','simulation.js']){
  const start=html.indexOf(`MODULES["${name}"]=`);
  assert.ok(start>=0,name);
  vm.runInContext(html.slice(start,html.indexOf('\nMODULES[',start+1)),context);
}
const {Game}=context.MODULES['simulation.js'];
const {weaponFrame,GRAVITY}=context.MODULES['ballistics.js'];

test('coaxial fire converges with the current cannon trajectory on tilted terrain',()=>{
  const game=Object.create(Game.prototype);
  const tank={id:'player',team:0,type:'pz4f2',x:-200,y:0,z:-175,angle:.8,turretAngle:1.5,
    gunPitch:.1,alive:true,modules:{crew:100,turret:100}};
  Object.assign(game,{map:{id:'valley'},player:tank,shells:[],_serial:0,_event:()=>{}});
  const frame=weaponFrame(tank,game.map.id);
  assert.ok(Math.abs(frame.pose.pitch)+Math.abs(frame.pose.roll)>.01);
  const cannonTime=.8;
  const target={
    x:frame.muzzle.x+frame.direction.x*frame.speed*cannonTime,
    y:frame.muzzle.y+frame.direction.y*frame.speed*cannonTime-.5*GRAVITY*cannonTime**2,
    z:frame.muzzle.z+frame.direction.z*frame.speed*cannonTime
  };
  // The reticle is still moving sideways while the coaxial gun follows the turret.
  tank._aimX=target.x+frame.direction.z*100;
  tank._aimZ=target.z-frame.direction.x*100;
  game._rand=()=>.5;
  game._traceSegment=()=>null;
  assert.equal(game.fireMachineGunPlayer(),true);
  const shell=game.shells.at(-1),time=(target.x-shell.x)/shell.vx;
  assert.ok(time>0);
  assert.ok(Math.abs(shell.y+shell.vy*time-.5*GRAVITY*time**2-target.y)<1e-6);
  assert.ok(Math.abs(shell.z+shell.vz*time-target.z)<1e-6);
  assert.equal(game.fireMachineGunPlayer(),false,'the gun retains its cooldown');
});
