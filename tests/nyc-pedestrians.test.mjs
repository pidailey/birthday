import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {Pedestrians} from "../src/nyc/pedestrians.ts";
import {along,sampleFootway,sidewalkIndex} from "../src/nyc/pedestrians/footways.ts";
import {insidePolygon,tileOrigin,intersectsBuilding,buildingBounds} from "../src/nyc/model.ts";
import {cityStart,onApproach,withinProperty} from "../src/nyc/site.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
const rect=(x,z,w,d)=>[x,z,x+w,z,x+w,z+d,x,z+d].map(v=>v*10);
const street={id:"0,0",centers:[["Oak",1,80,[100,200,1000,200]]],bridges:[],walk:[[rect(10,24,90,2.1)]],roads:[[rect(10,16,90,8)]],b:[],trees:[]};
const focus={x:50,z:25};
test("sidewalk corridors split at holes, tiny walls, trees and missing ground",()=>{
 const tile={...street,walk:[[...street.walk[0],rect(38,25.58,.03,.01)]],b:[[100,0,0,11,0,[rect(67,23,.03,4)]]],trees:[[830,250,19]]};
 const runs=sidewalkIndex(tile)(focus,60);
 assert.ok(runs.length>=3);
 assert.deepEqual(runs,sidewalkIndex(tile)(focus,60));
 for(const r of runs){
  for(const x of [38,67,83])assert.ok(x<r.x-.5||x>r.x+r.length+.5);
  assert.equal(sampleFootway(r,()=>true,()=>null),null);
  assert.equal(sampleFootway(r,()=>true,x=>x),null);
  const safe=sampleFootway(r,x=>Math.abs(x-r.x-r.length/2)>.3,()=>5);
  if(safe)assert.ok(safe.run.x>r.x+r.length/2||safe.run.x+safe.run.length<r.x+r.length/2);
  assert.ok(sampleFootway(r,()=>true,()=>5).ground.every(y=>y===5));
 }
});
test("Charles Street paths stay on the actual sidewalk and protect the gate",()=>{
 const read=name=>readFileSync(new URL("../public/nyc-data/"+name,import.meta.url));
 const [file,offset,size]=JSON.parse(read("manifest.json")).tiles["7,4"];
 const tile=projectEstateSeam(JSON.parse(gunzipSync(read(file).subarray(offset,offset+size)))),origin=tileOrigin(tile.id);
 const buildings=tile.b.map(b=>({poly:b[5],bounds:buildingBounds(b[5])}));
 const runs=sidewalkIndex(tile)(cityStart,50);
 assert.ok(runs.length>=4);
 for(const run of runs)for(let d=0;d<=run.length;d+=.4){
  const q=along(run,d),x=q.x-origin.x,z=q.z-origin.z;
  assert.ok(!withinProperty(q.x,q.z,.35)&&!onApproach(q.x,q.z));
  assert.ok(tile.walk.some(p=>insidePolygon(p,x,z)));
  assert.ok(!tile.roads.some(p=>insidePolygon(p,x,z)));
  assert.ok(!buildings.some(b=>intersectsBuilding(b,x,z,.35)));
  assert.ok(!tile.trees.some(t=>Math.hypot(x-t[0]/10,z-t[1]/10)<.95));
 }
});
test("walkers move in four shared draws, yield, stream out and dispose",()=>{
 const mesh=new THREE.Group(),walk=new THREE.Mesh(new THREE.PlaneGeometry(90,2.1).rotateX(-Math.PI/2).translate(55,5,25.05));
 walk.name="Illustrative sidewalk strips";mesh.add(walk);
 const entries=new Map([[street.id,{projected:street,mesh}]]),root=new THREE.Group();
 let allow=true;
 const people=new Pedestrians(root,true,()=>allow);
 people.sync(entries,focus,true,false);people.animate(0,focus);
 const [body,contact]=root.children;
 assert.ok(people.stats().pedestrians>0&&people.stats().pedestrians<=5);
 assert.equal(people.stats().pedestrianDraws,4);
 assert.ok([...contact.instanceMatrix.array].every(Number.isFinite));
 const first=body.instanceMatrix.array.slice();
 for(let i=1;i<=160;i++)people.animate(i/20,focus);
 assert.notDeepEqual(first,body.instanceMatrix.array);
 const position=new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(contact.instanceMatrix.array));
 assert.ok(Math.abs(position.y-5.009)<.001);
 people.animate(9,position);
 for(let i=0;i<contact.count;i++){
  const m=new THREE.Matrix4();contact.getMatrixAt(i,m);
  assert.ok(new THREE.Vector3().setFromMatrixPosition(m).distanceTo(position)>.6);
 }
 allow=false;people.animate(10,focus);assert.equal(people.stats().pedestrians,0);
 people.sync(new Map(),focus,true,false);people.animate(11,focus);
 assert.equal(people.stats().pedestrianRoutes,0);
 let disposed=0;for(const m of root.children)for(const o of [m,m.geometry,m.material])o.addEventListener("dispose",()=>disposed++);
 people.dispose();assert.equal(disposed,12);assert.equal(root.children.length,0);
 walk.geometry.dispose();walk.material.dispose();
});
test("bounded street population responds to weather and quality without allocating new batches",()=>{
 const mesh=new THREE.Group(),walk=new THREE.Mesh(new THREE.PlaneGeometry(90,110).rotateX(-Math.PI/2).translate(55,5,60));
 walk.name="Illustrative sidewalk strips";mesh.add(walk);
 const lanes={...street,centers:[],roads:[],walk:[]};
 for(let z=10;z<110;z+=13){
  lanes.centers.push(["Oak "+z,1,80,[100,z*10,1000,z*10]]);
  lanes.roads.push([rect(10,z-4,90,8)]);lanes.walk.push([rect(10,z+4,90,2.1)]);
 }
 const entries=new Map([[lanes.id,{projected:lanes,mesh}]]),root=new THREE.Group(),player={x:51,z:60};
 for(const mobile of [false,true]){
  const people=new Pedestrians(root,mobile,()=>true);
  const [body,contact]=root.children;let elapsed=0;
  function settle(rain,day,low,enabled=true){
   for(let i=0;i<20;i++){
    people.sync(entries,player,enabled,low);people.animate(elapsed+=.1,player,rain,day);
    assert.ok(body.count<=body.instanceMatrix.count);
    assert.ok(contact.count<=(mobile?5:12));
    for(let a=0;a<contact.count;a++)for(let b=0;b<a;b++){
     const A=new THREE.Matrix4(),B=new THREE.Matrix4();contact.getMatrixAt(a,A);contact.getMatrixAt(b,B);
     assert.ok(new THREE.Vector3().setFromMatrixPosition(A).distanceTo(new THREE.Vector3().setFromMatrixPosition(B))>.8);
    }
   }
   assert.equal(root.children.length,4);assert.equal(root.children[0],body);assert.equal(root.children[1],contact);
   return people.stats().pedestrians;
  }
  const day=settle(0,1,false),rain=settle(1,.035,false),pressure=settle(0,1,true);
  assert.ok(rain>0&&rain<day);assert.ok(pressure<= (mobile?3:6));assert.equal(settle(0,1,true,false),0);
  people.dispose();
 }
 walk.geometry.dispose();walk.material.dispose();
});


