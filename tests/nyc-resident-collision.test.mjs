import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {tileOrigin,buildingBounds,intersectsBuilding} from "../src/nyc/model.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import {buildResidentCollision,residentCollisionHit} from "../src/nyc/resident-collision.ts";

const read=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url));
const manifest=JSON.parse(read("manifest.json"));
function actualTile(id){
 const [pack,offset,length]=manifest.tiles[id];
 return projectEstateSeam(JSON.parse(gunzipSync(read(pack).subarray(offset,offset+length))));
}
function original(tile){
 const collision=new Map();
 for(const b of tile.b){
  const poly=b[5],bounds=buildingBounds(poly),v={poly,bounds};
  for(let x=Math.floor((bounds.x1-.5)/24);x<=Math.floor((bounds.x2+.5)/24);x++)
   for(let z=Math.floor((bounds.z1-.5)/24);z<=Math.floor((bounds.z2+.5)/24);z++){
    const k=x+","+z,a=collision.get(k)??[];a.push(v);collision.set(k,a);
   }
 }
 return {collision,surfaces:[...new Set([...collision.values()].flat())]};
}
test("cached resident origin and allocation-free surface dedup retain exact actual map collision and order",()=>{
 const ids=["7,4","7,3","6,4","8,4"].filter(id=>manifest.tiles[id]);
 let probes=0,bucketReferences=0,unique=0,legacyOriginParses=0;
 for(const id of ids){
  const tile=actualTile(id),origin=tileOrigin(id),ref=original(tile),candidate=buildResidentCollision(tile,origin);
  assert.deepEqual(candidate.surfaces,ref.surfaces,"detail-priority footprint order preserved");
  assert.deepEqual(candidate.collision,ref.collision,"all exact cell candidates and order preserved");
  for(const bucket of ref.collision.values())bucketReferences+=bucket.length;
  unique+=candidate.surfaces.length;
  for(let i=0;i<2500;i++){
   const x=origin.x-2+(i*73%5160)/10,z=origin.z-2+(i*149%5160)/10;
   const o=tileOrigin(id);legacyOriginParses++;
   const lx=x-o.x,lz=z-o.z,b=ref.collision.get(Math.floor(lx/24)+","+Math.floor(lz/24));
   assert.equal(residentCollisionHit(candidate,x,z),b?.some(v=>intersectsBuilding(v,lx,lz))??false);
   probes++;
  }
 }
 assert(probes>=7500&&bucketReferences>=unique);
 console.log("collision parity probes",probes,"legacy per-probe origin parses",legacyOriginParses,"cached-origin parses",ids.length,"avoided flattened duplicate references",bucketReferences);
});
