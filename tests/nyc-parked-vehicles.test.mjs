import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {kinds,spec,wheelAnchors} from '../src/nyc/streetscape-vehicles/recipes.ts';
import {vehicleGeometry,slots} from '../src/nyc/streetscape-vehicles/geometry.ts';
import {capsuleHitsBox,sweepCapsule,toWorld,toLocal,moveWithVehicleCollision} from '../src/nyc/streetscape-vehicles/collision.ts';
import {selectParking,parkingFits,wheelPlane} from '../src/nyc/streetscape-vehicles/parking.ts';
import {chooseVehicles,chooseVehicle,poseOnRoad,renderedRoadHeight,VehicleFleet} from '../src/nyc/streetscape-vehicles/fleet.ts';
import {buildTileGeometry} from '../src/nyc/mesh.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
import {tileOrigin} from '../src/nyc/model.ts';
import {cityToEstate} from '../src/nyc/site.ts';
import {StreetSpace} from '../src/nyc/clearance.ts';
const rect=(x,z,X,Z)=>[[x*10,z*10,X*10,z*10,X*10,Z*10,x*10,Z*10]];
const flat={id:'0,0',grid:Array(289).fill(50),land:Array.from({length:289},(_,i)=>i),coast:[],roads:[rect(10,90,200,110)],walk:[],path:[],parks:[],b:[],centers:[['Test',1,200,[100,1000,2000,1000]]],bridges:[],trees:[]};
const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});
const materials=new Proxy({},{get:()=>material});
test('fresh original five vehicle geometries have bounded metric profiles, opaque glass, four real tire contacts, near/mid budget',()=>{
 let near=0,mid=0;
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
  if(lod==='near')for(const a of wheelAnchors(d)){
   const side=Math.sign(a.x),nearInner=[];
   for(let i=0;i<tires.count;i++){
    const x=tires.getX(i),y=tires.getY(i),z=tires.getZ(i),r=Math.hypot(y-d.radius,z-a.z);
    if(Math.abs(x-a.x-side*d.tire*.5)<.001&&r<d.radius*.64)nearInner.push(r);
   }
   // A rounded outer tread without an adjoining sidewall leaves a visible
   // hole between the tyre and rim. Require the actual sidewall/rim overlap.
   assert.ok(nearInner.some(r=>Math.abs(r-d.radius*.57)<.001));
  }
  assert.ok(triangles<=(lod==='near'?8600:1000),`${kind} ${lod} ${triangles}`);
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
 assert.ok(accepted>0);const s=fleet.stats();assert.equal(s.vehicles,accepted);assert.ok(s.vehicleDraws<=6&&s.vehicleNear<=2&&s.vehicleTriangles<=2*8600+7*1000);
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
  assert.ok(s.vehicleTriangles<=(mobile?24200:46400));assert.equal(parent.children.length,1);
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
   // Evaluate every actual vertex exactly as before, using one reusable
   // vector and no diagnostic allocation on the successful hot path.
   const vertex=new THREE.Vector3(),ww=p.box.halfWidth+1e-7,ll=p.box.halfLength+1e-7;
   for(const model of models)for(const g of Object.values(model)){const a=g.attributes.position;for(let i=0;i<a.count;i++){
    vertex.fromBufferAttribute(a,i).applyMatrix4(p.matrix);
    const x=vertex.x-p.box.x,z=vertex.z-p.box.z,lx=x*p.box.dz-z*p.box.dx,lz=x*p.box.dx+z*p.box.dz;
    if(Math.abs(lx)>ww||Math.abs(lz)>ll)assert.fail(`${kind} yaw ${yaw} slope ${angle}`);
   }}
  }for(const model of models)for(const g of Object.values(model))g.dispose();
 }assert.ok(accepted>1000&&deliveryExpanded>0);console.log('adversarial projected slope cases',accepted,rejected,'widened delivery',deliveryExpanded);
 // A widened delivery silhouette must be tested against actual road edge,
 // not admitted merely because the initial nominal OBB was valid.
 const d=spec('delivery'),b={x:60,z:95,dx:0,dz:1,halfWidth:d.width/2+.14,halfLength:d.length/2+.14};
 const p=poseOnRoad({id:'delivery',kind:'delivery',color:0x555555,box:b},x=>5+.0599*(x-60),{x:0,z:0});assert.ok(p&&p.box.halfWidth>b.halfWidth);
 const edge=60+b.halfWidth+.25+.01,road={...flat,roads:[rect(10,90,edge,110)]};
 assert.ok(parkingFits(road,b));assert.equal(parkingFits(road,p.pose.box),false);
});


