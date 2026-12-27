import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {pavementWearPixels,PAVEMENT_WEAR_SIZE,PAVEMENT_WEAR_METRES} from "../src/nyc/pavement-field.ts";
import {paving,setWetness} from "../src/nyc/pavement.ts";
import {indexStreetPolygons} from "../src/nyc/street-surface-index.ts";
import {surfacePolygonFits,surfaceDetailBudget,emitStreetSurfaceDetails} from "../src/nyc/street-surface-detail.ts";
import {buildStreetDetail} from "../src/nyc/street-detail.ts";
import {tileHeight,tileOrigin,insidePolygon,TILE} from "../src/nyc/model.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import {estateToCity,withinProperty,onApproach} from "../src/nyc/site.ts";
const read=p=>readFileSync(new URL('../public/nyc-data/'+p,import.meta.url));
const manifest=JSON.parse(read('manifest.json'));
function load(id){const [pack,offset,length]=manifest.tiles[id];return JSON.parse(gunzipSync(read(pack).subarray(offset,offset+length)))}
const m=new THREE.MeshStandardMaterial({vertexColors:true}),materials={streetDetail:m,streetLampGlow:m,streetLightPool:m};
const near=(id)=>{const o=tileOrigin(id),p=estateToCity(18,37);return {x:p.x-o.x,z:p.z-o.z}};
function metric(group){let draw=0,tri=0;group.traverse(obj=>{if(!obj.isMesh)return;draw++;tri+=(obj.geometry.index?.count??obj.geometry.attributes.position.count)/3*(obj.isInstancedMesh?obj.count:1);assert.ok(obj.geometry.attributes.position.array.every(Number.isFinite))});return {draw,tri}}
const close=(a,b,e=.00004)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);

