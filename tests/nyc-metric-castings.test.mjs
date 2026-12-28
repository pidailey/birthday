import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {Batch} from "../src/nyc/facade-architecture/batch.ts";
import {sillSection,stoneSill} from "../src/nyc/facade-architecture/stone-sill.ts";
import {ALLOY_SIZE,ALLOY_SPAN,alloyMaterial,alloyPixels,prepareAlloy} from "../src/nyc/alloy-finish.ts";
import {supportedCover,ironBatch,ironGeometry} from "../src/nyc/street-iron.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import {buildTileGeometry,disposeGroup} from "../src/nyc/mesh.ts";
import {buildStreetDetail} from "../src/nyc/street-detail.ts";
import {estateToCity} from "../src/nyc/site.ts";
import {tileOrigin,tileHeight} from "../src/nyc/model.ts";

test("stone sill sheds water, carries a cut drip in real geometry, and keeps both mapped ring windings",()=>{
  const sections=sillSection(.085,.17);
  assert.ok(sections.every((p,i)=>p.top>p.base&&(!i||p.z>sections[i-1].z&&p.top<sections[i-1].top)));
  assert.ok(sections[0].top-sections.at(-1).top>.01);
  assert.ok(sections[2].base>sections[1].base&&sections[3].base>sections[4].base);
  for(const sign of [1,-1]){
    const e={ax:1,az:3,tx:1,tz:0,nx:0,nz:sign,length:2,clip:{bottom:1,top:8}},b=new Batch(1);
    stoneSill(b,e,-.01,2,2.03,.085,.31,.14,new THREE.Color(.8,.75,.7));
    const g=b.mesh(new THREE.MeshStandardMaterial(),"sill"),p=g.geometry.attributes.position,n=g.geometry.attributes.normal,u=g.geometry.attributes.uv;
    let beveled=0,down=0;
    for(let i=0;i<p.count;i++){
      assert.ok(p.getX(i)>=.99999&&p.getX(i)<=3.00001);
      assert.ok(p.getY(i)>=1.99999&&p.getY(i)<=2.08501);assert.ok(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-4);
      assert.ok(Number.isFinite(u.getX(i)+u.getY(i)));if(n.getY(i)>.5&&Math.abs(n.getZ(i))>.025)beveled++;
      if(n.getY(i)<-.5)down++;
    }
    assert.ok(beveled>0&&down>0);g.geometry.dispose();g.material.dispose();
  }
});
test("rolled and cast metal derive stable unit normals and dielectric/metal response at different metric spans",()=>{
  const cast=alloyPixels("cast"),rolled=alloyPixels("rolled");
  for(const [kind,p] of [["cast",cast],["rolled",rolled]]){
    assert.deepEqual(alloyPixels(kind),p);assert.equal(p.normal.length,ALLOY_SIZE**2*4);
    let min=255,max=0;
    for(let i=0;i<p.normal.length;i+=4){
      const n=[p.normal[i],p.normal[i+1],p.normal[i+2]].map(v=>2*v/255-1);
      assert.ok(Math.abs(Math.hypot(...n)-1)<.01);min=Math.min(min,p.arm[i+1]);max=Math.max(max,p.arm[i+1]);
    }assert.ok(max-min>28);
    const m=alloyMaterial(kind);assert.equal(m.normalMap,null);prepareAlloy(m);const first=m.normalMap;prepareAlloy(m);
    assert.equal(first,m.normalMap);assert.equal(m.roughnessMap,m.metalnessMap);assert.equal(m.roughnessMap,m.aoMap);
    assert.equal(first.repeat.x,1/ALLOY_SPAN[kind]);assert.equal(first.colorSpace,THREE.NoColorSpace);assert.ok(first.generateMipmaps);
    first.dispose();m.roughnessMap.dispose();m.dispose();
  }assert.notDeepEqual(cast.normal,rolled.normal);
});
test("cast lid instance matches cross-grade, normals face out; voids, sharp crests and spill outside pavement fall back",()=>{
  const ground=(x,z)=>2+.04*x-.03*z,plan=supportedCover({x:1,z:2},.36,523,ground,()=>true);assert.ok(plan);
  for(const fn of [()=>NaN,(x,z)=>ground(x,z)+(x>1.04&&x<1.28?.025:0),(x)=>x*.25]){
    assert.equal(supportedCover({x:1,z:2},.36,523,fn,()=>true),null)
  }
  assert.equal(supportedCover({x:1,z:2},.36,523,ground,()=>false),null);
  for(const mobile of [true,false]){
    const g=ironGeometry(mobile),p=g.attributes.position;
    let min=1,max=-1;
    for(let i=0;i<p.count;i++){min=Math.min(min,p.getY(i));max=Math.max(max,p.getY(i));assert.ok(g.attributes.normal.getY(i)>0);}
    assert.ok(max-min>.0055&&max-min<.0061);assert.ok(p.count/3<(mobile?860:1450));
    const m=alloyMaterial("cast"),batch=ironBatch([plan],m,mobile),M=new THREE.Matrix4();batch.getMatrixAt(0,M);
    const v=new THREE.Vector3();for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(M);assert.ok(v.y-ground(v.x,v.z)>.003&&v.y-ground(v.x,v.z)<.010)}
    g.dispose();batch.geometry.dispose();batch.dispose();m.normalMap.dispose();m.roughnessMap.dispose();m.dispose();
  }
});
test("real Charles Street road in both tiers uses one iron instanced draw on sampled triangles; missing geometry falls back without changing the map",()=>{
  const file=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url)),manifest=JSON.parse(file("manifest.json"));
  const id="7,4",[pack,start,len]=manifest.tiles[id],raw=JSON.parse(gunzipSync(file(pack).subarray(start,start+len)));
  const original=JSON.stringify(raw),tile=projectEstateSeam(raw),h=(x,z)=>tileHeight(tile,x,z),o=tileOrigin(id),near=estateToCity(18,37),focus={x:near.x-o.x,z:near.z-o.z};
  const stub=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide}),iron=alloyMaterial("cast");
  const mats=new Proxy({streetIron:iron},{get:(r,k)=>r[k]??stub});
  const base=buildTileGeometry(tile,mats,false,raw);base.updateMatrixWorld(true);
  const road=base.getObjectByName("Recorded streets"),ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0));
  for(const mobile of [false,true]){
    const g=buildStreetDetail(tile,mats,mobile,h,focus,undefined,base),m=g.getObjectByName("Cast utility covers (illustrative)");
    assert.ok(m?.isInstancedMesh);assert.ok(m.count>=1&&m.count<=(mobile?4:8));
    const matrix=new THREE.Matrix4(),p=new THREE.Vector3();
    for(let i=0;i<m.count;i++){m.getMatrixAt(i,matrix);p.setFromMatrixPosition(matrix);ray.ray.origin.set(p.x,p.y+2,p.z);
      const hit=ray.intersectObject(road,false)[0];assert.ok(hit);assert.ok(p.y-hit.point.y>.0027&&p.y-hit.point.y<.0037)}
    const flat=buildStreetDetail(tile,mats,mobile,h,focus);
    assert.equal(flat.getObjectByName(m.name),undefined);assert.ok(flat.userData.streetSurface.cover>0);
    console.log("Charles Street",mobile?"mobile":"desktop",m.count,"cover(s),",m.geometry.attributes.position.count/3,"triangles per instance");
    disposeGroup(flat);disposeGroup(g);
  }
  assert.equal(JSON.stringify(raw),original);disposeGroup(base);iron.normalMap.dispose();iron.roughnessMap.dispose();iron.dispose();stub.dispose();
});
