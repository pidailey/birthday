import test from "node:test";
import assert from "node:assert/strict";
import {Group,Mesh,MeshStandardMaterial} from "three";
import {scopeRoomProbes,probeScope,receivesProbe} from "../src/rooms/mansion/probe-scope.ts";
import {LIGHT_LAYERS} from "../src/rooms/mansion/light-fixtures.ts";
import {ViewWorkBudget} from "../src/nyc/stream-budget.ts";

test("opaque finishes only bind local fields, shared lift finishes retain the full shader",()=>{
  const estate=new Group(),cinema=new Group(),lift=new Group();
  const [floor,wall,shared]=Array.from({length:3},()=>new MeshStandardMaterial());
  estate.add(new Mesh(undefined,[floor,shared]));
  cinema.add(new Mesh(undefined,wall));
  lift.add(new Mesh(undefined,shared));
  const original=shared.customProgramCacheKey();
  scopeRoomProbes(estate,cinema,[lift]);
  const layers=m=>LIGHT_LAYERS.filter(layer=>receivesProbe(probeScope(m),layer));
  assert.deepEqual(layers(floor),["fixed","bedroom","foyerCove"]);
  assert.deepEqual(layers(wall),["fixed","studioCeiling","studioStrip","screen","hallPendant"]);
  assert.deepEqual(layers(shared),LIGHT_LAYERS);
  assert.equal(shared.customProgramCacheKey(),original);
  assert.equal(new Set([floor,wall,shared].map(m=>m.customProgramCacheKey())).size,3);
  for(const m of [floor,wall])assert.ok(m.depthWrite&&m.depthTest&&!m.transparent&&m.opacity===1);
});

test("turning reduces streaming time without stopping work, and resting restores it",()=>{
  const b=new ViewWorkBudget();
  b.observe({x:0,z:-1},0);
  assert.equal(b.slice(0,false),3.5);
  b.observe({x:1,z:0},16);
  assert.equal(b.slice(16,false),1);
  b.observe({x:0,z:1},150);
  assert.equal(b.slice(230,false),1);
  b.observe({x:.001,z:1},320);
  assert.equal(b.slice(331,false),3.5);
  assert.equal(b.slice(331,true),3);
});
