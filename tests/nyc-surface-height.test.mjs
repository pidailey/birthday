import test from "node:test";
import assert from "node:assert/strict";
import {BufferGeometry,Float32BufferAttribute,Group,Mesh} from "three";
import {renderedRoadHeight} from "../src/nyc/surface-height.ts";
import {groundSampler} from "../src/nyc/street-dressing.ts";

const plane=y=>new Float32BufferAttribute([1,y,1, 9,y,1, 1,y,9],3);
test("parking, pedestrians and pavement share a geometry index until positions change",()=>{
  const g=new BufferGeometry().setAttribute("position",plane(3));
  const mesh=new Mesh(g),group=new Group();
  mesh.name="Recorded streets";group.add(mesh);
  const old=renderedRoadHeight(g);
  assert.equal(renderedRoadHeight(g),old);
  assert.equal(old(2,2),3);
  assert.equal(groundSampler(group,()=>0,true)("road",2,2),3);
  g.translate(32,2,0);
  const moved=renderedRoadHeight(g);
  assert.notEqual(moved,old);
  assert.equal(moved(2,2),null);
  assert.equal(moved(34,2),5);
  g.setAttribute("position",plane(7));
  assert.equal(groundSampler(group,()=>0,true)("road",2,2),7);
  assert.equal(renderedRoadHeight(g)(NaN,1),null);
  g.dispose();mesh.material.dispose();
});
test("index replacement and in-place index edits invalidate cached support",()=>{
  const g=new BufferGeometry().setAttribute("position",new Float32BufferAttribute([
    ...plane(2).array,33,4,1,41,4,1,33,4,9],3)).setIndex([0,1,2]);
  assert.equal(renderedRoadHeight(g)(2,2),2);
  g.setIndex([3,4,5]);
  assert.equal(renderedRoadHeight(g)(2,2),null);
  g.index.array.set([0,1,2]);g.index.needsUpdate=true;
  assert.equal(renderedRoadHeight(g)(2,2),2);
  g.dispose();
});
