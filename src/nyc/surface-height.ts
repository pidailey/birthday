import type * as THREE from "three";

type Sampler=ReturnType<typeof buildHeightIndex>;
type Entry={
  positions:THREE.BufferAttribute;
  indices:THREE.BufferAttribute|null;
  positionVersion:number;
  indexVersion:number|undefined;
  sample:Sampler;
};

// The same road and sidewalk buffers serve pedestrians, parking and dressing.
// Weak ownership lets tile eviction retire the index. Only standard attributes
// have the version contract used here. Other layouts still work uncached.
const indexes=new WeakMap<THREE.BufferGeometry,Entry>();
export function renderedRoadHeight(g:THREE.BufferGeometry):Sampler{
  const positions=g.getAttribute("position"),indices=g.index;
  if(!("version" in positions))return buildHeightIndex(g);
  const prior=indexes.get(g);
  if(prior&&prior.positions===positions&&prior.indices===indices&&
     prior.positionVersion===positions.version&&prior.indexVersion===indices?.version)return prior.sample;
  const sample=buildHeightIndex(g);
  indexes.set(g,{positions,indices,positionVersion:positions.version,indexVersion:indices?.version,sample});
  return sample;
}

/** Exact barycentric height from the existing emitted road triangles.
 * One bounded tile-local grid replaces repeated full-mesh raycasts. The
 * overlapping-triangle maximum matches a downward ray's first hit. */
function buildHeightIndex(g:THREE.BufferGeometry){
 const pos=g.getAttribute("position"),idx=g.index,count=idx?.count??pos.count,cell=16,index=new Map<number,number[]>(),stride=34;
 const vertex=(i:number)=>idx?idx.getX(i):i;
 for(let i=0;i+2<count;i+=3){
  const a=vertex(i),b=vertex(i+1),c=vertex(i+2),x1=Math.floor(Math.min(pos.getX(a),pos.getX(b),pos.getX(c))/cell),x2=Math.floor(Math.max(pos.getX(a),pos.getX(b),pos.getX(c))/cell),z1=Math.floor(Math.min(pos.getZ(a),pos.getZ(b),pos.getZ(c))/cell),z2=Math.floor(Math.max(pos.getZ(a),pos.getZ(b),pos.getZ(c))/cell);
  if(x1<0||z1<0||x2>32||z2>32)continue;
  for(let x=x1;x<=x2;x++)for(let z=z1;z<=z2;z++){const k=z*stride+x,list=index.get(k)??[];list.push(i);index.set(k,list)}
 }
 return (x:number,z:number):number|null=>{
  if(!Number.isFinite(x)||!Number.isFinite(z)||x<0||z<0||x>512||z>512)return null;
  let best:number|null=null;
  for(const i of index.get(Math.floor(z/cell)*stride+Math.floor(x/cell))??[]){
   const a=vertex(i),b=vertex(i+1),c=vertex(i+2),ax=pos.getX(a),az=pos.getZ(a),bx=pos.getX(b)-ax,bz=pos.getZ(b)-az,cx=pos.getX(c)-ax,cz=pos.getZ(c)-az,det=bx*cz-bz*cx;
   if(Math.abs(det)<1e-10)continue;const u=((x-ax)*cz-(z-az)*cx)/det,v=(bx*(z-az)-bz*(x-ax))/det;
   if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7){const y=pos.getY(a)+u*(pos.getY(b)-pos.getY(a))+v*(pos.getY(c)-pos.getY(a));best=Math.max(best??-Infinity,y)}
  }return best;
 };
}
