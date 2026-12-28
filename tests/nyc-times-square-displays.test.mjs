import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';import * as THREE from 'three';
import {WebGPURenderer} from 'three/webgpu';
import {displayPins,prepareTimesSquareDisplays,approvedDisplayPins,timesSquareScreenGeometry,timesSquareBackingGeometry,TimesSquareDisplays,makeTimesSquareScreenMaterial} from '../src/nyc/times-square-displays.ts';
import {screenMotion,screenBrightness,screenTextureSize,drawScreenArtworkPlate} from '../src/nyc/times-square-art.ts';
import {traceSafeTexture} from '../src/rooms/photo-trace-scene.ts';
import {distanceToSegment} from '../src/nyc/model.ts';
const read=n=>readFileSync(new URL('../public/nyc-data/'+n,import.meta.url)),m=JSON.parse(read('manifest.json'));
function load(id){const [pack,off,len]=m.tiles[id],b=read(pack).subarray(off,off+len);return {t:JSON.parse(gunzipSync(b)),member:b.buffer.slice(b.byteOffset,b.byteOffset+b.length)}}
test('five screens match four actual exact mapped owners; stale member, owner, manifest or pack never admitted',async()=>{
 const a=load('10,-1'),b=load('11,-1'),before=JSON.stringify(a.t);assert.equal(approvedDisplayPins(a.t).length,0);assert.ok(await prepareTimesSquareDisplays(a.t,a.member,m));assert.ok(await prepareTimesSquareDisplays(b.t,b.member,m));assert.equal(approvedDisplayPins(a.t).length,4);assert.equal(approvedDisplayPins(b.t).length,1);assert.equal(JSON.stringify(a.t),before);
 const changed=load('10,-1');changed.t.b[11][1]++;await prepareTimesSquareDisplays(changed.t,changed.member,m);assert.equal(approvedDisplayPins(changed.t).length,2);
 const absent={...m,tiles:{...m.tiles}};delete absent.tiles['10,-1'];assert.equal(await prepareTimesSquareDisplays(a.t,a.member,absent),false);assert.deepEqual(approvedDisplayPins(a.t),[]);
 assert.ok(await prepareTimesSquareDisplays(a.t,a.member,m));const wrong={...m,tiles:{...m.tiles,'10,-1':['row-+01-00.bin',...m.tiles['10,-1'].slice(1)]}};
 assert.equal(await prepareTimesSquareDisplays(a.t,a.member,wrong),false);assert.deepEqual(approvedDisplayPins(a.t),[]);
 assert.ok(await prepareTimesSquareDisplays(a.t,a.member,m));new Uint8Array(a.member)[6]^=1;assert.equal(await prepareTimesSquareDisplays(a.t,a.member,m),false);assert.deepEqual(approvedDisplayPins(a.t),[]);
});
test('older asynchronous digest completion cannot re-admit revoked screen owner',async()=>{
 const a=load('11,-1');assert.ok(await prepareTimesSquareDisplays(a.t,a.member,m));const wrong={...m,tiles:{}};const digest=crypto.subtle.digest;
 let settle;try{
   crypto.subtle.digest=(...args)=>new Promise((resolve,reject)=>{settle=()=>digest.apply(crypto.subtle,args).then(resolve,reject)});
   const older=prepareTimesSquareDisplays(a.t,a.member,m);assert.equal(approvedDisplayPins(a.t).length,0);
   assert.equal(await prepareTimesSquareDisplays(a.t,a.member,wrong),false);settle();assert.equal(await older,false);assert.equal(approvedDisplayPins(a.t).length,0);
 }finally{crypto.subtle.digest=digest}
});
test('real dimensions unwrap continuously, all outward observers read artwork left-to-right (no horizontal mirror)',()=>{
 for(const p of displayPins){const {geometry:g,width}=timesSquareScreenGeometry(p),uv=g.attributes.uv,pos=g.attributes.position,idx=g.index.array,owner=JSON.parse(p.tuple);assert.ok(Math.abs(width-p.width)<.002);assert.ok(p.bottom>owner[1]/10&&p.top<(owner[1]+owner[0])/10);assert.equal(uv.getX(0),1);assert.equal(uv.getX(uv.count-1),0);assert.equal(idx.length,(p.path.length-1)*6);for(let i=0;i<p.path.length-1;i++){const a=new THREE.Vector3().fromBufferAttribute(pos,idx[6*i]),b=new THREE.Vector3().fromBufferAttribute(pos,idx[6*i+1]),c=new THREE.Vector3().fromBufferAttribute(pos,idx[6*i+2]),n=b.sub(a).cross(c.sub(a));const [x,z]=p.path[i],[xx,zz]=p.path[i+1];assert.ok(n.dot(new THREE.Vector3(zz-z,0,x-xx))>0);const du=uv.getX(2*i+2)-uv.getX(2*i),segment=new THREE.Vector3(xx-x,0,zz-z),right=new THREE.Vector3(0,1,0).cross(n).normalize();assert.ok(du<0);assert.ok(segment.dot(right)*du>0,`Mirrored source art: ${p.id}, segment ${i}`);assert.ok(Math.abs(Math.abs(du)-segment.length()/width)<1e-6);assert.equal(uv.getX(2*i),uv.getX(2*i+1));assert.equal(uv.getY(2*i),0);assert.equal(uv.getY(2*i+1),1);}g.dispose();const [w,h]=screenTextureSize(p.width,p.top-p.bottom);assert.ok(Math.abs(w/h-p.width/(p.top-p.bottom))/(p.width/(p.top-p.bottom))<.012);}
});
test('actual owner-backed inward casings include Marriott recesses; all finite structure remains inside exact screen elevation and bounded support',()=>{
 let max=0;
 for(const pin of displayPins){
   const {geometry:g,attachments}=timesSquareBackingGeometry(pin);g.computeBoundingBox();assert.ok(attachments.length>=1);assert.ok(g.boundingBox.min.y>=pin.bottom-.001&&g.boundingBox.max.y<=pin.top+.001);
   assert.ok(Array.from(g.attributes.position.array).every(Number.isFinite));assert.ok(g.index.count>0);
   for(const a of attachments){const dx=a.anchor[0]-a.screen[0],dz=a.anchor[1]-a.screen[1],l=Math.hypot(dx,dz);assert.ok(dx*a.inward[0]+dz*a.inward[1]>.15);assert.ok(a.length<=6&&l<=6.08);if(pin.id.startsWith('Marriott'))max=Math.max(max,a.length);else assert.ok(a.length<1.2)}
   if(pin.id.startsWith('TSX'))assert.ok(attachments.every(a=>Math.abs((a.anchor[0]-a.screen[0])*a.inward[0]+(a.anchor[1]-a.screen[1])*a.inward[1]-Math.hypot(a.anchor[0]-a.screen[0],a.anchor[1]-a.screen[1]))<.05));
   g.dispose();
 }
 assert.ok(max>5&&max<6);
});
const stubCanvas=()=>{let draws=0,broken=false;const gradient={addColorStop(){}};const methods={createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,measureText:t=>({width:t.length*48}),fillRect(){if(broken)throw Error('fixture paint fault');draws++},fillText(){if(broken)throw Error('fixture paint fault');draws++}};const ctx=new Proxy(methods,{get:(a,k)=>a[k]??(()=>{}),set:(a,k,v)=>{a[k]=v;return true}});return {width:0,height:0,getContext:()=>ctx,get draws(){return draws},breakPaint(){broken=true}}};
test('original artwork motion and bounded adaptive brightening; static plates preserve original scene and reduced-motion timing',()=>{
 assert.deepEqual(screenMotion(1,2,true),screenMotion(500,2,true));assert.notEqual(screenMotion(1,2).phase,screenMotion(1.1,2).phase);assert.equal(screenMotion(12,0).index,1);assert.ok(screenMotion(11,0).blend>0);assert.ok(Math.abs(screenBrightness(1)/screenBrightness(0)-7.5)<1e-9);assert.equal(screenBrightness(NaN),screenBrightness(1));const a=stubCanvas();drawScreenArtworkPlate(a.getContext(),1024,1024,1,0);assert.ok(a.draws>5);assert.throws(()=>drawScreenArtworkPlate(a.getContext(),1024,1024,99,0));
});
test('native Three objects reuse immutable two plates across frame updates; only scene boundaries repaint and all resources retire',async()=>{
 const root=new THREE.Group(),canvases=[],d=new TimesSquareDisplays(root,false,()=>{const c=stubCanvas();canvases.push(c);return c});const a=load('10,-1'),b=load('11,-1');await prepareTimesSquareDisplays(a.t,a.member,m);await prepareTimesSquareDisplays(b.t,b.member,m);d.observe(a.t);d.observe(b.t);
 d.animate(0,{x:0,z:0},1);assert.equal(d.status().verified,5);assert.equal(d.status().active,0);
 const initialPoint={x:5570,z:-220},nearest=displayPins.map(pin=>({pin,d:Math.min(...pin.path.slice(1).map((r,i)=>distanceToSegment(initialPoint.x,initialPoint.z,pin.path[i][0],pin.path[i][1],r[0],r[1]).distance))})).sort((a,b)=>a.d-b.d)[0].pin.id;
 for(let i=0;i<5;i++){d.animate(1,initialPoint,1);assert.equal(root.children.length,i+1);if(i===0)assert.ok(root.children[0].name.endsWith(nearest))}
 assert.equal(root.children.length,5);assert.equal(canvases.length,10);assert.equal(d.status().plateRepaints,10);
 const records=[...d.active.values()],screens=[...root.children],allTex=records.flatMap(a=>a.plates.map(p=>p.texture)),versions=allTex.map(t=>t.version),phase=records[0].graph.phase.value,draws=canvases.map(c=>c.draws);
 for(let i=1;i<=6;i++)d.animate(1+i/60,{x:5570,z:-220},0);
 assert.deepEqual(allTex.map(t=>t.version),versions);assert.deepEqual(canvases.map(c=>c.draws),draws);assert.notEqual(records[0].graph.phase.value,phase);
 assert.ok(screens.every(s=>s.material.emissiveIntensity===screenBrightness(0)));assert.ok(records.every(a=>a.graph.brightness.value===screenBrightness(0)));
 assert.ok(allTex.every(t=>t.userData.traceFreezeCanvas===true&&!traceSafeTexture(t)));assert.ok(screens.every(s=>s.material.userData.cityOriginalLed===true));
 d.animate(13.1,{x:5570,z:-220},0);assert.equal(d.status().plateRepaints,15);assert.equal(allTex.filter((t,i)=>t.version===versions[i]+1).length,5);
 const r=records.find(a=>a.pin.seed===0),dominant=r.mesh.material.map;d.animate(23.999,{x:5570,z:-220},0);const prior=r.mesh.material.map;assert.notEqual(prior,dominant);assert.ok(r.graph.blend.value<.01||r.graph.blend.value>.99);d.animate(24,{x:5570,z:-220},0);assert.equal(r.mesh.material.map,prior);
 // Static photo inputs point to the dominant authored still. Mutable
 // live textures remain excluded from generic borrowing; photo module
 // freezes the explicit traceFreezeCanvas opt-in into owned detached copies.
 assert.equal(r.mesh.material.map,prior);assert.equal(r.mesh.material.emissiveMap,prior);assert.equal(prior.userData.traceFreezeCanvas,true);assert.equal(traceSafeTexture(prior),false);
 const retired=[];for(const a of records)for(const o of [a.mesh.geometry,a.mesh.material,a.back.geometry,a.back.material,...a.plates.map(p=>p.texture)])o.addEventListener('dispose',()=>retired.push(o));
 d.animate(25,{x:0,z:0},0);assert.equal(root.children.length,0);assert.equal(retired.length,30);assert.ok(canvases.every(c=>c.width===1&&c.height===1));d.dispose();d.dispose();d.animate(26,{x:5570,z:-220},1);assert.equal(root.children.length,0);
});
test('reduced-motion never repaints or changes phase; forgetting/revalidating tile retires exact screens before early exits',async()=>{
 const root=new THREE.Group(),d=new TimesSquareDisplays(root,true,stubCanvas),a=load('10,-1'),b=load('11,-1');await prepareTimesSquareDisplays(a.t,a.member,m);await prepareTimesSquareDisplays(b.t,b.member,m);d.observe(a.t);d.observe(b.t);
 for(let i=0;i<5;i++)d.animate(0,{x:5570,z:-220},1);const entries=[...d.active.values()],versions=entries.flatMap(a=>a.plates.map(p=>p.texture.version));
 d.animate(300,{x:5570,z:-220},0);assert.equal(d.status().plateRepaints,10);assert.deepEqual(entries.flatMap(a=>a.plates.map(p=>p.texture.version)),versions);assert.ok(entries.every(a=>a.graph.phase.value===0));
 d.forget('10,-1');assert.equal(root.children.length,1);assert.equal(d.status().verified,1);
 assert.equal(await prepareTimesSquareDisplays(b.t,b.member,{...m,tiles:{}}),false);d.animate(NaN,{x:0,z:0},0);assert.equal(root.children.length,0);assert.equal(d.status().verified,0);d.dispose();
});
test('creation/transition paint faults use bounded retry rather than repeating every frame, retire both canvases and structures',async()=>{
 const root=new THREE.Group(),a=load('11,-1');await prepareTimesSquareDisplays(a.t,a.member,m);
 let now=0,calls=0,canvases=[];const d=new TimesSquareDisplays(root,false,()=>{calls++;const c=stubCanvas();canvases.push(c);if(calls===2)c.getContext=()=>null;return c},()=>now);d.observe(a.t);
 const point={x:5700,z:-500};d.animate(0,point,1);assert.equal(root.children.length,0);assert.equal(calls,2);assert.equal(d.status().retrying,1);assert.ok(canvases.every(c=>c.width===1&&c.height===1));
 for(let i=0;i<35;i++){now+=50;d.animate(i/30,point,1)}assert.equal(calls,2);now=2001;d.animate(2.1,point,1);assert.equal(calls,4);assert.equal(root.children.length,1);assert.equal(d.status().retrying,0);
 const alive=[...d.active.values()][0];alive.plates[0].canvas.breakPaint();alive.plates[1].canvas.breakPaint();d.animate(14.1,point,1);assert.equal(root.children.length,0);assert.equal(d.status().retrying,1);
 now+=200;d.animate(15,point,1);assert.equal(calls,4);d.forget('11,-1');assert.equal(d.status().retrying,0);d.dispose();
});
test('native childadded revocation and reentrant animation cannot publish stale resource ownership',async()=>{
 const a=load('11,-1');await prepareTimesSquareDisplays(a.t,a.member,m);const point={x:5700,z:-500};
 for(const mode of ['forget','dispose']){
   const root=new THREE.Group(),canvases=[],retired=[];const d=new TimesSquareDisplays(root,false,()=>{const c=stubCanvas();canvases.push(c);return c});d.observe(a.t);
   root.addEventListener('childadded',e=>{
     const mesh=e.child,back=mesh.children[0],plates=[...new Set([mesh.material.map,mesh.material.emissiveMap])];
     for(const r of [mesh.geometry,mesh.material,back.geometry,back.material,...plates])r.addEventListener('dispose',()=>retired.push(r));
     d.animate(0,point,1);if(mode==='forget')d.forget('11,-1');else d.dispose();
   });
   d.animate(0,point,1);assert.equal(root.children.length,0);assert.equal(d.status().verified,0);assert.equal(d.status().active,0);assert.equal(d.status().retrying,0);assert.equal(canvases.length,2);assert.ok(canvases.every(c=>c.width===1&&c.height===1));assert.equal(retired.length,5);
   d.animate(1,point,1);assert.equal(canvases.length,2);d.dispose();
 }
});
test('native Three WGSL and GLSL node builders emit actual two-texture motion/crossfade and emissive shader graph (no device rendering)',()=>{
 for(const forceWebGL of [true,false]){
   const renderer=new WebGPURenderer({forceWebGL,canvas:{width:128,height:96,style:{},addEventListener(){},removeEventListener(){}}});
   renderer._bindings={getSharedBindGroup:g=>g};renderer.hasFeature=()=>false;
   const plates=[new THREE.CanvasTexture(stubCanvas()),new THREE.CanvasTexture(stubCanvas())];
   for(const t of plates)t.colorSpace=THREE.SRGBColorSpace;
   const {material,phase,blend,brightness}=makeTimesSquareScreenMaterial(plates,26,36,1);
   phase.value=1.2;blend.value=.35;brightness.value=4;
   const geometry=new THREE.PlaneGeometry(),mesh=new THREE.Mesh(geometry,material),scene=new THREE.Scene();scene.add(mesh);
   try{
     const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.camera=new THREE.PerspectiveCamera();builder.scene=scene;builder.build();
     const fs=builder.fragmentShader;
     assert.match(fs,/sin\s*\(/);assert.match(fs,/cos\s*\(/);assert.match(fs,/mix\s*\(/);assert.ok((fs.match(/texture(?:Sample|Load|Lod)?\s*\(/g)??[]).length>=2);
     assert.ok(fs.length>500);assert.equal(material.map,plates[0]);assert.equal(material.emissiveMap,plates[0]);
   }finally{geometry.dispose();material.dispose();for(const t of plates)t.dispose()}
 }
});
