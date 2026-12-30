import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {WORLD_ROOMS,RETIRED_ESTATE_ROOMS} from "../src/rooms/index.ts";
import {gardenSuite} from "../src/rooms/mansion/rooms/garden-suite.ts";
import {silkSuite} from "../src/rooms/mansion/rooms/silk-suite.ts";
import {westGuest} from "../src/rooms/mansion/rooms/west-guest.ts";
import {eastGuest} from "../src/rooms/mansion/rooms/east-guest.ts";
const {rooms}=JSON.parse(readFileSync(new URL("../scripts/world-regression-cases.json",import.meta.url)));
const cases=new Map(rooms.map(room=>[room.id,room]));

test("all registered rooms have unique cold/warm fixtures or a documented service entrance",()=>{
 assert.equal(cases.size,rooms.length);
 for(const id of RETIRED_ESTATE_ROOMS)assert.ok(!cases.has(id),id);
 for(const id of WORLD_ROOMS){
  const room=cases.get(id);
  assert.ok(room?.warm,id);
  assert.ok(room.cold||id==="speaker-gallery",id);
 }
});

test("suite cold seeds are interior and warm approach starts beyond their registered bounds",()=>{
 const bounds={L2:gardenSuite,L3:silkSuite,L4:westGuest,L5:eastGuest};
 const inside=(box,point)=>point.x>box.x1&&point.x<box.x2&&point.z>box.z1&&point.z<box.z2;
 for(const [id,box] of Object.entries(bounds)){
  const {cold,warm}=cases.get(id);
  assert.ok(inside(box,cold),id+" cold");
  assert.equal(inside(box,warm.save),false,id+" approach");
  // Pure route direction sanity: the approach's heading must point through
  // the correct wall. Actual traversal/collisions are checked in browser.
  const yaw=warm.save.yaw,dirs={w:[0,1],s:[0,-1],d:[1,0],a:[-1,0]};
  const [side,forward]=dirs[warm.key];
  const next={x:warm.save.x+3*(-Math.sin(yaw)*forward+Math.cos(yaw)*side),z:warm.save.z+3*(-Math.cos(yaw)*forward-Math.sin(yaw)*side)};
  assert.ok(inside(box,next),id+" route heading");
 }
});
