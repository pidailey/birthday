import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createResolution,pixelRatio} from '../src/rooms/resolution.ts';
import {attachmentScale,estimateAttachmentBytes} from '../src/rooms/render-budget.ts';
import {appleRenderScale,createFrameMeter,createRoomDrawGate} from '../src/video-render.ts';
const capFor=(w,h,p,apple,max=4096)=>base=>{const capped=attachmentScale(w,h,base,p,max);return apple?appleRenderScale(w,h,capped):capped};
const pixels=(w,h,ratio)=>Math.floor(w*ratio)*Math.floor(h*ratio);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,`${a} != ${b}`);
const profiles=[
 {name:'iPhone representative native',w:393,h:852,dpr:3,apple:true,samples:4,hdr:false,effects:false},
 {name:'iPhone representative WebGL fallback',w:393,h:852,dpr:3,apple:true,samples:0,hdr:false,effects:false},
 {name:'Android native/WebGL multisampling',w:412,h:915,dpr:3,apple:false,samples:4,hdr:false,effects:true},
 {name:'Android HDR',w:412,h:915,dpr:3,apple:false,samples:4,hdr:true,effects:true},
 {name:'iPad desktop-mode native',w:1024,h:1366,dpr:2,apple:true,samples:4,hdr:false,effects:false},
];
for(const {name,w,h,dpr,apple,samples,hdr,effects} of profiles)test(name+': each allowed Ultra reduction and recovery reduces the admitted buffer',()=>{
 const p={samples,hdr,effects,advanced:false,mobile:true},cap=capFor(w,h,p,apple),s={q:'ultra',res:'auto',drs:1};
 const c=createResolution(s,true),requested=pixelRatio(s,true,w,h,dpr,1),initial=cap(requested);
 c.reset(0);near(c.ratio(w,h,dpr,cap),initial);
 // On the pinned previous Ultra budgets, a cap after scaling masked both reductions.
 c.reduce(2000,1);const first=c.ratio(w,h,dpr,cap);
 c.reduce(3500,1);const second=c.ratio(w,h,dpr,cap);
 near(first,initial*.88);near(second,initial*.77);
 assert.ok(pixels(w,h,second)<pixels(w,h,first)&&pixels(w,h,first)<pixels(w,h,initial));
 assert.ok(estimateAttachmentBytes(w,h,second,p)<estimateAttachmentBytes(w,h,initial,p));
 const recovered=createResolution(s,true);recovered.afterRecovery(5000);near(recovered.ratio(w,h,dpr,cap),second);
 const rotated=capFor(h,w,p,apple);near(c.ratio(h,w,dpr,rotated),second);
 s.drs=0;near(c.ratio(w,h,dpr,cap),initial);
});
test('mobile lower user-selected scale and hard dimension cap are never raised',()=>{
 const p={samples:0,hdr:false,effects:false,advanced:false,mobile:true},s={q:'med',res:'0.75',drs:1};
 const c=createResolution(s,true),cap=capFor(393,852,p,true);
 near(c.ratio(393,852,3,cap),.75);c.reduce(2000,1);near(c.ratio(393,852,3,cap),.75*.88);
 const small=capFor(10_000,400,p,false,1024);
 assert.equal(c.ratio(10_000,400,3,small),1024/10_000);
});
test('desktop adaptive ratio and attachment arithmetic stay exact for every preset and manual scale',()=>{
 for(const q of ['low','med','high','ultra'])for(const res of ['auto','0.75','1','1.5','2'])for(const dpr of [1,2,3]){
  const s={q,res,drs:1},p={samples:4,hdr:false,effects:q!=='low',advanced:q==='ultra',mobile:false};
  const c=createResolution(s,false),cap=capFor(1920,1080,p,false);c.reset(0);
  const noCap=()=>{throw Error('mobile cap must not execute on desktop')};
  for(const [i,scale] of [1,.88,.77,.67,.58,.5].entries()){
   if(i)c.reduce(i*2000,1);
   const expected=pixelRatio(s,false,1920,1080,dpr,scale),actual=c.ratio(1920,1080,dpr,noCap);
   assert.equal(actual,expected);assert.equal(cap(actual),cap(expected));
  }
 }
});
test('actual runtime sizes mobile via admitted ratio and desktop via unchanged scale then cap',()=>{
 const source=readFileSync(new URL('../src/rooms/runtime.ts',import.meta.url),'utf8');
 const start=source.indexOf('function sizeBuffer(w,h,dpr=devicePixelRatio||1){'),end=source.indexOf('function flushViewport(',start);
 assert.ok(start>=0&&end>start);
 const fn=new Function('resolution','renderer','output','G','mobileVideoBudget','glEl','postEffectsEnabled','attachmentScale','appleRenderScale','estimateAttachmentBytes','performance',
 `let attachmentBytes=0;${source.slice(start,end)};return (w,h,dpr)=>{sizeBuffer(w,h,dpr);return attachmentBytes;}`);
 for(const mobile of [false,true]){
  const w=393,h=852,dpr=3,apple=mobile,G={q:'ultra',res:'auto',drs:1},p={samples:4,hdr:false,effects:!apple,advanced:!mobile,mobile};
  const c=createResolution(G,mobile),glEl={width:0,height:0},renderer={samples:4,ratio:0,getPixelRatio(){return this.ratio},setDrawingBufferSize(a,b,r){this.ratio=r;glEl.width=Math.floor(a*r);glEl.height=Math.floor(b*r)}};
  const size=fn(c,renderer,{lost:false,hdr:false,apple,maxTextureDimension:4096},G,mobile,glEl,()=>!apple,attachmentScale,appleRenderScale,estimateAttachmentBytes,{now:()=>2000});
  c.reset(0);c.reduce(2000,2);
  const cap=capFor(w,h,p,apple),expected=mobile?cap(pixelRatio(G,mobile,w,h,dpr,1))*.77:cap(pixelRatio(G,mobile,w,h,dpr,.77));
  assert.equal(size(w,h,dpr),estimateAttachmentBytes(w,h,expected,p));near(renderer.ratio,expected);
  assert.equal(glEl.width,Math.floor(w*expected));assert.equal(glEl.height,Math.floor(h*expected));
 }
});
test('synthetic 60/120-Hz display gate respects explicit 30 or 60 without calling GPU',()=>{
 for(const hz of [60,120])for(const target of [30,60]){
  const gate=createRoomDrawGate(),meter=createFrameMeter();let count=0;
  for(let i=0;i<hz*10;i++){const now=i*1000/hz;if(gate(now,target)){count++;meter.observePhases(2,4);meter.record(now)}}
  assert.equal(count,target*10);assert.equal(meter.stats.fps,target);assert.equal(meter.stats.simulationMs,2);assert.equal(meter.stats.submissionMs,4);
 }
});
