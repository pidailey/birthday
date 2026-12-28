import test from 'node:test';import assert from 'node:assert/strict';
import {Group,Scene,InstancedMesh,MeshBasicMaterial,PlaneGeometry,Matrix4,Vector3} from 'three';
import {SpotLightNode} from 'three/webgpu';
import {StreetLampLighting,CityStreetSpotLight,CityStreetSpotLightNode,streetLampColor,streetLampPhotometry,streetLampSolidAngle,streetLampIncident,streetLampNightFactor,streetLampSlotCount,registerStreetLampGroup,STREET_LAMP_SCENE_SCALE} from '../src/nyc/street-lamp-lighting.ts';
import {markCityExterior} from '../src/nyc/lighting-scope.ts';
const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} differs ${b}`);
const emitter=(key='lamp-a',x=0,upgraded=true,poolIndex=0)=>({key,source:[x,8,0],target:[x,0,0],upgraded,poolIndex});
function fixture(n=9,position=0){
 const scene=new Scene,frame=new Group,root=new Group,detail=new Group,street=new Group;scene.add(frame);frame.rotation.y=.91;frame.position.set(100,4,-33);frame.add(root);markCityExterior(root);root.add(detail);detail.position.set(position,0,0);detail.add(street);
 const pool=new InstancedMesh(new PlaneGeometry(5.4,5.4),new MeshBasicMaterial(),n);street.add(pool);
 const emitters=[],matrices=[];for(let i=0;i<n;i++){const m=new Matrix4().makeRotationX(-Math.PI/2).setPosition(i*3,.27,0);pool.setMatrixAt(i,m);const stored=new Matrix4;pool.getMatrixAt(i,stored);matrices.push(stored);emitters.push(emitter('lamp-'+i,i*3,i%2===0,i))}
 assert.equal(registerStreetLampGroup(street,pool,emitters),true);assert.equal(registerStreetLampGroup(street,pool,emitters),false);return {scene,frame,root,detail,street,pool,emitters,matrices};
}
const matrix=(p,i)=>{const m=new Matrix4;p.getMatrixAt(i,m);return m.elements};
const original=(f,i)=>f.matrices[i].elements;
const activeLights=l=>l.group.children.filter(o=>o.isSpotLight&&o.intensity>0);

test('physical design uses finite linear CCT chromaticity, exact soft-cone flux integral and r187 inverse-square receiver falloff',()=>{
 const warm=streetLampColor(2800),cool=streetLampColor(4200);assert.ok(warm[0]/warm[2]>cool[0]/cool[2]);for(const c of [warm,cool]){assert.ok(c.every(v=>v>0&&Number.isFinite(v)));close(.2126*c[0]+.7152*c[1]+.0722*c[2],1)}
 const p=streetLampPhotometry(emitter());assert.equal(p.sceneCandela,p.candela*STREET_LAMP_SCENE_SCALE);close(p.candela*streetLampSolidAngle(p.outer,p.penumbra),p.lumens);
 // Independently integrate the exact native angular smoothstep over cosine.
 const co=Math.cos(p.outer),ci=Math.cos(p.outer*(1-p.penumbra)),steps=20000;let integ=0;for(let i=0;i<steps;i++){const x=co+(1-co)*(i+.5)/steps,v=Math.max(0,Math.min(1,(x-co)/(ci-co)));integ+=v*v*(3-2*v)}close(2*Math.PI*(1-co)*integ/steps,streetLampSolidAngle(p.outer,p.penumbra),1e-5);
 const source=[0,8,0],target=[0,0,0],axis=[0,1,0],a=streetLampIncident({...p,range:10000},source,target,[0,6,0],axis),b=streetLampIncident({...p,range:10000},source,target,[0,4,0],axis);close(a/b,4,1e-8);
 assert.ok(streetLampIncident(p,source,target,[0,0,0],axis)>0);assert.equal(streetLampIncident(p,source,target,[0,0,0],[0,-1,0]),0);assert.equal(streetLampIncident(p,source,target,[0,8,20],axis),0);assert.equal(streetLampIncident(p,source,target,[0,-40,0],axis),0);
 assert.equal(streetLampPhotometry({...emitter(),source:[0,NaN,0]}),null);assert.equal(streetLampNightFactor(1),0);assert.ok(streetLampNightFactor(.035)>.8);assert.ok(streetLampNightFactor(.3)<streetLampNightFactor(.1));
});
test('exact registered SpotLightNode delegates city receiver shading only and leaves ordinary House lights unchanged',()=>{
 const world=new Group,city=new Group,house=new Group;world.add(city,house);markCityExterior(city);const a=new Group,b=new Group;city.add(a);house.add(b);
 const light=new CityStreetSpotLight(0xffffff,12,20,1,.4,2),node=new CityStreetSpotLightNode(light),proto=SpotLightNode.prototype,old=proto.setupDirect;const sentinel={lightColor:'actual native',lightDirection:'native'};
 try{proto.setupDirect=function(builder){assert.equal(builder.object,a);return sentinel};assert.equal(node.setupDirect({object:b}),undefined);assert.equal(node.setupDirect({object:a}),sentinel)}finally{proto.setupDirect=old}
 assert.equal(light._lightNode,CityStreetSpotLightNode);
});
test('day allocates no lights; bounded real slots use exact source anchors and hide only own pool, restore on disable',()=>{
 const f=fixture(9,100),l=new StreetLampLighting(f.root,false);l.update([f.detail],{x:100,z:0},1,0,.016,true);assert.equal(l.status().slots,0);
 l.update([f.detail],{x:100,z:0},.035,200,.1,true);assert.equal(l.status().slots,streetLampSlotCount(false));assert.equal(l.status().active,6);assert.equal(activeLights(l).length,6);const sources=l.activePhysicalSources();assert.equal(sources.length,6);for(const [i,s] of sources.entries()){const actual=activeLights(l)[i],v=actual.getWorldPosition(new Vector3);assert.deepEqual(s.position,[v.x,v.y,v.z]);assert.equal(s.intensity,actual.intensity);assert.deepEqual(s.color,[actual.color.r,actual.color.g,actual.color.b]);assert.notEqual(s.position[0],actual.position.x)}
 for(const [i,light] of activeLights(l).entries()){
   close(light.position.x,100+i*3);close(light.position.y,8);close(light.position.z,0);close(light.target.position.x,100+i*3);close(light.target.position.y,0);
   assert.equal(light.decay,2);assert.equal(light.castShadow,false);assert.equal(light.shadow.map,null);assert.equal(light.userData.cityStreetReceiverOnly,true);
 }
 for(let i=0;i<9;i++){if(i<6)assert.notDeepEqual(matrix(f.pool,i),original(f,i));else assert.deepEqual(matrix(f.pool,i),original(f,i));}
 const ids=l.group.children.map(o=>o.id);l.update([f.detail],{x:100.1,z:0},.035,400,.1,true);assert.deepEqual(l.group.children.map(o=>o.id),ids);
 f.detail.visible=false;l.update([f.detail],{x:100,z:0},.035,410,.016,true);assert.equal(l.status().active,0);assert.deepEqual(l.activePhysicalSources(),[]);for(let i=0;i<9;i++)assert.deepEqual(matrix(f.pool,i),original(f,i));f.detail.visible=true;l.update([f.detail],{x:100,z:0},.035,600,.1,true);assert.equal(l.status().active,6);
 l.update([f.detail],{x:100,z:0},.035,620,.016,false);assert.equal(l.status().active,0);assert.equal(activeLights(l).length,0);for(const o of l.group.children.filter(o=>o.isSpotLight)){assert.equal(o.position.y,10000);assert.equal(o.target.position.y,9999)}for(let i=0;i<9;i++)assert.deepEqual(matrix(f.pool,i),original(f,i));l.dispose();assert.equal(l.group.parent,null);
});
test('detached detail and same stable key replacement have no ghost light, no disposed-matrix write and restore only current owner',()=>{
 const f=fixture(3),l=new StreetLampLighting(f.root,true);l.update([f.detail],{x:0,z:0},.035,100,.1,true);assert.equal(l.status().slots,4);assert.equal(l.status().active,3);
 f.detail.removeFromParent();f.pool.setMatrixAt=()=>{throw Error('retired owner must not be touched')};
 l.update([],{x:0,z:0},.035,110,.01,true);assert.equal(l.status().active,0);assert.equal(activeLights(l).length,0);assert.equal(l.status().faults,0);
 const another=fixture(3);f.root.add(another.detail);l.update([another.detail],{x:0,z:0},.035,300,.1,true);assert.equal(l.status().active,3);
 l.dispose();for(let i=0;i<3;i++)assert.deepEqual(matrix(another.pool,i),original(another,i));assert.equal(l.group.parent,null);
});
test('state-first disposal restores pools despite an injected matrix wrapper or native Light disposal listener failure',()=>{
 const f=fixture(6),l=new StreetLampLighting(f.root,false);l.update([f.detail],{x:0,z:0},.035,100,.1,true);
 const lights=activeLights(l),attempts=[];for(let i=0;i<lights.length;i++){lights[i].addEventListener('dispose',()=>{attempts.push(i);if(i===0)throw Error('injected light disposal listener')})}
 f.pool.setMatrixAt=()=>{throw Error('injected attached wrapper fault')};
 assert.doesNotThrow(()=>l.dispose());assert.deepEqual(attempts,[0,1,2,3,4,5]);assert.equal(l.status().slots,0);assert.ok(l.status().faults>=1);assert.equal(l.group.parent,null);
 for(let i=0;i<6;i++){assert.deepEqual(matrix(f.pool,i),original(f,i));assert.equal(lights[i].parent,null);assert.equal(lights[i].target.parent,null);assert.equal(lights[i].intensity,0)}l.dispose();
});

test('actual mapped resident street-detail emits one physical photometric source per admitted pole, including multi-cell upgraded lenses',async()=>{
 const {readFileSync}=await import('node:fs'),{gunzipSync}=await import('node:zlib'),T=await import('three');
 const {buildStreetDetail}=await import('../src/nyc/street-detail.ts'),{tileOrigin,tileHeight}=await import('../src/nyc/model.ts'),{projectEstateSeam}=await import('../src/nyc/estate-seam.ts'),{estateToCity}=await import('../src/nyc/site.ts'),{StreetSpace}=await import('../src/nyc/clearance.ts'),{buildTileGeometry,disposeGroup}=await import('../src/nyc/mesh.ts'),{createOctagonalSurfaceMaterials}=await import('../src/nyc/street-furniture/octagonal-lamp.ts');
 const read=n=>readFileSync(new URL('../public/nyc-data/'+n,import.meta.url)),index=JSON.parse(read('manifest.json')).tiles,raw=id=>{const [pack,o,n]=index[id];return JSON.parse(gunzipSync(read(pack).subarray(o,o+n)))};
 const id='7,4',source=raw(id),tile=projectEstateSeam(source),origin=tileOrigin(id),space=new StreetSpace();for(let x=6;x<=8;x++)for(let z=3;z<=5;z++){const k=`${x},${z}`;if(index[k])space.add(projectEstateSeam(raw(k)))}
 const mat=new T.MeshStandardMaterial(),base=buildTileGeometry(tile,new Proxy({},{get:()=>mat}),false,source),h=(x,z)=>tileHeight(tile,x,z),p=estateToCity(18,37),focus={x:p.x-origin.x,z:p.z-origin.z},surface=createOctagonalSurfaceMaterials();
 const mats={streetDetail:mat,streetLampGlow:new T.MeshBasicMaterial({color:0xffd8a2}),streetLightPool:new T.MeshBasicMaterial({transparent:true}),streetLampGalvanized:surface.galvanized,streetLampHousing:surface.housing,streetLampOptic:surface.optic};
 const street=buildStreetDetail(tile,mats,false,h,focus,space.local(id),base),pool=street.getObjectByName('Illustrative near-street lamp pools'),glow=street.getObjectByName('Illustrative street lamp glow');assert.ok(pool.count>0&&glow.count>=pool.count);assert.ok(glow.instanceColor);
 const old=Array.from({length:pool.count},(_,i)=>matrix(pool,i));const upgrades=new Map((street.userData.octagonalStreetlights??[]).map(r=>[r.lampIndex,r]));assert.ok(upgrades.size>0);
 let cell=0;const candidates=[];
 for(let i=0;i<pool.count;i++){
  const [x,,z]=[old[i][12],old[i][13],old[i][14]],sourceY=matrix(glow,cell)[13],key=`${id}:${Math.round(x*100)},${Math.round(z*100)}`;
  const expected=streetLampPhotometry({key,source:[x,sourceY,z],target:[x,h(x,z),z],upgraded:upgrades.has(i)});assert.ok(expected);
  const n=upgrades.get(i)?.nightCells??1,max=Math.max(...expected.color);
  for(let j=0;j<n;j++){const c=new T.Color();glow.getColorAt(cell+j,c);close(c.r*mats.streetLampGlow.color.r,expected.color[0]/max,1e-5);close(c.g*mats.streetLampGlow.color.g,expected.color[1]/max,1e-5);close(c.b*mats.streetLampGlow.color.b,expected.color[2]/max,1e-5)}
  candidates.push({key,x:x+origin.x,z:z+origin.z,y:sourceY});cell+=n;
 }assert.equal(cell,glow.count);
 const root=new Group,detail=new Group;markCityExterior(root);base.position.set(origin.x,0,origin.z);root.add(base);base.add(detail);detail.add(street);
 const target=candidates[0],lighting=new StreetLampLighting(root,false);lighting.update([detail],{x:target.x,z:target.z},.035,100,.1,true);assert.ok(lighting.status().active>0&&lighting.status().active<=Math.min(6,pool.count));
 for(const l of activeLights(lighting)){const c=candidates.find(c=>Math.hypot(l.position.x-c.x,l.position.z-c.z)<1e-4);assert.ok(c);close(l.position.y,c.y,1e-4);assert.ok(l.intensity>0)}
 lighting.dispose();for(let i=0;i<pool.count;i++)assert.deepEqual(matrix(pool,i),old[i]);disposeGroup(base);for(const ma of new Set(Object.values(mats)))ma.dispose();
 console.log('actual tile registered light sources:',{physicalPools:pool.count,visibleEmitterCells:glow.count,upgraded:upgrades.size});
});
