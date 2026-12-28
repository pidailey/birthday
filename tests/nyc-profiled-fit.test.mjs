import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';
import {profiledFacadeComponent,profiledFitStats} from '../src/nyc/facade-architecture/regenerated-components.ts';import {planOriginalFacade,iterOriginalFacadeInstances} from '../src/nyc/facade-architecture/regenerated-building.ts';import {cityBuildingProfile} from '../src/nyc/facade-architecture/city-building-profile.ts';
// Hash pins captured from the exact prior verified binary-search component
// implementation b335dbe8794686c430b0169e44b84ebee902b25631cdbc560a20c278606f08e2.
// Includes every position/normal/UV/metric axis/index byte and design metrics.
function hash(c){const h=createHash('sha256');h.update(JSON.stringify({key:c.key,triangles:c.triangles,design:c.design}));for(const [role,g] of Object.entries(c.roles)){h.update(role);for(const k of ['position','normal','uv','metricUvAxes','index']){const a=g[k];h.update(k);h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength))}}return h.digest('hex')}
const fam=['brownstone','prewar-masonry','postwar-residential','commercial','industrial','civic','curtain-wall','service'],bands=['ground','entry','upper','crown','solid','flat'],opening=['sash','paired','ribbon','industrial','curtain','louver','punched'],roofs=['cornice','coping','metal-cap','parapet','frieze'];
test('analytical profiled aperture retains exact frozen template bytes across all family/band/parity combinations',()=>{
 let seed=7345137;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};const digest=createHash('sha256');let count=0;
 for(const [f,family] of fam.entries())for(const [b,band] of bands.entries())for(const variant of [0,1])for(const ends of [0,1,2,3])for(let i=0;i<5;i++){
   const p={opening:family==='service'?'louver':family==='curtain-wall'?'curtain':opening[Math.floor(rand()*opening.length)],roofEdge:roofs[Math.floor(rand()*roofs.length)],glazingRatio:i===0?.08:i===1?.86:.1+rand()*.74,frameM:.036+rand()*.053,year:i%2?1910:1986,groundCourseM:.22+rand()*.6};const w=.88+rand()*4.2,h=1.5+rand()*4.7;
   if(ends===(f+b+variant)%4&&i===(f+2*b+variant)%5){digest.update(hash(profiledFacadeComponent(family,band,variant,p,w,h,ends)));count++}
 }
 assert.equal(count,96);assert.equal(digest.digest('hex'),'8afcac67806f953112d52a491b8f63dbb00cdd74d0bc7a82cf9f3cc5b4a93192');assert.ok(profiledFitStats().exactAnalyticFits>0);
});
test('exact gross-area tie on human-scale door plateau explicitly falls back to old search and preserves bytes',()=>{
 const before=profiledFitStats().guardedLegacyFits,p={opening:'punched',roofEdge:'coping',glazingRatio:.09,frameM:.06,groundCourseM:.4,year:1980};
 const c=profiledFacadeComponent('postwar-residential','entry',0,p,.95/.3,2.08/.3,0);assert.equal(hash(c),'07ecb541ac86f81c1a38ddecf3a08ec164bc85b5b3b03635207a00f66183bdb3');assert.equal(profiledFitStats().guardedLegacyFits,before+1);
});
test('largest exact mapped building stage retains all 41,202 instances / exact frozen per-template byte digest',()=>{
 const read=n=>readFileSync(new URL('../public/nyc-data/'+n,import.meta.url)),manifest=JSON.parse(read('manifest.json')),[pack,o,l]=manifest.tiles['8,0'],b=JSON.parse(gunzipSync(read(pack).subarray(o,o+l))).b[48];assert.equal(b[3],1088961);
 const p=planOriginalFacade(b,cityBuildingProfile(b));assert.equal(p.cost.instances,41202);assert.equal(p.cost.triangles,3122726);const unique=new Set,digest=createHash('sha256');let count=0,triangles=0;
 for(const i of iterOriginalFacadeInstances(p)){if(!unique.has(i.component.key)){unique.add(i.component.key);digest.update(hash(i.component))}count++;triangles+=i.component.triangles}
 assert.equal(count,41202);assert.equal(triangles,3122726);assert.equal(unique.size,55);assert.equal(digest.digest('hex'),'d2105e326a233266f00cc01219ae7a520f2c435d30b37ca22f77fbb726278771');
});
