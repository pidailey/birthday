import test from "node:test";
import assert from "node:assert/strict";
import {AmbientLight,BoxGeometry,CanvasTexture,Color,CubeTexture,DataTexture,DirectionalLight,Group,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshPhysicalMaterial,MeshStandardMaterial,PerspectiveCamera,Scene,SpotLight,Texture} from "three";
import {traceFence,TRACE_PROGRESS_TIMEOUT_MS} from "../src/rooms/photo-trace-fence.ts";
import {traceProfile} from "../src/rooms/photo-trace-policy.ts";
import {snapshotTraceScene,traceSafeTexture} from "../src/rooms/photo-trace-scene.ts";
test("ray and path capture use true separate sample and bounce budgets",()=>{
 const ray=traceProfile("ray",4096,2160),path=traceProfile("path",4096,2160),phone=traceProfile("path",1080,2340,true);
 assert.equal(ray.bounces,4);assert.equal(ray.samples,16);assert.ok(path.samples>ray.samples&&path.bounces>ray.bounces);
 assert.equal(path.width,1920);assert.equal(phone.height,960);assert.ok(phone.maxBytes<path.maxBytes);
 const maximum=traceProfile("path",3840,2160,false,"maximum");assert.equal(maximum.width,3840);assert.equal(maximum.height,2160);
 assert.equal(maximum.bounces,16);assert.equal(maximum.samples,1536);
 assert.equal(path.bounces,10);assert.equal(path.samples,192);
 assert.equal(phone.bounces,8);assert.equal(phone.samples,32);
 const mobileMaximum=traceProfile("path",1080,2340,true,"maximum");
 assert.equal(mobileMaximum.height,960);assert.equal(mobileMaximum.maxBytes,phone.maxBytes);
 assert.equal(mobileMaximum.bounces,14);assert.equal(mobileMaximum.samples,256);assert.ok(mobileMaximum.dispatch<=phone.dispatch);
 assert.ok(maximum.dispatch<65536&&path.dispatch<65536&&phone.dispatch<=16384);
 assert.ok(maximum.glossyFilter<path.glossyFilter&&maximum.indirectClamp>path.indirectClamp);
 assert.equal(traceProfile("ray",1080,2340,true).samples,8);
 assert.throws(()=>traceProfile("ray",NaN,200));assert.deepEqual([traceProfile("ray",32,40).width,traceProfile("ray",32,40).height],[32,40]);
});
test("snapshot copies visible triangles and instance colors, retains shared geometry once, excludes hidden/invisible helpers",()=>{
 const scene=new Scene(),g=new BoxGeometry(1,1,1),group=new Group(),mat=new MeshStandardMaterial({color:0xff8888});
 group.position.set(3,2,1);scene.add(group);const mesh=new Mesh(g,mat);group.add(mesh);
 const i=new InstancedMesh(g,mat,2);i.setMatrixAt(1,new Matrix4().makeTranslation(2,1,0));i.setColorAt(1,new Color(0x66bbff));group.add(i);
 const hidden=new Group();hidden.visible=false;hidden.add(new Mesh(g,mat));scene.add(hidden);
 scene.add(new Mesh(g,new MeshBasicMaterial({colorWrite:false})));
 const light=new DirectionalLight(0xffffff,2);light.target.position.set(4,1,0);group.add(light,light.target);
 const shot=snapshotTraceScene(scene,new PerspectiveCamera(),traceProfile("ray",640,360));
 try{
  assert.equal(shot.meshCount,2);assert.equal(shot.triangles,12);assert.equal(shot.instanceCount,3);
  const [m,j]=shot.world.children;assert.notEqual(m.geometry,g);assert.notEqual(m.geometry.index.array.buffer,g.index.array.buffer);
  assert.equal(m.geometry,j.geometry);assert.notEqual(j.instanceMatrix.array,i.instanceMatrix.array);assert.notEqual(j.instanceColor.array,i.instanceColor.array);
  assert.deepEqual(m.matrixWorld.elements.slice(12,15),[3,2,1]);assert.equal(j.count,2);
  assert.notEqual(m.material,mat);assert.notEqual(shot.world.children.find(x=>x.isDirectionalLight),light);
 }finally{shot.dispose();}
 assert.equal(g.index.count,36);assert.equal(group.children.length,4);
});
test("a scene that exceeds its budget is rejected rather than secretly removing walls or changing live meshes",()=>{
 const s=new Scene(),g=new BoxGeometry();s.add(new Mesh(g,new MeshStandardMaterial()));
 assert.throws(()=>snapshotTraceScene(s,new PerspectiveCamera(),{maxBytes:1,maxTriangles:500,maxInstances:5}),/exceeds/);
 assert.equal(s.children.length,1);assert.equal(g.index.count,36);
});

