import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import * as THREE from "three";
import {buildNearFacade,nearFacadeBudget,facadePlan} from "../src/nyc/near-facade.ts";
import {architecturePlan,qualifiedEdgeRecipe,facadeRandom} from "../src/nyc/facade-architecture/plan.ts";
import {appearance,tileID,tileOrigin} from "../src/nyc/model.ts";
import {cityStart} from "../src/nyc/site.ts";
const mat=new THREE.MeshStandardMaterial({vertexColors:true});
const mats=Object.fromEntries(["closeBrick","closeBrick2","closeStone","closeTrim","closeMetal","closeGlass","closeLit","closeRecess","closeWood"].map(k=>[k,mat]));
const make=(height=125,year=1910,id=1,reverse=false)=>[height,48,year,id,0,[reverse?[0,0,0,140,160,140,160,0]:[0,0,160,0,160,140,0,140]]];
const tile=b=>({b:[b]});
const recipe={qualified:true,profile:"mixed",bands:3,bays:[7,6,7,6],floorHint:4,window:{left:.17,right:.83,bottom:.20,top:.79}};
function fingerprint(g){
 const h=createHash("sha256");for(const o of g.children){h.update(o.name);for(const key of ["position","uv","color","normal"]){const a=o.geometry.attributes[key].array;h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength))}}return h.digest("hex");
}
function verify(g,mobile,height,base){
 assert.ok(g.children.length<=9);assert.ok(g.userData.cells<=nearFacadeBudget(mobile).cells);assert.ok(g.userData.edges<=nearFacadeBudget(mobile).edges);
 let tris=0;
 for(const o of g.children){
   const a=o.geometry.attributes,p=a.position.array;assert.equal(a.position.count%3,0);
   assert.equal(a.uv.count,a.position.count);assert.equal(a.color.count,a.position.count);assert.equal(a.normal.count,a.position.count);
   for(const k of ["position","uv","color","normal"])assert.ok(a[k].array.every(Number.isFinite));
   for(let i=0;i<p.length;i+=3){assert.ok(p[i]>=-.951&&p[i]<=16.951);assert.ok(p[i+2]>=-.951&&p[i+2]<=14.951);if(!mobile)assert.ok(p[i+1]>=base-1e-5&&p[i+1]<=base+height+1e-5)}
   const n=a.normal.array;for(let i=0;i<n.length;i+=3)assert.ok(Math.abs(Math.hypot(n[i],n[i+1],n[i+2])-1)<1e-5);
   tris+=a.position.count/3;
 }
 assert.equal(tris,g.userData.triangles);assert.ok(tris<=nearFacadeBudget(mobile).triangles);assert.ok(tris-g.userData.coreTriangles<=3600);
}
test("architecture families are deterministic, physically bounded and explicitly unclassified for unknown years",()=>{
 const families=new Set();
 for(const year of [0,1890,1928,1962,2008])for(let id=1;id<40;id++){
   const b=make(920,year,id),a=architecturePlan(b,2);assert.deepEqual(a,architecturePlan(b,2));families.add(a.family);
   assert.equal(a.profile,null);assert.ok(a.depth>=.14&&a.depth<=.32);assert.ok(a.frame>=.04&&a.frame<=.08);assert.ok(a.trimProjection<=.15);
   if(year===0)assert.equal(a.family,"unclassified");if(year>=1980&&appearance(b).material==="glass")assert.equal(a.family,"curtain-wall");
   assert.ok(facadeRandom(id,2,7)>=0&&facadeRandom(id,2,7)<1);
 }
 assert.ok(families.size>=5);
});
test("qualified sidecar edge hints survive while malformed, unknown, plain and approximate records fall back",()=>{
 const b=make();assert.equal(qualifiedEdgeRecipe(b,16,0,recipe),recipe);
 for(const bad of [{...recipe,qualified:false},{...recipe,profile:"neutral"},{...recipe,profile:"plain"},{...recipe,bands:NaN},{...recipe,bays:[0]},{...recipe,bays:[100]},{...recipe,floorHint:500},{...recipe,window:{...recipe.window,top:Infinity}},{...recipe,window:{...recipe.window,left:.8,right:.2}}])
   assert.equal(qualifiedEdgeRecipe(b,16,0,bad),undefined);
 const fallback=buildNearFacade(tile(b),mats,false,{x:8,z:-3});
 const invalid=buildNearFacade(tile(b),mats,false,{x:8,z:-3},{recipes:new Map([[b,{...recipe,qualified:false}]])});
 assert.equal(fingerprint(fallback),fingerprint(invalid));assert.equal(invalid.userData.sidecarQualifiedEdges,0);
 const qualified=buildNearFacade(tile(b),mats,false,{x:8,z:-3},{recipes:new Map([[b,recipe]])});assert.ok(qualified.userData.sidecarQualifiedEdges>0);
});
test("geometry stays inside mapped vertical extent and bounded shallow edge relief in both ring windings",()=>{
 for(const h of [36,69,125,279,920])for(const rev of [false,true])for(const year of [0,1910,1988]){
   const b=make(h,year,21,rev),g=buildNearFacade(tile(b),mats,false,{x:8,z:-3});
   verify(g,false,h/10,4.8);assert.ok(g.userData.cells>0);assert.equal(fingerprint(g),fingerprint(buildNearFacade(tile(b),mats,false,{x:8,z:-3})));
   assert.equal(facadePlan(b,16).h,h/10);
 }
});
test("near relief uses existing budgets, deterministic geometry and zero supplemental mobile boxes on real mapped tile",()=>{
 const read=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url));const m=JSON.parse(read("manifest.json")),id=tileID(cityStart.x,cityStart.z),[name,offset,len]=m.tiles[id],t=JSON.parse(gunzipSync(read(name).subarray(offset,offset+len))),o=tileOrigin(id),focus={x:cityStart.x-o.x,z:cityStart.z-o.z};
 for(const mobile of [false,true]){const g=buildNearFacade(t,mats,mobile,focus),b=nearFacadeBudget(mobile);assert.ok(g.userData.triangles<=b.triangles&&g.userData.cells<=b.cells&&g.userData.edges<=b.edges);assert.ok(g.children.length<=9);assert.equal(fingerprint(g),fingerprint(buildNearFacade(t,mats,mobile,focus)));if(mobile)assert.equal(g.userData.reliefBoxes,0);else assert.ok(g.userData.reliefBoxes>0);}
});
