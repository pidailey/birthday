// Conservative deployment gate: a narrow, explicitly reviewed scope only.
// Everything else (including uncertainty) retains the complete npm test suite.
import {execFileSync,spawnSync} from "node:child_process";
import {readdirSync,readFileSync} from "node:fs";
import {basename,resolve} from "node:path";
import {fileURLToPath} from "node:url";

const SHA=/^[a-f0-9]{40}$/;
const TEST=/^tests\/[a-z0-9][a-z0-9-]*\.test\.mjs$/;
const SMOKE=[
 "canvas-mount","renderer-lifecycle","startup-progress","navigation-model",
 "save-resume","collision-grid","nyc-seamless-gate","phone-input","engine-reliability",
 "source-audit","world-verification-fixtures","build-size-report","deploy-test-selection"
].map(x=>"tests/"+x+".test.mjs");
const NYC=new Set(["src/nyc/resident-collision.ts","src/nyc/detail-priority.ts","src/nyc/street-query.ts"]);
const docs=p=>p==="README.md"||/^docs\/[a-zA-Z0-9_/. -]+\.md$/.test(p);
const full=reason=>({mode:"full",reason,files:[]});

/** A direct parent, exact checked-out head, and bounded A/M paths are required.
 * Source scope is intentionally an explicit allowlist, not a guessed import graph. */
export function selectTests({base,head,checkout,parents,changes,files,sourcesVerified=false}){
 if(!SHA.test(base||"")||!SHA.test(head||"")||checkout!==head||parents?.length!==1||parents[0]!==base)
  return full("not a verified single-parent push");
 if(!Array.isArray(changes)||!changes.length||changes.length>30||!Array.isArray(files))
  return full("empty, unavailable, or broad diff");
 const available=new Set(files);
 if(SMOKE.some(p=>!available.has(p)))return full("required smoke inventory missing");
 const selected=new Set(SMOKE);let source=false;
 for(const change of changes){
  const {status,path}=change||{};
  if(!["A","M"].includes(status)||typeof path!=="string"||path.includes("..")||path.includes("\\")||path.includes("\0"))
   return full("deletion, rename, or ambiguous path");
  if(docs(path))continue;
  if(TEST.test(path)&&available.has(path)){selected.add(path);continue}
  if(status==="M"&&NYC.has(path)){source=true;continue}
  return full("shared runtime, assets, tooling, config, or unknown scope: "+path);
 }
 if(source){
  if(!sourcesVerified)return full("NYC source import/side-effect scope uncertain");
  // All actual NYC domain regressions, not just the one related direct test.
  for(const file of files)if(/^tests\/nyc-[a-z0-9-]+\.test\.mjs$/.test(file))selected.add(file);
  for(const path of changes.map(c=>c.path).filter(p=>NYC.has(p))){
   const expected={
    "src/nyc/resident-collision.ts":"tests/nyc-resident-collision.test.mjs",
    "src/nyc/detail-priority.ts":"tests/nyc-detail-scheduling.test.mjs",
    "src/nyc/street-query.ts":"tests/nyc-immersion.test.mjs"
   }[path];
   if(!selected.has(expected))return full("direct NYC coverage missing");
  }
 }
 // New/changed tests run individually along with critical smoke. Source
 // changes in other areas are never accepted based on matching a filename.
 return {mode:"scoped",reason:source?"reviewed isolated NYC + critical smoke":"documentation/test-only + critical smoke",files:[...selected].sort()};
}
export function parseNameStatus(raw){
 if(typeof raw!=="string"||!raw.endsWith("\0"))return null;
 const parts=raw.slice(0,-1).split("\0");if(parts.length%2!==0)return null;
 const changes=[];for(let i=0;i<parts.length;i+=2)changes.push({status:parts[i],path:parts[i+1]});return changes;
}
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:1024*1024});
async function buildPlan(base,head){
 try{
  if(!SHA.test(base||"")||!SHA.test(head||""))return full("missing exact push range");
  const checkout=git("rev-parse","HEAD").trim(),parents=git("show","-s","--format=%P",head).trim().split(/\s+/);
  if(checkout!==head||parents.length!==1||parents[0]!==base)return full("not a verified single-parent push");
  const changes=parseNameStatus(git("diff","--name-status","-z","--no-renames",base,head,"--"));
  const files=readdirSync("tests").filter(n=>TEST.test("tests/"+n)).map(n=>"tests/"+n);
  let sourcesVerified=true;
  const sourcePaths=(changes||[]).map(c=>c.path).filter(p=>NYC.has(p));
  if(sourcePaths.length){
   const {literalDependencies}=await import("./source-audit.mjs");
   for(const path of sourcePaths){
    const text=readFileSync(path,"utf8"),d=literalDependencies(text);
    if(d.computed||d.edges.length!==1||d.edges[0].kind!=="static"||d.edges[0].specifier!=="./model.ts"||
      /\b(?:document|window|globalThis|fetch|navigator|localStorage|sessionStorage|Worker|setTimeout|setInterval)\b/.test(text))
     sourcesVerified=false;
    // Any direct reference outside the selected NYC domain demands full
    // coverage rather than assuming an import-only dependency graph.
    for(const file of files)if(!file.startsWith("tests/nyc-")&&!SMOKE.includes(file)&&readFileSync(file,"utf8").includes(basename(path)))
     sourcesVerified=false;
   }
  }
  return selectTests({base,head,checkout,parents,changes,files,sourcesVerified});
 }catch{return full("git range, test inventory, or source review unavailable")}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const args=process.argv.slice(2),arg=name=>args[args.indexOf(name)+1]||"";
 const plan=await buildPlan(args.includes("--base")?arg("--base"):"",args.includes("--head")?arg("--head"):"");
 console.log("Deployment test selection:",JSON.stringify(plan));
 if(!args.includes("--plan-only")){
  const run=plan.mode==="full"?spawnSync("npm",["test"],{stdio:"inherit"}):
   spawnSync(process.execPath,["--experimental-strip-types","--test",...plan.files],{stdio:"inherit"});
  process.exitCode=run.status??1;
 }
}
