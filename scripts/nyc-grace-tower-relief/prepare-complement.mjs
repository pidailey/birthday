// Offline constrained planar triangulation: original vertices only. All
// boundary edges mandatory, no Steiner points, no moving source/aperture,
// no fragile aligned-hole bridge. Maximal visible noncrossing diagonal graph
// yields triangular faces; exact boundary and area proofs fail on ambiguity.
import {createHash} from 'node:crypto';import {readFileSync,writeFileSync} from 'node:fs';
import {graceTowerComplementInput} from '../../src/nyc/landmarks/grace-tower-relief.ts';
import {graceFarSource} from '../../src/nyc/historical-crown.ts';
const EPS=1e-9;
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area=p=>p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a[0]*b[1]-a[1]*b[0]},0)*.5;
const key=(a,b)=>a<b?`${a},${b}`:`${b},${a}`;
const midpoint=(a,b,t=.5)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
function inLoop(p,loop){let inside=false;for(let i=0,j=loop.length-1;i<loop.length;j=i++)if((loop[i][1]>p[1])!==(loop[j][1]>p[1])&&p[0]<(loop[j][0]-loop[i][0])*(p[1]-loop[i][1])/(loop[j][1]-loop[i][1])+loop[i][0])inside=!inside;return inside}
function fingerprint(outer,holes){const s=JSON.stringify([outer,holes]);let h=0xcbf29ce484222325n;for(let i=0;i<s.length;i++){h^=BigInt(s.charCodeAt(i));h=BigInt.asUintN(64,h*0x100000001b3n)}return h.toString(16)}
function constrained({side,outer,holes}){
 const loops=[outer,...holes],vertices=loops.flat(),edges=[],boundary=new Set,loopEdges=[];const inDomain=p=>inLoop(p,outer)&&!holes.some(h=>inLoop(p,h));
 let at=0;for(const l of loops){const set=new Set;for(let i=0;i<l.length;i++){const a=at+i,b=at+(i+1)%l.length,k=key(a,b);edges.push([a,b]);boundary.add(k);set.add(k)}loopEdges.push(set);at+=l.length}
 const n=vertices.length,edgeKeys=new Set(boundary);
 function onInterior(a,b,p){const q=cross(a,b,p);if(Math.abs(q)>EPS)return false;const dx=b[0]-a[0],dy=b[1]-a[1],den=dx*dx+dy*dy,t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den;return t>1e-8&&t<1-1e-8}
 function crosses(i,j,x,y){if(i===x||i===y||j===x||j===y)return false;const a=vertices[i],b=vertices[j],c=vertices[x],d=vertices[y],v=[cross(a,b,c),cross(a,b,d),cross(c,d,a),cross(c,d,b)];
  if(((v[0]>EPS&&v[1]<-EPS)||(v[0]<-EPS&&v[1]>EPS))&&((v[2]>EPS&&v[3]<-EPS)||(v[2]<-EPS&&v[3]>EPS)))return true;
  return onInterior(a,b,c)||onInterior(a,b,d)||onInterior(c,d,a)||onInterior(c,d,b);
 }
 const candidates=[];
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  if(boundary.has(key(i,j)))continue;const a=vertices[i],b=vertices[j],dx=b[0]-a[0],dy=b[1]-a[1];
  if(![.24,.5,.76].every(t=>inDomain(midpoint(a,b,t))))continue;
  if(vertices.some((p,k)=>k!==i&&k!==j&&onInterior(a,b,p)))continue;
  if(edges.some(([x,y])=>crosses(i,j,x,y)))continue;
  candidates.push({i,j,len:dx*dx+dy*dy});
 }
 candidates.sort((a,b)=>a.len-b.len||a.i-b.i||a.j-b.j);
 for(const {i,j} of candidates)if(!edges.some(([x,y])=>crosses(i,j,x,y))){edges.push([i,j]);edgeKeys.add(key(i,j))}
 const adj=Array.from({length:n},()=>[]);for(const [a,b] of edges){adj[a].push(b);adj[b].push(a)}for(let i=0;i<n;i++)adj[i].sort((a,b)=>Math.atan2(vertices[a][1]-vertices[i][1],vertices[a][0]-vertices[i][0])-Math.atan2(vertices[b][1]-vertices[i][1],vertices[b][0]-vertices[i][0])||a-b);
 const seen=new Set,triangles=[];let outerFaces=0,holeFaces=0;
 for(const [a0,b0] of edges)for(const [aa,bb] of [[a0,b0],[b0,a0]]){
  if(seen.has(`${aa},${bb}`))continue;let a=aa,b=bb;const loop=[];
  for(let k=0;k<edges.length*2+1;k++){
   if(seen.has(`${a},${b}`)){if(a!==aa||b!==bb)throw Error('Face traversal crossed visited edge');break}
   seen.add(`${a},${b}`);loop.push(a);const ring=adj[b],ix=ring.indexOf(a);if(ix<0)throw Error('Missing graph adjacency');[a,b]=[b,ring[(ix+ring.length-1)%ring.length]];
   if(a===aa&&b===bb)break;if(k===edges.length*2)throw Error('Unclosed graph face');
  }
  const ar=area(loop.map(i=>vertices[i]));if(ar<-EPS){outerFaces++;continue}
  if(ar<=EPS)throw Error(`Zero area planar graph face ${side}: ${loop}`);
  const faceKeys=new Set(loop.map((v,i)=>key(v,loop[(i+1)%loop.length])));
  if(loopEdges.slice(1).some(h=>h.size===faceKeys.size&&[...h].every(k=>faceKeys.has(k)))){holeFaces++;continue}
  if(loop.length!==3)throw Error(`Nontriangular bounded complement face ${side}: ${loop}`);
  const center=[loop.reduce((t,i)=>t+vertices[i][0],0)/3,loop.reduce((t,i)=>t+vertices[i][1],0)/3];if(!inDomain(center))throw Error('Triangle outside exact complement');triangles.push(loop);
 }
 if(outerFaces!==1||holeFaces!==holes.length||seen.size!==edges.length*2)throw Error(`Unexpected graph faces ${side}: outer ${outerFaces}, holes ${holeFaces}`);
 const incidence=new Map();for(const f of triangles)for(let i=0;i<3;i++){const k=key(f[i],f[(i+1)%3]);incidence.set(k,(incidence.get(k)??0)+1)}
 if([...boundary].some(k=>incidence.get(k)!==1)||[...incidence].some(([k,n])=>n!==(boundary.has(k)?1:2)))throw Error('Exact original boundary incidence mismatch');
 const expected=Math.abs(area(outer))-holes.reduce((n,h)=>n+Math.abs(area(h)),0),actual=triangles.reduce((n,t)=>n+area(t.map(i=>vertices[i])),0);
 if(Math.abs(expected-actual)>1e-6||triangles.length!==n+holes.length*2-2)throw Error(`Exact complement area/count mismatch ${side}: ${actual}/${expected}`);
 console.log('Grace exact constrained side',side,{vertices:n,holes:holes.length,triangles:triangles.length,edges:edges.length,expected,actual,outerFaces,holeFaces});
 return {side,vertexCount:n,holes:holes.length,fingerprint:fingerprint(outer,holes),area:actual,triangles};
}
const source=new URL('../nyc-grace-source/grace-source.json',import.meta.url),bytes=readFileSync(source),sha=createHash('sha256').update(bytes).digest('hex');if(sha!=='821f2089cf1b5b1104e4b8962c7687c0deeff5c40c84545c693d01d06998dd6c')throw Error('Source edition mismatch');
const result={schema:1,sourceSha256:sha,sides:graceTowerComplementInput(graceFarSource()).map(constrained)};const output=new URL('complement.json',import.meta.url),content=JSON.stringify(result)+'\n';
if(process.argv.includes('--check')){if(readFileSync(output,'utf8')!==content)throw Error('Grace complement reproduction mismatch')}else writeFileSync(output,content);
console.log('Grace constrained complement SHA256',createHash('sha256').update(content).digest('hex'));
