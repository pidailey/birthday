import test from "node:test";
import assert from "node:assert/strict";
import {StreetSpace} from "../src/nyc/clearance.ts";
import {visibleBlocks} from "../src/nyc/detail-priority.ts";
import {blockedStems,treeHabits} from "../src/nyc/tree-habit.ts";
import {streetSound} from "../src/nyc/soundscape.ts";
import {cityStart} from "../src/nyc/site.ts";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {climateTarget} from "../src/nyc/solar.ts";

const wall=(x,z,w,d,id=1)=>[100,10,1900,id,0,[[x,z,x+w,z,x+w,z+d,x,z+d].map(n=>n*10)]];
test("cross-border ground reservations reject wall, vehicle, adjacent facilities and protected approach",()=>{
 const s=new StreetSpace();
 s.add({id:"0,0",b:[wall(511,3,3,3)]});
 s.add({id:"1,0",b:[]});
 const a=s.local("0,0"),b=s.local("1,0",x=>x<520);
 assert.equal(s.sheltered(513,8,4),true);
 assert.equal(s.sheltered(513,12,4),false);
 assert.equal(s.sheltered(515,3,4),false);
 assert.ok(!b.reserve("prop",1,3.5,.3));
 assert.ok(!b.reserve("tree",10,7,.3));
 assert.ok(a.reserve("door",511.85,9,.6));
 assert.ok(!b.reserve("prop",.2,9,.3));
 assert.ok(b.reserve("tree",2,9,.3));
 assert.ok(b.isTree(2,9));
 assert.ok(!s.free(cityStart.x,cityStart.z,.4));
 assert.deepEqual(s.report(),{prop:2,tree:1});
 s.drop("0,0");assert.ok(b.free(1,3.5,.3));assert.ok(b.free(.2,9,.3));
 s.drop("1,0");assert.equal(s.samples().length,0);
});
test("a shared endpoint preserves the host edge, an opposing projection blocks only the deeper ornament",()=>{
 const host=wall(100,10,12,10),s=new StreetSpace();
 s.add({id:"0,0",b:[host,wall(112,10,8,10,2),wall(106,20.65,3,5,3)]});
 const q=s.local("0,0"),edge={ax:100,az:20,tx:1,tz:0,nx:0,nz:1,length:12};
 assert.equal(q.frontage(host,edge,.48),true);
 assert.equal(q.frontage(host,edge,.95),false);
});
test("the four corner neighbours survive pressure, with hysteresis and importance outside the immediate crossing",()=>{
 const view={x:1,z:0,scale:1.2};
 const block=(id,x,z,d,held=false)=>({id,focus:{x,z},d,held,surfaces:[]});
 const immediate=[block('a',511,511,0),block('b',-1,511,1),block('c',511,-1,1),block('d',-1,-1,1.42)];
 assert.equal(visibleBlocks(immediate,view,true).length,4);
 const a=block('a',500,55,0),f=block('front',-26,100,26),b=block('rear',538,100,26);
 assert.deepEqual(visibleBlocks([a,b,f],view,true).map(k=>k.id),['a','front']);
 assert.deepEqual(visibleBlocks([a,b,f],{...view,x:-1},true).map(k=>k.id),['a','rear']);
 assert.equal(visibleBlocks([block('f',-55,0,55,true)],view,true).length,1);
 assert.equal(visibleBlocks([block('f',-55,0,55)],view,true).length,0);
});
test("street census enrichment checks every row before applying genus traits",()=>{
 const read=f=>readFileSync(new URL("../public/nyc-data/"+f,import.meta.url));
 const [pack,start,n]=JSON.parse(read("manifest.json")).tiles["7,4"];
 const t=JSON.parse(gunzipSync(read(pack).subarray(start,start+n)));
 assert.equal(treeHabits(t).length,t.trees.length);
 assert.ok(/[PLUG]/.test(treeHabits(t)));
 assert.equal(treeHabits({...t,trees:t.trees.slice().reverse()}),"");
 const [f,offset,size]=JSON.parse(read("manifest.json")).tiles["10,-3"];
 const masked=JSON.parse(gunzipSync(read(f).subarray(offset,offset+size)));
 assert.equal(blockedStems(masked).length,2);
 assert.deepEqual(blockedStems({...masked,trees:masked.trees.slice().reverse()}),[]);
});
test("drizzle wets less than rain and ambient traffic does not leak into enclosed rooms",()=>{
 const drizzle=climateTarget({time:"day",condition:"rain",rainfall:.34},0,new Date());
 assert.ok(drizzle.wet>0&&drizzle.wet<1&&drizzle.rain===.34);
 assert.deepEqual(streetSound(18,1.6,5,1,0,10,1),[]);
 assert.deepEqual(streetSound(18,1.6,35,1,0,10,0),[]);
 assert.equal(streetSound(18,1.6,35,1,0,10,1).length,2);
});

