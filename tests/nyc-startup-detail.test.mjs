import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CityStartupDetail} from "../src/nyc/startup-detail.ts";
test("base near-detail stays disabled through the first two submissions and busy fallback fences",()=>{
 const s=new CityStartupDetail();let checks=0;
 const ready=()=>{checks++;return true;};
 for(const quality of ["Auto","Detail","Performance"])assert.deepEqual(s.policy(quality,quality==="Performance"),{low:quality==="Performance",near:false,realism:false});
 assert.equal(s.tryRelease(0,ready),false);assert.equal(s.tryRelease(1,ready),false);assert.equal(checks,0);
 assert.equal(s.tryRelease(2,()=>false),false);assert.equal(s.policy("Detail",false).near,false);
 assert.equal(s.tryRelease(2,ready),true);assert.equal(checks,1);
 assert.equal(s.tryRelease(50,ready),false);assert.equal(checks,1);
});
test("active quality after release preserves Auto, Detail and Performance/fallback policy",()=>{
 const s=new CityStartupDetail();
 assert.deepEqual(s.policy("Performance",true),{low:true,near:false,realism:false});
 assert.equal(s.tryRelease(2,()=>true),true);
 assert.deepEqual(s.policy("Performance",true),{low:true,near:false,realism:false});
 assert.deepEqual(s.policy("Auto",true),{low:true,near:true,realism:true});
 assert.deepEqual(s.policy("Auto",false),{low:false,near:true,realism:true});
 assert.deepEqual(s.policy("Detail",false),{low:false,near:true,realism:true});
});
test("boot and manual quality share one gate; street and estate retain unchanged collision policy",()=>{
 const main=readFileSync(new URL("../src/nyc/estate-exterior.ts",import.meta.url),"utf8");
 const world=readFileSync(new URL("../src/nyc/world.ts",import.meta.url),"utf8");
 assert.match(main,/policy\(\);if\(!mobileResidency\)begin\(\)/);
 assert.match(main,/startupDetail\.tryRelease\(serial,/);
 assert.match(main,/world\.setDetailPolicy\(p\.low,p\.realism,p\.near\)/);
 assert.match(world,/private nearDetailsEnabled=true/);
 assert.match(world,/visibleBlocks\(active,this\.view,compact\)/);
 assert.match(world,/setDetailPolicy\(low:boolean,realism:boolean,near=true\)/);
});

test("mobile deferred city release counts two current-base visible draw submissions, never indoor or stale renderer frames",()=>{
 const s=new CityStartupDetail();let checks=0;const ready=()=>{checks++;return true};
 // A long sealed-room session and first foyer frame without its base tile
 // cannot enable close texture creation.
 assert.equal(s.tryReleaseVisible(300,false,ready),false);
 assert.equal(s.tryReleaseVisible(304,false,ready),false);
 assert.equal(s.tryReleaseVisible(305,true,ready),false);
 assert.equal(s.tryReleaseVisible(306,true,ready),false);
 assert.equal(checks,0);assert.equal(s.policy("Detail",false).near,false);
 assert.equal(s.tryReleaseVisible(307,true,()=>false),false);
 // A further hidden transition clears partial visible-frame credit.
 assert.equal(s.tryReleaseVisible(307,false,ready),false);
 assert.equal(s.tryReleaseVisible(900,true,ready),false);
 assert.equal(s.tryReleaseVisible(901,true,ready),false);
 // New renderer serial resets while warming; no old frame credit.
 assert.equal(s.tryReleaseVisible(0,true,ready),false);
 assert.equal(s.tryReleaseVisible(1,true,ready),false);
 assert.equal(s.tryReleaseVisible(2,true,ready),true);assert.equal(checks,1);
 assert.equal(s.policy("Detail",false).near,true);
 s.suspendVisible();assert.equal(s.tryReleaseVisible(80,false,ready),false);
 assert.equal(s.policy("Detail",false).near,true,"already admitted high quality remains intact");
});
test("live exterior uses exact visible base ownership before the mobile serial gate and unchanged desktop gate",()=>{
 const main=readFileSync(new URL("../src/nyc/estate-exterior.ts",import.meta.url),"utf8");
 assert.match(main,/const basePoint=mobileResidency&&visible\?estateToCity\(camera.position.x,camera.position.z\):null/);
 assert.match(main,/baseVisible=!!basePoint&&world.entries.has\(tileID\(basePoint.x,basePoint.z\)\)/);
 assert.match(main,/mobileResidency\?startupDetail.tryReleaseVisible\(serial,baseVisible,\(\)=>backendReady\):startupDetail.tryRelease\(serial,\(\)=>backendReady\)/);
 assert.match(main,/suspendForRestore\(\)\{if\(mobileResidency\).*startupDetail.suspendVisible\(\)/);
});
