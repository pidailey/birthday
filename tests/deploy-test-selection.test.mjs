import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync} from "node:fs";
import {selectTests,parseNameStatus} from "../scripts/select-deploy-tests.mjs";
const base="a".repeat(40),head="b".repeat(40);
const files=readdirSync(new URL(".",import.meta.url)).filter(p=>p.endsWith(".test.mjs")).map(p=>"tests/"+p);
const run=(changes,extra={})=>selectTests({base,head,checkout:head,parents:[base],changes,files,sourcesVerified:true,...extra});
const change=(path,status="M")=>({path,status});
test("deployment selector scopes only verified direct-parent doc/test or reviewed NYC changes",()=>{
 const docs=run([change("README.md"),change("docs/verification.md")]);
 assert.equal(docs.mode,"scoped");assert(docs.files.length>=12&&docs.files.length<files.length);
 const focused=run([change("tests/phone-decode.test.mjs")]);assert.equal(focused.mode,"scoped");assert(focused.files.includes("tests/phone-decode.test.mjs"));
 const nyc=run([change("src/nyc/detail-priority.ts"),change("tests/nyc-detail-scheduling.test.mjs")]);
 assert.equal(nyc.mode,"scoped");assert(files.filter(p=>p.startsWith("tests/nyc-")).every(p=>nyc.files.includes(p)));
 assert(nyc.files.includes("tests/renderer-lifecycle.test.mjs")&&nyc.files.includes("tests/phone-input.test.mjs"));
 console.log("scope file counts",{all:files.length,docs:docs.files.length,focused:focused.files.length,nyc:nyc.files.length});
});
test("deployment selector falls back to full tests for ambiguous, broad or shared changes",()=>{
 for(const path of ["src/nyc/world.ts","src/rooms/runtime.ts","src/phone-view.ts","package-lock.json","package.json","vite.config.ts","public/example.json",".github/workflows/deploy.yml","scripts/source-audit.mjs","CLAUDE.md","unknown.txt"])
  assert.equal(run([change(path)]).mode,"full",path);
 for(const status of ["D","R100","T","C100"])assert.equal(run([change("README.md",status)]).mode,"full");
 for(const extra of [{base:""},{parents:[head]},{parents:[base,head]},{checkout:base},{sourcesVerified:false},{files:files.filter(f=>f!=="tests/renderer-lifecycle.test.mjs")}])
  assert.equal(run([change("src/nyc/detail-priority.ts")],extra).mode,"full");
 assert.equal(run([]).mode,"full");assert.equal(run(Array.from({length:31},()=>change("README.md"))).mode,"full");
 assert.equal(run([change("README.md"),change("src/rooms/runtime.ts")]).mode,"full");
 assert.equal(run([change("src/nyc/resident-collision.ts","A")]).mode,"full","new source is not pre-reviewed");
 assert.equal(run([change("docs/../package.json")]).mode,"full");
});
test("nul-delimited git status parser preserves exact paths and rejects malformed ranges",()=>{
 assert.deepEqual(parseNameStatus("M\0README.md\0A\0tests/new-feature.test.mjs\0"),[change("README.md"),change("tests/new-feature.test.mjs","A")]);
 assert.equal(parseNameStatus("M\0README.md"),null);assert.equal(parseNameStatus("R100\0old\0new\0"),null);
});
