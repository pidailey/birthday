import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {BoxGeometry,Group,Mesh,MeshStandardMaterial,PerspectiveCamera,Scene} from "three";
import {traceProfile} from "../src/rooms/photo-trace-policy.ts";
import {snapshotTraceScene} from "../src/rooms/photo-trace-scene.ts";
import {readFootprintPack,makeFootprintTile} from "../src/nyc/building-overview-geometry.ts";
import catalog from "../src/nyc/building-overview-index.json" with {type:"json"};
import {cityStart} from "../src/nyc/site.ts";
import {TILE} from "../src/nyc/model.ts";

const read=n=>readFileSync(new URL("../public/"+n,import.meta.url));
const manifest=JSON.parse(read("nyc-data/manifest.json"));
let sourceClones=0;
function watch(geometry){
  const clone=geometry.clone.bind(geometry);
  geometry.clone=()=>{sourceClones++;return clone()};
}
test("actual canonical whole-city HLOD refuses oversize phone trace before copying a single geometry; desktop retains off-camera rays",()=>{
  const s=new Scene(),group=new Group(),material=new MeshStandardMaterial({flatShading:true,vertexColors:true});
  group.name="Progressive Manhattan whole-city footprint HLOD";s.add(group);
  for(const [name,ref] of Object.entries(catalog.packs)){
    const raw=gunzipSync(read("nyc-hlod/"+ref.file)),buf=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
    for(const t of readFootprintPack(buf,manifest,name)){
      const mesh=makeFootprintTile(t,material);group.add(mesh);watch(mesh.geometry);
      // Existing raster residency hides coarse ownership of nearby loaded blocks.
      // The test intentionally has no fake simplified replacement mesh.
      if(Math.abs(t.ix-Math.floor(cityStart.x/TILE))<=1&&Math.abs(t.iz-Math.floor(cityStart.z/TILE))<=1)mesh.visible=false;
    }
  }
  const indoor=new Mesh(new BoxGeometry(),material);watch(indoor.geometry);s.add(indoor);
  const visible=group.children.filter(x=>x.visible),triangles=visible.reduce((n,m)=>n+m.geometry.index.count/3,12);
  assert.equal(group.children.length,279);
  assert.ok(triangles>traceProfile("ray",1440,900,true).maxTriangles);
  const camera=new PerspectiveCamera(55,1.5,.1,7000);
  camera.position.set(cityStart.x,15,cityStart.z);camera.lookAt(cityStart.x+1,15,cityStart.z);
  try{
    sourceClones=0;
    let error;try{snapshotTraceScene(s,camera,traceProfile("path",1080,1920,true))}catch(e){error=e}
    assert.match(error?.message??"",/exceeds/);
    assert.equal(sourceClones,0,"admit or reject the whole snapshot before the first triangle copy");
    assert.match(error.message,/Select Rendered, then Capture PNG/);
    // Smaller output resolution and the ray renderer do not remove surfaces
    // outside the current frame, which may still affect lights/reflections.
    assert.throws(()=>snapshotTraceScene(s,camera,traceProfile("ray",48,32,true)),/exceeds/);
    assert.equal(sourceClones,0);
    const shot=snapshotTraceScene(s,camera,traceProfile("path",1920,1080,false));
    try{
      assert.equal(shot.meshCount,visible.length+1);
      assert.equal(shot.triangles,triangles);
      assert.equal(sourceClones,visible.length+1);
      for(const original of visible){
        const copy=shot.world.children.find(x=>x.name===original.name);
        assert.ok(copy&&copy.geometry.index.count===original.geometry.index.count);
        assert.notEqual(copy.geometry.index.array.buffer,original.geometry.index.array.buffer);
      }
    }finally{shot.dispose()}
    assert.equal(group.children.length,279);
    console.log("whole-city trace geometry after nine-block coarse replacement",triangles,"triangles",visible.length,"HLOD meshes");
  }finally{for(const m of group.children)m.geometry.dispose();indoor.geometry.dispose();material.dispose()}
});
