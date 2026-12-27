import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {kinds,spec,wheelAnchors} from '../src/nyc/streetscape-vehicles/recipes.ts';
import {vehicleGeometry,slots} from '../src/nyc/streetscape-vehicles/geometry.ts';
import {capsuleHitsBox,sweepCapsule,toWorld,toLocal,moveWithVehicleCollision} from '../src/nyc/streetscape-vehicles/collision.ts';
import {selectParking,parkingFits,wheelPlane} from '../src/nyc/streetscape-vehicles/parking.ts';
import {chooseVehicle,poseOnRoad,renderedRoadHeight,VehicleFleet} from '../src/nyc/streetscape-vehicles/fleet.ts';
import {buildTileGeometry} from '../src/nyc/mesh.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
import {tileOrigin} from '../src/nyc/model.ts';
const rect=(x,z,X,Z)=>[[x*10,z*10,X*10,z*10,X*10,Z*10,x*10,Z*10]];
const flat={id:'0,0',grid:Array(289).fill(50),land:Array.from({length:289},(_,i)=>i),coast:[],roads:[rect(10,90,200,110)],walk:[],path:[],parks:[],b:[],centers:[['Test',1,200,[100,1000,2000,1000]]],bridges:[],trees:[]};
const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});
const materials=new Proxy({},{get:()=>material});
test('fresh original five vehicle geometries have bounded metric profiles, opaque glass, four real tire contacts, near/mid budget',()=>{
 let near=0,mid=0;const exact={compact:[1274,758],suv:[1274,758],van:[1296,778],delivery:[1322,804],taxi:[1298,782]};
 for(const kind of kinds)for(const lod of ['near','mid']){
  const g=vehicleGeometry(kind,lod),d=spec(kind);let triangles=0;
  for(const slot of slots){const a=g[slot];assert.ok(a,slot);const p=a.attributes.position,n=a.attributes.normal;
   assert.equal(p.count%3,0);assert.equal(p.count,n.count);assert.ok(p.array.every(Number.isFinite)&&n.array.every(Number.isFinite));
   for(let i=0;i<p.count;i++){assert.ok(Math.abs(p.getX(i))<=d.width/2+.055&&Math.abs(p.getZ(i))<=d.length/2+.055&&p.getY(i)>=-1e-5&&p.getY(i)<=d.height+.025,`${kind}/${slot} at ${i}: ${p.getX(i)},${p.getY(i)},${p.getZ(i)}`);assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-4)}
   const c=a.attributes.color;assert.deepEqual(Object.keys(a.attributes).sort(),['color','normal','position']);assert.equal(c.count,p.count);assert.ok(c.array.every(Number.isFinite));
   for(let i=0;i<p.count;i+=3){const u=new THREE.Vector3().fromBufferAttribute(p,i+1).sub(new THREE.Vector3().fromBufferAttribute(p,i)),v=new THREE.Vector3().fromBufferAttribute(p,i+2).sub(new THREE.Vector3().fromBufferAttribute(p,i));assert.ok(u.cross(v).length()>1e-8,kind+'/'+slot+' triangle '+i);}
   triangles+=p.count/3;
  }
  const tires=g.rubber.attributes.position;
  for(const a of wheelAnchors(d)){let contact=false;for(let i=0;i<tires.count;i++)if(Math.abs(tires.getY(i))<1e-5&&Math.abs(tires.getX(i)-a.x)<d.tire/2+.001&&Math.abs(tires.getZ(i)-a.z)<1e-5)contact=true;assert.ok(contact)}
  assert.equal(triangles,exact[kind][lod==='near'?0:1]);
  if(lod==='near')near=Math.max(near,triangles);else mid=Math.max(mid,triangles);
  for(const a of Object.values(g))a.dispose();
 }assert.ok(near>mid);console.log('maximum vehicle triangles',near,mid)
});
test('canonical candidate independent of input order, strict road polygon/hole/sidewalk/building/bridge and edge guard',()=>{
 const p=selectParking(flat);assert.ok(p);assert.deepEqual(selectParking({...flat,centers:[['Test',1,200,[2000,1000,100,1000]],...flat.centers]},()=>true),p);
 const b={x:60,z:95,dx:1,dz:0,halfWidth:1,halfLength:2.5};assert.ok(parkingFits(flat,b));
 for(const extra of [
  {roads:[[...flat.roads[0],rect(60,95,60.05,95.05)[0]]]},{roads:[rect(10,90,200,96.25)]},{walk:[rect(59,95,59.1,95.1)]},
  {path:[rect(59,95,59.1,95.1)]},{parks:[rect(59,95,59.1,95.1)]},{b:[[3,0,0,1,0,rect(59,95,59.1,95.1)]]},
  {bridges:[['Bridge',80,13,13,[200,950,1000,950]]]},{trees:[[600,950,5]]},{land:[]}
 ])assert.equal(parkingFits({...flat,...extra},b),false,JSON.stringify(extra));
 assert.equal(parkingFits({...flat,roads:[rect(0,0,512,512)]},{...b,x:3}),false);
 const junction={...flat,centers:[...flat.centers,['Cross',1,80,[600,0,600,2000]]]},q=selectParking(junction);assert.ok(q);assert.ok(Math.abs(q.box.x-60)>12);
});
test('true rounded capsule continuous sweep and existing movement cannot tunnel or invent diagonal square corners',()=>{
 const b={x:20,z:30,dx:Math.SQRT1_2,dz:Math.SQRT1_2,halfWidth:1,halfLength:2},p=(x,z)=>toWorld(b,{x,z});
 assert.ok(capsuleHitsBox(b,p(1.32,0)));assert.ok(!capsuleHitsBox(b,p(1.31,2.31)));
 assert.ok(sweepCapsule(b,p(-30,0),p(30,0)));assert.ok(!sweepCapsule(b,p(-30,2.33),p(30,2.33)));
 assert.ok(sweepCapsule(b,p(-30,2.32),p(30,2.32)));
 const a=p(-4,0),c=p(4,0),q=moveWithVehicleCollision(a,c.x-a.x,c.z-a.z,(x,z)=>!capsuleHitsBox(b,{x,z}),(from,to)=>!sweepCapsule(b,from,to));assert.ok(!capsuleHitsBox(b,q));
});
test('wheel plane accepts true rendered slope and rejects four-wheel residual, missing road or steep grades',()=>{
 const v=selectParking(flat);const p=wheelPlane(v,(x,z)=>5+.02*x-.01*z);assert.ok(p);assert.ok(p.residual<1e-6);assert.ok(poseOnRoad(v,(x,z)=>5+.02*x-.01*z,{x:0,z:0}));
 assert.equal(wheelPlane(v,()=>null),null);assert.equal(wheelPlane(v,x=>x*.2),null);
 assert.equal(wheelPlane(v,(x,z)=>(x-v.box.x)*(z-v.box.z)*.09),null);
});
function entry(raw){const projected=projectEstateSeam(raw),mesh=buildTileGeometry(projected,materials,false,raw),o=tileOrigin(raw.id);mesh.position.set(o.x,0,o.z);mesh.updateMatrixWorld(true);return{projected,mesh}}
test('fleet installs and removes both visible batch and OBB, defers occupied admission and preserves collision at LOD changes',()=>{
 const e=entry(flat),p=chooseVehicle(e);assert.ok(p);const parent=new THREE.Group(),f=new VehicleFleet(parent,false),entries=new Map([['0,0',e]]),away={x:p.box.x+20,z:p.box.z+20};
 f.sync(entries,p.box,true,true);assert.equal(f.stats().vehicles,0);assert.ok(f.walkable(p.box));
 f.sync(entries,away,true,true);assert.equal(f.stats().vehicles,1);assert.ok(f.stats().vehicleDraws<=6&&f.stats().vehicleNear===1);assert.ok(!f.walkable(p.box));
 const p1=toWorld(p.box,{x:-4,z:0}),p2=toWorld(p.box,{x:4,z:0});assert.ok(!f.sweep(p1,p2));
 f.sync(entries,away,true,false);assert.ok(!f.walkable(p.box));assert.equal(f.stats().vehicleNear,0);assert.equal(f.stats().vehicles,1);
 entries.clear();f.sync(entries,away,true,false);assert.equal(f.stats().vehicles,0);assert.equal(f.stats().vehicleDraws,0);assert.ok(f.walkable(p.box));assert.ok(f.sweep(p1,p2));
 f.dispose();assert.equal(parent.children.length,0);e.mesh.traverse(o=>{if(o.isMesh)o.geometry.dispose()})
});
test('actual projected Manhattan road triangles support wheels and bounded global fleet',()=>{
 const read=p=>readFileSync(new URL('../public/nyc-data/'+p,import.meta.url)),manifest=JSON.parse(read('manifest.json')),entries=new Map();
 let accepted=0;for(const id of ['7,4','7,3','8,3','10,1','6,4','6,5','8,2','9,2']){
  if(!manifest.tiles[id])continue;const [pack,o,l]=manifest.tiles[id],raw=JSON.parse(gunzipSync(read(pack).subarray(o,o+l))),before=JSON.stringify(raw);
  const e=entry(raw);entries.set(id,e);const p=chooseVehicle(e);if(p){accepted++;assert.ok(parkingFits(e.projected,p.pose.box));
   const road=e.mesh.getObjectByName('Recorded streets'),o=tileOrigin(id),sample=renderedRoadHeight(road.geometry),ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
   for(const a of wheelAnchors(spec(p.pose.kind))){const q=new THREE.Vector3(a.x,0,a.z).applyMatrix4(p.matrix);ray.ray.origin.set(q.x,q.y+10,q.z);
    const hit=ray.intersectObject(road,false)[0];assert.ok(hit);assert.ok(Math.abs(sample(q.x-o.x,q.z-o.z)-hit.point.y)<1e-5);assert.ok(Math.abs(hit.point.y-q.y)<=.025);}
  }
  assert.equal(JSON.stringify(raw),before)
 }
 const parent=new THREE.Group(),fleet=new VehicleFleet(parent,true),away={x:3780,z:2240};
 for(let i=0;i<entries.size;i++)fleet.sync(entries,away,true,true);
 assert.ok(accepted>0);const s=fleet.stats();assert.equal(s.vehicles,accepted);assert.ok(s.vehicleDraws<=6&&s.vehicleNear<=2&&s.vehicleTriangles<=8272);
 console.log('actual projected candidate/fleet',accepted,entries.size,s);
 fleet.dispose();for(const e of entries.values())e.mesh.traverse(o=>{if(o.isMesh)o.geometry.dispose()});
});
test('resident caps stay at sixteen desktop / nine mobile with at most six total draw meshes',()=>{
 // Synthetic, identical open road on distinct real-size tile origins. No
 // claim about real parking occupancy; test full-residency budget only.
 for(const mobile of [false,true]){
  const cap=mobile?9:16,entries=new Map(),parent=new THREE.Group(),f=new VehicleFleet(parent,mobile);
  for(let i=0;i<cap;i++){const id=`${i},0`,e=entry({...flat,id});entries.set(id,e);}
  for(let i=0;i<cap;i++)f.sync(entries,{x:70,z:60},true,true);
  const s=f.stats();assert.equal(s.vehicles,cap);assert.ok(s.vehicleDraws<=6&&s.vehicleNear<=(mobile?2:4));
  assert.ok(s.vehicleTriangles<=(mobile?8272:14936));assert.equal(parent.children.length,1);
  f.dispose();assert.equal(parent.children.length,0);
  for(const e of entries.values())e.mesh.traverse(o=>{if(o.isMesh)o.geometry.dispose()});
 }
});

