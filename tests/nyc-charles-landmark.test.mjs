import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import * as THREE from "three";
import {CHARLES_TILE,CHARLES_BIN,CHARLES_PART,CHARLES_EDGE,CHARLES_TUPLE,CHARLES_MEMBER_SHA,charlesPart,charlesFrontage} from "../src/nyc/landmarks/charles-identity.ts";
import {buildCharlesFacade} from "../src/nyc/landmarks/charles-facade.ts";
import {buildTileGeometry,disposeGroup} from "../src/nyc/mesh.ts";
import {buildNearFacade} from "../src/nyc/near-facade.ts";
import {buildFacadeDetail} from "../src/nyc/facade-detail.ts";
import {primaryStorefront} from "../src/nyc/facade-architecture/storefront-identity.ts";
import {originalRoofWallTop} from "../src/nyc/facade-architecture/original-roof-owner.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
const DATA=new URL("../public/nyc-data/",import.meta.url),META=new URL("../offline/nyc-building-detail/source-metadata/foot-006.json.gz",import.meta.url);
const manifest=JSON.parse(readFileSync(new URL("manifest.json",DATA)));
const [pack,off,len]=manifest.tiles[CHARLES_TILE],bytes=readFileSync(new URL(pack,DATA)).subarray(off,off+len);
const tile=JSON.parse(gunzipSync(bytes)),b=tile.b[CHARLES_PART],rear=tile.b.find(x=>x[3]===1078318);
const material=new THREE.MeshStandardMaterial({vertexColors:true}),mats=new Proxy({}, {get:()=>material});
const edgeLength=Math.hypot(6.6,1.5),tx=6.6/edgeLength,tz=-1.5/edgeLength,nx=-tz,nz=tx;
function coords(p){return {u:(p.x-70.5)*tx+(p.z-245.1)*tz,d:(p.x-70.5)*nx+(p.z-245.1)*nz}}
const projected=projectEstateSeam(tile);
test("only exact Charles Street LPC house tuple and public frontage qualify, not rear carriage house or changed source",()=>{
  assert.equal(createHash("sha256").update(bytes).digest("hex"),CHARLES_MEMBER_SHA);
  assert.equal(JSON.stringify(b),CHARLES_TUPLE);assert.equal(b[3],CHARLES_BIN);
  const rows=JSON.parse(gunzipSync(readFileSync(META)));
  assert.deepEqual(rows.filter(r=>r.a==="1006370040").map(r=>r.b).sort(),["1078317","1078318"]);
  assert.equal(rows.find(r=>r.b==="1078317").d,"450278");
  assert.ok(charlesPart(tile,b));assert.ok(charlesPart(projected,b));assert.ok(!charlesPart(tile,rear));
  for(let i=0;i<4;i++)assert.equal(charlesFrontage(tile,b,i),i===CHARLES_EDGE);
  assert.ok(!charlesPart({...tile,id:"8,4"},b));
  const changed=structuredClone(tile);changed.b[CHARLES_PART][0]++;
  assert.ok(!charlesPart(changed,changed.b[CHARLES_PART]));
  const duplicate={...tile,b:[...tile.b,b]};assert.ok(!charlesPart(duplicate,b));
  assert.equal(primaryStorefront(tile,b),undefined);
});
test("source-informed resident geometry has bounded relief and complete three-bay window/entry geometry on existing envelope",()=>{
  const top=(b[0]+b[1])/10-.55;
  const g=buildCharlesFacade(tile,b,mats,top);
  assert.ok(g);assert.equal(g.userData.charlesFacade.source,"LP-2211");assert.ok(g.userData.charlesFacade.reconstructed);
  assert.equal(g.children.length,7);assert.ok(g.userData.charlesFacade.triangles<2400, String(g.userData.charlesFacade.triangles));
  for(const mesh of g.children){
    assert.equal(mesh.material,material);
    const a=mesh.geometry.attributes;
    assert.equal(a.position.count,a.normal.count);assert.equal(a.position.count,a.uv.count);
    for(const attr of Object.values(a))assert.ok(attr.array.every(Number.isFinite));
    for(let i=0;i<a.position.count;i++){
      const p=new THREE.Vector3().fromBufferAttribute(a.position,i),{u,d}=coords(p);
      assert.ok(u>=-1e-4&&u<=edgeLength+1e-4,`u=${u}`);
      assert.ok(d>=.005-1e-4&&d<=.255+1e-4,`d=${d}`);
      assert.ok(p.y>=b[1]/10-1e-4&&p.y<=top+1e-4);
    }
    for(let i=0;i<a.normal.count;i++){
      const n=new THREE.Vector3().fromBufferAttribute(a.normal,i);
      assert.ok(Math.abs(n.length()-1)<1e-5);
    }
  }
  const glass=g.children.find(o=>o.name==="Charles Street closeGlass").geometry.attributes;
  // Ten ordinary windows plus two sidelights and the three-part top transom
  // (one optical pane split geometrically by trim). The basement right bay is
  // a door; the first-floor right bay is the characteristic elevated entrance.
  assert.equal(glass.position.count/6,13); // 2 basement + 2 parlor + 3 + 3 + 2 sidelights + transom
  assert.equal(glass.roomLayout.itemSize,4);
  assert.equal(buildCharlesFacade(tile,rear,mats,top),undefined);
  assert.equal(buildCharlesFacade(tile,b,mats,100),undefined);
  disposeGroup(g);
});
test("resident tile owns the exact front detail on mobile and desktop; raw source, collision footprint and roof seam do not change",()=>{
  const raw=JSON.stringify(tile),fp=JSON.stringify(b[5]);
  for(const mobile of [true,false]){
    const g=buildTileGeometry(projected,mats,mobile,tile);
    const owner=g.userData.charlesFacade;
    assert.equal(owner.bin,CHARLES_BIN);
    assert.equal(g.children.filter(o=>o.name.startsWith("Charles Street ")).length,7);
    const max=Math.max(...g.children.filter(o=>o.name.startsWith("Charles Street ")).map(o=>{o.geometry.computeBoundingBox();return o.geometry.boundingBox.max.y}));
    assert.ok(max<=(originalRoofWallTop(b)??(b[0]+b[1])/10)+1e-4);
    disposeGroup(g);
  }
  assert.equal(JSON.stringify(tile),raw);assert.equal(JSON.stringify(b[5]),fp);
});
test("near and compact detail never overlay the pinned resident front; rear facade remains generic",()=>{
  // Keep the exact part slot but isolate it from neighboring architecture.
  const invalid=[0,0,0,1,1,[[]]];
  const isolated={...tile,b:Array.from({length:CHARLES_PART+1},(_,i)=>i===CHARLES_PART?b:invalid),centers:[]};
  const focus={x:70.5+tx*edgeLength/2+nx*8,z:245.1+tz*edgeLength/2+nz*8};
  for(const mobile of [true,false]){
    const near=buildNearFacade(isolated,mats,mobile,focus),compact=buildFacadeDetail(isolated,mats,mobile,focus);
    for(const o of near.children){
      const a=o.geometry.attributes.position;
      for(let i=0;i<a.count;i++){const {u,d}=coords(new THREE.Vector3().fromBufferAttribute(a,i));assert.ok(!(u>.35&&u<edgeLength-.35&&d>.035))}
    }
    const matrix=new THREE.Matrix4();
    for(const o of compact.children)for(let i=0;i<o.count;i++){
      o.getMatrixAt(i,matrix);const {u,d}=coords(new THREE.Vector3().setFromMatrixPosition(matrix));
      assert.ok(!(u>.35&&u<edgeLength-.35&&d>.015));
    }
    disposeGroup(near);disposeGroup(compact);
  }
});
