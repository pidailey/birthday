import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {onParcel,streetStep,streetFloor,resumeStreet,streetRecoveryGuard,streetSave} from "../src/nyc/continuous-ground.ts";
import {estateToCity,CITY_SITE} from "../src/nyc/site.ts";

const world={walkable:()=>true,vehicleSweep:()=>true,height:()=>CITY_SITE.y+1.25};
test("single game entry owns the playable house and street",()=>{
  assert.equal(existsSync(new URL("../nyc.html",import.meta.url)),false);
  const runtime=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
  assert.doesNotMatch(runtime,/gate-route|takeEstateGatePose|nyc\.html|location\.assign/);
  assert.match(runtime,/home\.city\.update\(camera/);
});
test("only the frontage connects the parcel, in either direction",()=>{
  for(const [x,z,dx,dz,ok] of [[18,28,0,.05,true],[17,28,0,.05,true],[15.85,28,0,.05,false],
    [21,28,0,.05,false],[0,2,-.05,0,false],[36,2,.05,0,false],[18,-14,0,-.05,false]]){
    const p={x,z},q={x:x+dx,z:z+dz};
    assert.ok(onParcel(x,z));assert.ok(!onParcel(q.x,q.z));
    assert.equal(streetStep(world,q.x,q.z,p,.28),ok);
    assert.equal(streetStep(world,x,z,q,.28),ok);
  }
});
test("world collision and car sweep receive the actual transformed path",()=>{
  const p={x:58,z:55},x=58.05,z=55;
  assert.ok(streetStep({...world,vehicleSweep(a,b){
    assert.deepEqual(a,estateToCity(p.x,p.z));assert.deepEqual(b,estateToCity(x,z));return true;
  }},x,z,p,.28));
  for(const key of ["walkable","vehicleSweep"])assert.ok(!streetStep({...world,[key]:()=>false},x,z,p,.28));
  assert.equal(streetFloor(world,x,z),1.25);
  assert.equal(streetFloor({...world,height:()=>null},x,z),null);
});
test("street resume loads the saved tile and rechecks terrain before placing the player",async()=>{
  const saved={version:5,city:true,x:18,z:35,yaw:.5,floor:250};
  const load=async(x,z)=>{assert.deepEqual({x,z},estateToCity(18,35));return true};
  const pose=await resumeStreet(saved,load,world);
  assert.equal(pose.floor,1.25);assert.equal(pose.z,35);assert.equal(pose.yaw,.5);
  for(const change of [{version:4},{city:false},{z:25},{x:NaN},{yaw:Infinity}])
    assert.equal(await resumeStreet({...saved,...change},assert.fail,world),null);
  assert.equal(await resumeStreet(saved,async()=>false,world),null);
  for(const change of [{walkable:()=>false},{height:()=>null},{height:()=>NaN}])
    assert.equal(await resumeStreet(saved,load,{...world,...change}),null);
});

test("an idle fallback cannot autosave over a street pose before a retry",()=>{
  const saved={version:5,city:true,x:-78,z:36.5,yaw:-2.253};
  const camera={x:18,z:18.25};
  const hold=streetRecoveryGuard(saved,camera,false);
  assert.equal(hold(camera),true);
  camera.x+=.025;
  assert.equal(hold(camera),true);
  camera.z+=.2;
  assert.equal(hold(camera),false);
  assert.equal(hold({x:18,z:18.25}),false);
  assert.equal(streetRecoveryGuard(saved,saved,true)(saved),false);
  for(const bad of [null,undefined,{...saved,version:4},{...saved,city:false},{...saved,yaw:NaN},{...saved,x:18,z:18}]){
    assert.equal(streetSave(bad),null);
    assert.equal(streetRecoveryGuard(bad,camera,false)(camera),false);
  }
});
