import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {Scene,PerspectiveCamera,HalfFloatType,WebGPUCoordinateSystem} from 'three';
import {RenderPipeline} from 'three/webgpu';
import * as tsl from 'three/tsl';
import {ssao} from 'three/addons/tsl/display/SSAONode.js';
import {fxaa} from 'three/addons/tsl/display/FXAANode.js';
import {opticalBloom} from '../src/rooms/optical-bloom.ts';
import {createPhotoDepthNode} from '../src/rooms/photo-depth-node.ts';
import {validPhotoDepthOfField} from '../src/rooms/photo-depth-of-field.ts';
import {DISPLAY_PHOTOMETRY as PHOTO,roomBloomProfile} from '../src/rooms/display-photometry.ts';

const raw=readFileSync((process.env.HOUSE_DOF_RENDERER??new URL('../src/rooms/renderer.ts',import.meta.url)),'utf8');
const source=stripTypeScriptTypes(raw.slice(raw.indexOf('export function createRoomPostFX(')).replace(/^export /gm,''),{mode:'strip'});
const disposalOrder=['pipeline','display','ambient','highlights','main'];

// Construct real native Three post-processing nodes and RenderTargets through
// the exact production factory. No GPU or browser needed to exercise their
// real synchronous disposal events. Only native render submission is a stub.
function createFixture({mobile=false,hdr=false,native=true,failPhotoConstruction=false,failConstructionAt,failRetireOnConstruction=false,onConstructionCleanup}={}){
 const calls=[],graphs=[],drawErrors=[];let constructionFault=false;const constructorError=Error('native graph construction failure'),cleanupError=Error('native early graph cleanup failed');
 let stateTarget=null,stateMrt=null,building;
 const renderer={coordinateSystem:native?WebGPUCoordinateSystem:2000,samples:4,toneMapping:0,outputColorSpace:'srgb-linear',toneMappingExposure:.9,autoClear:true,
  xr:{enabled:false},domElement:{dataset:{dynamicRange:hdr?'hdr':'sdr'}},getRenderTarget:()=>stateTarget,getMRT:()=>stateMrt,
  setRenderTarget:(v)=>{stateTarget=v},setMRT:(v)=>{stateMrt=v},render:()=>calls.push('direct-render')};
 function observe(name,node,eventSource){
  const original=node.dispose.bind(node);
  node.dispose=function(){calls.push(name);original()};
  building[name]=eventSource;
  return node;
 }
 class ObservedPipeline extends RenderPipeline{
  constructor(...args){super(...args);observe('pipeline',this,this._quadMesh.material)}
  render(){calls.push('effects-render');if(drawErrors.length)throw drawErrors.shift();}
 }
 const hooks={...tsl,RenderPipeline:ObservedPipeline,PHOTO,roomBloomProfile,fxaa,WebGPUCoordinateSystem,validPhotoDepthOfField,
  createPhotoDepthNode:(...args)=>{calls.push('photo-create');if(failPhotoConstruction&&!constructionFault){constructionFault=true;if(onConstructionCleanup)building.main.addEventListener('dispose',onConstructionCleanup);if(failRetireOnConstruction)building.main.addEventListener('dispose',()=>{throw cleanupError});throw constructorError;}const node=createPhotoDepthNode(...args),update=node.update;return {...node,update:(...args)=>{calls.push('photo-update');return update(...args)}}},
  pass:(...args)=>{building={};graphs.push(building);const n=tsl.pass(...args);building.mainNode=n;return observe('main',n,n.renderTarget)},
  rtt:(...args)=>{if(failConstructionAt==='display'&&!constructionFault){constructionFault=true;throw constructorError;}const n=tsl.rtt(...args);return observe('display',n,n.renderTarget)},
  ssao:(...args)=>{const n=ssao(...args);return observe('ambient',n,n._aoRenderTarget)},
  opticalBloom:(...args)=>{const n=opticalBloom(...args);return observe('highlights',n,n._renderTargetsHorizontal[0])},
  console:{warn:(...a)=>calls.push('warn:'+a[1])},
 };
 const api=new Function(...Object.keys(hooks),source+'\nreturn {createRoomPostFX,roomEffects}')( ...Object.values(hooks));
 const scene=new Scene(),camera=new PerspectiveCamera(55,1,.05,1000);
 return {calls,graphs,drawErrors,renderer,constructorError,cleanupError,
  fresh:(advanced=true,compact=false)=>api.createRoomPostFX(renderer,scene,camera,false,advanced,compact),
  owner:()=>api.roomEffects(renderer,scene,camera,mobile)};
}
const retireCalls=f=>f.calls.filter(s=>disposalOrder.includes(s));
function throwOn(graph,name,error){graph[name].addEventListener('dispose',()=>{throw error})}

