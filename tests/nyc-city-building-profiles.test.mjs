import test from "node:test";
import assert from "node:assert/strict";
import {cityBuildingProfile as profile,cityBuildingProfileFromTile,cityProfileMetrics} from "../src/nyc/facade-architecture/city-building-profile.ts";
import {CITY_WALL_SLOTS} from "../src/nyc/facade-architecture/city-profile-grammar.ts";
const rec=(profile,floorHint=null)=>({profile,floorHint,qualified:true,bands:3,bays:[2,3,2,3],
  window:{left:.2,right:.8,bottom:.2,top:.8}});
const rect=([w,l],[x=0,z=0]=[])=>[x,z,x+w,z,x+w,z+l,x,z+l];
const building=(h,year=1905,id=1200012,plan=[rect([100,220])],estimate=0)=>[h,12,year,id,estimate,plan];
const equal=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,"expected "+a+" = "+b);
const reverseRing=r=>{const out=[];for(let i=r.length-2;i>=0;i-=2)out.push(r[i],r[i+1]);return out};

test("unmatched record keeps its mapped ring, eave, grade, and explicit unknown source",()=>{
  const b=building(176,0),snap=structuredClone(b),p=profile(b);
  assert.equal(p.evidence,"geometry-only");assert.equal(p.use,null);assert.equal(p.year,null);
  assert.equal(p.era,"unknown");assert.equal(p.floorSource,"height-derived");assert.equal(p.generated,true);
  assert.equal(p.heightM,17.6);assert.equal(p.baseM,1.2);assert.equal(p.topM,18.8);
  equal(p.floorCount*p.floorPitchM,p.heightM);assert.deepEqual(b,snap);
});
test("runtime lookup requires exact qualified object identity, never BIN alone",()=>{
  const b=building(174),other=structuredClone(b),side={recipes:new Map([[b,rec("walkup",6)]])};
  assert.equal(cityBuildingProfileFromTile(b,side).kind,"walkup");
  assert.equal(cityBuildingProfileFromTile(b,side).floorCount,6);
  assert.equal(cityBuildingProfileFromTile(other,side).use,null);
  assert.equal(cityBuildingProfileFromTile(b).evidence,"geometry-only");
  assert.equal(profile(b,rec("neutral",6)).use,null);
  assert.equal(profile(b,{...rec("civic",6),qualified:false}).use,null);
});
test("a modern glass tower is not an older masonry landmark, including across corners",()=>{
  const b=building(1550,2008,1088999,[rect([225,470])]),g=profile(b,rec("commercial",41));
  assert.equal(g.kind,"curtain-tower");assert.equal(g.wallSlot,"closeGlass");assert.equal(g.opening,"curtain");
  assert.equal(g.roofEdge,"metal-cap");assert.ok(g.glazingRatio>.65);assert.ok(g.frameM<.07&&g.bayPitchM<1.8);
  const old=profile([b[0],b[1],1929,b[3],0,b[5]],rec("commercial",41));
  assert.equal(old.kind,"office");assert.notEqual(old.wallSlot,"closeGlass");assert.equal(old.opening,"paired");
  assert.ok(g.recessM<old.recessM);assert.ok(g.bayPitchM<old.bayPitchM);assert.equal(old.seed,g.seed);
});
test("specialised source-supported families supply different metre-scale design programs",()=>{
  const cases=[
    [building(145),rec("walkup",5),"walkup"],[building(145),rec("residential",5),"rowhouse"],
    [building(180),rec("mixed",5),"mixed-streetwall"],[building(350),rec("elevator",10),"apartment"],
    [building(125),rec("industrial",3),"warehouse"],[building(240),rec("industrial",6),"loft"],
    [building(205),rec("civic",5),"civic"],[building(50),rec("utility",1),"utility"],
    [building(515),rec("commercial",12),"office"],[building(12,0),undefined,"neutral"]];
  for(const [b,r,kind] of cases){
    const p=profile(b,r);assert.equal(p.kind,kind);assert.ok(p.recessM>0&&p.frameM>0);
    assert.ok(p.floorPitchM>0&&p.bayPitchM>0);assert.equal(CITY_WALL_SLOTS[p.wall],p.wallSlot);
  }
  assert.equal(profile(cases[5][0],cases[5][1]).opening,"industrial");
  assert.equal(profile(cases[6][0],cases[6][1]).roofEdge,"frieze");
  assert.equal(profile(cases[7][0],cases[7][1]).opening,"louver");
});
test("only a metrically plausible integer floor hint counts as administrative",()=>{
  const b=building(230);
  assert.equal(profile(b,rec("civic",7)).floorSource,"administrative-hint");
  for(const hint of [0,1,53,-1,2.6,Infinity,NaN,null]){
    const p=profile(b,rec("civic",hint));assert.equal(p.floorSource,"height-derived");
    assert.equal(p.use,"civic");equal(p.floorCount*p.floorPitchM,23);
  }
  const estimated=profile(building(230,1980,4,undefined,1),rec("civic",7));
  assert.equal(estimated.evidence,"geometry-only");assert.equal(estimated.heightSource,"mapped-estimate");
  assert.equal(estimated.floorSource,"height-derived");assert.equal(estimated.use,null);
});
test("footprint metrics preserve holes, closed inputs, orientation, winding and translations",()=>{
  const poly=[rect([100,220]),rect([20,60],[10,10])],ref=cityProfileMetrics(poly);
  equal(ref.areaM2,208);equal(ref.outerAreaM2,220);equal(ref.perimeterM,64);
  equal(ref.boundaryPerimeterM,80);equal(ref.longSpanM,22);equal(ref.shortSpanM,10);
  assert.equal(ref.courtyards,1);assert.equal(ref.boundaryEdges,8);
  for(const changed of [poly.map(r=>[...r,...r.slice(0,2)]),poly.map(reverseRing),poly.map(r=>[...r.slice(2),...r.slice(0,2)]),
    poly.map(r=>r.map((n,i)=>n+(i%2?-61:168))),poly.map(r=>{const a=[];for(let i=0;i<r.length;i+=2){
      a.push(.6*r[i]-.8*r[i+1],.8*r[i]+.6*r[i+1])}return a;})]){
    const m=cityProfileMetrics(changed);for(const k of Object.keys(ref))equal(m[k],ref[k],1e-7);
    const a=profile(building(200,1960,348,poly)),b=profile(building(200,1960,348,changed));
    assert.equal(a.kind,b.kind);assert.equal(a.wall,b.wall);equal(a.recessM,b.recessM);
  }
});
test("shape-only towers, tiny structures and narrow remnants retain bounded finite detail",()=>{
  const shed=profile(building(6,0,42,[rect([2,450])],1)),tower=profile(building(4724,2016,1000031,[rect([160,450])]));
  assert.equal(shed.floorCount,1);equal(shed.floorPitchM,.6);assert.ok(shed.glazingRatio<.2);
  assert.ok(shed.recessM<=shed.metrics.shortSpanM*.13);assert.equal(tower.kind,"curtain-tower");
  assert.ok(tower.floorCount>100);equal(tower.floorCount*tower.floorPitchM,472.4);
  assert.equal(tower.evidence,"geometry-only");assert.equal(tower.use,null);
});
test("same BIN is coherent; design is independent of tile iteration, platform and wall index",()=>{
  const b=building(143,1869,9),c=structuredClone(b),r=rec("residential",4);
  assert.deepEqual(profile(b,r),profile(c,{...r}));assert.equal(profile(b).seed,profile(c,r).seed);
  const all=Array.from({length:180},(_,i)=>profile(building(145,1869,1000000+i),r));
  assert.ok(new Set(all.map(p=>p.wall)).size>=3);assert.ok(new Set(all.map(p=>p.recessM)).size>170);
  assert.ok(new Set(all.map(p=>p.bayPitchM)).size>170);
  for(const p of all)assert.equal(p.kind,"rowhouse"); // diversity without losing coherent typology
});