test("private, live and untrusted canvas textures are never sampled into traced reflections",()=>{
 const video=new Texture();video.isVideoTexture=true;
 const canvas=new Texture();canvas.isCanvasTexture=true;
 const blob=new Texture({src:"blob:local-private-media"});
 const rt=new Texture();rt.isRenderTargetTexture=true;
 const procedural=new DataTexture(new Uint8Array([255,255,255,255]),1,1);
 for(const t of [video,canvas,blob,rt])assert.equal(traceSafeTexture(t),false);
 assert.equal(traceSafeTexture(procedural),true);canvas.userData.traceSafeProcedural=true;assert.equal(traceSafeTexture(canvas),true);
 const world=new Scene(),screen=new Mesh(new BoxGeometry(),new MeshBasicMaterial({map:video,color:0xffffff}));world.add(screen);
 const shot=snapshotTraceScene(world,new PerspectiveCamera(),traceProfile("ray",320,200));
 try{const material=shot.world.children[0].material;assert.equal(material.map,null);assert.equal(material.emissiveMap,null);assert.equal(material.emissive.getHex(),0);}
 finally{shot.dispose();}
});

test("ray scenes retain the live ambient-light power without borrowing a private sky buffer",()=>{
 const scene=new Scene();scene.add(new Mesh(new BoxGeometry(),new MeshStandardMaterial()),new AmbientLight(0xff4020,.6));
 const shot=snapshotTraceScene(scene,new PerspectiveCamera(),traceProfile("ray",20,20));
 try{assert.ok(shot.world.environment?.isDataTexture);const d=shot.world.environment.image.data;assert.ok(d[0]>d[1]&&d[1]>d[2]);assert.equal(scene.environment,null);}
 finally{shot.dispose();}
});

test("authored vision glass uses transmission rays; privacy glass remains opaque and raster contact stamps are not solid walls",()=>{
 const geom=new BoxGeometry(),s=new Scene();
 for(const kind of ["vision","privacy"]){
  const m=new MeshPhysicalMaterial({ior:1.48,transparent:true,opacity:kind==="vision"?.145:.91,userData:{architecturalGlazing:true,glazing:kind}});
  s.add(new Mesh(geom,m));
 }
 s.add(new Mesh(geom,new MeshBasicMaterial({userData:{contactShadow:true}})));
 const shot=snapshotTraceScene(s,new PerspectiveCamera(),traceProfile("ray",48,32));
 try{assert.equal(shot.meshCount,2);const [v,p]=shot.world.children.map(m=>m.material);assert.ok(v.transmission>.8&&v.thickness>0);assert.equal(v.ior,1.48);assert.equal(p.transmission,0);assert.equal(p.opacity,1);}
 finally{shot.dispose();}
});

