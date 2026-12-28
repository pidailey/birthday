import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {RenderTarget,HalfFloatType,LinearFilter,LinearSRGBColorSpace} from 'three';

const src=readFileSync(new URL('../src/rooms/planar-reflections.ts',import.meta.url),'utf8');
const cleanup=src.slice(src.indexOf(' function releaseTargets('),src.indexOf(' function update(now:number'));
const before=src.indexOf('if(!targets.length)targets=');
const allocation=before>=0
  ? 'function ensureTargets(budget){'+src.slice(before,src.indexOf('const index=front===0',before))+'}'
  : src.slice(src.indexOf(' function ensureTargets('),src.indexOf(' function releaseTargets('));
function fixture(Constructor=RenderTarget){
 const events=[];
 const make=stripTypeScriptTypes('function run(){let targets=[],front=-1,failed=false,active=false,kind,chosen,nextPick=0,nextDraw=0,keepUntil=0;'+cleanup+allocation+';return {ensureTargets,reset,releaseTargets,get targets(){return targets}, get failed(){return failed},get front(){return front},view(i){front=i}}}',{mode:'strip'})+';return run()';
 const x=new Function('RenderTarget','HalfFloatType','LinearFilter','LinearSRGBColorSpace','clearPlanarSurface','report','console',make)(
  Constructor,HalfFloatType,LinearFilter,LinearSRGBColorSpace,()=>events.push('unbind'),mode=>events.push(mode),{warn:(...a)=>events.push('warn')}
 );
 return {...x,state:x,events};
}
const budget={width:320,height:180};
test('normal planar capture owns precisely two same-quality targets and retires both exactly once',()=>{
 const f=fixture(),a=f.state;
 a.ensureTargets(budget);const [one,two]=a.targets;let first=0,second=0;
 assert.equal(a.targets.length,2);assert.equal(one.height,180);assert.equal(two.width,320);
 assert.equal(one.texture.type,HalfFloatType);assert.equal(two.texture.minFilter,LinearFilter);
 one.addEventListener('dispose',()=>first++);two.addEventListener('dispose',()=>second++);
 a.ensureTargets(budget);assert.deepEqual(a.targets,[one,two]);
 a.view(0);a.reset();a.reset();
 assert.deepEqual([first,second],[1,1]);assert.equal(a.targets.length,0);assert.equal(a.front,-1);assert.equal(a.failed,false);
});
test('actual RenderTarget dispose listener throwing cannot retain either owned target, repeat or prevent the second retirement',()=>{
 const f=fixture(),a=f.state;
 a.ensureTargets(budget);const [one,two]=a.targets;let first=0,second=0;
 one.addEventListener('dispose',()=>{first++;throw Error('lost renderer disposal')});
 two.addEventListener('dispose',()=>{second++});
 a.view(1);assert.doesNotThrow(()=>a.reset());
 assert.deepEqual([first,second],[1,1]);assert.equal(a.targets.length,0);assert.equal(a.front,-1);assert.equal(a.failed,true);
 a.reset();a.ensureTargets(budget);assert.deepEqual([first,second],[1,1]);assert.equal(a.targets.length,0);
 const healthy=fixture().state;healthy.ensureTargets(budget);assert.equal(healthy.targets.length,2);healthy.reset();
});
test('state is detached before disposal callbacks observe it; reentrant cleanup does not retry retired targets',()=>{
 const f=fixture(),a=f.state;a.ensureTargets(budget);const [one,two]=a.targets;
 let first=0,second=0;one.addEventListener('dispose',()=>{first++;assert.equal(a.targets.length,0);assert.equal(a.front,-1);a.reset()});two.addEventListener('dispose',()=>second++);
 a.view(0);assert.doesNotThrow(()=>a.reset());assert.equal(first,1);assert.equal(second,1);
});
test('partial allocation retains first target under ownership so recovery cleanup disposes it even if the second constructor fails',()=>{
 let count=0,disposed=0;
 class Failing extends RenderTarget {
  constructor(...args){if(++count===2)throw Error('second target allocation failed');super(...args);this.addEventListener('dispose',()=>disposed++)}
 }
 const f=fixture(Failing),a=f.state;
 assert.throws(()=>a.ensureTargets(budget),/second target allocation failed/);
 a.reset();assert.equal(disposed,1);assert.equal(a.targets.length,0);
});