test("a tile first resident in the distance gains additional validated cars on approach without moving its original car",()=>{
 const e=entry(flat),first=chooseVehicle(e);assert.ok(first);
 const root=new THREE.Group(),f=new VehicleFleet(root,false),entries=new Map([[flat.id,e]]);
 f.sync(entries,{x:-300,z:-300},true,true,()=>true);
 assert.equal(f.stats().vehicles,1);assert.equal(f.walkable(first.box),false);
 f.sync(entries,{x:70,z:60},true,true,()=>true);
 assert.ok(f.stats().vehicles>1&&f.stats().vehicles<=7);assert.equal(f.walkable(first.box),false);
 assert.equal(f.stats().vehicleDraws,6);
 f.dispose();e.mesh.traverse(o=>{if(o.isMesh)o.geometry.dispose()});
});


test("actual Charles Street fixed sightline sectors admit validated parked cars on both directions within the mobile budget",()=>{
 const read=name=>readFileSync(new URL("../public/nyc-data/"+name,import.meta.url)),id="7,4",[pack,off,len]=JSON.parse(read("manifest.json")).tiles[id];
 const raw=JSON.parse(gunzipSync(read(pack).subarray(off,off+len))),e=entry(raw),space=new StreetSpace();space.add(e.projected);
 const admit=b=>[-1,0,1].every(sign=>{const t=sign*(b.halfLength-b.halfWidth);return space.free(b.x+b.dx*t,b.z+b.dz*t,b.halfWidth+.15)});
 const cars=chooseVehicles(e,4,admit),again=chooseVehicles(e,4,admit);
 assert.equal(cars.length,4);assert.deepEqual(cars.map(v=>v.pose.id),again.map(v=>v.pose.id));
 const positions=cars.map(v=>cityToEstate(v.box.x,v.box.z));
 assert.ok(positions.some(p=>p.x< -60&&p.z>30&&p.z<48));
 assert.ok(positions.some(p=>p.x>70&&p.z>30&&p.z<48));
 assert.ok(cars.every(v=>parkingFits(e.projected,v.pose.box)&&admit(v.box)));
 const original=chooseVehicle(e);assert.ok(original);
 const enriched=chooseVehicles(e,4,admit,[original]);assert.equal(enriched[0].pose.id,original.pose.id);
 assert.ok(enriched.some(v=>{const p=cityToEstate(v.box.x,v.box.z);return p.x< -60&&p.z>30&&p.z<48}));
 e.mesh.traverse(o=>{if(o.isMesh)o.geometry.dispose()});
});

test('both lamp clusters and bumper faces extend beyond the solid deck on each LOD',()=>{
 for(const kind of kinds)for(const lod of ['near','mid']){
  const model=vehicleGeometry(kind,lod),half=spec(kind).length/2;
  for(const slot of ['lamp','trim'])for(const end of [-1,1]){
   const {position,normal}=model[slot].attributes;
   let facing=0;
   for(let i=0;i<position.count;i++)if(end*position.getZ(i)>half&&end*normal.getZ(i)>.99)facing++;
   assert.ok(facing>=6,kind+' '+lod+' '+slot+' '+end);
  }
  for(const g of Object.values(model))g.dispose();
 }
});

