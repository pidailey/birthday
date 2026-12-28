import test from "node:test";
import assert from "node:assert/strict";
import {DoubleSide,Group,Matrix4,Mesh,MeshPhysicalMaterial,Raycaster,Vector3} from "three";
import {marbleFloor,limestonePanel,stoneProfile} from "../src/rooms/mansion/stone-relief.ts";
import {scaleMasonryUV} from "../src/rooms/masonry-uv.ts";
import {oakMaps} from "../src/rooms/mansion/plank-surface.ts";
import {scatterProfile} from "../src/rooms/mansion/scatter-profile.ts";
import {scatterMaterial,installDeferredScatter} from "../src/rooms/mansion/thin-scatter.ts";
import {veneerFin} from "../src/rooms/auditorium/veneer-fin.ts";
const close=(a,b,t=2e-6)=>assert.ok(Math.abs(a-b)<=t,`${a} vs ${b}`);
const surface=new MeshPhysicalMaterial({side:DoubleSide});
function hit(g,origin,dir){
 const m=new Mesh(g,surface),hits=new Raycaster(new Vector3(...origin),new Vector3(...dir)).intersectObject(m);
 assert.ok(hits.length);return hits[0];
}
test("marble relief is real, metrically aligned and continuous across worn strips",()=>{
 const a=marbleFloor(7,7.5,.22,7.5,16.25,4,20),b=marbleFloor(7,7.5,.22,14.5,16.25,4,20);
 for(const [g,x] of [[a,3.5],[b,-3.5]]){
   close(hit(g,[x,1,.7],[0,-1,0]).point.y,.11-.00145);
   const hitUV=hit(g,[x,1,.7],[0,-1,0]).uv;close(hitUV.x,7/28);close(hitUV.y,3.05/30);
 }
 close(hit(a,[.5,1,1.2],[0,-1,0]).point.y,.11);
 close(hit(a,[.012,1,.7],[0,-1,0]).point.y,.11+stoneProfile(3.5+.012,3.05,"marble").height);
 // Actual shape remains fully closed below a joint, not an additive decal.
 close(hit(a,[0,-1,.7],[0,1,0]).point.y,-.11);
 assert.ok(a.index.count<10000);
});
test("coursed limestone has two outward-facing relieved surfaces, staggered headers and metric UV",()=>{
 const g=limestonePanel(2.48,.96,.24,0,.48);
 for(const offset of [0,.62]){
   const v=offset===0?.24:.72;
   for(const sign of [-1,1]){
     close(hit(g,[offset,v-.48,sign],[0,0,-sign]).point.z,sign*(.12-.0032));
     close(hit(g,[offset+.23,v-.48,sign],[0,0,-sign]).point.z,sign*.12);
   }
 }
 const m=new Matrix4().makeRotationY(-Math.PI/2).setPosition(8,2,5);g.applyMatrix4(m);
 scaleMasonryUV(g,m,.42);
 const p=g.getAttribute("position"),n=g.getAttribute("normal"),uv=g.getAttribute("uv");
 for(let i=0;i<p.count;i++)if(Math.abs(n.getX(i))>.9){close(uv.getX(i),p.getZ(i)/.42);close(uv.getY(i),p.getY(i)/.42)}
 assert.throws(()=>limestonePanel(70,1,.2,0,0));
});
test("original L1 oak is deterministic, directional and uses separate linear relief/roughness",()=>{
 const a=oakMaps(128),b=oakMaps(128);assert.deepEqual(a,b);assert.throws(()=>oakMaps(10));
 let cross=0,along=0;
 for(let y=1;y<128;y++)for(let x=1;x<128;x++){
  const i=4*(y*128+x);assert.equal(a.data[i+2],0);assert.equal(a.data[i+3],255);
  assert.ok(a.data[i+1]>=128&&a.data[i+1]<=245);
  cross+=Math.abs(a.rgb[i]-a.rgb[i-128*4]);along+=Math.abs(a.rgb[i]-a.rgb[i-4]);
 }
 assert.ok(cross>1.65*along,{cross,along});
});
test("thin dielectrics receive real angular scattering without emission or changing opaque/metal materials",()=>{
 const opaque=new MeshPhysicalMaterial(),wax=new MeshPhysicalMaterial({userData:{thinScatter:"wax"}}),cloth=wax.clone();
 cloth.userData.thinScatter="linen";
 assert.equal(scatterMaterial(opaque),null);assert.equal(scatterProfile("glass"),undefined);
 const group=new Group(),a=new Mesh(undefined,wax),b=new Mesh(undefined,wax),c=new Mesh(undefined,cloth),d=new Mesh(undefined,opaque);
 group.add(a,b,c,d);installDeferredScatter(group);installDeferredScatter(group);
 assert.equal(a.material,b.material);assert.notEqual(c.material,a.material);assert.equal(d.material,opaque);
 assert.ok(a.material.useSSS&&c.material.useSSS);assert.equal(a.material.emissive.getHex(),0);
 for(const type of ["wax","linen"])for(const weight of scatterProfile(type).opposite){
   assert.ok(weight>0&&weight<.2);
   const front=.62+.43*(1-2*weight),back=.62-.43*(1-2*weight);
   assert.ok(front<1.05&&back>.19);close(front+back,1.24);
 }
});
test("acoustic veneer fillets preserve original slat envelope, grain scale and backing clearance",()=>{
 const w=.115,h=1.3,d=.098,g=veneerFin(w,h,d,.25),other=veneerFin(w,h,d,.85);
 g.computeBoundingBox();for(const [axis,extent] of [["x",w],["y",h],["z",d]]){
   close(g.boundingBox.max[axis]-g.boundingBox.min[axis],extent);
 }
 const normals=g.getAttribute("normal"),pos=g.getAttribute("position"),uv=g.getAttribute("uv");
 let curved=0;for(let i=0;i<pos.count;i++){
   close(Math.hypot(normals.getX(i),normals.getY(i),normals.getZ(i)),1);
   if(Math.abs(normals.getX(i)*normals.getZ(i))>.1)curved++;
 }
 assert.ok(curved>=8);close(uv.getY(1)-uv.getY(0),h/1.8);close(other.getAttribute("uv").getX(0)-uv.getX(0),.6);
 assert.deepEqual(other.getAttribute("position").array,pos.array);assert.ok(pos.count<72);
});

