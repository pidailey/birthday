import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {NEAR_PBR,illustrativePbrWall,nearPbrMaterial,prepareNearPbr} from "../src/nyc/near-pbr.ts";
import {disposeMaterials} from "../src/nyc/materials.ts";
import {buildNearFacade,nearFacadeBudget} from "../src/nyc/near-facade.ts";
import {appearance} from "../src/nyc/model.ts";
import {validateTileDetail,validateTemplates,validateIndex} from "../src/nyc/detail-sidecars.ts";
import {cityStart} from "../src/nyc/site.ts";
import {tileOrigin} from "../src/nyc/model.ts";

const read=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url));
const sha=b=>createHash("sha256").update(b).digest("hex");
test("all six 512px PBR maps match exact CC0 source receipts and bounded texture budget",()=>{
 const registry=JSON.parse(read("textures/credits.json")),manifestBytes=read("textures/"+registry.nearFacadePbr),m=JSON.parse(manifestBytes);
 assert.equal(sha(manifestBytes),"7806db9e0fd71c8c25dd904da60f30d404d41a884bccc3e5e56c219e92a7afd6");
 assert.equal(m.families.length,2);assert.equal(m.outputBytes,911930);assert.ok(m.maxTextureGPUBytesRGBA8WithMips<=8*1024*1024);
 let bytes=0;
 for(const f of m.families){
  const key=f.asset==="sandstone_blocks_04"?"closeAshlar":"closeConcrete";
  assert.equal(f.widthM,NEAR_PBR[key].metres);assert.equal(f.heightM,f.widthM);assert.equal(f.license,"CC0-1.0");
  assert.ok(f.authors&&Object.keys(f.authors).length);assert.equal(f.maps.length,3);
  for(const x of f.maps){
   const b=read("textures/"+x.file);bytes+=b.length;
   assert.equal(x.sha256,sha(b));assert.equal(b.length,x.bytes);
   assert.equal(x.gitBlob,createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"));
   assert.ok(x.source.url.startsWith("https://dl.polyhaven.org/file/ph-assets/"));assert.match(x.source.md5,/^[a-f0-9]{32}$/);
   assert.match(x.source.sha256,/^[a-f0-9]{64}$/);
   assert.equal(x.width,512);assert.equal(x.height,512);assert.equal(x.source.width,1024);
   if(x.kind==="albedo"){
    assert.equal(x.colorSpace,"sRGB");assert.equal(b.readUInt16BE(0),0xffd8);
    let p=2,dimensions;
    while(p<b.length-8){
      assert.equal(b[p],255);const marker=b[p+1],length=b.readUInt16BE(p+2);
      if([0xc0,0xc1,0xc2].includes(marker)){dimensions=[b.readUInt16BE(p+5),b.readUInt16BE(p+7)];break}
      p+=length+2;
    }
    assert.deepEqual(dimensions,[512,512]);
   }else{
    assert.equal(x.colorSpace,"linear");assert.equal(b.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
    assert.equal(b.readUInt32BE(16),512);assert.equal(b.readUInt32BE(20),512);assert.equal(b[24],8);
    assert.equal(b[25],x.kind==="roughness"?0:2);
    if(x.kind==="normalGL"){assert.ok(x.positiveZFraction>.99);assert.ok(x.maxVectorLengthQuantizationError<.008)}
   }
  }
 }
 assert.equal(bytes,m.outputBytes);
});
test("only qualified illustrative stone architecture gets either family, never brick/glass/unknown",()=>{
 assert.equal(illustrativePbrWall("prewar-stone","closeStone",true),"closeAshlar");
 assert.equal(illustrativePbrWall("postwar-masonry","closeStone",true),"closeConcrete");
 for(const fam of ["prewar-brick","curtain-wall","unclassified"])assert.equal(illustrativePbrWall(fam,"closeStone",true),undefined);
 for(const base of ["closeMetal","closeBrick","closeBrick2"])assert.equal(illustrativePbrWall("postwar-masonry",base,true),undefined);
 assert.equal(illustrativePbrWall("prewar-stone","closeStone",false),undefined);
});
const plain=()=>new THREE.MeshStandardMaterial({vertexColors:true});
const mockImage=(width=512)=>({naturalWidth:width,naturalHeight:512});
test("near PBR all-or-nothing loads once, borrows fallback, sets dielectric and correct map color spaces",async()=>{
 const map=new THREE.Texture(),bump=new THREE.Texture(),base=new THREE.MeshStandardMaterial({map,bumpMap:bump,roughness:.86}),mat=nearPbrMaterial(base);
 const calls=[];let mapDispose=0,bumpDispose=0;
 map.addEventListener("dispose",()=>mapDispose++);bump.addEventListener("dispose",()=>bumpDispose++);
 assert.equal(mat.map,map);assert.equal(mat.bumpMap,bump);
 const load=async file=>(calls.push(file),mockImage());
 const a=prepareNearPbr(mat,"closeAshlar",load),b=prepareNearPbr(mat,"closeAshlar",load);
 assert.equal(a,b);assert.equal(await a,true);assert.equal(calls.length,3);assert.equal(mapDispose,0);assert.equal(bumpDispose,0);
 assert.deepEqual(calls,["sandstone_blocks_04_diff_512.jpg","sandstone_blocks_04_nor_gl_512.png","sandstone_blocks_04_rough_512.png"]);
 assert.equal(mat.map.colorSpace,THREE.SRGBColorSpace);assert.equal(mat.normalMap.colorSpace,THREE.NoColorSpace);assert.equal(mat.roughnessMap.colorSpace,THREE.NoColorSpace);
 for(const t of [mat.map,mat.normalMap,mat.roughnessMap]){assert.equal(t.wrapS,THREE.RepeatWrapping);assert.equal(t.wrapT,THREE.RepeatWrapping);assert.ok(t.generateMipmaps)}
 assert.equal(mat.normalMapType,THREE.TangentSpaceNormalMap);assert.equal(mat.normalScale.x,NEAR_PBR.closeAshlar.normalStrength);
 assert.equal(mat.metalness,0);assert.equal(mat.roughness,1);assert.equal(mat.bumpMap,null);assert.equal(mat.userData.cc0Source,"sandstone_blocks_04");
 assert.equal(base.map,map);assert.equal(base.bumpMap,bump);
 const disposals=[0,0,0];[mat.map,mat.normalMap,mat.roughnessMap].forEach((t,i)=>t.addEventListener("dispose",()=>disposals[i]++));
 disposeMaterials({base,mat});
 assert.deepEqual(disposals,[1,1,1]);assert.equal(mapDispose,1);assert.equal(bumpDispose,1);
});
test("missing, malformed dimension and disposed in-flight assets remain procedural with no partial map publication",async()=>{
 const base=new THREE.MeshStandardMaterial({map:new THREE.Texture(),bumpMap:new THREE.Texture()});
 for(const load of [async f=>{if(f.endsWith("_nor_gl_512.png"))throw Error("missing");return mockImage()},async()=>mockImage(256)]){
  const mat=nearPbrMaterial(base);assert.equal(await prepareNearPbr(mat,"closeConcrete",load),false);
  assert.equal(mat.map,base.map);assert.equal(mat.bumpMap,base.bumpMap);assert.equal(mat.normalMap,null);assert.equal(mat.roughnessMap,null);assert.equal(mat.userData.cc0Source,undefined);
 }
 let release;const promise=new Promise(r=>release=r),mat=nearPbrMaterial(base);let reads=0;
 const pending=prepareNearPbr(mat,"closeConcrete",()=>{reads++;return promise});
 await Promise.resolve();assert.equal(reads,3);disposeMaterials({base,mat});release(mockImage());
 assert.equal(await pending,false);assert.equal(mat.normalMap,null);assert.equal(mat.userData.cc0Source,undefined);
});
const legacy=Object.fromEntries(["closeBrick","closeBrick2","closeStone","closeTrim","closeMetal","closeGlass","closeLit","closeRecess","closeWood"].map(k=>[k,plain()]));
const enhanced={...legacy,closeAshlar:nearPbrMaterial(legacy.closeStone),closeConcrete:nearPbrMaterial(legacy.closeStone)};
const recipe={qualified:true,profile:"mixed",bands:3,bays:[7,6,7,6],floorHint:4,window:{left:.17,right:.83,bottom:.20,top:.79}};
function stone(year){
 for(let id=1;id<200;id++){
  const b=[125,48,year,id,0,[[0,0,160,0,160,140,0,140]]];
  if(appearance(b).material==="stone")return b;
 }
 throw Error("missing representative");
}
const positionSignature=g=>g.children.flatMap(mesh=>{
 const a=mesh.geometry.attributes.position.array,out=[];
 for(let i=0;i<a.length;i+=9)out.push(Array.from(a.slice(i,i+9)).join(","));
 return out;
}).sort();
function metricFaces(mesh,scale){
 const p=mesh.geometry.attributes.position.array,uv=mesh.geometry.attributes.uv.array;
 let checked=0;
 for(let i=0,j=0;i<p.length;i+=9,j+=6){
  for(const [a,b] of [[0,1],[1,2],[2,0]]){
   const d=Math.hypot(p[i+a*3]-p[i+b*3],p[i+a*3+1]-p[i+b*3+1],p[i+a*3+2]-p[i+b*3+2]);
   const s=Math.hypot(uv[j+a*2]-uv[j+b*2],uv[j+a*2+1]-uv[j+b*2+1])*scale;
   assert.ok(Math.abs(d-s)<.0001,`metric edge ${d} != ${s}`);checked++;
  }
 }
 assert.ok(checked>0);
}
test("qualified stone wall UV changes are metric and geometry/caps remain exact on mobile and desktop",()=>{
 for(const [year,key] of [[1910,"closeAshlar"],[1962,"closeConcrete"]])for(const mobile of [false,true]){
  const b=stone(year),tile={b:[b]},focus={x:8,z:-3},detail={recipes:new Map([[b,recipe]])};
  const old=buildNearFacade(tile,legacy,mobile,focus,detail),next=buildNearFacade(tile,enhanced,mobile,focus,detail);
  const absent=buildNearFacade(tile,enhanced,mobile,focus);
  assert.equal(absent.userData.pbrWallFamilies.length,0);assert.ok(!absent.children.some(m=>m.material===enhanced[key]));
  assert.deepEqual(next.userData.pbrWallFamilies,[key]);
  assert.deepEqual(positionSignature(next),positionSignature(old));
  for(const x of ["cells","edges","triangles","reliefBoxes","sidecarRecipeEdges","sidecarQualifiedEdges"])assert.equal(next.userData[x],old.userData[x]);
  assert.ok(next.userData.triangles<=nearFacadeBudget(mobile).triangles);
  assert.ok(next.children.length<=old.children.length+2&&next.children.length<=11);
  const wall=next.children.find(m=>m.material===enhanced[key]);assert.ok(wall);metricFaces(wall,NEAR_PBR[key].metres);
 }
});
test("real Charles Street qualified sidecar keeps original triangle positions and bounded draw overhead",async()=>{
 const id="7,4",base=JSON.parse(read("manifest.json")),[pack,off,len]=base.tiles[id],tile=JSON.parse(gunzipSync(read(pack).subarray(off,off+len)));
 const detailRead=p=>readFileSync(new URL("../offline/nyc-building-detail/"+p,import.meta.url));
 const index=validateIndex(JSON.parse(detailRead("coverage-manifest.json")),base),r=index.tiles[id],raw=JSON.parse(gunzipSync(detailRead(r.pack).subarray(r.offset,r.offset+r.length)));
 const templates=validateTemplates(JSON.parse(detailRead("facade-templates.json"))),detail=await validateTileDetail(raw,tile,templates),o=tileOrigin(id);
 for(const mobile of [false,true])for(const [dx,dz,key] of (mobile?[[0,0,null],[0,20,"closeAshlar"],[-20,0,"closeConcrete"]]:[[0,0,"closeAshlar"],[-20,0,"closeConcrete"]])){
  const focus={x:cityStart.x-o.x+dx,z:cityStart.z-o.z+dz};
  const a=buildNearFacade(tile,legacy,mobile,focus,detail),b=buildNearFacade(tile,enhanced,mobile,focus,detail);
  assert.deepEqual(positionSignature(a),positionSignature(b));assert.equal(a.userData.sidecarQualifiedEdges,b.userData.sidecarQualifiedEdges);
  assert.ok(b.children.length<=a.children.length+2&&b.children.length<=11);
  if(key){assert.ok(b.userData.sidecarQualifiedEdges>0);assert.ok(b.userData.pbrWallFamilies.includes(key));metricFaces(b.children.find(m=>m.material===enhanced[key]),NEAR_PBR[key].metres)}
  else {assert.equal(b.userData.sidecarQualifiedEdges,0);assert.equal(b.userData.pbrWallFamilies.length,0)}
 }
});

