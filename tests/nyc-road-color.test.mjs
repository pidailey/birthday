import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {applyCityAtmosphere} from "../src/nyc/weather.ts";
import {createDaylight} from "../src/rooms/mansion/daylight.ts";

// This pins the source-specific dry road multiplier. The matched Charles
// Street screenshot at 37e7f8 was warm/tan with the previous neutral
// multiplier; the original baseline's calibrated blue-gray multiplier
// compensated the intrinsically warm source texture. Rendering, exposure
// and shadow appearance remain separate browser QA measurements.
test("road albedo retains neutral-asphalt calibration independent of sky, wet shader retains dry material calibration",()=>{
  const names="brick brick2 stone stone2 glass glass2 closeGlass closeLit streetLampGlow streetLightPool road walkway driveway water".split(" ");
  const m=Object.fromEntries(names.map(key=>[key,new THREE.MeshStandardMaterial()]));
  const day=createDaylight()(0,new Date(2026,5,21,14));
  const clear={condition:"clear",time:"day"},night={condition:"clear",time:"night"};
  applyCityAtmosphere(m,clear,day,0);
  assert.equal(m.road.color.getHex(),0x586e87);
  assert.equal(m.walkway.color.getHex(),0xe0ded8);
  const road=m.road.color.clone(),walk=m.walkway.color.clone(),dryRough=m.road.roughness;
  applyCityAtmosphere(m,night,day,0);
  assert.ok(m.road.color.equals(road),"surface albedo does not switch with weather or solar tint");
  applyCityAtmosphere(m,{condition:"rain",time:"day"},day,1);
  assert.ok(m.road.color.equals(road)&&m.walkway.color.equals(walk));
  assert.equal(m.road.roughness,dryRough,"wet spatial shading owns the local roughness response");
  applyCityAtmosphere(m,clear,day,0);
  assert.ok(m.road.color.equals(road)&&m.road.roughness===dryRough);
  for(const material of Object.values(m))material.dispose();
});
