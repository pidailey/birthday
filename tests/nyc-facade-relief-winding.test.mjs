import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {Batch,box,apertureShell,white} from "../src/nyc/facade-architecture/batch.ts";

const V=(x,z,y=0)=>new THREE.Vector3(x,y,z);
function edge(angle,sign){
  const tx=Math.cos(angle),tz=Math.sin(angle);
  return {ax:7.3,az:-2.6,tx,tz,nx:-sign*tz,nz:sign*tx,length:6};
}
const average=(a,b,c)=>a.clone().add(b).add(c).divideScalar(3);
const cross=(a,b,c)=>b.clone().sub(a).cross(c.clone().sub(a)).normalize();
function inspect(batch,e){
  const origin=V(e.ax,e.az),t=V(e.tx,e.tz),n=V(e.nx,e.nz),out=[];
  const local=p=>{const v=p.clone().sub(origin);return {u:v.dot(t),y:p.y,d:v.dot(n)}};
  for(let i=0;i<batch.pos.length;i+=9){
    const [a,b,c]=[0,3,6].map(j=>new THREE.Vector3(...batch.pos.slice(i+j,i+j+3)));
    const norm=cross(a,b,c);
    assert.ok(norm.lengthSq()>.9999,"nondegenerate triangle");
    out.push({p:local(average(a,b,c)),normal:{t:norm.dot(t),y:norm.y,n:norm.dot(n)},points:[a,b,c].map(local)});
  }
  return out;
}
const close=(a,b)=>Math.abs(a-b)<1e-7;
function checkFace(tris,axis,coord,component,expected,description){
  const selected=tris.filter(f=>f.points.every(p=>close(p[axis],coord)));
  assert.ok(selected.length>0,"missing "+description);
  for(const f of selected)assert.ok(f.normal[component]*expected>.99999,description+" inverted "+JSON.stringify(f.normal));
}

test("extruded facade trim has outward faces for either source-ring winding at every azimuth",()=>{
  for(const a of [0,.73,-2.25,Math.PI])for(const sign of [-1,1]){
    const e=edge(a,sign),b=new Batch(1.35);
    box(b,e,1,2,3,.35,.40,.21,white);
    const tris=inspect(b,e);
    assert.equal(tris.length,10);
    checkFace(tris,"d",.40,"n",1,"front");
    checkFace(tris,"u",1,"t",-1,"left end");
    checkFace(tris,"u",4,"t",1,"right end");
    checkFace(tris,"y",2,"y",-1,"underside");
    checkFace(tris,"y",2.35,"y",1,"top");
  }
});
test("real masonry apertures have inward jamb/head/sill returns and outward cell boundary caps",()=>{
  for(const a of [0,.73,-2.25])for(const sign of [-1,1]){
    const e=edge(a,sign),b=new Batch(.885);
    apertureShell(b,e,0,1,5,3,.61,.55,.41,.32,.04,white,{left:true,right:true,bottom:true,top:true});
    const tris=inspect(b,e);
    assert.equal(tris.length,24);
    checkFace(tris,"d",.32,"n",1,"masonry front");
    checkFace(tris,"u",.61,"t",1,"left reveal facing opening");
    checkFace(tris,"u",4.39,"t",-1,"right reveal facing opening");
    checkFace(tris,"y",1.55,"y",1,"sill reveal");
    checkFace(tris,"y",3.59,"y",-1,"lintel reveal");
    checkFace(tris,"u",0,"t",-1,"outer left cap");
    checkFace(tris,"u",5,"t",1,"outer right cap");
    checkFace(tris,"y",1,"y",-1,"outer bottom cap");
    checkFace(tris,"y",4,"y",1,"outer top cap");
    // Real Three.js front-side picking from inside the aperture void.
    const mesh=b.mesh(new THREE.MeshStandardMaterial({side:THREE.FrontSide}),"physical opening"),center=V(e.ax+2.5*e.tx+.17*e.nx,e.az+2.5*e.tz+.17*e.nz,2.5);
    for(const [direction,distance] of [[V(e.tx,e.tz),1.89],[V(-e.tx,-e.tz),1.89],[new THREE.Vector3(0,1,0),1.09],[new THREE.Vector3(0,-1,0),.95]]){
      const hits=new THREE.Raycaster(center,direction.normalize()).intersectObject(mesh);
      assert.ok(hits.length&&Math.abs(hits[0].distance-distance)<1e-5,"back-face culled real aperture return");
    }
    mesh.geometry.dispose();mesh.material.dispose();
  }
});

test("real beveled upper band has its original triangle budget, projected silhouette, positive drainage slope and metric caps",async()=>{
  const {projectedCornice}=await import("../src/nyc/facade-architecture/projected-cornice.ts");
  for(const a of [0,.73,-2.25])for(const sign of [-1,1]){
    const e=edge(a,sign);e.clip={bottom:4,top:8};
    const b=new Batch(1.35);
    // Intentionally intersect the measured top height and left edge; never
    // restart a new protrusion beyond the owning building's envelope.
    projectedCornice(b,e,-.1,7.85,e.length+.2,.20,.44,.26,white);
    const tris=inspect(b,e);
    assert.equal(tris.length,10);
    for(const f of tris)for(const p of f.points){
      assert.ok(p.u>=-1e-8&&p.u<=e.length+1e-8);
      assert.ok(p.y>=7.85-1e-8&&p.y<=8+1e-8&&p.d>=.26-1e-8&&p.d<=.44+1e-8);
    }
    checkFace(tris,"u",0,"t",-1,"left cornice end");
    checkFace(tris,"u",e.length,"t",1,"right cornice end");
    checkFace(tris,"d",.44,"n",1,"cornice nose");
    const slopes=tris.filter(f=>f.normal.n>.08&&Math.abs(f.normal.y)>.08);
    assert.equal(slopes.length,4);
    assert.ok(slopes.some(f=>f.normal.y>.8),"top sheds water outward");
    assert.ok(slopes.some(f=>f.normal.y<-.8),"shaped underside creates relief shadow");
    // Every cap triangle's UV area represents the corresponding real surface area.
    for(let i=18;i<30;i+=3){
      const at=i*3,uv=i*2;
      const [a,c,d]=[0,3,6].map(j=>new THREE.Vector3(...b.pos.slice(at+j,at+j+3)));
      const [p,q,r]=[0,2,4].map(j=>new THREE.Vector2(...b.uv.slice(uv+j,uv+j+2)));
      const xyzArea=c.sub(a).cross(d.sub(a)).length();
      const uvArea=Math.abs(q.sub(p).cross(r.sub(p)))*b.scale*b.scale;
      assert.ok(Math.abs(uvArea-xyzArea)<1e-10);
    }
  }
});
