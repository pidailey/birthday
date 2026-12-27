import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {furnitureRecipe} from '../src/nyc/street-furniture/recipes.ts';
import {createFurniturePlacement,recipePlacement,placementBounds,segmentTouchesRect,worldPoint,rectCorners,PEDESTRIAN_LANE} from '../src/nyc/street-furniture/placement.ts';
import {emitFurniture} from '../src/nyc/street-furniture/adapter.ts';
import {buildStreetDetail} from '../src/nyc/street-detail.ts';
import {insidePolygon,tileHeight,tileOrigin} from '../src/nyc/model.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
import {estateToCity,withinProperty,onApproach} from '../src/nyc/site.ts';
const rect=(x1,z1,x2,z2)=>[[10*x1,10*z1,10*x2,10*z1,10*x2,10*z2,10*x1,10*z2]];
const pose={x:30,z:22,dx:1,dz:0},origin={x:0,z:0},flat=()=>5;
const tile={id:'0,0',walk:[rect(10,20,90,23)],roads:[rect(10,23,90,35)],b:[],trees:[]};
const lamp=furnitureRecipe('streetlight','near',4),shape=recipePlacement(lamp);
const approx=(a,b)=>assert.ok(Math.abs(a-b)<.00005,`${a} != ${b}`);

test('oriented rectangle placement is conservative across actual road, sidewalk holes and overhangs',()=>{
 assert.equal(PEDESTRIAN_LANE,.70);assert.equal(createFurniturePlacement(tile,origin,flat)(pose,shape),true);
 const wrongRoad={...pose,z:23.1},narrow={...tile,walk:[rect(10,21.7,90,23)]};
 assert.equal(createFurniturePlacement(tile,origin,flat)(wrongRoad,shape),false);
 assert.equal(createFurniturePlacement(narrow,origin,flat)(pose,shape),false,'cannot keep clear pedestrian lane');
 const hole={...tile,walk:[[[100,200,900,200,900,230,100,230],[299,219,301,219,301,221,299,221]]]};
 assert.equal(createFurniturePlacement(hole,origin,flat)(pose,shape),false,'tiny fully enclosed hole');
 const roofObstacle={...tile,b:[[100,0,0,123,0,rect(29.8,23.1,30.2,23.7)]]};
 assert.equal(createFurniturePlacement(roofObstacle,origin,flat)(pose,shape),false,'elevated arm cannot enter actual building footprint');
 const tree={...tile,trees:[[300,222,10]]};assert.equal(createFurniturePlacement(tree,origin,flat)(pose,shape),false);
 assert.equal(createFurniturePlacement(tile,origin,(x,z)=>z*.4)(pose,shape),false,'steep support');
 assert.equal(createFurniturePlacement(tile,origin,flat)({...pose,dx:.3,dz:0},shape),false,'non-unit basis');
 const r={x1:0,x2:1,z1:0,z2:1};assert.ok(segmentTouchesRect({x:-2,z:.5},{x:2,z:.5},r));assert.ok(segmentTouchesRect({x:.2,z:.2},{x:.8,z:.8},r));assert.equal(segmentTouchesRect({x:-2,z:1.01},{x:2,z:1.01},r),false);
});
test('actual fictional gate and ramp protected even when broad synthetic sidewalk would accept a prop',()=>{
 const id='7,4',o=tileOrigin(id),p=estateToCity(18,31),q={x:p.x-o.x,z:p.z-o.z,dx:1,dz:0};
 const t={...tile,id,walk:[rect(0,0,512,512)],roads:[]},fit=createFurniturePlacement(t,o,flat);
 assert.equal(fit(q,shape),false);assert.equal(fit({...q,x:q.x+70},shape),true);
 const a=estateToCity(18,34.8);assert.equal(fit({x:a.x-o.x,z:a.z-o.z,dx:1,dz:0},shape),false,'ramp halo clearance');
});
test('whole-prop budget, exact local basis and lamp glow below the genuine lens',()=>{
 const calls=[],pen={room:n=>n<=lamp.triangles+80,box:(...a)=>calls.push(['box',a]),tube:(...a)=>calls.push(['tube',a])};
 assert.equal(emitFurniture(pen,lamp,pose,5,81),null);assert.equal(calls.length,0);
 const p={x:50,z:70,dx:0,dz:1},r=emitFurniture(pen,lamp,p,5,80);assert.equal(r.parts,lamp.parts.length);assert.equal(r.triangles,lamp.triangles);
 const lens=lamp.parts.find(x=>x.surface==='lens'),point=worldPoint(p,lens.center[0],lens.center[2]);approx(r.glow.x,point.x);approx(r.glow.z,point.z);approx(r.glow.y,5+lens.center[1]-lens.size[1]/2-.004);assert.ok(r.glow.width<lens.size[0]&&r.glow.length<lens.size[2]);
 assert.equal(calls.reduce((n,[k,a])=>n+(k==='box'?12:4*a[5]),0),lamp.triangles);
});
const read=p=>readFileSync(new URL('../public/nyc-data/'+p,import.meta.url)),manifest=JSON.parse(read('manifest.json'));
const material=new THREE.MeshStandardMaterial({vertexColors:true});const mats={streetDetail:material,streetLampGlow:material,streetLightPool:material};
function stats(g){let draws=0,tri=0;g.traverse(x=>{if(x.isMesh){draws++;tri+=(x.geometry.index?.count??x.geometry.attributes.position.count)/3*(x.isInstancedMesh?x.count:1);assert.ok(x.geometry.attributes.position.array.every(Number.isFinite))}});return {draws,tri}}
function dispose(g){g.traverse(x=>{if(x.isMesh)x.geometry.dispose()})}
test('real street furniture replacement keeps mapped gate clear and exact near/medium budgets, shared three draws',()=>{
 let actualLamps=0,actualSignals=0,actualBins=0,actualHydrants=0;
 for(const [id,focus] of [['7,4',null],['7,4',{x:250,z:260}],['8,3',{x:260,z:250}],['10,1',{x:260,z:250}]]){
  const [pack,offset,length]=manifest.tiles[id],raw=JSON.parse(gunzipSync(read(pack).subarray(offset,offset+length))),original=JSON.stringify(raw),tile=projectEstateSeam(raw),o=tileOrigin(id),gate=estateToCity(18,37),at=focus??{x:gate.x-o.x,z:gate.z-o.z},h=(x,z)=>tileHeight(tile,x,z),fit=createFurniturePlacement(tile,o,h);
  for(const mobile of [false,true]){
   const g=buildStreetDetail(tile,mats,mobile,h,at),f=g.userData.streetFurniture,s=stats(g);
   assert.ok(s.draws<=3&&s.tri<=(mobile?5400:10800));assert.ok(f.props<=(mobile?17:30)&&f.lamps<=(mobile?7:12)&&f.signs<=(mobile?3:6));
   assert.ok(f.records.length>0&&f.records.length<=f.props);if(id==='7,4')assert.ok(f.lamps>=2);
   for(const [i,r] of f.records.entries()){
    assert.ok(fit(r.pose,r.placement));for(const other of f.records.slice(0,i))assert.ok(Math.hypot(other.pose.x-r.pose.x,other.pose.z-r.pose.z)>=5.5-.00001);
    for(const p of rectCorners(r.pose,r.placement.ground)){assert.ok(tile.walk.some(b=>insidePolygon(b,p.x,p.z)));assert.ok(!tile.roads.some(b=>insidePolygon(b,p.x,p.z)));assert.ok(!withinProperty(o.x+p.x,o.z+p.z,.35)&&!onApproach(o.x+p.x,o.z+p.z))}
    if(r.kind==='streetlight')actualLamps++;if(r.kind==='signal')actualSignals++;if(r.kind==='bin')actualBins++;if(r.kind==='hydrant')actualHydrants++;
   }
   const light=g.getObjectByName('Illustrative street lamp glow'),pools=g.getObjectByName('Illustrative near-street lamp pools');assert.equal(light?.count??0,f.lamps);assert.equal(pools?.count??0,f.lamps);
   if(light){let i=0;const matrix=new THREE.Matrix4(),pos=new THREE.Vector3(),q=new THREE.Quaternion(),scale=new THREE.Vector3();for(const r of f.records.filter(x=>x.kind==='streetlight')){
    light.getMatrixAt(i++,matrix);matrix.decompose(pos,q,scale);const lens=furnitureRecipe('streetlight',r.lod,0).parts.find(x=>x.surface==='lens'),p=worldPoint(r.pose,lens.center[0],lens.center[2]);approx(pos.x,p.x);approx(pos.z,p.z);approx(pos.y,h(r.pose.x,r.pose.z)+.24+lens.center[1]-lens.size[1]/2-.004);approx(scale.y,.006);
   }}
   const again=buildStreetDetail(tile,mats,mobile,h,at);assert.deepEqual(again.userData.streetFurniture,f);assert.equal(stats(again).tri,s.tri);dispose(g);dispose(again);
  }assert.equal(JSON.stringify(raw),original);
 }
 assert.ok(actualLamps>20&&actualSignals>=1&&actualBins>=5&&actualHydrants>=5);
});

