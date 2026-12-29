import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DetailWorkBudget,detailLight,detailPriority,detailRefreshDistance,orderedDetailWork,stableTileResidency,visibleBlocks} from '../src/nyc/detail-priority.ts';

const manifest={tiles:Object.fromEntries(Array.from({length:81},(_,i)=>[(i%9-4)+','+(Math.floor(i/9)-4),[]]))};
const view={x:1,z:0,scale:1.42,horizontalScale:.8};
const block=(id,x,z,d,held=false,surfaces=[])=>({id,focus:{x,z},d,held,surfaces});
const surface=(x1,z1,x2,z2)=>({poly:[],bounds:{x1,z1,x2,z2}});

test('tile selection always loads the exact current owner and four crossing tiles first',()=>{
  const ids=stableTileResidency(manifest,511.9,511.9,1,5,new Set(['-1,0','0,-1','-1,-1','1,-1','-1,1']));
  assert.equal(ids[0],'0,0');
  assert.deepEqual(new Set(ids.slice(0,4)),new Set(['0,0','0,1','1,0','1,1']));
  assert.equal(ids.length,5);
  const crossed=stableTileResidency(manifest,512.1,512.1,1,5,new Set(ids));
  assert.equal(crossed[0],'1,1');
  assert.deepEqual(new Set(crossed.slice(0,4)),new Set(ids.slice(0,4)));
  assert.equal(crossed.length,5);
});

test('small motion back and forth across a selection tie retains peripheral residency',()=>{
  let held=new Set(stableTileResidency(manifest,255,230,2,7,new Set()));
  for(let i=0;i<40;i++){
    const next=new Set(stableTileResidency(manifest,i%2?255:257,230,2,7,held));
    assert.deepEqual(next,held);
    held=next;
  }
});

test('real near surfaces extend detail across the nominal tile footprint; distant rear stays bounded',()=>{
  const protruding=block('protruding',-100,50,100,false,[surface(-96,46,-68,56)]);
  const current=block('current',250,250,0);
  const ordinary=block('ordinary',-30,50,30);
  const scores=visibleBlocks([current,ordinary,protruding],view,true);
  assert.deepEqual(scores.map(v=>v.id),['current','protruding']);
  const extra=Array.from({length:9},(_,i)=>block('x'+i,-100,50,100,false,[surface(-96,46,-80,56)]));
  assert.ok(visibleBlocks([current,...extra],view,true).length<=4);
});

test('screen direction is pitch-safe: normalized horizontal facing favors visible near architecture',()=>{
  const front=block('front',-42,250,42,false,[surface(0,244,20,256)]);
  const rear=block('rear',554,250,42,false,[surface(492,244,512,256)]);
  assert.ok(detailPriority(front,view)>detailPriority(rear,view));
  assert.equal(detailPriority(front,{...view,x:.35}),detailPriority(front,view));
  assert.ok(Math.abs(detailPriority(front,{...view,x:0})-detailPriority(rear,{...view,x:0}))<1e-6);
});

test('forced world updates cannot admit multiple high-cost detail builds in one interval',()=>{
  const b=new DetailWorkBudget();
  assert.equal(b.take(0,false),true);
  for(let i=0;i<100;i++)assert.equal(b.take(i,false),false);
  assert.equal(b.take(179,false),false);
  assert.equal(b.take(180,true),true);
  assert.equal(b.take(419,false),false);
  assert.equal(b.take(420,false),true);
  assert.equal(b.take(420,false),false);
  b.finish(610,false); // actual build overran its interval
  assert.equal(b.take(611,false),false);
  assert.equal(b.take(789,false),false);
  assert.equal(b.take(790,false),true);
});

test('compact relief threshold and focus refresh use hysteresis; missing closest detail gets first turn',()=>{
  assert.equal(detailLight(false,true,20,false),false);
  assert.equal(detailLight(false,true,25,false),true);
  assert.equal(detailLight(false,true,20,true),true);
  assert.equal(detailLight(false,true,13,true),false);
  assert.equal(detailLight(true,false,0),true);
  assert.equal(detailRefreshDistance(false,0),12);
  assert.ok(detailRefreshDistance(false,45)>12);
  const task=(id,priority,missing,dirty,drift)=>({id,priority,missing,dirty,drift,refreshAt:12});
  const order=orderedDetailWork([task('clean',10,false,false,2),task('walk',4,false,false,15),task('sidecar',1,false,true,0),task('near',6,true,true,Infinity)]);
  assert.deepEqual(order.map(v=>v.id),['near','walk','sidecar']);
});

test('runtime gates detail work across every forced update and preserves spatial validity',()=>{
  const s=readFileSync(new URL('../src/nyc/world.ts',import.meta.url),'utf8');
  assert.match(s,/this\.detailWork\.take\(now,compact\)/);
  assert.match(s,/e\.detailSpatialRevision!==this\.space\.revision\(id\)/);
  assert.match(s,/const ids=stableTileResidency\(this\.manifest,x,z,r,max,this\.wanted,this\.view\)/);
  assert.match(s,/this\.space\.stageDetail\(id,/);
  assert.match(s,/if\(!valid\(\)\|\|!staged\.commit\(\)\)return/);
  assert.match(s,/if\(!published\)disposeGroup\(detail\)/);
  assert.match(s,/detailPendingBuilds:/);
  assert.match(s,/this\.syncBaseShadows\(e,!compact/);
  assert.match(s,/markEstateSunCasterMoved\(\)/);
  // Pressure reduces the distant tile budget, not close desktop tree/furniture fidelity.
  assert.match(s,/treeDetailSteps\(e\.projected,world\.materials,light,height,focus/);
  assert.match(s,/streetDetailSteps\(e\.projected,world\.materials,light,height,focus/);
});

test("footprint extent skips only distant scans and carried scores match the full scan",()=>{
 const bounds=surface(-100,10,38,52);
 const far={...block('far',300,20,200),extent:bounds.bounds,get surfaces(){assert.fail('distant scan')}};
 assert.equal(visibleBlocks([far],view,false).length,0);
 for(let x=-200;x<200;x+=2){
  const b=block('crossing',x,20,100,false,[bounds]);
  const scored=visibleBlocks([{...b,extent:bounds.bounds}],view,false);
  assert.deepEqual(scored.map(v=>v.id),visibleBlocks([b],view,false).map(v=>v.id));
  if(scored.length)assert.equal(scored[0].priority,detailPriority(b,view));
 }
});
