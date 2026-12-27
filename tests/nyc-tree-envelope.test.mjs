import test from "node:test";
import assert from "node:assert/strict";
import {expandCrownAxis,stretchCrownPoint} from "../src/nyc/tree-envelope.ts";

test("a wall-clipped crown can grow parallel to the wall without any sampled envelope point penetrating it",()=>{
 const clear=(x,z,r)=>x+r<2&&x-r> -2;
 const shape=expandCrownAxis(0,0,1.2,3,0,clear);
 assert.ok(shape);assert.ok(shape.major>1.2&&shape.major*shape.minor>1.2**2);
 assert.deepEqual(stretchCrownPoint(0,0,0,0,shape),{x:0,z:0});
 for(let i=0;i<360;i++)for(let k=0;k<=10;k++){
  const a=i*Math.PI/180,r=shape.minor*1.53*k/10;
  const q=stretchCrownPoint(r*Math.cos(a),r*Math.sin(a),0,0,shape);
  assert.ok(clear(q.x,q.z,0));
 }
 assert.equal(expandCrownAxis(0,0,1.2,3,0,()=>false),null);
 assert.equal(expandCrownAxis(0,0,1.2,1.3,0,()=>true),null);
});
