import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const load=f=>readFileSync(new URL(f,import.meta.url),'utf8');
const renderer=load('../src/rooms/renderer.ts');
const runtime=load('../src/rooms/runtime.ts');
const lifecycle=renderer.slice(renderer.indexOf('  let retiring: Promise<void>'),renderer.indexOf('\n}\n\n// Three can fall back internally'));
const runtimeBefore=runtime.split("function schedule(")[0].split("\n").filter(s=>s.includes('addEventListener("pagehide"')).join("\n");
const runtimeAfter=runtime.split("function startSaver(){")[1].split("async function resumeRoom")[0].split("\n").filter(s=>s.includes('saveBeforePagehide=saveRoom')).join("\n");

// Execute the production renderer registration itself, then the exact runtime
// listener and saver initialization in the real startup order. All teardown
// status changes are from renderer.ts, not reimplemented by these tests.
function fixture(){
 const target=new EventTarget(),events=[],session=new AbortController();
 let output;
 function open(name){
  const status={lost:false,backlog:{failed:false,retire(){this.failed=true;events.push(name+':queue-retire')}}};
  const body=stripTypeScriptTypes('function run(){let retired=false;'+lifecycle+'}',{mode:'strip'})+';return run()';
  return new Function('window','status','gpuTiming','drawMetrics','renderer','disposeBackend','loss','checkLoss',body)(
   target,status,{retire:()=>events.push(name+':timer-retire')},{retire:()=>events.push(name+':metrics-retire')},{},()=>{events.push(name+':backend-dispose');return Promise.resolve()},{retire(){}},()=>status.lost
  );
 }
 function runtimeSetup(){
  assert.ok(runtimeBefore&&runtimeAfter);
  new Function('addEventListener','runtimeSignal','startingSession','saveRoom','let saveBeforePagehide;'+runtimeBefore+'\n'+runtimeAfter)(
   target.addEventListener.bind(target),session.signal,session,()=>{if(!output.lost&&!output.backlog.failed)events.push('pose-save')}
  );
  session.signal.addEventListener('abort',()=>events.push('room-abort'),{once:true});
 }
 function hide(persisted=false){const e=new Event('pagehide');Object.defineProperty(e,'persisted',{value:persisted});target.dispatchEvent(e)}
 function ready(){target.dispatchEvent(new Event('mansion:room-ready'))}
 output=open('initial');
 return {events,session,initial:output,output:()=>output,runtimeSetup,hide,ready,replace(){output=open('replacement');return output}};
}
test('normal hide flushes stable save and aborts runtime before historically-earlier renderer release',()=>{
 const f=fixture();f.runtimeSetup();f.ready();f.hide();
 assert.deepEqual(f.events,['pose-save','room-abort','initial:queue-retire','initial:timer-retire','initial:metrics-retire','initial:backend-dispose']);
 const before=f.events.slice();f.hide();assert.deepEqual(f.events,before);
});
test('BFCache pagehide retains live renderer and runtime, then ordinary pagehide flushes once',()=>{
 const f=fixture();f.runtimeSetup();f.ready();f.hide(true);
 assert.deepEqual(f.events,['pose-save']);assert.equal(f.session.signal.aborted,false);assert.equal(f.initial.lost,false);
 f.hide();assert.equal(f.events.filter(s=>s==='pose-save').length,2);assert.equal(f.events.filter(s=>s.endsWith('backend-dispose')).length,1);
});
test('pre-ready unload still releases immediately, duplicate retire and late readiness do not reattach listeners',async()=>{
 const f=fixture();f.hide();assert.equal(f.initial.lost,true);assert.equal(f.events.filter(s=>s.endsWith('backend-dispose')).length,1);
 f.ready();f.hide();await f.initial.retire();await f.initial.retire();
 assert.equal(f.events.filter(s=>s.endsWith('queue-retire')).length,1);assert.equal(f.events.filter(s=>s.endsWith('backend-dispose')).length,1);
});
test('loss is not hidden by pagehide order, and replacement has one independent teardown after runtime',async()=>{
 const f=fixture();f.runtimeSetup();f.ready();f.initial.lost=true;
 await f.initial.retire();const replacement=f.replace();
 assert.equal(replacement.lost,false);f.events.length=0;
 f.hide();
 assert.deepEqual(f.events,['pose-save','room-abort','replacement:queue-retire','replacement:timer-retire','replacement:metrics-retire','replacement:backend-dispose']);
 const loss=fixture();loss.runtimeSetup();loss.ready();loss.initial.lost=true;loss.hide();assert.ok(!loss.events.includes('pose-save'));
});
test('readiness dispatch sits after buildRoom and before starting the saver',()=>{
 assert.match(runtime,/var ready=await core;[^\n]*\n\s*window\.dispatchEvent\(new Event\("mansion:room-ready"\)\);\n\s*return ready\.start\(state\)/);
 assert.ok(runtime.indexOf('return await buildRoom')<runtime.indexOf('new Event("mansion:room-ready")'));
 assert.match(runtime,/awake=true;[\s\S]{0,140}startSaver\(\)/);
});
