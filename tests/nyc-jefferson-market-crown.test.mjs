import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {prepareHistoricalCrown,historicalCrownFor} from "../src/nyc/historical-crown.ts";
import {buildTileGeometry,disposeGroup} from "../src/nyc/mesh.ts";
const read=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url));
const manifest=JSON.parse(read("manifest.json")),[pack,offset,length]=manifest.tiles["8,4"];
const member=read(pack).subarray(offset,offset+length);
const bytes=()=>member.buffer.slice(member.byteOffset,member.byteOffset+member.byteLength);
const tile=()=>JSON.parse(gunzipSync(member));
const target=t=>t.b.find(b=>b[3]===1082668);
const hash=b=>createHash("sha256").update(b).digest("hex");
const data=readFileSync(new URL("../scripts/nyc-jefferson-market-crown/jefferson-market-crown.json",import.meta.url)),spec=JSON.parse(data);
test("exact Jefferson source/member and concave loft retain existing recorded height",()=>{
 assert.equal(hash(data),"1155afb417dc863a5586e001cd71bfeb7347ce0e075cdb4804b8ff337f2cdfa4");
 assert.equal(hash(member),spec.source.memberSha256);assert.equal(hash(JSON.stringify(target(tile()))),spec.tupleSha256);
 assert.equal(hash(readFileSync(new URL("../offline/jefferson-market-crown/source.gltf",import.meta.url))),spec.source.gltfSha256);
 assert.equal(spec.sourceTriangles,287);assert.equal(spec.loftTriangles,125);
 const e=new Map();for(const f of spec.triangles)for(let j=0;j<3;j++){const k=[f[j],f[(j+1)%3]].sort((a,b)=>a-b).join(",");e.set(k,(e.get(k)??0)+1)}
 assert.equal([...e.values()].filter(n=>n===1).length,24);assert.ok([...e.values()].every(n=>n===1||n===2));
 assert.equal(Math.max(...spec.vertices.map(v=>v[1])),59.8);
});
test("second historic model admission targets only the immutable original tile identity",async()=>{
 const t=tile(),old=JSON.stringify(t);await prepareHistoricalCrown(t,bytes(),manifest);
 assert.equal(old,JSON.stringify(t));assert.equal(t.b.filter(b=>historicalCrownFor(t,b)).length,1);assert.ok(historicalCrownFor(t,target(t)));
 const changed=tile();target(changed)[1]++;await prepareHistoricalCrown(changed,bytes(),manifest);assert.equal(historicalCrownFor(changed,target(changed)),undefined);
 const stale=tile(),buf=bytes();new Uint8Array(buf)[12]^=1;await prepareHistoricalCrown(stale,buf,manifest);assert.equal(historicalCrownFor(stale,target(stale)),undefined);
});
test("actual Jefferson replacement preserves lower shaft and removes generic flat cap",async()=>{
 const t=tile(),b=target(t),only={...t,b:[b]},mat=new THREE.MeshBasicMaterial({vertexColors:true}),mats=new Proxy({},{get:()=>mat});
 const before=buildTileGeometry(only,mats,false,t);assert.ok(before.children.some(m=>m.name==="Measured-height building massing tops"));
 await prepareHistoricalCrown(t,bytes(),manifest);
 const after=buildTileGeometry(only,mats,false,t);
 assert.equal(after.children.some(m=>m.name==="Measured-height building massing tops"),false);
 assert.deepEqual(after.userData.historicalCrown,{sourceTriangles:287,loftTriangles:125,approximate:true});
 const crown=after.children.filter(m=>m.name.startsWith("Historical source landmark"));
 assert.equal(crown.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0),412);
 const walls=after.children.filter(m=>m.name.endsWith(" building facades"));let maxY=-Infinity;
 for(const m of walls){const p=m.geometry.attributes.position;for(let i=0;i<p.count;i++)maxY=Math.max(maxY,p.getY(i))}
 assert.equal(maxY,Math.fround(spec.wallTop));
 disposeGroup(before);disposeGroup(after);
});
