import test from "node:test";
import assert from "node:assert/strict";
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