test("trace copies only the active instance prefix and never budgets empty pools",()=>{
 const g=new BoxGeometry(1,1,1),mat=new MeshStandardMaterial(),scene=new Scene();
 const active=new InstancedMesh(g,mat,1024);
 for(let i=0;i<3;i++){active.setMatrixAt(i,new Matrix4().makeTranslation(i,1,-2));active.setColorAt(i,new Color(i/3,.6,.7))}
 active.count=3;scene.add(active);
 const empty=new InstancedMesh(new BoxGeometry(1,1,1,20,20,20),mat,128);empty.count=0;scene.add(empty);
 const shot=snapshotTraceScene(scene,new PerspectiveCamera(),{maxBytes:2000,maxTriangles:12,maxInstances:3});
 try{
  assert.equal(shot.meshCount,1);assert.equal(shot.triangles,12);assert.equal(shot.instanceCount,3);
  const copy=shot.world.children[0];
  assert.equal(copy.instanceMatrix.array.byteLength,3*16*4);assert.equal(copy.instanceColor.array.byteLength,3*3*4);
  assert.deepEqual(copy.instanceMatrix.array,active.instanceMatrix.array.slice(0,48));
  assert.deepEqual(copy.instanceColor.array,active.instanceColor.array.slice(0,9));
  assert.notEqual(copy.instanceMatrix.array.buffer,active.instanceMatrix.array.buffer);
  assert.notEqual(copy.instanceColor.array.buffer,active.instanceColor.array.buffer);
  assert.equal(active.instanceMatrix.array.byteLength,1024*16*4);assert.equal(active.instanceColor.array.byteLength,1024*3*4);
 }finally{shot.dispose();g.dispose();empty.geometry.dispose();mat.dispose();active.dispose();empty.dispose()}
});
test("tracing budget covers every transferred PBR map and deduplicates shared maps",()=>{
 const one=new DataTexture(new Uint8Array(64*64*4),64,64),two=new DataTexture(new Uint8Array(64*64*4),64,64);
 const g=new BoxGeometry(1,1,1),material=new MeshPhysicalMaterial({thicknessMap:one,clearcoatRoughnessMap:one}),scene=new Scene();
 scene.add(new Mesh(g,material));
 const limits={maxBytes:12000,maxTriangles:12,maxInstances:1};
 const shot=snapshotTraceScene(scene,new PerspectiveCamera(),limits);
 try{
  assert.equal(shot.world.children[0].material.thicknessMap,one);
  assert.equal(shot.world.children[0].material.clearcoatRoughnessMap,one);
 }finally{shot.dispose()}
 material.clearcoatRoughnessMap=two;
 assert.throws(()=>snapshotTraceScene(scene,new PerspectiveCamera(),limits),/exceeds/);
 g.dispose();material.dispose();one.dispose();two.dispose();
});

test("geometry admission rejects byte, active-instance and posed-copy overflow before any source buffers are cloned",()=>{
 const scene=new Scene(),g=new BoxGeometry(),mat=new MeshStandardMaterial(),camera=new PerspectiveCamera();
 const first=new Mesh(g,mat),second=new Mesh(g,mat);
 scene.add(first,second);g.morphAttributes.position=[g.attributes.position.clone()];second.updateMorphTargets();
 second.morphTargetInfluences[0]=.25;
 let copies=0;const clone=g.clone.bind(g);g.clone=()=>{copies++;return clone()};
 try{
  assert.throws(()=>snapshotTraceScene(scene,camera,{maxBytes:100000,maxTriangles:12,maxInstances:100}),/exceeds/);
  assert.equal(copies,0,"posed copies must not miscount as shared immutable geometry");
  assert.throws(()=>snapshotTraceScene(scene,camera,{maxBytes:100,maxTriangles:100,maxInstances:100}),/exceeds/);
  assert.equal(copies,0);
  second.morphTargetInfluences[0]=0;
  const pool=new InstancedMesh(g,mat,40);pool.count=3;scene.add(pool);
  assert.throws(()=>snapshotTraceScene(scene,camera,{maxBytes:100000,maxTriangles:12,maxInstances:4}),/exceeds/);
  assert.equal(copies,0,"the active prefix counts toward admission even after other meshes");
  pool.dispose();scene.remove(pool);
  // Other layers and hidden geometry are still excluded exactly as before,
  // and ordinary immutable shared geometry is budgeted only once.
  const excluded=new Mesh(new BoxGeometry(1,1,1,8,8,8),mat);excluded.layers.set(2);scene.add(excluded);
  const shot=snapshotTraceScene(scene,camera,{maxBytes:100000,maxTriangles:12,maxInstances:2});
  try{assert.equal(shot.meshCount,2);assert.equal(shot.triangles,12);assert.equal(copies,1)}
  finally{shot.dispose();excluded.geometry.dispose();}
 }finally{g.dispose();mat.dispose();}
});

