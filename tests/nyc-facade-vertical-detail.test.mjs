import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {buildNearFacade,facadePlan,nearFacadeBudget} from "../src/nyc/near-facade.ts";
import {validateIndex,validateTemplates,validateTileDetail} from "../src/nyc/detail-sidecars.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import {cityStart} from "../src/nyc/site.ts";
import {tileOrigin,tileID} from "../src/nyc/model.ts";
const m=new THREE.MeshStandardMaterial({vertexColors:true});
const mats=Object.fromEntries(["closePlaster","closeShutter","closeFactory","closeBuff","closeBrick","closeBrick2","closeStone","closeTrim","closeMetal","closeGlass","closeLit","closeRecess","closeWood","closeAshlar","closeConcrete"].map(k=>[k,m]));
const fixture=(h=272)=>[h,48,1910,12345,0,[[0,0,160,0,160,140,0,140]]];
const recipe=(hint=8,bands=8)=>({qualified:true,profile:"mixed",bands,bays:[5,5,5,5],floorHint:hint,window:{left:.17,right:.83,bottom:.20,top:.79}});
const built=(b,r,mobile=false)=>buildNearFacade({b:[b]},mats,mobile,{x:8,z:-3},{recipes:new Map([[b,r]])});
const dispose=g=>g.traverse(x=>x.geometry?.dispose());
function prefix(original,extended){
  for(const a of original.children){
    const b=extended.children.find(x=>x.name===a.name);
    assert.ok(b,"original facade material batch removed");
    for(const [k,v] of Object.entries(a.geometry.attributes)){
      const dst=b.geometry.attributes[k];
      assert.ok(dst&&dst.array.length>=v.array.length);
      assert.deepEqual(dst.array.subarray(0,v.array.length),v.array,"lower/ornament attribute changed: "+k);
    }
  }
}
test("qualified 8-storey fixture keeps every original lower triangle and reaches the mapped roof with real new recesses",()=>{
  const b=fixture(),reference=built(b,recipe(8,4)),extended=built(b,recipe());
  try{
    prefix(reference,extended);
    assert.equal(extended.userData.upperBands,4);
    assert.equal(extended.userData.upperCells,20);
    assert.equal(extended.userData.cells,reference.userData.cells+20);
    assert.equal(extended.children.length,reference.children.length);
    assert.ok(extended.userData.triangles>reference.userData.triangles&&extended.userData.triangles<=nearFacadeBudget(false).triangles);
    const p=facadePlan(b,16,recipe()),cut=b[1]/10+p.groundHeight+3*p.floorHeight;
    const top=b[1]/10+b[0]/10,depths=new Set();let roof=0,count=0;
    for(const mesh of extended.children){
      const pos=mesh.geometry.attributes.position,old=reference.children.find(o=>o.name===mesh.name)?.geometry.attributes.position.count??0;
      for(let i=old;i<pos.count;i++){
        const y=pos.getY(i),z=pos.getZ(i),x=pos.getX(i);
        assert.ok(y>=cut-1e-4&&y<=top+1e-4);
        assert.ok(x>=-.0001&&x<=16.0001&&z>=-.481&&z<=.001);
        roof=Math.max(roof,y);depths.add(Math.round(z*1000));count++;
      }
    }
    assert.ok(count>0&&depths.size>=7,"must be genuinely extruded window reveals/frames/sills, not planar atlas");
    assert.ok(Math.abs(roof-top)<1e-4,"complete qualified floor sequence finishes at mapped roof");
  }finally{dispose(reference);dispose(extended)}
});
test("unknown, inconsistent, shallow and compact floor hints do not extend the four-band fallback",()=>{
  for(const [b,r,mobile] of [[fixture(),recipe(null,8),false],[fixture(210),recipe(10,10),false],[fixture(),recipe(),true]]){
    const before=built(b,{...r,bands:Math.min(4,r.bands)},mobile),after=built(b,r,mobile);
    try{prefix(before,after);assert.equal(after.userData.upperCells,0);assert.equal(after.userData.triangles,before.userData.triangles)}finally{dispose(before);dispose(after)}
  }
});
test("actual mapped West Village sidecar extends only complete admitted bands and preserves every lower material/geometry prefix",async()=>{
  const url=n=>new URL("../"+n,import.meta.url);
  const read=n=>readFileSync(url(n)),manifest=JSON.parse(read("public/nyc-data/manifest.json")),id=tileID(cityStart.x,cityStart.z),[pack,offset,length]=manifest.tiles[id];
  const tile=JSON.parse(gunzipSync(read("public/nyc-data/"+pack).subarray(offset,offset+length))),projected=projectEstateSeam(tile);
  const off=n=>read("offline/nyc-building-detail/"+n),idx=validateIndex(JSON.parse(off("coverage-manifest.json")),manifest),r=idx.tiles[id];
  const detail=await validateTileDetail(JSON.parse(gunzipSync(off(r.pack).subarray(r.offset,r.offset+r.length))),tile,validateTemplates(JSON.parse(off("facade-templates.json"))));
  const o=tileOrigin(id);let added=0;
  for(const [dx,dz] of [[0,0],[8,8],[-30,25],[45,-25],[100,100]]){
    const focus={x:cityStart.x-o.x+dx,z:cityStart.z-o.z+dz};
    const old={...detail,recipes:new Map([...detail.recipes].map(([b,r])=>[b,{...r,bands:Math.min(4,r.bands)}]))};
    const before=buildNearFacade(projected,mats,false,focus,old),after=buildNearFacade(projected,mats,false,focus,detail);
    try{
      prefix(before,after);
      assert.equal(before.userData.edges,after.userData.edges);assert.equal(before.userData.streetEntrances,after.userData.streetEntrances);
      assert.equal(before.userData.reliefBoxes,after.userData.reliefBoxes);
      assert.equal(after.userData.cells,before.userData.cells+after.userData.upperCells);
      assert.equal(after.userData.triangles,before.userData.triangles+after.userData.upperTriangles);
      assert.ok(after.userData.upperCells<=96&&after.userData.upperTriangles<=12000);
      assert.ok(after.userData.triangles<=nearFacadeBudget(false).triangles&&after.userData.cells<=nearFacadeBudget(false).cells);
      added+=after.userData.upperCells;
    }finally{dispose(before);dispose(after)}
  }
  assert.ok(added>0,"the actual mapped near tile must gain geometry, not only an artificial fixture");
  console.log("actual West Village added upper-window cells across five independent full-detail views",added);
});