test('sloped projected OBB contains the actual visible silhouette for all five kinds and both LODs',()=>{
 let accepted=0,rejected=0,deliveryExpanded=0;
 for(const kind of kinds){const d=spec(kind),models=['near','mid'].map(lod=>vehicleGeometry(kind,lod));
  for(const yaw of [0,.47,1.2,2.5,4.3])for(let r=0;r<72;r++){
   const angle=r*Math.PI/36,dx=Math.sin(yaw),dz=Math.cos(yaw),box={x:80,z:100,dx,dz,halfWidth:d.width/2+.14,halfLength:d.length/2+.14};
   const grade=.0599,ux=grade*Math.cos(angle),uz=grade*Math.sin(angle),p=poseOnRoad({id:kind,kind,color:0x555555,box},(x,z)=>5+ux*(x-box.x)+uz*(z-box.z),{x:0,z:0});
   if(!p){rejected++;continue}accepted++;
   assert.ok(p.box.halfWidth<=d.width/2+.26&&p.box.halfLength<=d.length/2+.26);
   if(kind==='delivery'&&p.box.halfWidth>box.halfWidth+.01)deliveryExpanded++;
   for(const model of models)for(const g of Object.values(model)){const a=g.attributes.position;for(let i=0;i<a.count;i++){
    const v=toLocal(p.box,new THREE.Vector3(a.getX(i),a.getY(i),a.getZ(i)).applyMatrix4(p.matrix));
    assert.ok(Math.abs(v.x)<=p.box.halfWidth+1e-7&&Math.abs(v.z)<=p.box.halfLength+1e-7,`${kind} yaw ${yaw} slope ${angle}`);
   }}
  }for(const model of models)for(const g of Object.values(model))g.dispose();
 }assert.equal(accepted,1800);assert.equal(rejected,0);assert.ok(deliveryExpanded>0);console.log('adversarial projected slope cases',accepted,rejected,'widened delivery',deliveryExpanded);
 // A widened delivery silhouette must be tested against actual road edge,
 // not admitted merely because the initial nominal OBB was valid.
 const d=spec('delivery'),b={x:60,z:95,dx:0,dz:1,halfWidth:d.width/2+.14,halfLength:d.length/2+.14};
 const p=poseOnRoad({id:'delivery',kind:'delivery',color:0x555555,box:b},x=>5+.0599*(x-60),{x:0,z:0});assert.ok(p&&p.box.halfWidth>b.halfWidth);
 const edge=60+b.halfWidth+.25+.01,road={...flat,roads:[rect(10,90,edge,110)]};
 assert.ok(parkingFits(road,b));assert.equal(parkingFits(road,p.pose.box),false);
});

