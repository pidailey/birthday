// Replay ONLY the checked-in data. No network, camera, build, private metadata, or new geometry.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {fileURLToPath} from "node:url";
import {resolve,dirname} from "node:path";
import {validateIndex,validateTemplates,validateTileDetail,DETAIL_MANIFEST_SHA} from "../src/nyc/detail-sidecars.ts";
import {cityBuildingProfile} from "../src/nyc/facade-architecture/city-building-profile.ts";
const root=resolve(dirname(fileURLToPath(import.meta.url)),".."),at=(p)=>readFileSync(resolve(root,p));
const digest=(b)=>createHash("sha256").update(b).digest("hex");
const gitBlob=(b)=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const inc=(table,key,n=1)=>table[key]=(table[key]??0)+n;
const membership=(all,id,read,expected,hash)=>{if(!all.has(id)){
  const b=read(id);assert.equal(hash(b),expected);all.set(id,b);
}return all.get(id)};
const data=(file)=>at("public/nyc-data/"+file),side=(file)=>at("offline/nyc-building-detail/"+file);
const baseBytes=data("manifest.json"),sideBytes=side("coverage-manifest.json");
assert.equal(digest(sideBytes),DETAIL_MANIFEST_SHA);
const base=JSON.parse(baseBytes),index=validateIndex(JSON.parse(sideBytes),base);
assert.equal(gitBlob(baseBytes),index.baseGitPins["manifest.json"]);
const t=side(index.templates.file);assert.equal(digest(t),index.templates.sha256);
const templates=validateTemplates(JSON.parse(t)),baseCache=new Map(),sideCache=new Map();
const report={meaning:"Selectors only; this does not count deployed meshes or surveyed facades. Runtime surface ownership is separate.",
  source:{baseManifestGit:gitBlob(baseBytes),sideManifestSha256:digest(sideBytes),templateSha256:digest(t)},
  tiles:0,occupiedTiles:0,parts:0,administrative:0,morphologyOnly:0,yearUnknown:0,estimatedHeight:0,
  courtyardParts:0,courtyardHoles:0,complexParts:0,upToTwoMetres:0,zeroNetArea:0,extremes:{},
  kinds:{},walls:{},openings:{},roofEdges:{},eras:{},uses:{},floorSources:{},fallbackKinds:{},representatives:{}};