test("city-receiver-only raster spots cannot become unrestricted lights in a frozen photo trace",()=>{
 const scene=new Scene(),g=new BoxGeometry(),m=new MeshStandardMaterial(),parent=new Group(),camera=new PerspectiveCamera();
 scene.add(new Mesh(g,m),parent);parent.position.set(5,2,-3);
 const scoped=new SpotLight(0xffffff,7),ordinary=new SpotLight(0xff9944,2),explicitOrdinary=new SpotLight(0xffffff,3),sun=new DirectionalLight(0xffffff,1);
 scoped.name="city-scoped";ordinary.name="ordinary";explicitOrdinary.name="ordinary-marked-false";
 scoped.userData.cityStreetReceiverOnly=true;explicitOrdinary.userData.cityStreetReceiverOnly=false;
 scoped.position.set(0,9,0);ordinary.position.set(2,4,1);ordinary.target.position.set(3,0,2);
 parent.add(scoped,scoped.target,ordinary,ordinary.target,explicitOrdinary,explicitOrdinary.target,sun,sun.target);
 const shot=snapshotTraceScene(scene,camera,traceProfile("ray",320,200));
 try{
  const spots=shot.world.children.filter(o=>o.isSpotLight);
  assert.deepEqual(spots.map(s=>s.name),["ordinary","ordinary-marked-false"]);
  assert.notEqual(spots[0],ordinary);assert.equal(spots[0].intensity,2);
  assert.deepEqual(spots[0].matrixWorld.elements.slice(12,15),[7,6,-2]);
  assert.deepEqual(spots[0].target.matrixWorld.elements.slice(12,15),[8,2,-1]);
  assert.ok(shot.world.children.some(o=>o.isDirectionalLight));
  assert.equal(scoped.parent,parent);assert.equal(scoped.intensity,7);
 }finally{shot.dispose();g.dispose();m.dispose();for(const light of [scoped,ordinary,explicitOrdinary,sun])light.dispose()}
});

