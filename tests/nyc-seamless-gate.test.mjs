import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {projectEstateSeam,cutGateApproach} from "../src/nyc/estate-seam.ts";
import {sweepGround} from "../src/rooms/navigation-model.ts";
import {streetStep,streetFloor,onParcel} from "../src/nyc/continuous-ground.ts";
import {CITY_SITE,estateToCity,cityToEstate} from "../src/nyc/site.ts";
import {GATE_APPROACH,seamSurfaceAt} from "../src/nyc/approach.ts";
import {intersectsBuilding,buildingBounds,tileOrigin,insideMansionShell} from "../src/nyc/model.ts";
import {createGateApproachMesh,shapeGateApproach} from "../src/nyc/gate-approach-mesh.ts";
import {prepareRoofPatches,roofPatchFor} from "../src/nyc/roof-patches.ts";
const source=new URL("../public/nyc-data/",import.meta.url),manifest=JSON.parse(readFileSync(new URL("manifest.json",source)));
function load(id){const [name,start,n]=manifest.tiles[id],packed=readFileSync(new URL(name,source)).subarray(start,start+n);return {tile:JSON.parse(gunzipSync(packed)),packed:Uint8Array.from(packed).buffer};}
const area=(r)=>Math.abs(r.reduce((s,x,i)=>i%2?s:s+x*r[(i+3)%r.length]-r[(i+2)%r.length]*r[i+1],0))/200;
const strictCross=(r)=>{
 const a=(i)=>[r[i],r[i+1]],cross=(u,v,w)=>(v[0]-u[0])*(w[1]-u[1])-(v[1]-u[1])*(w[0]-u[0]);let n=0;
 for(let i=0;i<r.length;i+=2)for(let j=i+2;j<r.length;j+=2){
  const i2=(i+2)%r.length,j2=(j+2)%r.length;if(i2===j||j2===i)continue;
  if(cross(a(i),a(i2),a(j))*cross(a(i),a(i2),a(j2))<0&&cross(a(j),a(j2),a(i))*cross(a(j),a(j2),a(i2))<0)n++;
 }
 return n;
};
test("one exact malformed fictional parcel fragment is repaired without changing any raw data or surveyed cap",async()=>{
 const {tile,packed}=load("7,4"),original=JSON.stringify(tile),projected=projectEstateSeam(tile);
 assert.notEqual(projected,tile);assert.equal(JSON.stringify(tile),original);assert.equal(projected.b.length,tile.b.length);
 const changes=projected.b.map((b,i)=>b===tile.b[i]?null:[b,tile.b[i]]).filter(Boolean);
 assert.equal(changes.length,1);const [newB,oldB]=changes[0];
 assert.equal(newB[3],1011845);assert.equal(strictCross(oldB[5][0]),1);assert.equal(strictCross(newB[5][0]),0);
 assert.ok(Math.abs(area(oldB[5][0])-14.875)<1e-6&&Math.abs(area(newB[5][0])-15.03)<1e-6);
 assert.ok(newB[5][0].every((v,i)=>i%2||oldB[5][0].some((x,j)=>j%2===0&&x===v&&oldB[5][0][j+1]===newB[5][0][i+1])));
 await prepareRoofPatches(tile,packed,manifest);
 assert.equal(projected.b.filter(b=>roofPatchFor(tile,b)).length,3);
 assert.equal(roofPatchFor(tile,newB),undefined);
 const mismatch=structuredClone(tile);mismatch.b.find(b=>b[3]===1011845)[5][0][0]++;
 assert.equal(projectEstateSeam(mismatch),mismatch);
});
test("real tile proves reciprocal center and left gate lane at default collision radius",()=>{
 const tiles=new Map(),projected=new Map();
 for(let x=6;x<=8;x++)for(let z=3;z<=5;z++){const id=x+","+z;if(manifest.tiles[id]){const {tile}=load(id);tiles.set(id,tile);projected.set(id,projectEstateSeam(tile));}}
 const collisions=tileMap=>[...tileMap].flatMap(([id,t])=>{const o=tileOrigin(id);return t.b.map(b=>({poly:b[5],bounds:buildingBounds(b[5]),o,bin:b[3]}))});
 const raw=collisions(tiles),fixed=collisions(projected);
 const blocked=(rows,p)=>rows.some(b=>intersectsBuilding(b,p.x-b.o.x,p.z-b.o.z));
 const bad=estateToCity(18,28.18);assert.ok(blocked(raw,bad));assert.equal(blocked(fixed,bad),false);
 const open=(x,z)=>seamSurfaceAt(tiles,x,z)!==null&&!insideMansionShell(x,z)&&!blocked(fixed,{x,z});
 for(const x of [17,18])for(let z=27.65;z<=35;z+=.05){const p=estateToCity(x,z);assert.ok(open(p.x,p.z),x+","+z)}
 const world={walkable:open,height:(x,z)=>seamSurfaceAt(tiles,x,z),vehicleSweep:()=>true};
 for(const x of [17,18]){
  let p={x,z:27.8};
  for(const target of [35,27.8]){
   const start=p;
   for(let i=1;i<=90;i++){
    const q={x,z:start.z+(target-start.z)*i/90};
    const next=sweepGround(p,q,(u,v,from)=>streetStep(world,u,v,from,.28));
    assert.ok(Math.abs(next.z-q.z)<1e-7);
    assert.ok(Math.abs(streetFloor(world,x,next.z)-streetFloor(world,x,p.z))<.05);
    p=next;
   }
   assert.equal(onParcel(x,p.z),target<28);
  }
 }
 // Source wall away from the seam remains a collision obstacle.
 const wall=estateToCity(24.5,29);assert.ok(blocked(raw,wall)&&blocked(fixed,wall));
});
test("approach camera and segmented paving share a bounded continuous height",()=>{
 const {tile}=load("7,4"),tiles=new Map([["7,4",tile]]);
 for(const x of [17,18]){
  let last=null;
  for(let z=27.5;z<35;z+=.05){const p=estateToCity(x,z),y=seamSurfaceAt(tiles,p.x,p.z);assert.ok(Number.isFinite(y));if(last!==null)assert.ok(Math.abs(y-last)<.04,x+","+z+":"+last+"/"+y);last=y;}
  const atGate=estateToCity(x,28.45);assert.ok(Math.abs(seamSurfaceAt(tiles,atGate.x,atGate.z)-CITY_SITE.y)<.04);
 }
 const mat=new THREE.MeshStandardMaterial(),group=new THREE.Group();group.add(createGateApproachMesh(mat));shapeGateApproach(group,(x,z)=>seamSurfaceAt(tiles,x,z));
 const ramp=group.getObjectByName("Fictional gradual gate approach"),points=ramp.geometry.getAttribute("position");let n=0;
 for(let i=0;i<points.count;i++){if(points.getY(i)<=0)continue;n++;const p=estateToCity(18+ramp.position.x+points.getX(i),5+ramp.position.z+points.getZ(i));
  assert.ok(Math.abs(CITY_SITE.y+ramp.position.y+points.getY(i)-seamSurfaceAt(tiles,p.x,p.z))<.0001);
 }assert.ok(n>30);
});
test("render-only triangle carve removes precisely fictional apron area, not nearby source surface",()=>{
 const o=tileOrigin("7,4"),point=(x,z)=>{const q=estateToCity(x,z);return [q.x-o.x,5.2,q.z-o.z]};
 const a=GATE_APPROACH,box=[point(a.x1-1,a.z1-1),point(a.x2+1,a.z1-1),point(a.x2+1,a.z2+1),point(a.x1-1,a.z2+1)];
 const triArea=([p,q,r])=>Math.abs((q[0]-p[0])*(r[2]-p[2])-(q[2]-p[2])*(r[0]-p[0]))/2;
 const old=[ [box[0],box[1],box[2]],[box[0],box[2],box[3]] ],out=old.flatMap(t=>cutGateApproach("7,4",t));
 assert.ok(Math.abs(old.reduce((s,t)=>s+triArea(t),0)-out.reduce((s,t)=>s+triArea(t),0)-(a.x2-a.x1)*(a.z2-a.z1))<1e-7);
 for(const t of out){const local=cityToEstate(o.x+t.reduce((s,p)=>s+p[0],0)/3,o.z+t.reduce((s,p)=>s+p[2],0)/3);assert.ok(local.x<=a.x1||local.x>=a.x2||local.z<=a.z1||local.z>=a.z2);assert.ok(t.every(p=>p[1]===5.2))}
 const far=[point(40,40),point(41,40),point(40,41)];assert.equal(cutGateApproach("7,4",far)[0],far);assert.equal(cutGateApproach("8,4",old[0])[0],old[0]);
});
