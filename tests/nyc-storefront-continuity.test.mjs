import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {MeshStandardMaterial} from "three";
import {storefrontAt,primaryStorefront} from "../src/nyc/facade-architecture/storefront-identity.ts";
import {frontageStreet,SIGN} from "../src/nyc/facade-architecture/frontage.ts";
import {buildNearFacade,nearFacadeBudget} from "../src/nyc/near-facade.ts";
import {validateTemplates,validateTileDetail,validateIndex} from "../src/nyc/detail-sidecars.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import index from "../src/nyc/facade-architecture/storefront-index.json" with {type:"json"};

const read=n=>readFileSync(new URL("../"+n,import.meta.url)),source=n=>read("public/nyc-data/"+n),meta=n=>read("offline/nyc-building-detail/"+n);
const sha=x=>createHash("sha256").update(x).digest("hex");
const manifest=JSON.parse(source("manifest.json")),id="7,4",[file,at,n]=manifest.tiles[id];
const raw=JSON.parse(gunzipSync(source(file).subarray(at,at+n))),tile=projectEstateSeam(raw);
const ref=validateIndex(JSON.parse(meta("coverage-manifest.json")),manifest).tiles[id];
const detail=await validateTileDetail(JSON.parse(gunzipSync(meta(ref.pack).subarray(ref.offset,ref.offset+ref.length))),raw,validateTemplates(JSON.parse(meta("facade-templates.json"))));
const cases=[
  [51,1011274,1,6,true,"CHARLES ST","walkup"],
  [11,1011282,2,3,true,"HUDSON ST","mixed"],
  [415,1010035,6,6,true,undefined,"mixed"],
  [253,1011866,1,6,false,undefined,"commercial"],
];
function edgeFor(b,i){
  const r=b[5][0],k=2*i,j=(k+2)%r.length,ax=r[k]/10,az=r[k+1]/10,dx=r[j]/10-ax,dz=r[j+1]/10-az,len=Math.hypot(dx,dz);
  let area=0;for(let i=0;i<r.length;i+=2){const q=(i+2)%r.length;area+=r[i]*r[q+1]-r[q]*r[i+1]}
  const sign=area>0?1:-1;return {ax,az,tx:dx/len,tz:dz/len,nx:sign*dz/len,nz:-sign*dx/len,length:len};
}
const focus=(e,metres)=>({x:e.ax+e.tx*e.length/2+e.nx*metres,z:e.az+e.tz*e.length/2+e.nz*metres});
const mat=new MeshStandardMaterial(),mats=new Proxy({}, {get:()=>mat});
function captured(b,eye,use,mobile){
  const p=primaryStorefront(tile,b),g=buildNearFacade(tile,mats,mobile,eye,use,{frontage:owner=>owner===b,reserve(){}});
  const signed=[],room=[];
  try {
    assert.ok(g.userData.triangles<=nearFacadeBudget(mobile).triangles);
    for(const mesh of g.children){
      const {roomLayout:r,position,uv}=mesh.geometry.attributes;if(!r)continue;
      for(let i=0;i<r.count;i++){
        const row=r.getX(i),set=row===SIGN+p.business?signed:row===p.business?room:null;if(!set)continue;
        set.push([position.getX(i),position.getY(i),position.getZ(i),uv.getX(i),uv.getY(i),r.getY(i),r.getZ(i),r.getW(i)]);
      }
    }
    return {signed,room};
  }finally{g.traverse(o=>o.geometry?.dispose())}
}
test("illustrative storefront source pins, ordinal, BIN and mapped frontage are independent of late sidecars",()=>{
  assert.equal(index.source,sha(source("manifest.json")));assert.equal(index.detail,sha(meta("coverage-manifest.json")));
  assert.equal(index.parts,45168);assert.equal(index.shops,18607);assert.equal(index.qualifiedOnly,8312);
  for(const [part,bin,edgeIndex,business,fallback,street,profile] of cases){
    const b=tile.b[part],want={bin,edgeIndex,business,fallback};
    assert.equal(detail.recipes.get(b).profile,profile);assert.deepEqual(storefrontAt(id,part),want);
    if(street)assert.equal(frontageStreet(edgeFor(b,edgeIndex),tile.centers),street);
    for(const v of [tile,raw])for(const r of [undefined,detail,undefined])assert.deepEqual(primaryStorefront(v,v.b[part],r),want);
  }
  assert.equal(storefrontAt("not-a-pinned-tile",51),undefined);
});
test("actual illuminated FINCH, ELMERE and qualified-only FINCH keep exact signs and occupied ground panes on approach",()=>{
  for(const [part] of cases){
    const b=tile.b[part],e=edgeFor(b,primaryStorefront(tile,b).edgeIndex);
    for(const mobile of [true,false]){
      const golden=captured(b,focus(e,22),undefined,mobile);
      assert.equal(golden.signed.length,6,"one six-vertex sign on "+b[3]);assert.ok(golden.room.length>0,"lit room on "+b[3]);
      for(const [metres,use] of [[9,detail],[2,detail],[1,undefined],[22,detail]]){
        assert.deepEqual(captured(b,focus(e,metres),use,mobile),golden,"unchanged street-facing ground geometry "+b[3]);
      }
    }
  }
});
test("a walk around a corner cannot move the same business onto a different wall",()=>{
  const b=tile.b[11],primary=edgeFor(b,2),other=edgeFor(b,3);
  assert.equal(frontageStreet(other,tile.centers),"W  11 ST");
  for(const mobile of [true,false]){
    const known=captured(b,focus(primary,.8),detail,mobile);
    assert.equal(known.signed.length,6);
    // The canonical wall can be outside the near view; it must never be re-elected
    // on the opposite side. If still drawn, the same six points must remain.
    for(const metres of [.8,2,4])for(const d of [undefined,detail]){
      const fromOther=captured(b,focus(other,metres),d,mobile);
      assert.ok(fromOther.signed.length===0||fromOther.signed.length===6);
      if(fromOther.signed.length)assert.deepEqual(fromOther.signed,known.signed);
    }
  }
});
test("matching archival tile name, part count and BIN alone cannot assign a storefront to a fabricated tuple",()=>{
  const impostor=structuredClone(tile),part=253,b=impostor.b[part];
  b[5]=[[0,0,40,0,40,40,0,40]]; // all edges under the lawful storefront width
  assert.equal(b[3],tile.b[part][3]);assert.equal(impostor.b.length,tile.b.length);
  assert.equal(primaryStorefront(impostor,b),undefined);
  const noStreet={...tile,centers:[]};
  assert.equal(primaryStorefront(noStreet,noStreet.b[51]),undefined);
});