// Actual Three CanvasTexture and material ownership, with a controlled local
// 2D canvas stand-in for DOM-less native unit tests. The drawImage fixture
// writes exact RGBA bytes synchronously; no external media/browser needed.
class TraceFixtureCanvas{
 constructor(w=32,h=32){this._w=w;this._h=h;this.rgba=new Uint8ClampedArray(w*h*4)}
 get width(){return this._w}set width(v){this._w=v;this.rgba=new Uint8ClampedArray(this._w*this._h*4)}
 get height(){return this._h}set height(v){this._h=v;this.rgba=new Uint8ClampedArray(this._w*this._h*4)}
 getContext(kind){assert.equal(kind,"2d");return {drawImage:source=>{if(this.failDraw)throw Error("local LED copy failed");assert.notEqual(source,this);this.rgba.set(source.rgba)}}}
}
function withTraceCanvases(fn,failDraw=false){
 const oldDocument=globalThis.document,oldCanvas=globalThis.HTMLCanvasElement,created=[];
 globalThis.HTMLCanvasElement=TraceFixtureCanvas;
 globalThis.document={createElement(tag){assert.equal(tag,"canvas");const c=new TraceFixtureCanvas();c.failDraw=failDraw;created.push(c);return c}};
 try{return fn(created)}finally{if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;if(oldCanvas===undefined)delete globalThis.HTMLCanvasElement;else globalThis.HTMLCanvasElement=oldCanvas}
}
function authoredLED(w=32,h=32){
 const canvas=new TraceFixtureCanvas(w,h);
 for(let i=0;i<canvas.rgba.length;i++)canvas.rgba[i]=(i*47+9)%256;
 const texture=new CanvasTexture(canvas);
 texture.userData.traceFreezeCanvas=true;texture.colorSpace="srgb";texture.flipY=false;texture.anisotropy=4;
 texture.offset.set(.07,.08);texture.repeat.set(.8,.9);texture.rotation=.1;texture.updateMatrix();
 return {canvas,texture};
}
test("a dominant authored LED plate is copied exactly once, detached from live repaint and eviction, and owned through trace retirement",()=>withTraceCanvases(created=>{
 const led=authoredLED(),before=led.canvas.rgba.slice(),ordinary=new DataTexture(new Uint8Array([1,2,3,4]),1,1),g=new BoxGeometry(),scene=new Scene();
 // Even a mistakenly double-tagged LIVE mutable plate is not safe to borrow.
 led.texture.userData.traceSafeProcedural=true;
 assert.equal(traceSafeTexture(led.texture),false);
 const a=new MeshStandardMaterial({map:led.texture,emissiveMap:led.texture,emissive:0xffffff,emissiveIntensity:4.2,normalMap:ordinary,userData:{cityOriginalLed:true}});
 const b=new MeshStandardMaterial({map:led.texture,userData:{cityOriginalLed:true}});scene.add(new Mesh(g,a),new Mesh(g,b));
 const shot=snapshotTraceScene(scene,new PerspectiveCamera(),{maxBytes:100000,maxTriangles:12,maxInstances:2});
 try{
  const [one,two]=shot.world.children.map(mesh=>mesh.material),frozen=one.map;
  assert.equal(created.length,1);assert.ok(frozen.isCanvasTexture);assert.notEqual(frozen,led.texture);
  assert.notEqual(frozen.source,led.texture.source);assert.notEqual(frozen.image,led.canvas);assert.equal(frozen.image,created[0]);
  assert.equal(frozen,one.emissiveMap);assert.equal(frozen,two.map);assert.equal(one.normalMap,ordinary);
  assert.equal(one.emissiveIntensity,4.2);assert.equal(frozen.colorSpace,led.texture.colorSpace);assert.equal(frozen.flipY,false);assert.equal(frozen.anisotropy,4);
  assert.deepEqual(frozen.matrix.elements,led.texture.matrix.elements);assert.deepEqual(frozen.image.rgba,before);
  assert.equal(traceSafeTexture(frozen),true);assert.equal(frozen.userData.traceFreezeCanvas,undefined);
  led.canvas.rgba.fill(222);led.texture.needsUpdate=true;led.canvas.width=led.canvas.height=1;led.texture.dispose();
  assert.equal(frozen.image.width,32);assert.equal(frozen.image.height,32);assert.deepEqual(frozen.image.rgba,before);
  let cloneRetired=0,ordinaryRetired=0;frozen.addEventListener("dispose",()=>cloneRetired++);ordinary.addEventListener("dispose",()=>ordinaryRetired++);
  shot.dispose();shot.dispose();assert.equal(cloneRetired,1);assert.equal(ordinaryRetired,0);assert.equal(frozen.image.width,1);assert.equal(frozen.image.height,1);
 }finally{shot.dispose();g.dispose();a.dispose();b.dispose();ordinary.dispose()}
}));
test("authored LED budget is checked before each unique canvas allocation and failed admission retires earlier detached backing",()=>withTraceCanvases(created=>{
 const one=authoredLED(64,64),two=authoredLED(64,64),g=new BoxGeometry(),a=new MeshStandardMaterial({map:one.texture,emissiveMap:one.texture,userData:{cityOriginalLed:true}}),b=new MeshStandardMaterial({map:two.texture,userData:{cityOriginalLed:true}}),scene=new Scene();
 scene.add(new Mesh(g,a),new Mesh(g,b));
 const limits={maxBytes:12000,maxTriangles:12,maxInstances:2};
 try{
  assert.throws(()=>snapshotTraceScene(scene,new PerspectiveCamera(),{...limits,maxBytes:4000}),/exceeds/);
  assert.equal(created.length,0);
  assert.throws(()=>snapshotTraceScene(scene,new PerspectiveCamera(),limits),/exceeds/);
  assert.equal(created.length,1);assert.equal(created[0].width,1);assert.equal(created[0].height,1);
  assert.equal(one.canvas.width,64);assert.equal(two.canvas.width,64);
 }finally{g.dispose();a.dispose();b.dispose();one.texture.dispose();two.texture.dispose()}
}));
test("a failing local LED canvas copy retires detached backing and never falls through to tainted/live source",()=>withTraceCanvases(created=>{
 const led=authoredLED(),before=led.canvas.rgba.slice(),g=new BoxGeometry(),m=new MeshStandardMaterial({map:led.texture,userData:{cityOriginalLed:true}}),scene=new Scene();scene.add(new Mesh(g,m));
 try{
  assert.throws(()=>snapshotTraceScene(scene,new PerspectiveCamera(),{maxBytes:100000,maxTriangles:12,maxInstances:1}),/local LED copy failed/);
  assert.equal(created.length,1);assert.equal(created[0].width,1);assert.equal(created[0].height,1);assert.deepEqual(led.canvas.rgba,before);
 }finally{g.dispose();m.dispose();led.texture.dispose()}
},true));

