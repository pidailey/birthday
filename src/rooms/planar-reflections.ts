import {HalfFloatType,LinearFilter,LinearSRGBColorSpace,Matrix3,Matrix4,Mesh,PerspectiveCamera,Plane,Raycaster,RenderTarget,Vector2,Vector3,Vector4,WebGPUCoordinateSystem,type Camera,type InstancedMesh,type Intersection,type Object3D,type Scene} from "three";
import type {MeshStandardNodeMaterial,WebGPURenderer} from "three/webgpu";
import {PLANAR,planarBudget,planarScore,type PlanarKind} from "./planar-policy.ts";
import {bindPlanarSurface,clearPlanarSurface,planarKind} from "./planar-surface.ts";
import {createPlanarPickBounds} from "./planar-pick-bounds.ts";

const samples=[[0,-.08,1.24],[0,-.55,1.05],[-.46,-.25,.92],[.46,-.25,.92],[0,.22,.86]] as const;
const hitMaterial=(mesh:Mesh,index:number)=>(Array.isArray(mesh.material)?mesh.material[index]:mesh.material) as MeshStandardNodeMaterial;
const reflectedPoint=(out:Vector3,point:Vector3,n:Vector3,c:number)=>out.copy(point).addScaledVector(n,-2*(n.dot(point)+c));

