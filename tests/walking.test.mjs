import assert from "node:assert/strict";
import test from "node:test";
import { travelScale, stick, walkingDelta } from "../src/rooms/walking.ts";

test("diagonals respect walking speed and partial input stays analog", () => {
  for (const f of [-1,0,1]) for (const s of [-1,0,1]) {
    if (f || s) assert.ok(Math.abs(Math.hypot(f,s)*travelScale(f,s)-2)<1e-8);
  }
  assert.equal(.25*travelScale(.25,0),.5);
});

test("drag response has a continuous dead zone, symmetric ramp and hard travel limit", () => {
  assert.ok(stick(-.09)===0 && stick(.1)===0);
  assert.ok(stick(.1001)<.001);
  assert.equal(stick(-.55),-stick(.55));
  assert.ok(stick(.55)>0 && stick(.55)<stick(.75));
  assert.equal(stick(3),1);
});

test("slow visible frames still walk without replaying hidden time",()=>{
  assert.equal(walkingDelta(1/60,false),1/60);
  for(const elapsed of [.25,.6,2]){
    assert.equal(walkingDelta(elapsed,false),.12);
    assert.equal(walkingDelta(elapsed,true),0);
  }
  assert.equal(walkingDelta(NaN,false),0);
});