test("an unmarked material cannot opt a mutable canvas into LED freeze; multiple admitted copies retire independently on a native disposal error",()=>withTraceCanvases(created=>{
 const one=authoredLED(),two=authoredLED(),g=new BoxGeometry(),scene=new Scene();
 const unknown=new MeshStandardMaterial({map:one.texture}),a=new MeshStandardMaterial({map:one.texture,userData:{cityOriginalLed:true}}),b=new MeshStandardMaterial({map:two.texture,userData:{cityOriginalLed:true}});
 scene.add(new Mesh(g,unknown),new Mesh(g,a),new Mesh(g,b));
 const shot=snapshotTraceScene(scene,new PerspectiveCamera(),{maxBytes:100000,maxTriangles:12,maxInstances:3});
 try{
  const [non,first,second]=shot.world.children.map(mesh=>mesh.material);assert.equal(non.map,null);assert.equal(created.length,2);
  const fault=Error("native frozen LED retire failure"),retired=[];
  first.map.addEventListener("dispose",()=>{retired.push("first");shot.dispose();throw fault});
  second.map.addEventListener("dispose",()=>retired.push("second"));
  assert.throws(()=>shot.dispose(),e=>e===fault);assert.deepEqual(retired,["first","second"]);assert.ok(created.every(c=>c.width===1&&c.height===1));
  shot.dispose();assert.deepEqual(retired,["first","second"]);
 }finally{shot.dispose();g.dispose();unknown.dispose();a.dispose();b.dispose();one.texture.dispose();two.texture.dispose()}
}));

test("trace preserves all supported authored BRDF lobes, along with private secondary-map exclusion",()=>{
 const map=new DataTexture(new Uint8Array(4),1,1),privateMap=new Texture({src:"blob:private-jpeg"}),external=new Texture({src:"https://example.test/private-device.jpg"});
 const m=new MeshPhysicalMaterial({color:0x453829,roughness:.24,clearcoat:.6,clearcoatRoughness:.14,clearcoatNormalMap:map,
  bumpMap:map,bumpScale:.022,sheen:.75,sheenColor:0xaaccee,sheenRoughness:.57,sheenColorMap:privateMap,sheenRoughnessMap:map,
  specularIntensity:.68,specularColor:0xffddaa,specularIntensityMap:external,specularColorMap:map,
  anisotropy:.7,anisotropyRotation:.6,anisotropyMap:map,iridescence:.4,iridescenceIOR:1.38,iridescenceThicknessMinimum:115,iridescenceThicknessMaximum:270,
  iridescenceMap:map,iridescenceThicknessMap:map,dispersion:.12,flatShading:true});
 m.clearcoatNormalScale.set(.3,.8);
 const scene=new Scene(),g=new BoxGeometry();scene.add(new Mesh(g,m));
 const shot=snapshotTraceScene(scene,new PerspectiveCamera(),traceProfile("path",640,360));
 try{
  const z=shot.world.children[0].material;
  for(const k of ["clearcoat","clearcoatRoughness","bumpScale","sheen","sheenRoughness","specularIntensity","anisotropy","anisotropyRotation","iridescence","iridescenceIOR","dispersion","flatShading"])assert.equal(z[k],m[k],k);
  assert.deepEqual(z.sheenColor,m.sheenColor);assert.deepEqual(z.specularColor,m.specularColor);
  assert.deepEqual(z.clearcoatNormalScale.toArray(),[.3,.8]);
  assert.equal(z.iridescenceThicknessMinimum,115);assert.equal(z.iridescenceThicknessMaximum,270);
  for(const k of ["clearcoatNormalMap","bumpMap","sheenRoughnessMap","specularColorMap","anisotropyMap","iridescenceMap","iridescenceThicknessMap"])assert.equal(z[k],map,k);
  assert.equal(z.sheenColorMap,null);assert.equal(z.specularIntensityMap,null);assert.equal(traceSafeTexture(external),false);
 }finally{shot.dispose();map.dispose();privateMap.dispose();external.dispose();m.dispose();g.dispose();}
});
test("trace budget includes actual resident float textures, environment and active instance arrays",()=>{
 const t=new DataTexture(new Float32Array(64*64*4),64,64),s=new Scene(),g=new BoxGeometry();
 const m=new MeshPhysicalMaterial({clearcoatNormalMap:t}),i=new InstancedMesh(g,m,10);s.add(i);
 assert.throws(()=>snapshotTraceScene(s,new PerspectiveCamera(),{maxBytes:16000,maxTriangles:50,maxInstances:10}),/exceeds/);
 m.clearcoatNormalMap=null;s.environment=t;
 assert.throws(()=>snapshotTraceScene(s,new PerspectiveCamera(),{maxBytes:16000,maxTriangles:50,maxInstances:10}),/exceeds/);
 s.environment=null;
 assert.throws(()=>snapshotTraceScene(s,new PerspectiveCamera(),{maxBytes:1200,maxTriangles:50,maxInstances:10}),/exceeds/);
 i.dispose();g.dispose();m.dispose();t.dispose();
});