test('actual native Ultra graph disposes each independent owner once in the existing order, with normal quality intact',()=>{
 const f=createFixture(),fx=f.fresh(),g=f.graphs[0];
 assert.equal(g.mainNode.renderTarget.samples,0);assert.equal(g.mainNode.renderTarget.texture.type,HalfFloatType);
 fx.render();fx.dispose();fx.dispose();
 assert.deepEqual(retireCalls(f),disposalOrder);
 assert.throws(()=>fx.render(),/retired/i);
});
test('actual Three disposal listener failure at every independent stage still attempts all owners and preserves original fault',()=>{
 for(const name of disposalOrder){
  const f=createFixture(),fx=f.fresh(),failure=Error(name+' lost resource');
  assert.ok(f.graphs[0][name]?.addEventListener);
  throwOn(f.graphs[0],name,failure);
  assert.throws(()=>fx.dispose(),e=>e===failure);
  assert.deepEqual(retireCalls(f),disposalOrder,name);
  fx.dispose();assert.deepEqual(retireCalls(f),disposalOrder,name+' idempotent');
 }
});
test('multiple real resource retirement failures preserve both exceptions instead of masking the later owner',()=>{
 const f=createFixture(),fx=f.fresh(),first=Error('pipeline failed'),second=Error('bloom failed');
 throwOn(f.graphs[0],'pipeline',first);throwOn(f.graphs[0],'highlights',second);
 assert.throws(()=>fx.dispose(),e=>e instanceof AggregateError&&e.errors[0]===first&&e.errors[1]===second);
 assert.deepEqual(retireCalls(f),disposalOrder);
});
test('reentrant room owner disposal during the native pipeline event cannot touch its retired graph or recreate during retirement',()=>{
 const f=createFixture(),owner=f.owner();owner.draw(true,true);const graph=f.graphs[0];
 let reentered=0;
 graph.pipeline.addEventListener('dispose',()=>{reentered++;if(reentered===1){owner.dispose();assert.throws(()=>owner.draw(true,true),/retiring/i)}});
 owner.dispose();owner.dispose();assert.equal(reentered,1);assert.deepEqual(retireCalls(f),disposalOrder);
 owner.draw(true,true);assert.equal(f.graphs.length,2);owner.dispose();
 assert.deepEqual(retireCalls(f),[...disposalOrder,...disposalOrder]);
});
test('retirement failure detaches the old graph before callbacks and rejects reuse until a new renderer generation',()=>{
 const f=createFixture(),owner=f.owner();owner.draw(true,true);
 const problem=Error('display target lost');throwOn(f.graphs[0],'display',problem);
 assert.throws(()=>owner.dispose(),e=>e===problem);owner.dispose();
 assert.throws(()=>owner.draw(true,true),e=>e===problem);
 assert.equal(f.graphs.length,1);assert.deepEqual(retireCalls(f),disposalOrder);
 const next=createFixture(),newOwner=next.owner();newOwner.draw(true,true);
 assert.equal(next.graphs.length,1);newOwner.dispose();
 assert.deepEqual(retireCalls(next),disposalOrder);
});
test('normal render fault still drives existing lower graph fallback; disposal fault preserves the draw and cleanup errors and does not allocate a fallback on the damaged owner',()=>{
 const healthy=createFixture(),owner=healthy.owner();
 const problem=Error('native drawing failed');
 healthy.drawErrors.push(problem);owner.draw(true,true);
 assert.equal(healthy.graphs.length,2);assert.equal(healthy.renderer.domElement.dataset.postEffects,'contact');owner.dispose();
 const f=createFixture(),broken=f.owner();broken.draw(true,true);
 const cleanProblem=Error('pipeline material retirement failed');
 throwOn(f.graphs[0],'pipeline',cleanProblem);f.drawErrors.push(problem);
 assert.throws(()=>broken.draw(true,true),error=>error instanceof AggregateError&&error.errors[0]===problem&&error.errors[1]===cleanProblem);
 assert.equal(f.graphs.length,1);assert.deepEqual(retireCalls(f),disposalOrder);
 assert.throws(()=>broken.draw(true,true),e=>e===cleanProblem);
});

