const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/\r\n/g,'\n');

test('tank models have valid low-poly geometry and distinct variant shapes',()=>{
  const ctx=vm.createContext({MODULES:{},console});
  vm.runInContext(fs.readFileSync(path.join(root,'vendor/three.js'),'utf8'),ctx);
  for(const name of ['data.js','appearance.js','ballistics.js','renderer.js']){
    const start=html.indexOf(`MODULES["${name}"]=`,0);
    let source=html.slice(start,html.indexOf('\nMODULES[',start+1));
    if(name==='renderer.js')source=source.replace('return {terrainGeometry,muzzleEffectProfile,Renderer};',
      'localTexture=()=>null; return {makeTankBase,Renderer,VEHICLE_PROFILES};');
    vm.runInContext(source,ctx);
  }
  const models=vm.runInContext(`MODULES['data.js'].TANKS.map(t=>[t.id,MODULES['renderer.js'].makeTankBase(t.id)])`,ctx);
  const signatures=new Map();
  for(const [id,model] of models){
    const shapes=[];
    let triangles=0,batches=0;
    model.group.updateMatrixWorld(true);
    model.group.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const {attributes,index,groups}=mesh.geometry;
      const {position}=attributes;
      const required=['position','normal','uv'];
      if(mesh.material.vertexColors)required.push('color');
      for(const name of required){
        const attr=attributes[name];
        assert.equal(attr?.count,position.count,id+' has '+name+' for each vertex');
        assert.ok(attr.array.every(Number.isFinite),id+' has finite '+name+' values');
      }
      const normals=attributes.normal.array;
      for(let i=0;i<normals.length;i+=3){
        const length=normals[i]**2+normals[i+1]**2+normals[i+2]**2;
        if(Math.abs(length-1)>.001)assert.fail(id+' has an invalid normal at vertex '+i/3);
      }
      assert.ok(mesh.matrixWorld.elements.every(Number.isFinite),id+' has a finite transform');
      if(mesh.isInstancedMesh){
        const matrix=mesh.matrix.clone();
        assert.ok(mesh.count>0 && mesh.count<=mesh.instanceMatrix.count,id+' has a valid instance count');
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,matrix);
          assert.ok(matrix.elements.every(Number.isFinite) && matrix.determinant()>0,id+' has a valid instance '+i);
        }
      }
      // Instancing repeats the triangles but keeps one draw per material group.
      triangles+=(index?.count??position.count)/3*(mesh.isInstancedMesh?mesh.count:1);
      batches+=Array.isArray(mesh.material)?groups.length:1;
      shapes.push([Array.from(position.array),mesh.matrixWorld.elements]);
    });
    // The twin-barrel BMPT and independently animated wheels need extra headroom.
    const maxTriangles=id==='bmpt'?21000:16000;
    const maxBatches=model.wheels?.length?42:26;
    assert.ok(triangles>0 && triangles<=maxTriangles,id+' uses '+triangles+' triangles, budget '+maxTriangles);
    assert.ok(batches<=maxBatches,id+' uses '+batches+' batches, budget '+maxBatches);
    signatures.set(id,JSON.stringify(shapes));
  }
  const byId=new Map(models),spec=id=>vm.runInContext(`MODULES['data.js'].getTank('${id}')`,ctx);
  const {Box3,Vector3}=vm.runInContext('THREE',ctx);
  const profiles=ctx.MODULES['renderer.js'].VEHICLE_PROFILES;
  for(const [id,m] of models){
    const wheeled=spec(id).wheeled;
    assert.equal(m.wheels?.length||0,wheeled?8:0,id+' has the right number of animated wheels');
    // Measure rendered vertices at rest. The long-standing simulation boxes
    // are intentionally separate (e.g. Puma 6.02 m body vs 6.80 m overall).
    const [length,overall,width,height]=profiles[id];
    const bounds=new Box3().setFromObject(m.hull,true);
    const body=bounds.getSize(new Vector3());
    for(const part of m.turret.children)if(part!==m.roofDetails)bounds.expandByObject(part,true);
    const full=bounds.getSize(new Vector3());
    const close=(actual,expected,dimension)=>assert.ok(Math.abs(actual-expected)<.005,
      id+' '+dimension+' is '+actual+' m, expected '+expected+' m');
    close(bounds.min.y,0,'ground level');
    close(body.z,length,'body length');
    close(full.x,width,'width');
    close(full.z,overall,'overall length');
    close(bounds.max.y,height,'fixed height');
    assert.deepEqual([m.width,m.length,m.height],[width,length,height]);
  }
  for(const id of ['puma','panther','m24','m36','pt76']){
    const layout=ctx.MODULES['data.js'].tankLayout(id);
    assert.deepEqual([layout.width,layout.length],[spec(id).width,spec(id).length],id+' keeps its simulation dimensions');
  }
  for(const [a,b] of [['pz4f2','pz4h'],['tigerh1','tigere'],['m4a1','m4a2'],['m4a2','m4a376'],['t341941','t341942'],['t341942','t3485'],['is1','is2'],
    ['m24','m36'],['m36','m18'],['puma','btr80a'],['panther','pz4h'],['pt76','m24']]){
    assert.notEqual(signatures.get(a),signatures.get(b),a+' differs from '+b);
  }
  const lineup=vm.runInContext(`(()=>{
    const r=Object.create(MODULES['renderer.js'].Renderer.prototype);
    r.camera=new THREE.PerspectiveCamera(34,1600/340,.1,180);
    r.scene=new THREE.Scene();r.scene.fog=new THREE.FogExp2('#111b1e',.01);
    r.world=new THREE.Group();r.dynamic=new THREE.Group();r.resize=()=>{};
    r.clearWorld=()=>{r.world.clear();r.dynamic.clear();};
    r.hemi=new THREE.HemisphereLight();
    r.sun=new THREE.DirectionalLight();r.fill=new THREE.DirectionalLight();
    r.renderer={};
    const members=MODULES['data.js'].TANKS.slice(0,8).map((t,i)=>({id:String(i),tankId:t.id,team:i%2}));
    r.setLobby(members,8);
    const tanks=r.dynamic.children.filter(c=>c.isGroup),first=tanks[0];
    r.setLobby(members.map(m=>({...m,ready:true})),8);
    const reused=r.dynamic.children.includes(first);
    const positions=tanks.map(t=>t.position.x);
    r.setLobby(members.slice(0,2),4);
    return {positions,reused,count:r.dynamic.children.filter(c=>c.isGroup).length,
      cameraWidth:r.lobbyCamera.right-r.lobbyCamera.left,mode:r.mode};
  })()`,ctx);
  assert.equal(new Set(lineup.positions).size,8,'each player has a separate position');
  assert.ok(lineup.reused,'ready changes do not rebuild the models');
  assert.equal(lineup.count,2,'departed players are removed');
  assert.equal(lineup.cameraWidth,36);
  assert.equal(lineup.mode,'lobby');
});