test("the mounted fleet and streamed footprints leave the Charles Street walk and a repeated tile crossing open",async()=>{
 const {Group,MeshStandardMaterial}=await import("three");
 const {VehicleFleet}=await import("../src/nyc/streetscape-vehicles/fleet.ts");
 const {buildTileGeometry,disposeGroup}=await import("../src/nyc/mesh.ts");
 const {projectEstateSeam}=await import("../src/nyc/estate-seam.ts");
 const {streetStep}=await import("../src/nyc/continuous-ground.ts");
 const {estateToCity}=await import("../src/nyc/site.ts");
 const {seamSurfaceAt}=await import("../src/nyc/approach.ts");
 const {tileID}=await import("../src/nyc/model.ts");
 const read=f=>readFileSync(new URL("../public/nyc-data/"+f,import.meta.url));
 const index=JSON.parse(read("manifest.json")).tiles;
 const data=new Map(),entries=new Map(),space=new StreetSpace(),parent=new Group();
 const fleet=new VehicleFleet(parent,false),mat=new MeshStandardMaterial();
 const m=new Proxy({},{get:()=>mat});
 for(const id of ["7,4","6,4"]){
   const [file,at,n]=index[id];
   const raw=JSON.parse(gunzipSync(read(file).subarray(at,at+n)));
   const projected=projectEstateSeam(raw),mesh=buildTileGeometry(projected,m,false,raw);
   data.set(id,raw);entries.set(id,{projected,mesh});space.add(projected);
   fleet.sync(entries,cityStart,true,true,box=>space.free(box.x,box.z,box.halfWidth));
 }
 assert.ok(fleet.stats().vehicles>1);
 const world={height:(x,z)=>seamSurfaceAt(data,x,z),walkable:(x,z)=>seamSurfaceAt(data,x,z)!==null&&!space.blocked(x,z,.32)&&fleet.walkable({x,z}),
   vehicleSweep:(a,b)=>fleet.sweep(a,b)};
 const walk=(x,z,u,v)=>{
   let p={x,z};
   const steps=Math.ceil(Math.hypot(u-x,v-z)/.07),tiles=new Set();
   for(let i=1;i<=steps;i++){
     const q={x:x+(u-x)*i/steps,z:z+(v-z)*i/steps};
     const city=estateToCity(q.x,q.z);
     tiles.add(tileID(city.x,city.z));
     assert.ok(streetStep(world,q.x,q.z,p,.28),JSON.stringify(q));p=q;
   }
   return tiles.size;
 };
 walk(18,27.8,18,37.7);
 walk(18,37.7,-44,37.7);
 walk(-44,37.7,18,37.7);
 walk(18,37.7,18,27.8);
 for(let i=0;i<3;i++){
   assert.equal(walk(-218,193.06,-224,193.06),2);
   assert.equal(walk(-224,193.06,-218,193.06),2);
 }
 fleet.dispose();assert.equal(parent.children.length,0);
 for(const [id,{mesh}] of entries){disposeGroup(mesh);space.drop(id)}
 mat.dispose();
});

test("city meshes ignore overlapping estate volumes even below the Mansion floor",async()=>{
 const {Group,Mesh}=await import("three");
 const {isCityExterior,markCityExterior}=await import("../src/nyc/lighting-scope.ts");
 const scene=new Group(),city=new Group(),house=new Group(),tile=new Group(),street=new Mesh(),floor=new Mesh();
 scene.add(city,house);city.add(tile);tile.add(street);house.add(floor);markCityExterior(city);
 for(const p of [[57,.92,65],[-218,-2.3,193],[18,1,19]]){
  street.position.set(...p);floor.position.set(...p);
  assert.equal(isCityExterior(street),true);
  assert.equal(isCityExterior(floor),false);
 }
 tile.removeFromParent();assert.equal(isCityExterior(street),false);
 city.add(tile);assert.equal(isCityExterior(street),true);
});
