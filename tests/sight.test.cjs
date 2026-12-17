const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const ctx=vm.createContext({MODULES:{},console});
vm.runInContext(fs.readFileSync(path.join(root,'vendor/three.js'),'utf8'),ctx);
for(const name of ['data.js','appearance.js','ballistics.js','renderer.js']){
  const start=html.indexOf(`MODULES["${name}"]=`);
  assert.ok(start>=0,name);
  vm.runInContext(html.slice(start,html.indexOf('\nMODULES[',start+1)),ctx);
}
const {GRAVITY,hullPose,weaponFrame,solveWeaponAim}=ctx.MODULES['ballistics.js'];
const {Renderer}=ctx.MODULES['renderer.js'];
const THREE=vm.runInContext('THREE',ctx);

test('a close aim point converges from either BMPT cannon on a cross slope',()=>{
  const mapId='desert';
  const tank={type:'bmpt',angle:.6,turretAngle:.1,gunPitch:0,x:0,y:0,z:0};
  // Find a genuine cross slope without depending on the exact generated terrain heights.
  do {
    tank.x+=10;
  } while(tank.x<500&&Math.abs(hullPose(tank,mapId).roll)<.04);
  assert.ok(Math.abs(hullPose(tank,mapId).roll)>=.04,'test position is on a cross slope');

  const {root,gunY}=weaponFrame(tank,mapId);
  const target={x:root.x+3,y:root.y+gunY+.2,z:root.z+9};
  for(const barrelIndex of [0,1]){
    tank._barrelIndex=barrelIndex;
    const solution=solveWeaponAim(tank,mapId,target);
    assert.equal(solution.limited,false);
    const {muzzle,direction,speed}=weaponFrame(tank,mapId,{yaw:solution.yaw,pitch:solution.desiredPitch});
    const time=(target.z-muzzle.z)/(direction.z*speed);
    assert.ok(time>0,'the target is in front of the muzzle');
    const x=muzzle.x+direction.x*speed*time;
    const y=muzzle.y+direction.y*speed*time-.5*GRAVITY*time*time;
    assert.ok(Math.hypot(x-target.x,y-target.y)<.015,
      `barrel ${barrelIndex} missed by ${Math.hypot(x-target.x,y-target.y)} m`);
  }
});

test('the first-person scope crosshair converges on a nearby aim point',()=>{
  const mapId='works';
  const tank={type:'bmpt',angle:0,turretAngle:0,gunPitch:0,x:0,y:0,z:0,alive:true,sightRange:0};
  const frame=weaponFrame(tank,mapId);
  const camera=new THREE.PerspectiveCamera(15,4/3,.1,2000);
  camera.position.set(frame.root.x,frame.root.y+frame.gunY,frame.root.z);
  const target=new THREE.Vector3(camera.position.x,camera.position.y-.3,camera.position.z+10);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);

  const solution=solveWeaponAim(tank,mapId,target);
  assert.equal(solution.limited,false);
  tank.turretAngle=solution.yaw;
  tank.gunPitch=solution.desiredPitch;
  const renderer=Object.assign(Object.create(Renderer.prototype),{
    camera,map:{id:mapId},width:800,height:600,viewScope:true,aimFromCenter:()=>target
  });
  const cross=renderer.getSightCross({player:tank});
  assert.ok(cross);
  assert.ok(Math.hypot(cross.x-400,cross.y-300)<1,
    `scope is ${Math.hypot(cross.x-400,cross.y-300)} pixels from the aim point`);
  assert.deepEqual(Array.from(cross.marks,mark=>mark.range),[400,800,1200,1600]);
});