const h=createHash("sha256"),bins=new Set(),seeds=new Set();
for(const id of Object.keys(base.tiles).sort()){
  const [file,offset,bytes]=base.tiles[id],packed=membership(baseCache,file,data,index.baseGitPins[file],gitBlob);
  const tile=JSON.parse(gunzipSync(packed.subarray(offset,offset+bytes)));
  const r=index.tiles[id],s=membership(sideCache,r.pack,side,index.packs[r.pack].sha256,digest);
  const comp=s.subarray(r.offset,r.offset+r.length);assert.equal(digest(comp),r.compressedSha256);
  const raw=gunzipSync(comp);assert.equal(digest(raw),r.decodedSha256);
  const detail=await validateTileDetail(JSON.parse(raw),tile,templates);
  report.tiles++;if(tile.b.length)report.occupiedTiles++;
  const original=digest(JSON.stringify(tile.b));
  for(let i=0;i<tile.b.length;i++){
    const b=tile.b[i],r=detail.recipes.get(b),p=cityBuildingProfile(b,r),m=p.metrics;
    assert.ok(p.generated&&p.floorCount>=1&&Number.isSafeInteger(p.floorCount));
    assert.ok(Math.abs(p.floorCount*p.floorPitchM-b[0]/10)<1e-8);
    assert.equal(p.baseM,b[1]/10);assert.equal(p.topM,(b[0]+b[1])/10);
    assert.equal(p.use,r?.profile??null);assert.equal(p.evidence,r?"administrative-use":"geometry-only");
    assert.equal(p.year,b[2]||null);assert.equal(p.heightSource,b[4]?"mapped-estimate":"mapped");
    assert.ok(p.recessM>=0&&p.recessM<=m.shortSpanM*.13+1e-8&&p.glazingRatio>0&&p.glazingRatio<1);
    assert.ok(Object.values(m).every(Number.isFinite));assert.ok(m.areaM2<=m.outerAreaM2+1e-9);
    assert.deepEqual(p,cityBuildingProfile(b,r)); // No time, draw order or state dependence.
    const without=cityBuildingProfile(b);assert.equal(without.evidence,"geometry-only");assert.equal(without.use,null);
    report.parts++;bins.add(b[3]);seeds.add(p.seed);
    if(r)report.administrative++;else{report.morphologyOnly++;inc(report.fallbackKinds,p.kind)}
    if(p.year===null)report.yearUnknown++;
    if(b[4])report.estimatedHeight++;
    if(m.courtyards){report.courtyardParts++;report.courtyardHoles+=m.courtyards}
    if(m.exteriorEdges>=18)report.complexParts++;
    if(p.heightM<=2)report.upToTwoMetres++;
    if(m.areaM2===0)report.zeroNetArea++;
    let designColumns=0;for(const ring of b[5])for(let e=0;e<ring.length;e+=2){
      const j=(e+2)%ring.length,len=Math.hypot(ring[j]-ring[e],ring[j+1]-ring[e+1])/10;
      if(len>0)designColumns+=Math.ceil(len/p.bayPitchM);
    }
    for(const [name,n] of [["heightM",p.heightM],["floors",p.floorCount],["boundaryLengthM",m.boundaryPerimeterM],
      ["boundaryEdges",m.boundaryEdges],["rings",b[5].length],["areaM2",m.areaM2],["designCells",designColumns*p.floorCount]]){
      if(!report.extremes[name]||n>report.extremes[name].value)
        report.extremes[name]={value:n,tile:id,part:i,bin:b[3],kind:p.kind,
          heightM:p.heightM,floors:p.floorCount,columns:designColumns,boundaryEdges:m.boundaryEdges};
    }
    for(const [table,k] of [[report.kinds,p.kind],[report.walls,p.wall],[report.eras,p.era],
      [report.openings,p.opening],[report.roofEdges,p.roofEdge],[report.uses,p.use??"unknown"],
      [report.floorSources,p.floorSource]])inc(table,k);
    // Prefer a vetted source classification when one exists, and a legible study size.
    const prior=report.representatives[p.kind],score=(r?5:0)+(p.heightM>=9?2:0)+(m.areaM2>=40?1:0);
    if(!prior||score>prior.score){report.representatives[p.kind]={tile:id,bin:b[3],score,
      year:p.year,source:p.evidence,knownUse:p.use,kind:p.kind,wall:p.wall,opening:p.opening,roof:p.roofEdge,
      heightM:p.heightM,floors:p.floorCount,floorSource:p.floorSource,bayM:+p.bayPitchM.toFixed(3),
      revealM:+p.recessM.toFixed(3),glassRatio:+p.glazingRatio.toFixed(3)}}
    h.update(JSON.stringify([id,i,p])).update("\n");
  }
  assert.equal(digest(JSON.stringify(tile.b)),original); // Rings/heights/identities unmodified.
}
for(const r of Object.values(report.representatives))delete r.score;
Object.assign(report,{uniqueBins:bins.size,uniquePaletteSeeds:seeds.size,
  profileDigestSha256:h.digest("hex"),basePacks:baseCache.size,sidePacks:sideCache.size});
assert.deepEqual([report.tiles,report.parts,report.administrative,report.morphologyOnly],
  [334,45168,33002,12166]);
assert.equal(report.floorSources["administrative-hint"],31771);
assert.equal(Object.keys(report.kinds).length,11);
console.log(JSON.stringify(report,null,2));