test("original metric pavement aging field is deterministic, sparse, small and periodic",()=>{
 const a=pavementWearPixels(),b=pavementWearPixels(),n=PAVEMENT_WEAR_SIZE;
 assert.equal(n,256);assert.equal(PAVEMENT_WEAR_METRES,8);assert.equal(a.length,n*n*4);assert.deepEqual(a,b);
 for(let c=0;c<3;c++){let filled=0;for(let i=c;i<a.length;i+=4)if(a[i]>15)filled++;assert.ok(filled/(n*n)>.012&&filled/(n*n)<.12)}
 assert.ok(a.some((v,i)=>i%4===0&&v>190));assert.ok(a.some((v,i)=>i%4===1&&v>80));
 // Wrapped neighbours have comparable variation to interior neighbours;
 // no hard reset border across the eight-metre metric repeat.
 for(let c=0;c<3;c++){
  let boundary=0,interior=0;for(let y=0;y<n;y++){
   boundary+=Math.abs(a[(y*n)*4+c]-a[(y*n+n-1)*4+c]);
   for(let x=1;x<n;x++)interior+=Math.abs(a[(y*n+x)*4+c]-a[(y*n+x-1)*4+c]);
  }
  assert.ok(boundary/n<interior/(n*(n-1))*4+2);
 }
 const make=paving(),road=make(new THREE.Texture(),true),walk=make(new THREE.Texture());
 for(const mat of [road,walk]){assert.ok(mat.colorNode&&mat.roughnessNode&&mat.normalNode);assert.equal(mat.transparent,false);setWetness(mat,1);mat.map.dispose();mat.dispose()}
});
test("street polygon spatial index exactly retains original parity including boundaries and holes",()=>{
 const hole=[[[0,0,100,0,100,100,0,100],[40,40,60,40,60,60,40,60]]];
 const h=indexStreetPolygons(hole);for(let z=-1;z<=11;z+=.25)for(let x=-1;x<=11;x+=.25)assert.equal(h(x,z),hole.some(p=>insidePolygon(p,x,z)));
 for(const id of ['7,4','8,3','10,1']){
  const tile=load(id);for(const polys of [tile.roads,tile.walk,tile.b.map(b=>b[5])]){
   const fast=indexStreetPolygons(polys);let seed=13;
   for(let i=0;i<1800;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const x=(seed/4294967296)*512;seed=(Math.imul(seed,1664525)+1013904223)>>>0;const z=(seed/4294967296)*512;
    assert.equal(fast(x,z),polys.some(p=>insidePolygon(p,x,z)),id+":"+x+","+z)}
   for(const poly of polys.slice(0,6))for(const r of poly.slice(0,1))for(let i=0;i<Math.min(40,r.length);i+=2){const x=r[i]/10,z=r[i+1]/10;assert.equal(fast(x,z),polys.some(p=>insidePolygon(p,x,z)),id+" edge")}
  }
 }
});
test("overlay containment rejects gaps and limits each feature without allocating draws",()=>{
 const allowed=(x,z)=>x>0&&x<50&&Math.abs(z)<12&&!(x>20&&x<22&&Math.abs(z)<3);
 assert.equal(surfacePolygonFits([{x:19,z:-1},{x:23,z:-1},{x:23,z:1},{x:19,z:1}],allowed),false);
 assert.equal(surfacePolygonFits([{x:3,z:1},{x:4,z:1},{x:4,z:2},{x:3,z:2}],allowed),true);
 for(const mobile of [true,false]){
  const triangles=[],pen={room:()=>true,tri:(a,b,c)=>triangles.push([a,b,c]),top:()=>assert.fail('only one triangle pen expected')};
  const stats=emitStreetSurfaceDetails({mobile,segments:[{kind:1,half:5.4,ax:0,az:0,dx:1,dz:0,length:49,seed:8}],focus:{x:23,z:0},height:(x,z)=>x*.004+z*.003,eligible:(kind,x,z)=>allowed(x,z)&&(kind==='road'?Math.abs(z)<5.4:Math.abs(z)>5.4),pen});
  assert.equal(stats.triangles,triangles.length);assert.ok(stats.joint>0&&stats.patch>0&&stats.cover>0&&stats.paint>0);
  assert.ok(stats.triangles<=surfaceDetailBudget(mobile).triangles);
  for(const t of triangles){for(const [x,y,z]of t){assert.ok(allowed(x,z));assert.ok(y-x*.004-z*.003>.15&&y-x*.004-z*.003<.229)}
   const [a,b,c]=t;assert.ok((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])<0)}
 }
});
test("actual NYC tiles keep street-surface features inside real pavement, masonry and the gate seam",()=>{
 for(const [id,focus] of [['7,4',near('7,4')],['7,4',{x:250,z:260}],['8,3',{x:260,z:250}],['10,1',{x:260,z:250}]]){
  const raw=load(id),original=JSON.stringify(raw),tile=projectEstateSeam(raw),o=tileOrigin(id),h=(x,z)=>tileHeight(tile,x,z),road=indexStreetPolygons(tile.roads),walk=indexStreetPolygons(tile.walk),building=indexStreetPolygons(tile.b.map(b=>b[5]));
  for(const mobile of [true,false]){
   const group=buildStreetDetail(tile,materials,mobile,h,focus),stats=group.userData.streetSurface,budget=surfaceDetailBudget(mobile),geometry=group.children[0]?.geometry;
   const measured=metric(group);assert.ok(measured.draw<=3&&measured.tri<=(mobile?5400:10800));
   assert.ok(stats.triangles<=budget.triangles);assert.ok(stats.joint<=budget.joints&&stats.patch<=budget.patches&&stats.cover<=budget.covers&&stats.paint<=budget.paint);
   if(id==='7,4')assert.ok(stats.joint>0&&stats.patch>0&&stats.cover>0);
   if(stats.triangles){const pos=geometry.getAttribute('position');for(let i=0;i<stats.triangles*3;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),up=y-h(x,z);
    assert.ok(x>=0&&x<=TILE&&z>=0&&z<=TILE&&!withinProperty(o.x+x,o.z+z,.349)&&!onApproach(o.x+x,o.z+z));
    assert.equal(building(x,z),false);
    if(up>.20){close(up,.226);assert.ok(walk(x,z))}else{assert.ok(up>=.1549&&up<=.1651);assert.ok(road(x,z)&&!walk(x,z))}
   }}
   const again=buildStreetDetail(tile,materials,mobile,h,focus);assert.deepEqual(again.userData.streetSurface,stats);assert.equal(metric(again).tri,measured.tri);
   for(const g of [group,again])g.traverse(x=>{if(x.isMesh)x.geometry.dispose()});
  }assert.equal(JSON.stringify(raw),original);
 }
});
