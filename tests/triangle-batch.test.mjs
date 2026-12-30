import {test} from "node:test";
import assert from "node:assert/strict";
import {BufferGeometry,Float32BufferAttribute} from "three";
import {finishTriangles} from "../src/nyc/triangle-batch.ts";

test("streamed triangles match stock normals and culling, including degenerate and indexed input",()=>{
  const positions=[0,0,0,0,0,0,0,0,0];
  for(let i=0;i<18000;i++)positions.push(Math.sin(i*139.7)*i/37);
  const source=new BufferGeometry().setAttribute("position",new Float32BufferAttribute(positions,3));
  for(const indexed of [false,true]){
    if(indexed)source.setIndex([0,4,7,4,5,6]);
    const expected=source.clone(),actual=source.clone();
    expected.computeVertexNormals();expected.computeBoundingSphere();
    finishTriangles(actual);
    assert.deepEqual(actual.attributes.normal.array,expected.attributes.normal.array);
    assert.deepEqual(actual.boundingSphere,expected.boundingSphere);
    assert.deepEqual(actual.attributes.position.array,source.attributes.position.array);
  }
});