test("swept path admission catches a sub-sample obstacle; duplicate reversed centerlines share one route",()=>{
 const run={x:0,z:0,dx:1,dz:0,length:12,seed:123,streetWidth:8},cross=(a,b)=>!(a.x<6.21&&b.x>6.21);
 const fit=sampleFootway(run,()=>true,()=>5,cross);
 assert.ok(fit&&fit.run.length<8);
 assert.ok(fit.run.x>=6.21||fit.run.x+fit.run.length<=6.21);
 const duplicated={...street,centers:[...street.centers,["Oak",1,80,[1000,200,100,200]]]};
 assert.deepEqual(sidewalkIndex(duplicated)(focus,60),sidewalkIndex(street)(focus,60));
});

test("empty transient sidewalk pool retries without player motion and still uses four meshes",()=>{
 const mesh=new THREE.Group(),walk=new THREE.Mesh(new THREE.PlaneGeometry(90,2.1).rotateX(-Math.PI/2).translate(55,5,25.05));
 walk.name="Illustrative sidewalk strips";mesh.add(walk);
 const root=new THREE.Group(),entries=new Map([[street.id,{projected:street,mesh}]]);let allow=false,swept=0;
 const p=new Pedestrians(root,true,()=>allow,(a,b)=>{assert.ok(Number.isFinite(a.x+b.z));swept++;return true});
 for(let i=0;i<10;i++){p.sync(entries,focus,true,false);p.animate(i*.2,focus)}
 assert.equal(p.stats().pedestrians,0);allow=true;
 for(let i=10;i<40;i++){p.sync(entries,focus,true,false);p.animate(i*.2,focus)}
 assert.ok(p.stats().pedestrians>0&&swept>0);assert.equal(root.children.length,4);
 p.dispose();walk.geometry.dispose();walk.material.dispose();
});

test("heads and footwear use their own shaped shared geometry, preserving per-walker joint and foot contacts",async()=>{
 const {PedestrianRig,wardrobe}=await import("../src/nyc/pedestrians/rig.ts");
 for(const mobile of [false,true]){
  const root=new THREE.Group(),r=new PedestrianRig(root,mobile?5:12,mobile),cap=mobile?5:12;
  for(let i=0;i<cap;i++)r.pose(2*i,5,0,0,wardrobe(i),0,0,1,true);
  r.flush();const [body,contact,heads,shoes]=root.children;
  assert.equal(heads.count,cap);assert.equal(shoes.count,2*cap);assert.equal(contact.count,cap);
  assert.notEqual(heads.geometry,body.geometry);assert.notEqual(shoes.geometry,body.geometry);
  for(const m of [body,heads,shoes]){
   assert.ok(m.geometry.attributes.normal.array.every(Number.isFinite));assert.ok(m.instanceColor);
   assert.ok(m.count<=m.instanceMatrix.count);
  }
  const p=shoes.geometry.attributes.position,v=new THREE.Vector3(),m=new THREE.Matrix4();
  for(let i=0;i<shoes.count;i++){
   shoes.getMatrixAt(i,m);let floor=Infinity;for(let j=0;j<p.count;j++){v.fromBufferAttribute(p,j).applyMatrix4(m);floor=Math.min(floor,v.y);}
   assert.ok(floor>=5-.001&&floor<5.018,"planted sole changed ground contact: "+floor);
  }
  assert.ok(r.stats().pedestrianTriangles<(mobile?75000:300000));assert.equal(r.stats().pedestrianDraws,4);
  r.dispose();
 }
});