const focus={focusM:3.5,focalMm:50,fNumber:2.8};
test("optional photo focus graph reuses existing targets, changes focus without rebuilding, restores exact sharp resource ownership",()=>{
 const f=createFixture(),owner=f.owner();owner.draw(true,true);
 assert.equal(f.calls.filter(x=>x==="photo-create").length,0);
 owner.draw(true,true,false,focus);assert.equal(f.renderer.domElement.dataset.photoFocus,"active");
 assert.equal(f.graphs.length,2);assert.equal(f.calls.filter(x=>x==="photo-create").length,1);
 const same=Object.keys(f.graphs[0]).sort();assert.deepEqual(Object.keys(f.graphs[1]).sort(),same);
 owner.draw(true,true,false,{...focus,focusM:12});assert.equal(f.graphs.length,2);
 assert.equal(f.calls.filter(x=>x==="photo-update").length,3);
 owner.draw(true,true);assert.equal(f.renderer.domElement.dataset.photoFocus,"off");assert.equal(f.graphs.length,3);
 owner.dispose();assert.deepEqual(retireCalls(f),Array.from({length:3},()=>disposalOrder).flat());
});
test("photo graph native render failure retries the identical sharp graph without downshifting the existing Ultra rendering",()=>{
 const f=createFixture(),owner=f.owner();f.drawErrors.push(Error("Photo shader unavailable"));
 owner.draw(true,true,false,focus);assert.equal(f.renderer.domElement.dataset.postEffects,"ssao-fxaa");
 assert.equal(f.renderer.domElement.dataset.photoFocus,"unavailable");assert.equal(f.graphs.length,2);
 owner.draw(true,true,false,focus);assert.equal(f.graphs.length,2);owner.dispose();
 assert.deepEqual(retireCalls(f),[...disposalOrder,...disposalOrder]);
});
test("protected mobile, HDR, unsupported backend, invalid focus and fully disabled graph never allocate photo focus",()=>{
 for(const opt of [{mobile:true},{hdr:true},{native:false}]){
  const f=createFixture(opt),owner=f.owner();owner.draw(true,true,false,focus);
  assert.equal(f.renderer.domElement.dataset.photoFocus,"unavailable");assert.ok(!f.calls.includes("photo-create"));owner.dispose();
 }
 const f=createFixture(),owner=f.owner();owner.draw(true,true,false,{...focus,focusM:NaN});
 assert.equal(f.renderer.domElement.dataset.photoFocus,"unavailable");assert.ok(!f.calls.includes("photo-create"));
 owner.draw(false,true,false,focus);assert.equal(f.renderer.domElement.dataset.postEffects,"off");
 assert.ok(!f.calls.includes("photo-create"));owner.dispose();
});


test('photo construction fault must independently retire native main and bloom allocations before identical sharp retry',()=>{
 const f=createFixture({failPhotoConstruction:true}),owner=f.owner();
 owner.draw(true,true,false,focus);
 assert.equal(f.graphs.length,2);
 assert.equal(f.renderer.domElement.dataset.postEffects,"ssao-fxaa");
 assert.deepEqual(retireCalls(f),['highlights','main']);
 owner.dispose();
 assert.deepEqual(retireCalls(f),['highlights','main',...disposalOrder]);
});
test('late display construction failure must retire completed ambient, bloom and main owners before normal fallback',()=>{
 const f=createFixture({failConstructionAt:'display'}),owner=f.owner();
 owner.draw(true,true);
 assert.equal(f.graphs.length,2);
 assert.equal(f.renderer.domElement.dataset.postEffects,'contact');
 assert.deepEqual(retireCalls(f),['ambient','highlights','main']);
 owner.dispose();
 assert.deepEqual(retireCalls(f),['ambient','highlights','main','pipeline','highlights','main']);
});
test('photo construction plus early retire failure must reject damaged owner and preserve both exact native errors',()=>{
 const f=createFixture({failPhotoConstruction:true,failRetireOnConstruction:true}),owner=f.owner();
 assert.throws(()=>owner.draw(true,true,false,focus),e=>e instanceof AggregateError&&e.errors[0]===f.constructorError&&e.errors[1]===f.cleanupError);
 assert.equal(f.graphs.length,1);assert.deepEqual(retireCalls(f),['highlights','main']);
 assert.throws(()=>owner.draw(true,true),e=>e instanceof AggregateError||e===f.cleanupError);
 owner.dispose();assert.equal(f.graphs.length,1);
});


test('native disposal callback from partial construction cannot reenter draw and allocate another effect',()=>{
 let owner,attempts=0;
 const f=createFixture({failPhotoConstruction:true,onConstructionCleanup:()=>{
   attempts++;owner.dispose();assert.throws(()=>owner.draw(true,true,false,focus),/constructing/i);
 }});
 owner=f.owner();owner.draw(true,true,false,focus);
 assert.equal(attempts,1);assert.equal(f.graphs.length,2);
 // The successful fallback records its own active mode after cleanup reentry.
 owner.draw(true,true,false,focus);assert.equal(f.graphs.length,2);
 owner.dispose();
});
