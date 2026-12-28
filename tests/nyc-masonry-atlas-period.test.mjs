import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {coarseMasonryTiling,coarseFacadeLayout,ATLAS_BAYS} from "../src/nyc/facade-architecture/coarse.ts";
import {MATERIAL_SPAN_METRES} from "../src/nyc/material-scale.ts";
import {NEAR_PBR} from "../src/nyc/near-pbr.ts";

const assets=[["brick","red_brick",MATERIAL_SPAN_METRES.redBrick,6,9],
 ["brick","brown_brick_02",MATERIAL_SPAN_METRES.brownBrick,9,13],
 ["stone",NEAR_PBR.closeAshlar.asset,NEAR_PBR.closeAshlar.metres,3,4],
 ["stone",NEAR_PBR.closeConcrete.asset,NEAR_PBR.closeConcrete.metres,3,5]];
test("actual registered coarse masonry source spans close at every atlas boundary without inventing large mortar periods",()=>{
 for(const [kind,asset,span,nx,ny] of assets){
  const layout=coarseMasonryTiling(kind,span);
  assert.equal(layout.columns,nx,asset);assert.equal(layout.rows,ny,asset);
  assert.equal(layout.phase,.27);
  for(const measured of [layout.spanX,layout.spanY])assert.ok(Math.abs(measured/span-1)<.135,asset+" source metric period drift");
  const fract=x=>x-Math.floor(x);
  for(const n of [layout.columns,layout.rows]){
   // Physical phase advances continuously even through the outer wrap at 1;
   // all interior source tiles have the same period.
   for(const t of [0,.0001,.2,.5,.9999]){
    const a=fract(t*n+layout.phase),b=fract((t+1)*n+layout.phase);
    assert.ok(Math.min(Math.abs(a-b),1-Math.abs(a-b))<1e-12);
   }
  }
  // The pre-fix nominal width/height leaves a fractional photograph tile
  // for these exact registered asset spans.
  assert.ok(Math.abs(9.2/span-Math.round(9.2/span))>1e-3||Math.abs(13.2/span-Math.round(13.2/span))>1e-3);
 }
});
test("existing albedo and packed normal/AO/roughness shared compositor uses identical normalized tile positions and no new sampler",()=>{
 const source=readFileSync(new URL("../src/nyc/material-textures.ts",import.meta.url),"utf8");
 const owner=readFileSync(new URL("../src/nyc/materials.ts",import.meta.url),"utf8");
 assert.match(owner,/import \{[^}]*facadePbrMaps[^}]*\} from "\.\/material-textures\.ts"/);
 assert.match(owner,/const replacement=facade\(kind,variant,diff,span\),\{normal,arm\}=facadePbrMaps\(kind,variant,span,nor,armImage.image,!armImage.packed\)/);
 assert.match(source,/coarseMasonryTiling\(kind,span\)/);
 assert.match(source,/const \{columns,rows,phase\}/);
 assert.match(source,/drawImage\(image,\(x-phase\)\*dx,\(y-phase\)\*dy,dx,dy\)/);
 assert.match(source,/tileMasonry\(ctx,baseImage,w,h,span,kind\)/);
 assert.match(source,/tileMasonry\(ctx,photo,w,h,span,kind\)/);
 // Real building bay/floor geometry remains in its existing metric layout.
 for(const year of [1910,1960,2005])for(const length of [5.2,9.8,24.7]){
   const b=[215,48,year,1010055,0,[[0,0,100,0,100,150,0,150]]];
   const m=coarseFacadeLayout(b,length,0);
   assert.ok(Math.abs(m.columns* m.repeatX/ATLAS_BAYS-length)<1e-8);
   assert.ok(Math.abs(m.floors*m.repeatY/ATLAS_BAYS-b[0]/10)<1e-8);
 }
 assert.throws(()=>coarseMasonryTiling("brick",0));
 assert.throws(()=>coarseMasonryTiling("brick",.000001));
});
