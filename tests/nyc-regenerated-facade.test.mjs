import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {insidePolygon,distanceToSegment} from '../src/nyc/model.ts';
import {sharedFacadeComponent,metricFacadeUV} from '../src/nyc/facade-architecture/regenerated-components.ts';
import {planOriginalFacade,visitOriginalFacadeInstances,iterOriginalFacadeInstances,originalFacadeRow} from '../src/nyc/facade-architecture/regenerated-building.ts';
import {cityBuildingProfile} from '../src/nyc/facade-architecture/city-building-profile.ts';
const families=['brownstone','prewar-masonry','postwar-residential','commercial','industrial','civic','curtain-wall','service'];
const bands=['ground','entry','upper','crown','solid','flat'];
const profile=(kind='rowhouse',floors=4,wall='brown-brick')=>({kind,wall,opening:'sash',roofEdge:'cornice',bayPitchM:2.4,recessM:.34,floorCount:floors,floorSource:'administrative-hint',floorPitchM:3.4,seed:391});
const quad=[0,0,120,0,120,100,0,100];
const tuple=(poly=[quad],height=136)=>[height,48,1910,12345,0,poly];
const cross=(a,b,c)=>[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
const pos=(g,i)=>Array.from(g.position.subarray(i*3,i*3+3));
function coverage(t,grid=17){
 const tri=[];for(const g of Object.values(t.roles))for(let i=0;i<g.index.length;i+=3){const q=Array.from(g.index.subarray(i,i+3),j=>pos(g,j));if(Math.abs(cross(...q)[2])>1e-10)tri.push(q)}
 const s=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
 for(let i=0;i<grid;i++)for(let j=0;j<grid;j++){
   const x=(i+.37)/grid,y=(j+.71)/grid;assert.ok(tri.some(q=>{const v=[s(q[0],q[1],x,y),s(q[1],q[2],x,y),s(q[2],q[0],x,y)];return v.every(a=>a>=-1e-8)||v.every(a=>a<=1e-8)}),`${t.key} missing projected exterior coverage at ${x},${y}`);
 }
}
test('all original shared templates have complete exterior coverage, actual indexed relief, finite metric coordinate attributes & outward normals',()=>{
 let total=0;
 for(const family of families)for(const band of bands)for(const variant of [0,1]){
  const t=sharedFacadeComponent(family,band,variant);assert.equal(sharedFacadeComponent(family,band,variant),t);coverage(t);
  let tris=0,levels=new Set();for(const [role,g] of Object.entries(t.roles)){
   const n=g.position.length/3;assert.equal(g.normal.length,n*3);assert.equal(g.uv.length,n*2);assert.equal(g.metricUvAxes.length,n*2);assert.ok(g.index.length%3===0);
   for(let i=0;i<n;i++){
    const [x,y,z]=pos(g,i),q=Array.from(g.normal.subarray(i*3,i*3+3));assert.ok([x,y,z,...q].every(Number.isFinite));assert.ok(x>=-1e-6&&x<=1+1e-6&&y>=-1e-6&&y<=1+1e-6&&z>=-1-1e-6&&z<=1e-6);
    if(z<-1e-7){assert.ok(x>=.045-1e-6&&x<=.955+1e-6,`${t.key}: recessed corner extent ${x}`);levels.add(z)}assert.ok(Math.abs(Math.hypot(...q)-1)<1e-6);
   }
   for(let i=0;i<g.index.length;i+=3){const ids=Array.from(g.index.subarray(i,i+3)),[a,b,c]=ids.map(j=>pos(g,j)),normal=cross(a,b,c),length=Math.hypot(...normal);assert.ok(length>1e-10,`${t.key} degenerate tri`);const n0=Array.from(g.normal.subarray(ids[0]*3,ids[0]*3+3));assert.ok(normal.reduce((s,x,k)=>s+x*n0[k],0)/length>.94,`${t.key}: discordant winding/normal`)}
   const uv=metricFacadeUV(g,[2.4,3.3,.34],1.5);assert.equal(uv.length,g.uv.length);assert.ok(uv.every(Number.isFinite));if(role==='glass')assert.deepEqual(uv,g.uv);
   tris+=g.index.length/3;
  }
  assert.equal(tris,t.triangles);if(band!=='flat'&&band!=='solid'&&family!=='service'){assert.ok(t.roles.glass&&t.roles.recess&&levels.size>=7,`${t.key} must not collapse to flat facade`)}total+=tris;
 }
 console.log('96 template variants, shared triangle total',total);
});
const reverse=r=>{const q=[];for(let i=r.length-2;i>=0;i-=2)q.push(r[i],r[i+1]);return q};
function onBoundary(b,x,z){return b[5].some(r=>{for(let i=0;i<r.length;i+=2){const j=(i+2)%r.length;if(distanceToSegment(x,z,r[i]/10,r[i+1]/10,r[j]/10,r[j+1]/10).distance<1e-5)return true}return false})}
function transformed(m,v){return [m[0]*v[0]+m[4]*v[1]+m[8]*v[2]+m[12],m[1]*v[0]+m[5]*v[1]+m[9]*v[2]+m[13],m[2]*v[0]+m[6]*v[1]+m[10]*v[2]+m[14]]}
function checkPlan(b,p,opt,points=true){
 const plan=planOriginalFacade(b,p,opt);assert.ok(plan);let count=0,tri=0;const seen=new Set,edgeCounts=new Map;let top=-Infinity,bottom=Infinity;
 for(let row=0;row<plan.rows.count;row++){const q=originalFacadeRow(plan,row);assert.ok(q.height>0);if(row){const prev=originalFacadeRow(plan,row-1);assert.ok(Math.abs(prev.base+prev.height-q.base)<1e-8)}}
 visitOriginalFacadeInstances(plan,i=>{
  count++;tri+=i.component.triangles;const q=`${i.edgeIndex}:${i.row}:${i.column}`;assert.ok(!seen.has(q));seen.add(q);edgeCounts.set(i.edgeIndex,(edgeCounts.get(i.edgeIndex)||0)+1);
  const m=i.matrix;assert.ok((m[0]*m[10]-m[2]*m[8])*m[5]>0);bottom=Math.min(bottom,m[13]);top=Math.max(top,m[13]+m[5]);
  if(points)for(const g of Object.values(i.component.roles))for(let k=0;k<g.position.length/3;k++){
    const [x,y,z]=transformed(m,pos(g,k));assert.ok(y>=plan.rows.base-1e-6&&y<=plan.rows.top+1e-6);assert.ok(insidePolygon(b[5],x,z)||onBoundary(b,x,z),`source envelope exceeded at ${x},${z} for edge ${i.edgeIndex}`);
  }
 });
 assert.equal(count,plan.cost.instances);assert.equal(tri,plan.cost.triangles);assert.equal(plan.cost.instanceBytes,76*count);
 assert.ok(Math.abs(bottom-plan.rows.base)<1e-8&&Math.abs(top-plan.rows.top)<1e-8);for(const e of plan.edges)assert.equal(edgeCounts.get(e.edgeIndex),e.columns*plan.rows.count);
 return plan;
}
test('all floors, clockwise / counterclockwise outer and inner edges, concave and acute edges stay inside exact mapped footprint',()=>{
 const hole=[30,30,70,30,70,70,30,70],concave=[0,0,120,0,120,20,40,20,40,100,120,100,120,120,0,120],acute=[0,0,110,0,3,100];
 for(const poly of [[quad],[reverse(quad)],[quad,hole],[reverse(quad),reverse(hole)],[concave],[acute]]){
  const b=tuple(poly),q=checkPlan(b,profile());assert.equal(q.rows.count,4);assert.equal(q.edges.length,poly.reduce((s,r)=>s+r.length/2,0));
 }
 const q=checkPlan(tuple(),profile());assert.ok(q.edges.every(e=>e.depth>.27),'ordinary orthogonal shell must retain meaningful physical depth');
});
test('tall, low/mapped estimated, unusually long/short and measured-crown wall heights have complete coverage without four/twelve floor limits',()=>{
 const tower=tuple([quad],3120),t=checkPlan(tower,profile('curtain-tower',90,'glass'),undefined,false);assert.equal(t.rows.count,90);assert.equal(t.family,'curtain-wall');
 const smaller=checkPlan(tuple([quad],15),profile('utility',1,'metal'));assert.equal(smaller.rows.count,1);
 const long=tuple([[0,0,2000,0,2000,2,0,2]],65);long[4]=1;const l=checkPlan(long,profile('warehouse',2,'concrete'),undefined,false);assert.equal(l.edges.length,4);assert.ok(l.mappedApproximate&&l.edges.some(e=>e.length>120)&&l.edges.some(e=>e.length<2.4));
 const partial=checkPlan(tower,profile('curtain-tower',90,'glass'),{wallTopM:260.7},false);assert.equal(partial.rows.top,260.7);assert.equal(partial.rows.basis,'original-partial-wall');
 assert.equal(planOriginalFacade(tower,profile(),{excludeEntire:true}),null);assert.equal(planOriginalFacade(tower,profile(),{wallTopM:500}),null);
});
test('large building iterator can pause/resume exact order with unchanged plan, and the real profile administrative floor hint is retained',()=>{
 const b=tuple([quad],3120),p=cityBuildingProfile(b,{qualified:true,profile:'commercial',bands:40,bays:[5,5,5,5],floorHint:90,window:{left:.2,right:.8,bottom:.2,top:.8}});
 assert.equal(p.floorSource,'administrative-hint');const q=planOriginalFacade(b,p);assert.equal(q.rows.count,90);
 const it=iterOriginalFacadeInstances(q),first=[];for(let k=0;k<11;k++)first.push(it.next().value);const rest=Array.from(it),all=Array.from(iterOriginalFacadeInstances(q));assert.equal(first.length+rest.length,q.cost.instances);assert.deepEqual(first.concat(rest),all);assert.ok(q.cost.instances>1000);
});
test('every mapped part in exact 334-tile corpus has complete cost plan; no metadata/range exclusion',()=>{
 const dir=new URL('../public/nyc-data/',import.meta.url),read=n=>readFileSync(new URL(n,dir)),manifest=JSON.parse(read('manifest.json')),packs=new Map;
 const stats={parts:0,rejected:[],edges:0,courtyardParts:0,lowParts:0,estimatedParts:0,flatContactEdges:0,instances:0,maxInstancePart:0,maxTrianglesPart:0,maxInstancesAt:null,maxTrianglesAt:null,maxBoundaryEdgesAt:null,maxBoundaryEdges:0,checkedInteriorEdges:0,correctedLocalWindingEdges:0,interiorAnomalies:[]};
 for(const [id,[pack,offset,length]] of Object.entries(manifest.tiles)){
  if(!packs.has(pack))packs.set(pack,read(pack));const tile=JSON.parse(gunzipSync(packs.get(pack).subarray(offset,offset+length)));
  for(const [index,b] of tile.b.entries()){
   const p=cityBuildingProfile(b);
   const q=planOriginalFacade(b,p);stats.parts++;if(!q){stats.rejected.push([id,index,b[0],b[3]]);continue}
   stats.edges+=q.edges.length;stats.courtyardParts+=Number(b[5].length>1);stats.lowParts+=Number(b[0]<35);stats.estimatedParts+=Number(!!b[4]);stats.flatContactEdges+=q.flatContactEdges;stats.correctedLocalWindingEdges+=q.correctedLocalWindingEdges;stats.instances+=q.cost.instances;if(q.cost.instances>stats.maxInstancePart){stats.maxInstancePart=q.cost.instances;stats.maxInstancesAt=[id,index,b[3]]}if(q.cost.triangles>stats.maxTrianglesPart){stats.maxTrianglesPart=q.cost.triangles;stats.maxTrianglesAt=[id,index,b[3]]}if(q.edges.length>stats.maxBoundaryEdges){stats.maxBoundaryEdges=q.edges.length;stats.maxBoundaryEdgesAt=[id,index,b[3]]}
   assert.ok(q.edges.length>0&&q.cost.instances>=q.edges.length&&q.rows.top===b[1]/10+b[0]/10);
   for(const e of q.edges){if(e.flat)continue;stats.checkedInteriorEdges++;const [tx,tz]=e.tangent,[nx,nz]=e.outward;
    for(const u of [e.width*.065,e.length*.5,e.length-e.width*.065]){
     const x=e.start[0]+tx*u-nx*e.depth*.98,z=e.start[1]+tz*u-nz*e.depth*.98;
     if(!insidePolygon(b[5],x,z)&&!onBoundary(b,x,z)){stats.interiorAnomalies.push([id,index,e.edgeIndex,x,z]);break}
    }
   }
  }
 }
 console.log('exact corpus original facade planning',JSON.stringify(stats));assert.equal(stats.parts,45168);assert.deepEqual(stats.rejected,[]);assert.deepEqual(stats.interiorAnomalies,[]);
});
