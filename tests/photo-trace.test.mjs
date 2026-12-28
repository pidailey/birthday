import test from "node:test";
import assert from "node:assert/strict";
import {AmbientLight,BoxGeometry,Color,DataTexture,DirectionalLight,Group,InstancedMesh,Matrix4,Mesh,MeshBasicMaterial,MeshPhysicalMaterial,MeshStandardMaterial,PerspectiveCamera,Scene,Texture} from "three";
import {traceProfile} from "../src/rooms/photo-trace-policy.ts";
import {snapshotTraceScene,traceSafeTexture} from "../src/rooms/photo-trace-scene.ts";
test("ray and path capture use true separate sample and bounce budgets",()=>{
 const ray=traceProfile("ray",4096,2160),path=traceProfile("path",4096,2160),phone=traceProfile("path",1080,2340,true);
 assert.equal(ray.bounces,2);assert.equal(ray.samples,8);assert.ok(path.samples>ray.samples&&path.bounces>ray.bounces);
 assert.equal(path.width,1920);assert.equal(phone.height,960);assert.ok(phone.maxBytes<path.maxBytes);
 const maximum=traceProfile("path",3840,2160,false,"maximum");assert.equal(maximum.width,3840);assert.equal(maximum.height,2160);
 assert.equal(maximum.bounces,12);assert.equal(maximum.samples,1024);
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
