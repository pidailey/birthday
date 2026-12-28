import assert from 'node:assert/strict';import {test} from 'node:test';
import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {Vector3,Matrix4,MeshStandardMaterial} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {octagonalGeometry,OCTAGONAL_DIMENSIONS,LAMP_SURFACES} from '../src/nyc/street-furniture/octagonal-lamp-geometry.ts';
import {admitOctagonalLamps,createOctagonalLampResources,octagonalNeighborCheck,updateOctagonalEmitter,OCTAGONAL_GLOW} from '../src/nyc/street-furniture/octagonal-lamp.ts';
import {createFurniturePlacement,recipePlacement,worldPoint} from '../src/nyc/street-furniture/placement.ts';
import {furnitureRecipe} from '../src/nyc/street-furniture/recipes.ts';
import {buildStreetDetail} from '../src/nyc/street-detail.ts';
import {StreetSpace} from '../src/nyc/clearance.ts';
import {tileHeight,tileOrigin} from '../src/nyc/model.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
import {estateToCity} from '../src/nyc/site.ts';
import {generateStreetlamp} from '../scripts/build-octagonal-streetlight.mjs';
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const rect=(x1,z1,x2,z2)=>[[10*x1,10*z1,10*x2,10*z1,10*x2,10*z2,10*x1,10*z2]];
const admission={site:()=>true,neighbors:()=>true,groundAt:()=>.35};
const record=(x=30,z=22,dx=1,dz=0)=>({kind:'streetlight',pose:{x,z,dx,dz}});
const data=rel=>readFileSync(new URL('../'+rel,import.meta.url));
const assetPath='offline/street-furniture/nyc-octagonal-cobrahead.glb';
test('metric anchors, triangle budgets, valid outward normals and grounded contact for both tiers',()=>{
  near(OCTAGONAL_DIMENSIONS.attachmentY,9.144);near(OCTAGONAL_DIMENSIONS.armZ,2.4384);near(OCTAGONAL_DIMENSIONS.transformerY,.5588);
  const dims=OCTAGONAL_DIMENSIONS;
  for(const [tier,budget] of [['near',1250],['medium',400]]){
    const gs=octagonalGeometry(tier);let tris=0;
    const xyz=i=>new Vector3().fromBufferAttribute(gs.galvanized.getAttribute('position'),i);
    const zs=Array.from({length:gs.galvanized.getAttribute('position').count},(_,i)=>xyz(i));
    assert.ok(zs.some(p=>Math.abs(p.y-dims.transformerY)<1e-6));
    // The end of the actual sweep is centered at the exact fixture-axis datum.
    assert.ok(zs.some(p=>Math.abs(p.y-dims.attachmentY)<1e-6&&Math.abs(p.z-dims.armZ)<1e-6&&Math.abs(p.x)<1e-6));
    near(gs.galvanized.boundingBox.min.y,0);
    for(const key of LAMP_SURFACES){
      const g=gs[key],p=g.getAttribute('position'),n=g.getAttribute('normal'),c=g.getAttribute('color'),idx=g.index.array;
      assert.ok(p.count===n.count&&p.count===c.count&&c.array.every(v=>Number.isFinite(v)&&v>=0&&v<=1));
      for(let i=0;i<idx.length;i+=3){
        const [a,b,d]=[idx[i],idx[i+1],idx[i+2]].map(j=>new Vector3().fromBufferAttribute(p,j));
        const norm=new Vector3().crossVectors(b.clone().sub(a),d.clone().sub(a));assert.ok(norm.length()>1e-9);
        norm.normalize();
        for(const j of [idx[i],idx[i+1],idx[i+2]]){const u=new Vector3().fromBufferAttribute(n,j);near(u.length(),1);assert.ok(u.dot(norm)>.998)}
      }
      assert.ok(g.boundingBox.min.x>=-.194&&g.boundingBox.max.x<=.194&&g.boundingBox.min.z>=-.194&&g.boundingBox.max.z<=dims.armZ+.61+1e-6);
      tris+=idx.length/3;g.dispose();
    }
    assert.ok(tris<=budget&&tris>250);
  }
});
test('dielectric lens, separate emissive optics and night dimming (no real-time lights or scene targets)',()=>{
  const r=createOctagonalLampResources('near'),model=r.model(),[steel,house,glass,led]=model.children;
  assert.ok(steel.material.metalness>.75&&house.material.roughness>.35);
  assert.equal(glass.material.isMeshPhysicalMaterial,true);assert.equal(glass.material.ior,1.5);assert.equal(glass.material.metalness,0);assert.equal(glass.material.transmission,0);assert.ok(glass.material.transparent&&!glass.material.depthWrite&&glass.material.clearcoat===1);
  const b=glass.geometry.boundingBox,d=led.geometry.boundingBox;
  for(const axis of ['x','z'])assert.ok(b.min[axis]<d.min[axis]&&b.max[axis]>d.max[axis]);
  assert.ok(b.min.y<d.min.y&&d.min.y<b.max.y&&OCTAGONAL_GLOW.y<b.min.y);
  for(const [x,y]of [[NaN,0],[-1,0],[.25,.5],[.5,1],[9,2],[0,0]]){r.setNight(x);near(led.material.emissiveIntensity,y)}
  assert.equal(model.getObjectsByProperty('isLight',true).length,0);r.dispose();
});
test('placement fails closed for expanded arm, independent obstructions and invalid bearings (no record relocation)',()=>{
  const base={id:'0,0',walk:[rect(10,20,90,23)],roads:[rect(10,23,90,35)],b:[],trees:[]},r=record(),origin={x:0,z:0};
  const conf=t=>({...admission,site:createFurniturePlacement(t,origin,()=>.1)});
  assert.equal(admitOctagonalLamps([r],conf(base)).length,1);
  const blocker={...base,b:[[100,0,0,123,0,rect(29.9,24.3,30.1,24.7)]]};
  assert.ok(conf(blocker).site(r.pose,recipePlacement(furnitureRecipe('streetlight','near'))),'legacy shorter head fits');
  assert.equal(admitOctagonalLamps([r],conf(blocker)).length,0,'longer arm must not cross existing building');
  assert.equal(admitOctagonalLamps([r],{...admission,neighbors:()=>false}).length,0);
  assert.equal(admitOctagonalLamps([r],{...admission,groundAt:()=>NaN}).length,0);
  const records=Object.freeze([r,{kind:'bench',pose:r.pose},r,record(40,22,.6,.8),record(45,22,1.01,.02),record(20,NaN)]);
  const copy=structuredClone(records),fits=admitOctagonalLamps(records,admission);assert.deepEqual(records,copy);
  assert.deepEqual(fits.map(p=>p.index),[0,3]);
  for(const p of fits){const src=records[p.index].pose,v=new Vector3(0,OCTAGONAL_GLOW.y,OCTAGONAL_GLOW.z).applyMatrix4(p.matrix),expected=worldPoint(src,0,OCTAGONAL_GLOW.z);near(v.x,expected.x);near(v.z,expected.z);near(v.y,p.glow.y);near(v.x,p.glow.x);near(v.z,p.glow.z);near(p.matrix.determinant(),1)}
});
test('resident neighbour clearance adapter covers the rotated arm/roadway and rejects a reserved obstacle',()=>{
  const r=record(31,42,0,1),seen=[];
  const neighbors=octagonalNeighborCheck({boxClear:box=>{seen.push(box);return true},free:(x,z,r)=>{seen.push({x,z,r});return true}});
  assert.equal(admitOctagonalLamps([r],{...admission,neighbors}).length,1);
  const [box,circle]=seen;assert.ok(box.x<31&&box.z===42&&box.dx===0&&box.dz===1&&box.halfWidth>1.5&&box.halfLength>.19);
  near(circle.x,box.x);near(circle.z,box.z);near(circle.r,Math.hypot(box.halfLength,box.halfWidth));
  let queried=false;
  assert.equal(admitOctagonalLamps([r],{...admission,neighbors:octagonalNeighborCheck({boxClear:()=>false,free:()=>{queried=true;return true}})}).length,0);
  assert.equal(queried,false);
  const index=new StreetSpace(),tile={id:'0,0',b:[]};index.add(tile);const space=index.local(tile.id);
  assert.equal(admitOctagonalLamps([r],{...admission,neighbors:octagonalNeighborCheck(space)}).length,1);
  assert.ok(space.reserve('prop',28.0,42,.32));
  assert.equal(admitOctagonalLamps([r],{...admission,neighbors:octagonalNeighborCheck(space)}).length,0);
});
test('instance resources shared, accepted matrices exact, and release paths idempotent',()=>{
  const r=createOctagonalLampResources('near'),model=r.model(),arrays=model.children.map(m=>m.geometry),materials=model.children.map(m=>m.material);
  const f=admitOctagonalLamps([record(),record(48,20,0,1)],admission);
  const a=r.batch(f),b=r.batch(f),empty=r.batch([]);assert.equal(a.group.children.length,4);assert.equal(empty.group.children.length,0);
  a.group.children.forEach((m,i)=>{assert.equal(m.isInstancedMesh,true);assert.equal(m.count,2);assert.equal(m.geometry,arrays[i]);assert.equal(m.material,materials[i]);assert.equal(m.geometry,b.group.children[i].geometry);
    const mx=new Matrix4();m.getMatrixAt(1,mx);mx.elements.forEach((v,k)=>near(v,f[1].matrix.elements[k]));assert.ok(m.boundingSphere.radius>0)});
  let removed=0,geoms=0,mats=0;a.group.children.forEach(m=>m.addEventListener('dispose',()=>removed++));arrays.forEach(g=>g.addEventListener('dispose',()=>geoms++));materials.forEach(m=>m.addEventListener('dispose',()=>mats++));
  a.release();a.release();assert.equal(removed,4);assert.equal(geoms,0);assert.equal(mats,0);b.release();empty.release();r.dispose();r.dispose();assert.equal(geoms,4);assert.equal(mats,4);assert.throws(()=>r.model());
});
test('offline GLB rebuild is byte-exact, contains no external URLs or textures, and loads with the game glTF loader',async()=>{
  const pinned=data(assetPath),rebuilt=await generateStreetlamp();assert.ok(pinned.equals(rebuilt));
  assert.equal(createHash('sha256').update(pinned).digest('hex'),'63914f05fef6313201c1b980bc5bd45297c84c9d0dc458acb82ab590ec641a7e');
  assert.equal(pinned.readUInt32LE(0),0x46546c67);assert.equal(pinned.readUInt32LE(4),2);assert.equal(pinned.readUInt32LE(8),pinned.length);
  const meta=JSON.parse(pinned.subarray(20,20+pinned.readUInt32LE(12)).toString());
  assert.ok((meta.buffers??[]).every(b=>b.uri===undefined));assert.equal(meta.images,undefined);assert.equal(meta.textures,undefined);
  const parsed=await new GLTFLoader().parseAsync(pinned.buffer.slice(pinned.byteOffset,pinned.byteOffset+pinned.byteLength),'');
  const emitter=parsed.scene.getObjectByName('emitters');assert.ok(emitter);updateOctagonalEmitter(emitter.material,1);assert.equal(emitter.material.emissive.getHex(),0xffe4c6);near(emitter.material.emissiveIntensity,2);
  let prim=0,tri=0;parsed.scene.traverse(g=>{if(g.isMesh){prim++;tri+=g.geometry.index.count/3;g.geometry.dispose();g.material.dispose()}});
  assert.equal(prim,4);assert.equal(tri,1132);
});
test('actual tile anchors retained without modifying terrain, placing new poles or moving other furniture',()=>{
  const key=JSON.parse(data('public/nyc-data/manifest.json'));let offered=0,accepted=0,checkedNeighbors=0;
  const mat=new MeshStandardMaterial(),materials={streetDetail:mat,streetLampGlow:mat,streetLightPool:mat};
  for(const [id,focus] of [['7,4',null],['7,4',{x:250,z:260}],['8,3',{x:260,z:250}],['10,1',{x:260,z:250}]]){
    const [pack,start,len]=key.tiles[id],raw=JSON.parse(gunzipSync(data('public/nyc-data/'+pack).subarray(start,start+len))),tile=projectEstateSeam(raw),before=JSON.stringify(tile),o=tileOrigin(id),gate=estateToCity(18,37);
    const at=focus??{x:gate.x-o.x,z:gate.z-o.z},h=(x,z)=>tileHeight(tile,x,z);
    const [ix,iz]=id.split(',').map(Number),index=new StreetSpace();
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      const ref=key.tiles[(ix+dx)+','+(iz+dz)];if(!ref)continue;
      const [p,s,l]=ref,indexed=projectEstateSeam(JSON.parse(gunzipSync(data('public/nyc-data/'+p).subarray(s,s+l))));index.add(indexed);
    }
    const space=index.local(id);const neighbors=octagonalNeighborCheck(space);
    for(const mobile of [false,true]){
      const g=buildStreetDetail(tile,materials,mobile,h,at),records=g.userData.streetFurniture.records,snapshot=JSON.stringify(records);
      const approved=admitOctagonalLamps(records,{site:createFurniturePlacement(tile,o,h),neighbors:()=>true,groundAt:p=>h(p.x,p.z)+.24});
      checkedNeighbors+=admitOctagonalLamps(records,{site:createFurniturePlacement(tile,o,h),neighbors,groundAt:p=>h(p.x,p.z)+.24}).length;
      offered+=records.filter(r=>r.kind==='streetlight').length;accepted+=approved.length;
      for(const v of approved){const r=records[v.index];assert.equal(r.kind,'streetlight');near(v.matrix.elements[12],r.pose.x);near(v.matrix.elements[14],r.pose.z)}
      assert.equal(JSON.stringify(records),snapshot);g.traverse(m=>{if(m.isMesh){m.geometry.dispose();if(m.isInstancedMesh)m.dispose()}});
    }
    assert.equal(JSON.stringify(tile),before);
  }
  mat.dispose();assert.ok(offered>20&&accepted>10&&accepted<=offered);
  assert.ok(checkedNeighbors>10&&checkedNeighbors<=accepted);console.log('existing lamp observations:',offered,'site approved:',accepted,'with available 3x3 neighbouring structures and apron:',checkedNeighbors,'(dynamic vehicles not supplied)');
});
