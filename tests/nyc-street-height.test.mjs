import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {streetStep,streetFloor} from "../src/nyc/continuous-ground.ts";
import {estateToCity,cityToEstate} from "../src/nyc/site.ts";
import {tileOrigin,surfaceAt,insideMansionShell,intersectsBuilding,buildingBounds} from "../src/nyc/model.ts";
import {buildTileGeometry} from "../src/nyc/mesh.ts";
import {sweepGround,easedFloor} from "../src/rooms/navigation-model.ts";
const source=new URL("../public/nyc-data/",import.meta.url),manifest=JSON.parse(readFileSync(new URL("manifest.json",source)));
function load(id){const [name,start,n]=manifest.tiles[id];return JSON.parse(gunzipSync(readFileSync(new URL(name,source)).subarray(start,start+n)))}
const p={x:18,z:40},q={x:18,z:40.05};
function support(h0,h1){const a=estateToCity(p.x,p.z);return {height:(x,z)=>Math.hypot(x-a.x,z-a.z)<.001?h0:h1,walkable:()=>true,vehicleSweep:()=>true}}
test("street sweep permits a normal curb, finite ramp and level-deck support; rejects disconnected or unavailable endpoints in both directions",()=>{
 for(const [h0,h1,ok] of [[5,5,true],[5,5.023,true],[5,5.219,true],[11.5,11.5,true],[5,5.241,false],[5,17.5,false],[5,null,false],[null,5,false],[5,NaN,false],[Infinity,5,false]]){
  const w=support(h0,h1);
  assert.equal(streetStep(w,q.x,q.z,p,.28),ok,`${h0} to ${h1}`);
  assert.equal(streetStep(w,p.x,p.z,q,.28),ok,`${h1} to ${h0}`);
 }
 for(const key of ["walkable","vehicleSweep"])assert.equal(streetStep({...support(5,5),[key]:()=>false},q.x,q.z,p,.28),false);
});
test("actual W 46 ST pedestrian overpass edge cannot teleport 16.5 metres vertically in a 5cm ground step",()=>{
 const id="8,-3",tile=load(id),o=tileOrigin(id),tileMap=new Map([[id,tile]]),
   blocks=tile.b.map(b=>({poly:b[5],bounds:buildingBounds(b[5])}));
 assert.ok(tile.bridges.some(b=>b[0]==="W  46 ST PEDESTRIAN OPAS"&&b[1]===62&&b[2]===17&&b[3]===17));
 const world={height:(x,z)=>surfaceAt(tileMap,x,z),walkable:(x,z)=>surfaceAt(tileMap,x,z)!==null&&!insideMansionShell(x,z)&&!blocks.some(b=>intersectsBuilding(b,x-o.x,z-o.z)),vehicleSweep:()=>true};
 const pCity={x:o.x+359.70580771427103,z:o.z+453.567404090362},qCity={x:o.x+359.7305362949909,z:o.z+453.52394724630284};
 const p=cityToEstate(pCity.x,pCity.z),q=cityToEstate(qCity.x,qCity.z);
 assert.ok(Math.abs(Math.hypot(p.x-q.x,p.z-q.z)-.05)<1e-8);
 assert.ok(world.walkable(pCity.x,pCity.z)&&world.walkable(qCity.x,qCity.z));
 const ph=streetFloor(world,p.x,p.z),qh=streetFloor(world,q.x,q.z);assert.ok(ph-qh>16.5);
 assert.equal(easedFloor(ph,qh,1/60),qh); // old adjacency would visibly snap
 // The actual emitted bridge and terrain surfaces prove this is not merely
 // an ordinal source class or a synthetic bridge coordinate.
 const mat=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true});
 const group=buildTileGeometry(tile,new Proxy({},{get:()=>mat}),false,tile);group.position.set(o.x,0,o.z);group.updateMatrixWorld(true);
 const meshes=["Actual borough land terrain","Mapped bridge alignments, illustrative decks","Recorded streets","Illustrative sidewalk strips","Mapped paths"].map(n=>group.getObjectByName(n)).filter(Boolean);
 const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
 for(const [at,name] of [[pCity,"Mapped bridge alignments, illustrative decks"],[qCity,"Actual borough land terrain"]]){
  ray.ray.origin.set(at.x,50,at.z);const hit=ray.intersectObjects(meshes,false)[0];assert.equal(hit.object.name,name);assert.ok(Math.abs(hit.point.y-world.height(at.x,at.z))<1e-5);
 }
 assert.equal(streetStep(world,q.x,q.z,p,.28),false);assert.equal(streetStep(world,p.x,p.z,q,.28),false);
 // Existing component-axis slide can still move along a valid surface but
 // may not introduce a height discontinuity via a diagonal retry.
 for(const [from,to] of [[p,q],[q,p]]){const end=sweepGround(from,to,(x,z,prev)=>streetStep(world,x,z,prev,.28));assert.ok(Math.abs(streetFloor(world,end.x,end.z)-streetFloor(world,from.x,from.z))<=.24)}
 group.traverse(o=>{if(o.isMesh)o.geometry.dispose()});mat.dispose();
});
