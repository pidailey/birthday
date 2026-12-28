import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import * as T from 'three';
import {brickWalls,activateBrickRelief,BRICK_RELIEF} from '../src/nyc/brick-relief.ts';
import {corniceLevels,emitCornice} from '../src/nyc/facade-architecture/cornice.ts';
import {dressedCurb} from '../src/nyc/curb-block.ts';
import {Batch} from '../src/nyc/facade-architecture/batch.ts';
import {doorPull} from '../src/nyc/facade-architecture/door-pull.ts';
import {parkTurf,turfMaterial,turfGeometry} from '../src/nyc/park-grass.ts';
import {buildTileGeometry,disposeGroup} from '../src/nyc/mesh.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
import {buildStreetDetail} from '../src/nyc/street-detail.ts';
import {surfaceIndexes} from '../src/nyc/street-surface-index.ts';
import {tileHeight} from '../src/nyc/model.ts';

const read=p=>readFileSync(new URL('../public/nyc-data/'+p,import.meta.url));
const manifest=JSON.parse(read('manifest.json'));
const load=id=>{const [name,off,len]=manifest.tiles[id];return JSON.parse(gunzipSync(read(name).subarray(off,off+len)))};
test('four photo-registered relief channels match pinned bytes, are nonflat and load once per world only for complete PBR',async()=>{
 const data=read('textures/masonry/local-brick-depth.rgba');
 assert.equal(data.length,256*256*4);
 assert.equal(createHash('sha256').update(data).digest('hex'),'d5138d6e34f97e502c690fed8b023e0a2795fabd51888248d1d796b2577e2adf');
 let calls=0;const make=brickWalls(async()=>{calls++;return data});
 const keys=Object.keys(BRICK_RELIEF),mats=[];
 for(let j=0;j<keys.length;j++){const k=keys[j],m=make(k,{});mats.push(m);
  assert.equal(await activateBrickRelief(m),false);
  m.userData.cc0Source=k;m.map=new T.Texture();m.normalMap=new T.Texture();
  assert.equal(await activateBrickRelief(m),true);assert.equal(m.userData.metricBrickRelief,k);
  assert.ok(m.contextNode?.isContextNode);assert.equal(m.metalness,0);
  let lo=255,hi=0;for(let i=j;i<data.length;i+=4){lo=Math.min(lo,data[i]);hi=Math.max(hi,data[i])}assert.equal(lo,0);assert.equal(hi,255);
 }
 assert.equal(calls,1);for(const m of mats){m.dispose();m.map.dispose();m.normalMap.dispose()}
 const bad=brickWalls(async()=>new Uint8Array([1]))('red_brick',{});bad.map=new T.Texture();bad.normalMap=new T.Texture();bad.userData.cc0Source='red_brick';
 assert.equal(await activateBrickRelief(bad),false);assert.equal(bad.contextNode,null);bad.dispose();bad.map.dispose();bad.normalMap.dispose();
});
test('tiered cornice remains inside original ring, meets roof exactly and has actual light-catching slopes in both windings',()=>{
 for(const mobile of [true,false])for(const r of [[0,0,120,0,120,100,0,100],[0,0,0,100,120,100,120,0]]){
  const tris=[],q=corniceLevels(.23,false,mobile);emitCornice({tri:(a,b,c)=>tris.push([a,b,c])},[r],14,q,new T.Color());
  assert.equal(tris.length,(q.length-1)*8);let slopes=0;
  for(const f of tris){for(const [x,y,z] of f){assert.ok(x>=0&&x<=12&&z>=0&&z<=10);assert.ok(y<=14&&y>=13.77);
    if(y===14)assert.ok(x===0||x===12||z===0||z===10)}
    const v=f.map(p=>new T.Vector3(...p)),n=new T.Triangle(...v).getNormal(new T.Vector3());assert.ok(Math.abs(n.length()-1)<1e-7);if(Math.abs(n.y)>.005)slopes++;
  }assert.ok(slopes>0);
 }
});
test('curb has true end joints, supported grade and round arris; bent door pull has real metric grip clearance',()=>{
 const tri=[],quad=(a,b,c,d)=>{tri.push([a,b,c],[c,d,a])},pen={room:()=>true,quad,top:quad,tri:(a,b,c)=>tri.push([a,b,c])};
 assert.equal(dressedCurb(pen,2,5,{road:.1,walk:.2},{road:.16,walk:.26},(x,z,y)=>[x,y,z],40,false),2);
 const xs=new Set(),zs=new Set();for(const f of tri)for(const [x,y,z] of f){assert.ok(x>=2&&x<=5&&y>=.1&&y<=.2791&&z>=0&&z<=.175);xs.add(x);zs.add(z)}
 assert.equal(xs.size,4);assert.equal(zs.size,5);assert.ok([...xs].some(x=>Math.abs(x-3.497)<.00001));
 for(const mobile of [true,false]){const b=new Batch(1),e={ax:0,az:0,tx:1,tz:0,nx:0,nz:-1,length:2,clip:{bottom:0,top:4}};
  doorPull(b,e,.9,1,.1,new T.Color(),mobile);const g=b.mesh(new T.MeshStandardMaterial(),'entry pull').geometry;
  const p=g.attributes.position;assert.ok(p.count>200);const depths=[];for(let i=0;i<p.count;i++)depths.push(-p.getZ(i));assert.ok(Math.max(...depths)-Math.min(...depths)>.09);g.dispose();
 }
});
test('park tufts are folded instanced meshes only in mapped turf, outside path, street and buildings, in both tiers',()=>{
 const tile={id:'24,20',parks:[[[0,0,5120,0,5120,5120,0,5120]]],roads:[[[0,0,50,0,50,5120,0,5120]]],walk:[],path:[[[2000,0,2030,0,2030,5120,2000,5120]]],b:[]};
 const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute([0,5,0,0,5,512,512,5,512,0,5,0,512,5,512,512,5,0],3));
 const base=new T.Group(),plane=new T.Mesh(geom);plane.name='Mapped parks';base.add(plane);
 const mat=turfMaterial(),idx=surfaceIndexes(tile);
 for(const mobile of [true,false]){const g=parkTurf(tile,base,mat,{x:201,z:252},mobile);assert.ok(g?.count>200&&g.count<=(mobile?290:1420));
 const M=new T.Matrix4(),v=new T.Vector3();for(let i=0;i<g.count;i++){g.getMatrixAt(i,M);v.setFromMatrixPosition(M);assert.ok(Math.abs(v.y-4.998)<1e-5&&idx.parks(v.x,v.z)&&!idx.path(v.x,v.z)&&!idx.road(v.x,v.z))}
 const geo=turfGeometry(mobile);geo.computeBoundingBox();const b=geo.boundingBox;assert.ok(b.max.x-b.min.x>.06&&b.max.z-b.min.z>.06&&b.max.y-b.min.y>.08);g.geometry.dispose();g.dispose();geo.dispose();
 }
 const real=projectEstateSeam(load('14,-7')),stub=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}),all=new Proxy({parkTurf:mat},{get:(s,k)=>s[k]??stub});
 const realBase=buildTileGeometry(real,all,false,real);let checked=false;
 for(let z=48;z<480&&!checked;z+=32)for(let x=48;x<480&&!checked;x+=32)if(surfaceIndexes(real).parks(x,z)){const g=buildStreetDetail(real,all,true,(a,b)=>tileHeight(real,a,b),{x,z},undefined,realBase);const living=g.getObjectByName('Park turf (illustrative)');checked=!!living?.count;disposeGroup(g);}
 // This recorded tile contains extensive Manhattan park polygons; no synthetic lawn is substituted.
 assert.ok(checked);disposeGroup(realBase);stub.dispose();geom.dispose();mat.dispose();
});
