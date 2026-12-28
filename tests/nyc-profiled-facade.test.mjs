import test from 'node:test';import assert from 'node:assert/strict';
import {profiledFacadeComponent,profiledFacadeTriangleCount,metricFacadeUV,profiledFacadeCacheSize} from '../src/nyc/facade-architecture/regenerated-components.ts';
import {planOriginalFacade,iterOriginalFacadeInstances} from '../src/nyc/facade-architecture/regenerated-building.ts';
import {cityBuildingProfile} from '../src/nyc/facade-architecture/city-building-profile.ts';
const P=(opening,roofEdge,glazingRatio,frameM,year=1908)=>({opening,roofEdge,glazingRatio,frameM,year,groundCourseM:.42});
const cases=[['brownstone',P('sash','cornice',.32,.061)],['prewar-masonry',P('sash','cornice',.41,.060)],['postwar-residential',P('ribbon','parapet',.46,.057,1965)],['commercial',P('paired','coping',.40,.065,1980)],['industrial',P('industrial','cornice',.626,.053)],['civic',P('paired','frieze',.35,.076)],['curtain-wall',P('curtain','metal-cap',.716,.051,2000)],['service',P('louver','coping',.167,.074,1970)]];
const vertex=(g,i)=>Array.from(g.position.subarray(i*3,i*3+3));
const cross=(a,b,c)=>[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
function coverage(t,grid=17){const tris=[];for(const g of Object.values(t.roles))for(let i=0;i<g.index.length;i+=3){const p=Array.from(g.index.subarray(i,i+3),j=>vertex(g,j));if(Math.abs(cross(...p)[2])>1e-10)tris.push(p)}const s=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);for(let i=0;i<grid;i++)for(let j=0;j<grid;j++){const x=(i+.31)/grid,y=(j+.65)/grid;assert.ok(tris.some(q=>{const v=[s(q[0],q[1],x,y),s(q[1],q[2],x,y),s(q[2],q[0],x,y)];return v.every(a=>a>=-1e-8)||v.every(a=>a<=1e-8)}),`${t.key} uncovered ${x},${y}`)}}
function edges(t,x){const out=new Set;for(const role of ['trim','accent'])for(const p of (t.roles[role]?[...t.roles[role].position]:[]).reduce((n,v,i,a)=>{if(i%3===0)n.push(a.slice(i,i+3));return n},[]))if(Math.abs(p[0]-x)<1e-6&&p[1]>.86)out.add(p.slice(1).map(v=>v.toFixed(5)).join(','));return [...out].sort()}
test('profiled gross aperture and metric frame on representative family targets, physical service louvers and historic shutters',()=>{
 for(const [family,p] of cases)for(const variant of [0,1]){
  const w=2.4,h=3.3,t=profiledFacadeComponent(family,'upper',variant,p,w,h,0),m=t.design;coverage(t);assert.equal(profiledFacadeTriangleCount(family,'upper',variant,p,w,h,0),t.triangles);
  assert.ok(Math.abs(m.requestedGross-p.glazingRatio)<=.0026);
  if(family!=='service'){assert.ok(t.roles.glass&&t.roles.recess);assert.ok(Math.abs(m.realizedGross-p.glazingRatio)<.006,`${family} ratio ${m.realizedGross}`)}
  else {assert.equal(m.louver,true);assert.ok(t.roles.frame&&t.roles.recess);assert.equal(t.roles.glass,undefined);assert.ok(t.roles.frame.index.length>40)}
  assert.ok(Math.abs(m.frameFractionX*w-p.frameM)<.0037,`${family} x-frame scale`);assert.ok(Math.abs(m.frameFractionY*h-p.frameM)<.0037,`${family} y-frame scale`);
  if(family==='brownstone'||family==='prewar-masonry')assert.equal(m.shutters,!!variant);
 }
 const door=profiledFacadeComponent('brownstone','entry',0,P('sash','cornice',.18,.061),2.0,3.0,0);assert.ok(door.design.openingWidthFraction*2>=.947&&door.design.openingHeightFraction*3>=2.075);assert.ok(door.design.clamped);
 const a=profiledFacadeComponent('brownstone','upper',0,cases[0][1],2.4,3.3,0),b=profiledFacadeComponent('brownstone','upper',1,cases[0][1],2.4,3.3,0);assert.ok(b.roles.wood&&b.triangles>a.triangles);
});
test('sculpted course is genuinely continuous across every internal bay seam; exact actual edge caps stay at plane',()=>{
 for(const [family,p] of cases)for(const band of ['ground','upper','crown']){
  const left=profiledFacadeComponent(family,band,1,p,2.4,3.3,1),middle=profiledFacadeComponent(family,band,0,p,2.4,3.3,0),right=profiledFacadeComponent(family,band,1,p,2.4,3.3,2);
  assert.deepEqual(edges(left,1),edges(middle,0),`${family} ${band}: left profile continuity`);assert.deepEqual(edges(middle,1),edges(right,0),`${family} ${band}: right profile continuity`);
  for(const t of [left,middle,right]){
   coverage(t,11);for(const g of Object.values(t.roles))for(let i=0;i<g.position.length/3;i++){
    const [x,y,z]=vertex(g,i);assert.ok(x>=-1e-6&&x<=1+1e-6&&y>=-1e-6&&y<=1+1e-6&&z>=-1-1e-6&&z<=1e-6);
    if(t.design.endMask&1&&x<.045-1e-6)assert.ok(Math.abs(z)<1e-6);if(t.design.endMask&2&&x>.955+1e-6)assert.ok(Math.abs(z)<1e-6);
   }
  }
 }
});
test('metric texture origin provides optional exact across-bay and row phase continuity, glass local UV unchanged',()=>{
 const t=profiledFacadeComponent('brownstone','upper',0,cases[0][1],2.4,3.3,0);const g=t.roles.wall,span=1.4,uv0=metricFacadeUV(g,[2.4,3.3,.3],span,[0,0,0]),uv1=metricFacadeUV(g,[2.4,3.3,.3],span,[2.4,3.3,0]);
 for(let i=0;i<g.uv.length;i++)assert.ok(Math.abs(uv1[i]-uv0[i]-([2.4,3.3,0][g.metricUvAxes[i]]/span))<1e-6);
 assert.deepEqual(metricFacadeUV(t.roles.glass,[2.4,3.3,.3],span,[0,0,0]),metricFacadeUV(t.roles.glass,[2.4,3.3,.3],span,[4.8,6.6,0]));
});
test('staged exact actual geometry cost remains equal to emitted enhanced instances; cache bounded and per-edge/floor continuous metric phase',()=>{
 const b=[487,58,1902,912341,0,[[0,0,181,0,181,142,0,142],[30,30,80,30,80,80,30,80]]],p=cityBuildingProfile(b),q=planOriginalFacade(b,p);let n=0,tris=0;
 for(const i of iterOriginalFacadeInstances(q)){n++;tris+=i.component.triangles;assert.equal(i.metricOrigin[0],i.column*i.dimensions[0]);assert.ok(Math.abs(i.metricOrigin[1]-(i.matrix[13]-q.rows.base))<1e-8)}assert.equal(n,q.cost.instances);assert.equal(tris,q.cost.triangles);
 for(let k=0;k<1100;k++)profiledFacadeComponent('prewar-masonry','upper',k%2,P('sash','cornice',.15+(k%90)*.004,.04+Math.floor(k/90)*.003),1.3+(k%17)*.07,2.7+(k%33)*.041,k%4);
 assert.ok(profiledFacadeCacheSize()<=1024);
});
