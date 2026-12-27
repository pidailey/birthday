import test from 'node:test';
import assert from 'node:assert/strict';
import {FURNITURE_KINDS,FURNITURE_PALETTE,furnitureRecipe,furnitureTriangles,furnitureEnvelope} from '../src/nyc/street-furniture/recipes.ts';
test('all seven illustrative furniture families are deterministic, finite and metric',()=>{
 const bounds={signal:[4.5,6],sign:[2.5,3.7],hydrant:[.6,1],bin:[.7,1.2],bench:[.75,1.1],bollard:[.7,1.3],streetlight:[7,10]};
 for(const kind of FURNITURE_KINDS)for(const lod of ['near','medium'])for(const seed of [0,1,2,7,4294967295]){
  const r=furnitureRecipe(kind,lod,seed);assert.deepEqual(r,furnitureRecipe(kind,lod,seed));
  assert.ok(r.height>=bounds[kind][0]&&r.height<=bounds[kind][1]);assert.ok(r.footprint.x>0&&r.footprint.z>0);
  assert.equal(r.triangles,furnitureTriangles(r.parts));assert.ok(r.triangles<=(lod==='near'?1250:400));
  for(const v of r.parts){assert.ok(v.surface in FURNITURE_PALETTE);assert.ok(Number.isInteger(v.color)&&v.color>=0&&v.color<=0xffffff);
   if(v.shape==='box'){assert.ok(v.center.every(Number.isFinite)&&v.size.every(x=>Number.isFinite(x)&&x>0));assert.ok(v.center[1]-v.size[1]/2>=-.00001)}
   else{assert.ok([...v.from,...v.to].every(Number.isFinite)&&v.from[1]>=0&&v.to[1]>=0);assert.ok(v.bottom>0&&v.top>0&&v.sides>=5&&v.sides<=10);assert.ok(Math.hypot(...v.from.map((n,i)=>n-v.to[i]))>0)}
  }
 }
});
test('LOD keeps identical physical ground footprint, never inserts text, brands or signal state',()=>{
 for(const kind of FURNITURE_KINDS){const a=furnitureRecipe(kind,'near',2),b=furnitureRecipe(kind,'medium',2);assert.deepEqual(a.footprint,b.footprint);assert.equal(a.height,b.height);assert.ok(a.triangles>b.triangles);assert.ok(a.parts.length>b.parts.length)}
 assert.equal(furnitureRecipe('signal','near').parts.filter(p=>p.surface==='lens').length,3);assert.ok(!('text' in furnitureRecipe('sign','near')));
});
test('materials are non-emissive batch surface classes with bounded PBR values',()=>{
 for(const v of Object.values(FURNITURE_PALETTE)){assert.ok(v.roughness>=0&&v.roughness<=1&&v.metalness>=0&&v.metalness<=1);assert.equal('emissive' in v,false)}
});

test('full primitive envelope includes elevated overhang, not merely curb footprint',()=>{
 for(const kind of FURNITURE_KINDS)for(const lod of ['near','medium']){
  const r=furnitureRecipe(kind,lod,3);assert.deepEqual(r.envelope,furnitureEnvelope(r.parts));
  for(const v of [...r.envelope.min,...r.envelope.max])assert.ok(Number.isFinite(v));
  assert.ok(r.envelope.min[1]>=-.00001&&r.envelope.max[1]<=r.height+.00001);
  for(const part of r.parts)for(const [i,x] of (part.shape==='box'?part.center:part.from).entries())assert.ok(x>=r.envelope.min[i]&&x<=r.envelope.max[i]);
 }
 const light=furnitureRecipe('streetlight','near');assert.ok(light.envelope.max[2]>1.5&&light.footprint.z<.5);
 const signal=furnitureRecipe('signal','near',2);assert.ok(signal.envelope.max[0]>1&&signal.footprint.x<.5);
});