test('vehicle contact follows sampled crossfall, fades within the approved bay and omits broken road patches',async()=>{
 const {roadContact,contactBatch}=await import('../src/nyc/streetscape-vehicles/contact.ts');
 const b={x:8,z:6,dx:0,dz:1,halfWidth:1.1,halfLength:2.4},o={x:512,z:1024};
 const road=(x,z)=>3+.025*(x-8)-.04*(z-6),plane={y:3,sx:.025,sz:-.04};
 const contact=roadContact(b,o,road,plane);
 const m=new THREE.MeshBasicMaterial(),g=contactBatch([{contact}],m).geometry;
 const {position,color}=g.attributes;
 for(let i=0;i<position.count;i++){
  const x=position.getX(i)-o.x,z=position.getZ(i)-o.z;
  assert.ok(Math.abs(x-b.x)<=b.halfWidth+.0001&&Math.abs(z-b.z)<=b.halfLength+.0001);
  assert.ok(Math.abs(position.getY(i)-road(x,z)-.008)<.0001);
  if(i<5||i>=20||i%5===0||i%5===4)assert.equal(color.getW(i),0);
 }
 assert.ok(color.getW(12)>.7);assert.equal(g.index.count,96);
 assert.equal(roadContact(b,o,(x,z)=>x===8&&z===6?null:road(x,z),plane),undefined);
 assert.equal(roadContact(b,o,(x,z)=>road(x,z)+.06,plane),undefined);
 g.dispose();m.dispose();
});

test('West 56th and Eighth admits nearby bays and preserves the resident fleet on movement',async()=>{
 const {estateToCity}=await import('../src/nyc/site.ts');
 const read=f=>readFileSync(new URL('../public/nyc-data/'+f,import.meta.url));
 const [pack,offset,n]=JSON.parse(read('manifest.json')).tiles['11,-3'];
 const e=entry(JSON.parse(gunzipSync(read(pack).subarray(offset,offset+n))));
 const start=estateToCity(2736.33,-3017.93);
 const parking=chooseVehicles(e,7,undefined,[],start);
 assert.equal(parking.length,7);
 const near=parking.filter(v=>Math.hypot(v.box.x-start.x,v.box.z-start.z)<60);
 assert.ok(near.length>=4);
 for(const v of parking)assert.ok(parkingFits(e.projected,v.pose.box));
 const scene=new THREE.Group(),fleet=new VehicleFleet(scene,false),entries=new Map([['11,-3',e]]);
 fleet.sync(entries,start,true,true,()=>true);
 assert.equal(fleet.stats().vehicleNear,4);
 assert.ok(scene.getObjectByName("Parked vehicle ground contact")?.geometry.index.count>=96);
 fleet.sync(entries,{x:start.x+60,z:start.z},true,false,()=>true);
 assert.ok(parking.every(v=>!fleet.walkable(v.box)));
 fleet.dispose();e.mesh.traverse(m=>m.geometry?.dispose());
});

test("near cars add curved fenders and protruding 3D lens housings without expanding the approved envelope",()=>{
 for(const kind of kinds){
  const d=spec(kind),near=vehicleGeometry(kind,"near"),mid=vehicleGeometry(kind,"mid"),p=near.paint.attributes.position,n=near.paint.attributes.normal;
  assert.ok(p.count>2*mid.paint.attributes.position.count);
  let round=0;
  for(let i=0;i<n.count;i++)if(Math.abs(n.getX(i))>.15&&Math.abs(n.getY(i))>.15&&Math.abs(n.getZ(i))>.08)round++;
  assert.ok(round>200,kind+" lacks compound curved paint normals");
  const lamp=near.lamp.attributes.position,q=near.lamp.attributes.normal;
  assert.ok(lamp.count>12*mid.lamp.attributes.position.count);
  for(const end of [-1,1]){
   let curved=0;for(let i=0;i<lamp.count;i++)if(end*lamp.getZ(i)>d.length/2+.008&&end*q.getZ(i)>.12&&Math.abs(q.getX(i))>.15)curved++;
   assert.ok(curved>60,"no actual protruding curved lens "+kind);
  }
  // A tire ring exposes the higher radial tessellation, not an enlarged
  // wheel or different wheel contact plane.
  const tire=near.rubber.attributes.position,a=wheelAnchors(d)[0],angles=new Set();
  for(let i=0;i<tire.count;i++)if(Math.abs(tire.getX(i)-a.x)<d.tire*.301&&Math.abs(Math.hypot(tire.getY(i)-d.radius,tire.getZ(i)-a.z)-d.radius)<1e-5)
   angles.add(Math.round(Math.atan2(tire.getZ(i)-a.z,tire.getY(i)-d.radius)*100));
  assert.ok(angles.size>=24);
  for(const g of [...Object.values(near),...Object.values(mid)])g.dispose();
 }
});
