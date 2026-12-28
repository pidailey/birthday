
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {copyRoomProjection,roomProjectionReversedDepth} from '../src/rooms/camera-projection.ts';

function roomCamera(convention){
 const camera=new THREE.PerspectiveCamera(63,1.5,.1,5500);
 camera.coordinateSystem=convention;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);return camera;
}
function frustumOf(camera,explicit=true){
 const viewProjection=new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),f=new THREE.Frustum();
 return explicit?f.setFromProjectionMatrix(viewProjection,camera.coordinateSystem,roomProjectionReversedDepth(camera)):f.setFromProjectionMatrix(viewProjection);
}
test('actual Three r187 native WebGPU clip-space admission differs from the old implicit WebGL convention',()=>{
 const source=roomCamera(THREE.WebGPUCoordinateSystem),local=new THREE.PerspectiveCamera(),studio=new THREE.PerspectiveCamera();
 copyRoomProjection(local,source);copyRoomProjection(studio,local);studio.updateMatrixWorld(true);
 assert.equal(studio.coordinateSystem,THREE.WebGPUCoordinateSystem);
 assert.deepEqual(studio.projectionMatrix.elements,source.projectionMatrix.elements);
 assert.deepEqual(studio.projectionMatrixInverse.elements,source.projectionMatrixInverse.elements);
 // A small dynamic canvas wholly between the old incorrect near plane
 // and the actual native camera near plane. It must not schedule uploads.
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(.008,.008));mesh.position.set(0,0,-.075);mesh.updateMatrixWorld(true);
 assert.equal(frustumOf(studio,false).intersectsObject(mesh),true,'old implicit WebGL path admits clipped native canvas');
 assert.equal(frustumOf(studio,true).intersectsObject(mesh),false,'native near clip excludes it');
 mesh.position.z=-.2;mesh.updateMatrixWorld(true);
 assert.equal(frustumOf(studio,true).intersectsObject(mesh),true);
 mesh.geometry.dispose();mesh.material.dispose();
});
test('WebGL desktop explicit convention has exactly the old culling results and proxies refresh after backend/FOV changes',()=>{
 const source=roomCamera(THREE.WebGPUCoordinateSystem),local=new THREE.PerspectiveCamera(),studio=new THREE.PerspectiveCamera();
 copyRoomProjection(local,source);copyRoomProjection(studio,local);
 source.coordinateSystem=THREE.WebGLCoordinateSystem;source.fov=49;source.updateProjectionMatrix();
 copyRoomProjection(local,source);copyRoomProjection(studio,local);studio.updateMatrixWorld(true);
 assert.equal(studio.coordinateSystem,THREE.WebGLCoordinateSystem);
 assert.deepEqual(studio.projectionMatrixInverse.elements,source.projectionMatrixInverse.elements);
 const old=frustumOf(studio,false),correct=frustumOf(studio,true);
 for(const x of [-3,-.1,0,.1,3])for(const y of [-1,0,1])for(const z of [-.05,-.075,-.1,-.25,-2,-100,1]){
  const v=new THREE.Vector3(x,y,z);assert.equal(old.containsPoint(v),correct.containsPoint(v));
 }
});
test('CPU proxy preserves renderer-owned reversed-depth convention without writing a private Three field',()=>{
 const source=roomCamera(THREE.WebGPUCoordinateSystem),local=new THREE.PerspectiveCamera(),studio=new THREE.PerspectiveCamera();
 // A synthetic renderer-owned camera provides the same documented getter.
 Object.defineProperty(source,'reversedDepth',{get:()=>true});source.updateProjectionMatrix();
 copyRoomProjection(local,source);copyRoomProjection(studio,local);studio.updateMatrixWorld(true);
 assert.equal(studio.reversedDepth,false);
 assert.equal(roomProjectionReversedDepth(studio),true);
 assert.deepEqual(studio.projectionMatrix.elements,source.projectionMatrix.elements);
 assert.equal(frustumOf(studio).containsPoint(new THREE.Vector3(0,0,-.2)),true);
 assert.equal(frustumOf(studio).containsPoint(new THREE.Vector3(0,0,-.075)),false);
});
test('live House-to-auditorium-to-studio proxy chain and actual canvas visibility use one convention',()=>{
 const source=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
 assert.match(source('house.ts'),/copyRoomProjection\(localCamera,camera\)/);
 assert.match(source('rooms/auditorium/index.ts'),/copyRoomProjection\(studioCamera,camera\)/);
 const studio=source('rooms/auditorium/studio/scene.ts');
 assert.match(studio,/frustum.setFromProjectionMatrix\(projection,cam.coordinateSystem,roomProjectionReversedDepth\(cam\)\)/);
 assert.match(studio,/frustum.intersectsObject\(driveMesh\)/);
 assert.match(studio,/frustum.intersectsObject\(surface\)/);
});