test('Escape closes account and scores even while a form field has focus',()=>{
  const start=html.indexOf("document.addEventListener('keydown',e=>{\n  if(e.target.id==='server-chat-input')");
  assert.ok(start>=0);
  const end=html.indexOf("  if(!game||paused)return;",start);
  for(const view of ['account','scores']){
    let handler,closed=0,prevented=0;
    const ctx=vm.createContext({
      document:{addEventListener:(_,fn)=>handler=fn},customDraft:null,sim:{open:false},game:null,
      modalView:view,performance:{now:()=>1000},lastUnlock:0,
      closeModal:()=>closed++,pause:()=>assert.fail('unexpected pause')
    });
    vm.runInContext(html.slice(start,end)+'});',ctx);
    handler({code:'Escape',target:{id:'username',matches:()=>true},preventDefault:()=>prevented++});
    assert.equal(closed,1);assert.equal(prevented,1);
  }
});

test('account and scores click handlers do not reopen a dialog after its close button',()=>{
  // Model the actual ancestor relationship: the backdrop also has data-view.
  function element(tag,dataset={},parent=null){
    return {tag,dataset,parent,closest(selector){
      const match=/^(button)?\[data-([a-z-]+)(?:="([^"]+)")?\]$/.exec(selector);
      assert.ok(match,'supported selector: '+selector);
      const key=match[2].replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
      for(let node=this;node;node=node.parent){
        if((!match[1]||node.tag===match[1])&&key in node.dataset&&
          (match[3]===undefined||node.dataset[key]===match[3]))return node;
      }
      return null;
    }};
  }
  for(const view of ['account','scores']){
    let handler,opened=0;
    const marker=view==='account'?'class AccountUI{':'async function showScores(';
    const start=html.indexOf("document.addEventListener('click',e=>{",html.indexOf(marker));
    const end=html.indexOf('\n  });',start);
    const source=view==='account'?html.slice(start,end+6):html.slice(start,html.indexOf('\n});',start)+4);
    const ctx=vm.createContext({document:{addEventListener:(_,fn)=>handler=fn},
      open:()=>opened++,showScores:()=>opened++});
    vm.runInContext(source,ctx);
    const backdrop=element('div',{view}),dialog=element('section',{},backdrop);
    const closeButton=element('button',{},dialog);
    handler({target:closeButton});
    handler({target:element('span',{},closeButton)});
    handler({target:element('p',{},dialog)});
    assert.equal(opened,0,view+' stays closed and content clicks do not reopen it');
    handler({target:element('span',{},element('button',{view},dialog))});
    assert.equal(opened,1,view+' still opens from its navigation button');
  }
});