test('actual eligible park bench stays in one validated pose across medium and nearby focus rebuilds',()=>{
 const id='7,3',[pack,offset,length]=manifest.tiles[id],raw=JSON.parse(gunzipSync(read(pack).subarray(offset,offset+length))),tile=projectEstateSeam(raw),o=tileOrigin(id),h=(x,z)=>tileHeight(tile,x,z),fit=createFurniturePlacement(tile,o,h);
 const expected={x:162.3308572005034,z:157.47076421013753};let first;
 for(const [i,focus] of [{x:146,z:106.75},{x:166.32,z:157.79},{x:168.32,z:157.79},{x:169.32,z:157.79}].entries()){
  const g=buildStreetDetail(tile,mats,false,h,focus),f=g.userData.streetFurniture,r=f.records.find(r=>r.kind==='bench'&&Math.hypot(r.pose.x-expected.x,r.pose.z-expected.z)<.01);
  assert.ok(r,'bench remains eligible at focus '+JSON.stringify(focus));assert.ok(fit(r.pose,r.placement));assert.equal(r.lod,i?'near':'medium');
  if(first){assert.deepEqual(r.pose,first.pose);assert.deepEqual(r.placement,first.placement)}else first=r;
  const s=stats(g);assert.ok(s.draws<=3&&s.tri<=10800);dispose(g);
 }
});
