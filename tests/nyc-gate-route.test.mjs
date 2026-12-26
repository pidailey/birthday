import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allowCityRoute,CITY_GATE_KEY,gameRouteURL} from "../src/nyc/gate-route.ts";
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
 assert.match(forward,/markCityGate\(\);location\.assign\(target\.href\)/);
 assert.match(reverse,/gameRouteURL\(location\.href,import\.meta\.env\.BASE_URL,"return"\)/);
 assert.match(reverse,/clearCityGate\(\);location\.assign\(estateURL\.href\)/);
});