// Reflection is scheduled explicitly before the main draw, never from a draw
// callback: shadow cameras, photo targets and the mirror cannot recurse.
export function createPlanarReflections(renderer:WebGPURenderer,scene:Scene,camera:Camera,mobile:boolean){
 const mirror=new PerspectiveCamera(),plane=new Plane(),planeCamera=new Plane(),q=new Vector4(),clip=new Vector4(),equation=new Vector4(),vp=new Matrix4();
 const eye=new Vector3(),aim=new Vector3(),sourceUp=new Vector3(),mirroredAim=new Vector3(),normal=new Vector3(),normalMatrix=new Matrix3();
 const instance=new Matrix4(),world=new Matrix4(),size=new Vector2(),probe=new Vector2(),ray=new Raycaster();
 const bounds=createPlanarPickBounds(),hits:Intersection[]=[],terrain:Intersection[]=[];const receivers:Mesh[]=[],land:Mesh[]=[];
 const lastEye=new Vector3(),lastDir=new Vector3(),look=new Vector3();let scale=0,offsetX=0,offsetY=0;
 let targets:RenderTarget[] = [],front=-1,nextPick=0,nextDraw=0,active=false,kind:PlanarKind|undefined;
 let captureCount=0,pickingCount=0,failed=false,inside=false,chosen:Mesh|undefined,keepUntil=0;
 const report=(mode:string)=>{const canvas=renderer.domElement;if(canvas?.dataset&&canvas.dataset.planarReflection!==mode)canvas.dataset.planarReflection=mode};
 const on=()=>{for(let p:Object3D|null=chosen??null;p;p=p.parent){if(!p.visible)return false;if(p===scene)return true}return false};
 function pick(){
   ++pickingCount;receivers.length=land.length=0;
   scene.traverseVisible(object=>{
     const m=object as Mesh;if(!m.isMesh||!m.geometry?.attributes.position||!m.layers.test(camera.layers))return;
     const material=m.material as MeshStandardNodeMaterial|MeshStandardNodeMaterial[];
     if(Array.isArray(material)){
       if(material.some(v=>v.userData.planarLand))land.push(m);if(material.some(v=>!!planarKind(v)))receivers.push(m);
     }else{
       if(material.userData.planarLand)land.push(m);if(planarKind(material))receivers.push(m);
     }
   });
   // Filter by each mesh's bounding sphere before triangle intersection;
   // only a handful of rays at 4 Hz, not a readback or scene-wide raycast
   // each frame. Never choose the water sheet underneath Manhattan terrain.
   camera.getWorldPosition(eye);bounds.begin(eye);
   let best=-1,old=chosen;chosen=undefined;kind=undefined;ray.near=PLANAR.near;
   for(const [px,py,weight] of samples){
     ray.far=PLANAR.riverRange;ray.setFromCamera(probe.set(px,py),camera);
     hits.length=0;
     for(const m of receivers)if(bounds.intersects(m,ray))m.raycast(ray,hits);
     hits.sort((a,b)=>a.distance-b.distance);
     for(const h of hits){
       if(!h.face||h.distance>ray.far)continue;
       const m=h.object as Mesh,material=hitMaterial(m,h.face.materialIndex),k=material&&planarKind(material);
       if(!k)continue;
       if((m as InstancedMesh).isInstancedMesh&&h.instanceId!==undefined){
         (m as InstancedMesh).getMatrixAt(h.instanceId,instance);world.multiplyMatrices(m.matrixWorld,instance);
       }else world.copy(m.matrixWorld);
       normal.copy(h.face.normal).applyNormalMatrix(normalMatrix.getNormalMatrix(world));
       const score=planarScore(k,h.distance,normal.y,weight)*(m===old?1.07:1);
       if(score<0)continue;
       if(k==="river"){
         terrain.length=0;ray.far=h.distance-.025;
         for(const ground of land)if(bounds.intersects(ground,ray)){ground.raycast(ray,terrain);if(terrain.length)break}
         ray.far=PLANAR.riverRange;if(terrain.length)break;
       }
       if(score>best){
         best=score;if(normal.dot(aim.subVectors(eye,h.point))<0)normal.negate();
         plane.setFromNormalAndCoplanarPoint(normal,h.point);chosen=m;kind=k;
       }
       break;
     }
   }
   receivers.length=land.length=hits.length=0;
 }
 function prepare(){
   const cam=camera as PerspectiveCamera;if(!cam.isPerspectiveCamera||renderer.reversedDepthBuffer)return false;
   cam.getWorldPosition(eye);
   // The inspected plane can move behind the camera between two picks.
   if(plane.distanceToPoint(eye)<PLANAR.near)return false;
   reflectedPoint(mirror.position,eye,plane.normal,plane.constant);
   cam.getWorldDirection(aim);aim.add(eye);reflectedPoint(mirroredAim,aim,plane.normal,plane.constant);
   sourceUp.setFromMatrixColumn(cam.matrixWorld,1).normalize();mirror.up.copy(sourceUp.reflect(plane.normal));
   mirror.coordinateSystem=renderer.coordinateSystem;mirror.near=cam.near;mirror.far=cam.far;mirror.layers.mask=cam.layers.mask;
   mirror.lookAt(mirroredAim);mirror.updateMatrixWorld();
   mirror.projectionMatrix.copy(cam.projectionMatrix);
   const p=mirror.projectionMatrix.elements;p[8]*=-1;p[12]*=-1;
   planeCamera.copy(plane);planeCamera.constant-=PLANAR.clipBias;planeCamera.applyMatrix4(mirror.matrixWorldInverse);
   clip.set(planeCamera.normal.x,planeCamera.normal.y,planeCamera.normal.z,planeCamera.constant);
   const webgpu=renderer.coordinateSystem===WebGPUCoordinateSystem;
   q.set(clip.x>=0?1:-1,clip.y>=0?1:-1,1,1).applyMatrix4(mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert());
   const den=clip.dot(q);if(!Number.isFinite(den)||den<=.0001)return false;
   clip.multiplyScalar((webgpu?1:2)/den);
   // Near NDC is zero on WebGPU, minus one on WebGL2.
   const row=webgpu?0:1;
   p[2]=clip.x-row*p[3];p[6]=clip.y-row*p[7];p[10]=clip.z-row*p[11];p[14]=clip.w-row*p[15];
   mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
   equation.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
   return true;
 }
 function ensureTargets(budget:ReturnType<typeof planarBudget>){
   if(failed||targets.length)return;
   // Own each successful allocation before initializing the next. A partly
   // created pair must remain reachable for the same failure cleanup as a
   // fully rendered pair.
   for(let i=0;i<2;i++){
     const t=new RenderTarget(budget.width,budget.height,{type:HalfFloatType,depthBuffer:true,samples:0,minFilter:LinearFilter,magFilter:LinearFilter});
     targets.push(t);
     t.texture.name="Local planar radiance "+i;t.texture.colorSpace=LinearSRGBColorSpace;t.texture.generateMipmaps=false;
   }
 }
 function releaseTargets(){
   const retiring=targets;targets=[];front=-1;
   // Clear live ownership first. A backend listener may throw or reenter
   // while being disposed, particularly when a WebGPU device was lost.
   // Never keep/reuse its old target, and always retire the second buffer.
   try{clearPlanarSurface()}catch(error){failed=true;console.warn("Detaching planar surface after renderer loss",error)}
   for(const t of retiring)try{t.dispose()}catch(error){failed=true;console.warn("Disposing planar target after renderer loss",error)}
 }
 function reset(){
   active=false;kind=chosen=undefined;nextPick=nextDraw=keepUntil=0;
   releaseTargets();report(failed?"unavailable":"off");
 }
 function update(now:number,enabled:boolean){
   if(inside||failed)return;
   if(!enabled){if(active)reset();return}
   if(!Number.isFinite(now))return;
   if(!active){scene.updateMatrixWorld();active=true}
   camera.updateWorldMatrix(true,false);camera.getWorldPosition(eye);camera.getWorldDirection(look);
   const pe=camera.projectionMatrix.elements;
   // Photo lenses, tiled shots and teleports must not reuse the old viewpoint.
   if(scale!==pe[5]||offsetX!==pe[8]||offsetY!==pe[9]||eye.distanceToSquared(lastEye)>4||look.dot(lastDir)<.76){nextPick=nextDraw=0}
   if(now>=nextPick){nextPick=now+PLANAR.pickMs;scale=pe[5];offsetX=pe[8];offsetY=pe[9];lastEye.copy(eye);lastDir.copy(look);const last=chosen;pick();if(chosen!==last)nextDraw=0;}
   if(!on()||!kind){
     clearPlanarSurface();if(targets.length&&now>=keepUntil)releaseTargets();report(failed?"unavailable":"probe");return;
   }
   keepUntil=now+4500;
   if(now<nextDraw)return;
   renderer.getDrawingBufferSize(size);const budget=planarBudget(size.x,size.y,mobile);nextDraw=now+budget.interval;
   if(!prepare()){clearPlanarSurface();report("probe");return}
   const targetBefore=renderer.getRenderTarget(),mrt=renderer.getMRT(),auto=renderer.autoClear;
   const face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel();
   inside=true;clearPlanarSurface();
   try{
     ensureTargets(budget);
     const index=front===0?1:0,t=targets[index];t.setSize(budget.width,budget.height);
     renderer.setMRT(null);renderer.setRenderTarget(t);renderer.autoClear=true;
     renderer.render(scene,mirror);
     front=index;bindPlanarSurface(t.texture,vp,equation);++captureCount;report(kind);
   }catch(error){failed=true;reset();report("unavailable");console.warn("Local planar reflection unavailable; retaining probe reflections",error)}
   finally{renderer.setRenderTarget(targetBefore,face,level);renderer.setMRT(mrt);renderer.autoClear=auto;inside=false}
 }
 // Malformed streamed geometry or a transient device failure must not stop
 // the primary camera; renderer recovery creates an independent controller.
 function guarded(now:number,enabled:boolean){
   try{update(now,enabled)}catch(error){failed=true;inside=false;reset();report("unavailable");console.warn("Planar capture skipped",error)}
 }
 return {update:guarded,dispose:reset,status:()=>({captures:captureCount,picks:pickingCount,kind:kind??null,targets:targets.length,failed})};
}