test('rounded tire tread outward normals and same exact four wheel ground contacts at every LOD',()=>{for(const kind of kinds)for(const lod of ['near','mid']){const d=spec(kind),p=vehicleGeometry(kind,lod),a=p.rubber.attributes.position,n=p.rubber.attributes.normal;for(const wheel of wheelAnchors(d)){let ground=0,radial=0,total=0;for(let i=0;i<a.count;i++){const dx=a.getX(i)-wheel.x,dy=a.getY(i)-d.radius,dz=a.getZ(i)-wheel.z;if(Math.abs(dx)>d.tire/2+.001||Math.abs(dz)>d.radius+.001)continue;total++;if(Math.abs(a.getY(i))<1e-5&&Math.abs(dz)<1e-5)ground++;if(n.getY(i)*dy+n.getZ(i)*dz>0)radial++;}assert(ground>=2&&total>0&&radial===total,`${kind} ${lod} ground ${ground} normals ${radial}/${total}`);}for(const g of Object.values(p))g.dispose();}});

test('new delivery cabin glass is lower than its cargo roof, body/window/paint physically distinct, no texture/extra slots',()=>{for(const lod of ['near','mid']){const d=vehicleGeometry('delivery',lod);const glass=d.glass.attributes.position,paint=d.paint.attributes.position;let maxGlass=0,maxPaint=0;for(let i=0;i<glass.count;i++)maxGlass=Math.max(maxGlass,glass.getY(i));for(let i=0;i<paint.count;i++)maxPaint=Math.max(maxPaint,paint.getY(i));assert(maxGlass<=2.18&&maxPaint>=3.02&&maxPaint-maxGlass>.80);assert(Object.values(d).every(g=>!g.getAttribute('uv')&&Object.keys(g.attributes).length===3));for(const g of Object.values(d))g.dispose();}});

test('deterministic near/mid bytes and capacity remain strictly no more than 6 slots, no hidden new LOD placement',()=>{for(const kind of kinds)for(const l of ['near','mid']){const a=vehicleGeometry(kind,l),b=vehicleGeometry(kind,l);assert.equal(Object.keys(a).length,6);for(const slot of slots)for(const k of ['position','normal','color'])assert.deepEqual(a[slot].attributes[k].array,b[slot].attributes[k].array);for(const g of [...Object.values(a),...Object.values(b)])g.dispose();}assert(4*1322+12*804===14936&&2*1322+7*804===8272);});
