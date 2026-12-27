import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
const root=new URL("../offline/nyc-infrastructure-detail/",import.meta.url);
const read=p=>readFileSync(new URL(p,root)),json=p=>JSON.parse(read(p)),hash=b=>createHash("sha256").update(b).digest("hex");
const index=json("index.json"),coverage=json("coverage.json"),receipts=json("receipts.json"),pilot=json("pilot.json");
const manifest=JSON.parse(readFileSync(new URL("../public/nyc-data/manifest.json",import.meta.url)));
function delta(arr,scale,min){
 assert.ok(scale===10||scale===100);assert.ok(Array.isArray(arr)&&arr.length%2===0&&arr.length>=2*min);
 let x=0,z=0;const seen=new Set();
 for(let i=0;i<arr.length;i+=2){assert.ok(Number.isSafeInteger(arr[i])&&Number.isSafeInteger(arr[i+1]));x+=arr[i];z+=arr[i+1];assert.ok(x>=0&&x<=512*scale&&z>=0&&z<=512*scale);seen.add(x+","+z)}
 assert.ok(seen.size>=min);
}
function geometry(g){
 assert.ok(Array.isArray(g)&&g.length===2&&Array.isArray(g[1])&&g[1].length);
 for(const p of g[1]){
  if(g[0]==="P"){assert.equal(p.length,2);assert.ok(p.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=5120));}
  else if(g[0]==="L"){assert.equal(p.length,2);delta(p[1],p[0],2);}
  else if(g[0]==="A"){assert.equal(p.length,2);assert.ok(p[1].length);for(const r of p[1])delta(r,p[0],3);}
  else assert.fail("unknown geometry tag");
 }
}
function decode(p,q){
 assert.ok(q.length>0&&q.length<=128*1024&&q.decoded>0&&q.decoded<=1_000_000&&q.offset>=0&&q.offset+q.length<=p.length);
 const raw=p.subarray(q.offset,q.offset+q.length);assert.equal(hash(raw),q.sha256);
 const d=gunzipSync(raw,{maxOutputLength:q.decoded});assert.equal(d.length,q.decoded);assert.equal(hash(d),q.decodedSha256);return JSON.parse(d);
}
test("atlas indexes every immutable mapped tile, per-layer provenance and bounded pilot",()=>{
 assert.equal(index.base,"f0baf02cc56b1a53eb2cd8653a74c4b63eacd92e");assert.equal(index.tileCount,334);
 assert.deepEqual(Object.keys(index.tiles).sort(),Object.keys(manifest.tiles).sort());assert.deepEqual(Object.keys(coverage.tiles).sort(),Object.keys(manifest.tiles).sort());
 const statuses=new Set(["complete","partial","unknown","unavailable"]);
 for(const t of Object.values(coverage.tiles))for(const k of index.layers){assert.ok(statuses.has(t.layers[k].status));assert.ok(Number.isSafeInteger(t.layers[k].encoded));}
 assert.equal(Object.keys(pilot.tiles).length,12);assert.ok(pilot.requests<=20&&pilot.bytes<=25*2**20);
 assert.ok(receipts.requests<=400&&receipts.bytes<=250*2**20);assert.ok(receipts.records["meta-sidewalk_table"]);
 assert.equal(receipts.stableMetadata,true);assert.equal(index.flags.accessUnknown,8);
 assert.ok(index.compressedBytes<=8*2**20);assert.ok(readdirSync(root).reduce((n,f)=>n+statSync(new URL(f,root)).size,0)<=12*2**20);
});
test("all compressed pack bytes, chunks, fixed-point geometry and source IDs verify; no permission or deck height",()=>{
 const packs=index.packs.map(x=>{const p=read(x.file);assert.ok(p.length<=512*1024);assert.equal(p.length,x.bytes);assert.equal(hash(p),x.sha256);return p});
 const ranges=packs.map(()=>[]);let count=0;const layers=new Set();
 for(const [tile,ls] of Object.entries(index.tiles))for(const [layer,qs] of Object.entries(ls))for(const q of qs){
  assert.ok(Number.isSafeInteger(q.pack)&&q.pack>=0&&q.pack<packs.length);
  const d=decode(packs[q.pack],q);ranges[q.pack].push([q.offset,q.length]);assert.equal(d.v,1);assert.equal(d.tile,tile);assert.equal(d.layer,layer);assert.equal(d.rows.length,q.count);
  layers.add(layer);
  for(const r of d.rows){assert.equal(r.length,4);assert.equal(typeof r[0],"string");assert.ok(r[0].length);assert.ok(Number.isSafeInteger(r[2])&&(r[2]&8));geometry(r[3]);
   if(layer==="cscl"){assert.equal(r[1][11],null);const levels=[r[1][5],r[1][6]];if(levels.some(x=>String(x)!=="13"))assert.equal(r[1][10],null);}
   if(layer==="bridge_outline"){assert.equal(r[1][3],null);assert.equal(r[1][4],null);}
   if(layer==="access_point"){assert.equal(r[1][3],null);assert.equal(r[1][4],null);}
   count++;
  }
 }
 for(let i=0;i<packs.length;i++){let end=0;for(const [off,len] of ranges[i].sort((a,b)=>a[0]-b[0])){assert.equal(off,end);end+=len}assert.equal(end,packs[i].length)}
 assert.ok(count>10000);for(const layer of ["roadbed","sidewalk","curb","cscl","open_space","park_property","hydro","access_point","access_area","bridge_outline"])assert.ok(layers.has(layer),"missing "+layer);
 const nodes=new Set();let nodeBytes=0;
 for(const q of coverage.layerStats.cscl.nodeChunks){const p=read(q.file);nodeBytes+=p.length;const d=decode(p,{...q,offset:0});assert.equal(d.length,q.count);for(const n of d){assert.equal(n.length,6);assert.ok(!nodes.has(n[0]));nodes.add(n[0]);assert.ok(n[3]!==0&&n[3]!==99);assert.ok(n[4]>0);}}
 assert.equal(nodes.size,coverage.layerStats.cscl.nodes);assert.equal(packs.reduce((n,p)=>n+p.length,0)+nodeBytes,index.compressedBytes);
});
test("malformed coordinates and oversize compressed chunks fail closed",()=>{
 assert.throws(()=>geometry(["L",[[10,[6000,0,1,1]]]]));
 assert.throws(()=>geometry(["A",[[10,[[0,0,1,1]]]]]));
 assert.throws(()=>decode(Buffer.alloc(1),{length:128*1024+1,decoded:1,offset:0}));
 assert.throws(()=>decode(Buffer.alloc(1),{length:1,decoded:1_000_001,offset:0}));
});