import {formedTube} from "../src/rooms/formed-hardware.ts";
import {sewnCushion} from "../src/rooms/mansion/sewn-cushion.ts";
import {faderCap} from "../src/rooms/auditorium/studio/fader-cap.ts";
test("formed door pull follows its original mount centres with smooth, metric, nonzero bends",()=>{
 const path=[[0,0,.023],[0,0,.09],[0,.38,.09],[0,.38,.023]],sides=16,r=.019;
 const g=formedTube(path,r,.034,sides),p=g.getAttribute("position"),n=g.getAttribute("normal"),uv=g.getAttribute("uv"),ring=sides+1;
 function center(start){let c=[0,0,0];for(let i=0;i<sides;i++){c[0]+=p.getX(start+i)/sides;c[1]+=p.getY(start+i)/sides;c[2]+=p.getZ(start+i)/sides}return c}
 for(const [start,expected] of [[0,path[0]],[p.count-ring,path.at(-1)]])center(start).forEach((v,i)=>close(v,expected[i]));
 let midBends=0;
 for(let start=ring;start<p.count;start+=ring){
  const c=center(start);if(c[1]>0&&c[1]<.034&&c[2]>.056&&c[2]<.09)midBends++;
  assert.ok(uv.getY(start)>uv.getY(start-ring));
  close(Math.hypot(n.getX(start),n.getY(start),n.getZ(start)),1);
 }
 assert.ok(midBends>=3);g.computeBoundingBox();close(g.boundingBox.max.z,.09+r);
 assert.throws(()=>formedTube([[0,0,0],[0,0,0]],.01,.02));
});
test("sewn cushions have volume at the middle and narrow, closed edge hems",()=>{
 const g=sewnCushion(.9,.16,.54),p=g.getAttribute("position");
 g.computeBoundingBox();close(g.boundingBox.max.y,.08);close(g.boundingBox.max.z,.27);
 close(hit(g,[0,1,0],[0,-1,0]).point.y,.08);
 assert.ok(hit(g,[.44,1,0],[0,-1,0]).point.y<.032);
 close(hit(g,[0,-1,0],[0,1,0]).point.y,-.08);
 assert.ok(p.count<350);assert.equal(g.index.count,2*12*12*6+4*12*6);
 const edgeCount=new Map();for(let i=0;i<g.index.count;i+=3){
  const a=[g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2)];
  for(let j=0;j<3;j++){const arr=[a[j],a[(j+1)%3]].sort((m,n)=>m-n),k=arr.join(":");edgeCount.set(k,(edgeCount.get(k)??0)+1)}
 }
 assert.ok([...edgeCount.values()].every(n=>n===2));
});
test("real EQ fader saddle and shoulders stay inside their 12 by 8 by 17 mm travel envelope",()=>{
 const g=faderCap();g.computeBoundingBox();
 const b=g.boundingBox;for(const [a,d] of [["x",.012],["y",.008],["z",.017]])close(b.max[a]-b.min[a],d);
 const center=hit(g,[0,0,.03],[0,0,-1]).point.z,ridge=hit(g,[0,.0023,.03],[0,0,-1]).point.z;
 assert.ok(ridge-center>.002);assert.ok(g.getAttribute("position").count<=48);
});
