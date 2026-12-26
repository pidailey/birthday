import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allowCityRoute,CITY_GATE_KEY,gameRouteURL,markCityGate,takeCityGatePose,markEstateGateReturn,takeEstateGatePose} from "../src/nyc/gate-route.ts";
import {GATE_OUT_Z,GATE_IN_Z,estateYawToCity,cityYawToEstate,gatePose,estateGateCrossed,EstateGateTracker} from "../src/nyc/gate-transition.ts";
test("root has no public standalone Manhattan shortcut",()=>{
 const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
 assert.doesNotMatch(html,/nyc-entry-link|Explore Manhattan|nyc\.html/i);
});
test("the in-game route requires same-tab gate continuity when storage is available",()=>{
 const entered={getItem:key=>key===CITY_GATE_KEY?"entered":null},empty={getItem:()=>null};
 assert.equal(allowCityRoute("",entered),false);assert.equal(allowCityRoute("?from=nyc",entered),false);
 assert.equal(allowCityRoute("?from=estate",empty),false);assert.equal(allowCityRoute("?from=estate",entered),true);
 assert.equal(allowCityRoute("?from=estate",null),true);assert.equal(allowCityRoute("",null),false);
});
test("city bootstrap checks the route before lazy-loading the engine",()=>{
 const html=readFileSync(new URL("../nyc.html",import.meta.url),"utf8");
 const entry=readFileSync(new URL("../src/nyc/entry.ts",import.meta.url),"utf8");
 assert.match(html,/src\/nyc\/entry\.ts/);assert.match(entry,/if\(canOpenCityRoute\(location\.search\)\)void import\("\.\/main\.ts"\)/);
 assert.match(entry,/if\(panel\)panel\.hidden=false/);assert.match(entry,/if\(status\)\{status\.hidden=false/);
 assert.match(entry,/location\.replace\(gameRouteURL\(location\.href,import\.meta\.env\.BASE_URL,"landing"\)\.href\)/);
});

test("project-base forward, return, and bare-entry paths preserve the Pages prefix",()=>{
 const home="https://pidailey.github.io/birthday/";
 for(const base of ["./","/birthday/"]){
   for(const page of [home,home+"index.html?x=1#top"]){
     assert.equal(gameRouteURL(page,base,"city").href,home+"nyc.html?from=estate");
   }
   const city=home+"nyc.html?from=estate#camera";
   assert.equal(gameRouteURL(city,base,"return").href,home+"?from=nyc");
   assert.equal(gameRouteURL(city,base,"landing").href,home);
 }
 for(const base of ["./","/"]){
   const local="http://localhost:4173/";
   assert.equal(gameRouteURL(local,base,"city").href,local+"nyc.html?from=estate");
   assert.equal(gameRouteURL(local+"nyc.html?from=estate",base,"return").href,local+"?from=nyc");
   assert.equal(gameRouteURL(local+"nyc.html",base,"landing").href,local);
 }
});
test("all gate transitions use the shared project-base resolver while retaining continuity",()=>{
 const forward=readFileSync(new URL("../src/nyc/estate-exterior.ts",import.meta.url),"utf8");
 const reverse=readFileSync(new URL("../src/nyc/main.ts",import.meta.url),"utf8");
 assert.match(forward,/gameRouteURL\(location\.href,import\.meta\.env\.BASE_URL,"city"\)/);
 assert.match(forward,/markCityGate\(gatePose\("city",pose\)\);location\.assign\(target\.href\)/);
 assert.match(reverse,/gameRouteURL\(location\.href,import\.meta\.env\.BASE_URL,"return"\)/);
 assert.match(reverse,/markEstateGateReturn\([^;]+\);location\.assign\(estateURL\.href\)/);
});

test("reciprocal one-use pose preserves lateral position, heading and view",()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const pose={x:17.2,z:27.8,yaw:2.35,pitch:-.28};
 assert.equal(allowCityRoute("?from=estate",storage),false);
 markCityGate(pose,storage);
 assert.equal(allowCityRoute("?from=estate",storage),true);
 const arrival=takeCityGatePose(storage);
 assert.equal(arrival.x,pose.x);assert.equal(arrival.z,GATE_OUT_Z);assert.equal(arrival.pitch,pose.pitch);
 assert.ok(Math.abs(cityYawToEstate(estateYawToCity(arrival.yaw))-arrival.yaw)<1e-12);
 assert.equal(takeCityGatePose(storage),null);
 const back={x:17.1,z:28.15,yaw:-.7,pitch:.3};
 markEstateGateReturn(back,storage);assert.equal(allowCityRoute("?from=estate",storage),false);
 const returned=takeEstateGatePose(storage);
 assert.equal(returned.z,GATE_IN_Z);assert.equal(returned.x,back.x);assert.equal(returned.pitch,back.pitch);
 assert.equal(takeEstateGatePose(storage),null);
 assert.equal(gatePose("city",{x:999,z:999,yaw:NaN,pitch:99}).pitch,1.35);
});
test("outward gate requires movement, not a saved camera or photo view",()=>{
 const first={x:18,y:1.6,z:27.55},after={x:18,y:1.6,z:27.72};
 assert.ok(estateGateCrossed(first,after));
 assert.equal(estateGateCrossed(after,after),false);
 assert.equal(estateGateCrossed(after,first),false);
 assert.equal(estateGateCrossed({...first,y:6},{...after,y:6}),false);
 assert.equal(estateGateCrossed({...first,z:10},after),false);
});
test("city starts walking after collision-ready arrival and has no standalone landing or teleport controls",()=>{
 const html=readFileSync(new URL("../nyc.html",import.meta.url),"utf8");
 const core=readFileSync(new URL("../src/nyc/main.ts",import.meta.url),"utf8");
 assert.doesNotMatch(html,/NEW YORK CITY|Walk Manhattan|start-walk|Start walking|estate-return|map-toggle|id="places"|location-name/i);
 assert.match(core,/await world\.waitAt\(pos\.x,pos\.z\)/);
 assert.match(core,/pos=showArrival\(\);/);
 assert.match(core,/ready=true;walking=true;/);
 assert.match(core,/retryPanel\.hidden=true;retry\.hidden=true;setStatus\(""\)/);
 assert.doesNotMatch(core,/start\.onclick|toggleMap|moveTo\(|ret\.onclick|mapPanel/);
});

test("failed return-pose storage cannot leave the old city marker",()=>{
 const map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>{if(k.includes("estate-gate-pose"))throw Error("quota");map.set(k,v)},removeItem:k=>map.delete(k)};
 markCityGate(gatePose("city",{x:18,z:0,yaw:0,pitch:0}),storage);
 assert.equal(allowCityRoute("?from=estate",storage),true);
 markEstateGateReturn({x:18,z:28.15,yaw:0,pitch:0},storage);
 assert.equal(allowCityRoute("?from=estate",storage),false);assert.equal(takeEstateGatePose(storage),null);
});
test("photo or warmup samples cannot cause physical gate navigation",()=>{
 const tracker=new EstateGateTracker(),before={x:18,y:1.6,z:27.55},after={x:18,y:1.6,z:27.72};
 assert.equal(tracker.update(before,false),false);assert.equal(tracker.update(after,true),false);
 assert.equal(tracker.update(before,true),false);assert.equal(tracker.update(after,true),true);
 assert.equal(tracker.update(before,false),false);assert.equal(tracker.update(after,true),false);
});
