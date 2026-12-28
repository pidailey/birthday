import test from "node:test";
import assert from "node:assert/strict";
import {BoxGeometry,InstancedMesh,Mesh,MeshStandardMaterial,Raycaster,Vector3} from "three";
import {createPlanarPickBounds} from "../src/rooms/planar-pick-bounds.ts";
import {planarBudget,planarScore} from "../src/rooms/planar-policy.ts";
test("planar captures have finite, aspect-preserving bounded targets",()=>{
 assert.deepEqual(planarBudget(3840,2160,false),{width:896,height:504,interval:72});
 assert.deepEqual(planarBudget(1280,720,true),{width:320,height:180,interval:180});
 assert.equal(planarBudget(0,NaN,false).width,1);assert.equal(planarBudget(0,NaN,false).height,1);
 assert.equal(planarBudget(390,844,true).height,295);
});
test("select water tops and true glass faces, not rails or other storeys",()=>{
 assert.ok(planarScore("water",3,1,1)>planarScore("river",12,1,1));
 assert.ok(planarScore("glass",5,0,1)>0);
 for(const args of [["puddle",4,.4,1],["glass",9,1,1],["glass",45,0,1],["water",.01,1,1],["water",NaN,1,1]])assert.equal(planarScore(...args),-1);
});

test("one physical pick transforms each receiver bound once, but its exact current ray and far plane still apply",()=>{
 const geometry=new BoxGeometry(1,1,1),material=new MeshStandardMaterial();
 const mesh=new Mesh(geometry,material);
 mesh.position.set(0,0,-10);mesh.updateMatrixWorld();
 const matrix=mesh.matrixWorld;let reads=0;
 Object.defineProperty(mesh,"matrixWorld",{get(){reads++;return matrix}});
 const eye=new Vector3(),ray=new Raycaster(eye,new Vector3(0,0,-1),0,25),bounds=createPlanarPickBounds();
 bounds.begin(eye);
 for(let i=0;i<5;i++)assert.equal(bounds.intersects(mesh,ray),true);
 assert.equal(reads,1);
 ray.far=8;assert.equal(bounds.intersects(mesh,ray),false);
 ray.far=25;ray.ray.direction.set(1,0,0);assert.equal(bounds.intersects(mesh,ray),false);
 matrix.makeTranslation(10,0,0);
 bounds.begin(eye);assert.equal(bounds.intersects(mesh,ray),true);assert.equal(reads,2);
 const inst=new InstancedMesh(geometry,material,2);
 inst.setMatrixAt(0,matrix.makeTranslation(10,0,0));inst.setMatrixAt(1,matrix.makeTranslation(12,0,0));
 inst.updateMatrixWorld();bounds.begin(eye);assert.equal(bounds.intersects(inst,ray),true);
 ray.far=6;assert.equal(bounds.intersects(inst,ray),false);
 inst.dispose();geometry.dispose();material.dispose();
});