test("six HDR cube faces count once per shared environment/background; an unverified or remote face rejects the entire texture",()=>{
 const faces=Array.from({length:6},()=>new DataTexture(new Float32Array(16*16*4),16,16)),cube=new CubeTexture(faces);
 const world=new Scene(),g=new BoxGeometry(),m=new MeshStandardMaterial();world.add(new Mesh(g,m));world.background=world.environment=cube;
 const camera=new PerspectiveCamera(),small={maxBytes:6000,maxTriangles:30,maxInstances:1},enough={...small,maxBytes:20000};
 try{
  assert.equal(traceSafeTexture(cube),true);
  assert.throws(()=>snapshotTraceScene(world,camera,small),/exceeds/);
  const shot=snapshotTraceScene(world,camera,enough);
  try{assert.equal(shot.world.environment,cube);assert.equal(shot.world.background,cube)}finally{shot.dispose()}
  cube.images=[...faces.slice(0,-1),{src:"https://example.test/private-sky.jpg"}];assert.equal(traceSafeTexture(cube),false);
  cube.images=[...faces.slice(0,-1),new Texture({src:"blob:private"})];assert.equal(traceSafeTexture(cube),false);
 }finally{for(const f of faces)f.dispose();cube.dispose();g.dispose();m.dispose()}
});

test("compute fences make backpressure explicit, preserve cold-kernel grace and promptly report real loss or cancellation",async()=>{
 const never=new Promise(()=>{});assert.equal(TRACE_PROGRESS_TIMEOUT_MS,600000);
 const live=new AbortController(),lost=Error("device lost");let submitted=0,painted=false,finish;
 const delayed={onSubmittedWorkDone:()=>{submitted++;return new Promise(resolve=>{finish=resolve})}};
 const waiting=traceFence(delayed,live.signal).then(()=>{painted=true});
 await Promise.resolve();assert.equal(submitted,1);assert.equal(painted,false);
 finish();await waiting;assert.equal(painted,true);
 await assert.rejects(traceFence({onSubmittedWorkDone:()=>Promise.reject(lost)},live.signal),err=>err===lost);
 const job=traceFence({onSubmittedWorkDone:()=>never},live.signal);live.abort();await assert.rejects(job,{name:"AbortError"});
 await assert.rejects(traceFence({onSubmittedWorkDone:()=>never},new AbortController().signal,5),/Trace timed out/);
});
