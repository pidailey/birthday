// Bounded, geometry-derived sunlight visibility field. Existing surveyed
// footprint + measured massing height, never photograph/noise/screen space.
// Four horizontal receiver elevations approximate near-canyon penumbra; the
// full directional shadow map remains authoritative whenever enabled.
import {drainSteps,type StreamSteps} from "./stream-budget.ts";
import {CITY_SITE,cityToEstate} from "./site.ts";
import {tileOrigin,type Tile} from "./model.ts";

export const CITY_SHADOW_SIZE=128;
export const CITY_SHADOW_SPAN=112;
export const CITY_SHADOW_LEVELS=[0,6,16,34] as const;
export const CITY_SHADOW_CAP={buildings:192,vertices:4096,reach:145,ring:128} as const;
type Point={x:number;z:number};
type Rect={x1:number;z1:number;x2:number;z2:number};
type Direction={x:number;y:number;z:number};
type Shape={rings:Point[][];bounds:Rect;base:number;top:number;vertices:number};
export type ShadowWindow=Rect&{ground:number;size:number};
const shapeCache=new WeakMap<Tile,Shape[]>();
const finite=(...v:number[])=>v.every(Number.isFinite);
const clamp=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));
const rect=(points:Point[]):Rect=>{
  const b={x1:Infinity,z1:Infinity,x2:-Infinity,z2:-Infinity};
  for(const p of points){b.x1=Math.min(b.x1,p.x);b.z1=Math.min(b.z1,p.z);b.x2=Math.max(b.x2,p.x);b.z2=Math.max(b.z2,p.z)}
  return b;
};
const overlap=(a:Rect,b:Rect)=>a.x1<b.x2&&a.x2>b.x1&&a.z1<b.z2&&a.z2>b.z1;
function* buildingShapes(tile:Tile):StreamSteps<Shape[]>{
  const cached=shapeCache.get(tile);if(cached)return cached;
  const origin=tileOrigin(tile.id),shapes:Shape[]=[];
  let batch=0;
  for(const [height,base,,,,poly] of tile.b){
    if(++batch%32===0)yield;
    if(!finite(height,base)||height<=0||!poly.length)continue;
    const rings:Point[][]=[];let vertices=0,valid=true;
    for(const ring of poly){
      if(ring.length<6||ring.length%2||ring.length/2>CITY_SHADOW_CAP.ring){valid=false;break}
      const p:Point[]=[];
      for(let i=0;i<ring.length;i+=2){
        if(!finite(ring[i],ring[i+1])){valid=false;break}
        const q=cityToEstate(origin.x+ring[i]/10,origin.z+ring[i+1]/10);
        if(!p.length||Math.hypot(q.x-p[p.length-1].x,q.z-p[p.length-1].z)>1e-5)p.push(q);
      }
      if(p.length>2&&Math.hypot(p[0].x-p[p.length-1].x,p[0].z-p[p.length-1].z)<1e-5)p.pop();
      if(p.length<3){valid=false;break}
      vertices+=p.length;rings.push(p);
    }
    if(!valid||!rings.length||!vertices||vertices>CITY_SHADOW_CAP.vertices)continue;
    shapes.push({rings,bounds:rect(rings[0]),base:base/10-CITY_SITE.y,top:(base+height)/10-CITY_SITE.y,vertices});
  }
  shapeCache.set(tile,shapes);return shapes;
}
export function cityShadowWindow(x:number,z:number,ground:number,size=CITY_SHADOW_SIZE):ShadowWindow{
  // Align the atlas to an integer number of texels, so rebuilding after
  // walking cannot translate the sample grid across stationary geometry.
  const step=CITY_SHADOW_SPAN/size*8,cx=Math.floor(x/step)*step,cz=Math.floor(z/step)*step;
  const x1=cx-CITY_SHADOW_SPAN/2,z1=cz-CITY_SHADOW_SPAN/2;
  return {x1,z1,x2:x1+CITY_SHADOW_SPAN,z2:z1+CITY_SHADOW_SPAN,ground:Math.round(ground*2)/2,size};
}
/** Monotonic projection from measured massing onto a receiver plane. The
 * bounded reach prevents a very low sun from recasting entire neighborhoods.
 * A building entirely below the receiver plane cannot occlude it. */
export function projectedShadowOffset(direction:Direction,roof:number,receiver:number):Point|null{
  if(!finite(direction.x,direction.y,direction.z,roof,receiver)||direction.y<=.08||roof<=receiver)return null;
  const x=-direction.x*(roof-receiver)/direction.y,z=-direction.z*(roof-receiver)/direction.y;
  const reach=Math.hypot(x,z),s=reach>CITY_SHADOW_CAP.reach?CITY_SHADOW_CAP.reach/reach:1;
  return {x:x*s,z:z*s};
}
const shift=(p:Point,d:Point)=>({x:p.x+d.x,z:p.z+d.z});
function shiftedBounds(b:Rect,a:Point,c:Point):Rect{
  return {x1:b.x1+Math.min(a.x,c.x),x2:b.x2+Math.max(a.x,c.x),z1:b.z1+Math.min(a.z,c.z),z2:b.z2+Math.max(a.z,c.z)};
}
/** Exact even-odd scanline polygon fill at sample centers. For a prism we
 * union the projected top/bottom cap and swept wall quads; holes therefore
 * stay transmissive unless a ray actually crosses a wall of the footprint.
 * The output is a union mask, so shared/clipped footprints do not stack. */
function scanFill(rings:Point[][],target:Uint8Array,win:ShadowWindow){
  const b=rect(rings.length===1?rings[0]:rings.flat());if(!overlap(b,win))return;
  const sx=win.size/(win.x2-win.x1),sz=win.size/(win.z2-win.z1);
  const z0=clamp(Math.ceil((b.z1-win.z1)*sz-.5),0,win.size),z1=clamp(Math.floor((b.z2-win.z1)*sz-.5)+1,0,win.size);
  const hits:number[]=[];
  for(let j=z0;j<z1;j++){
    const z=win.z1+(j+.5)/sz;hits.length=0;
    for(const r of rings)for(let i=0,k=r.length-1;i<r.length;k=i++){
      const a=r[k],c=r[i];if((a.z>z)===(c.z>z))continue;
      hits.push(a.x+(c.x-a.x)*(z-a.z)/(c.z-a.z));
    }
    hits.sort((a,b)=>a-b);
    for(let i=1;i<hits.length;i+=2){
      const lo=clamp(Math.ceil((hits[i-1]-win.x1)*sx-.5),0,win.size);
      const hi=clamp(Math.floor((hits[i]-win.x1)*sx-.5)+1,0,win.size);
      if(hi>lo)target.fill(255,j*win.size+lo,j*win.size+hi);
    }
  }
}
export type ShadowRaster={pixels:Uint8Array;buildings:number;vertices:number;omitted:number};
export function rasterCityShadows(tiles:Iterable<Tile>,direction:Direction,win:ShadowWindow):ShadowRaster{
  return drainSteps(cityShadowSteps(tiles,direction,win));
}
export function* cityShadowSteps(tiles:Iterable<Tile>,direction:Direction,win:ShadowWindow):StreamSteps<ShadowRaster>{
  const pixels=new Uint8Array(win.size*win.size*4);
  const buffers=CITY_SHADOW_LEVELS.map(()=>new Uint8Array(win.size*win.size));
  const nearest:{shape:Shape;distance:number}[]=[];
  if(!finite(direction.x,direction.y,direction.z,win.x1,win.z1,win.ground)||direction.y<=.08)
    return {pixels,buildings:0,vertices:0,omitted:0};
  let batch=0;
  for(const tile of tiles)for(const shape of yield* buildingShapes(tile)){
    if(++batch%64===0)yield;
    const high=projectedShadowOffset(direction,shape.top,win.ground);
    if(!high)continue;
    const low=projectedShadowOffset(direction,shape.base,win.ground)??{x:0,z:0};
    const b=shiftedBounds(shape.bounds,low,high);
    if(overlap(b,win))nearest.push({shape,distance:Math.hypot(Math.max(0,win.x1+CITY_SHADOW_SPAN/2-b.x2,b.x1-win.x1-CITY_SHADOW_SPAN/2),
      Math.max(0,win.z1+CITY_SHADOW_SPAN/2-b.z2,b.z1-win.z1-CITY_SHADOW_SPAN/2))});
  }
  nearest.sort((a,b)=>a.distance-b.distance);
  let buildings=0,vertices=0,omitted=0;
  for(const {shape} of nearest){
    if(buildings>=CITY_SHADOW_CAP.buildings||vertices+shape.vertices>CITY_SHADOW_CAP.vertices){omitted++;continue}
    if(buildings)yield;
    buildings++;vertices+=shape.vertices;
    for(let channel=0;channel<CITY_SHADOW_LEVELS.length;channel++){
      const plane=win.ground+CITY_SHADOW_LEVELS[channel],top=projectedShadowOffset(direction,shape.top,plane);
      if(!top)continue;
      const base=projectedShadowOffset(direction,shape.base,plane)??{x:0,z:0};
      if(!overlap(shiftedBounds(shape.bounds,base,top),win))continue;
      const p=shape.rings.map(r=>r.map(v=>shift(v,base))),q=shape.rings.map(r=>r.map(v=>shift(v,top)));
      const out=buffers[channel];scanFill(p,out,win);scanFill(q,out,win);
      for(let r=0;r<p.length;r++)for(let i=0;i<p[r].length;i++){
        if(i&&i%32===0)yield;
        const j=(i+1)%p[r].length;
        scanFill([[p[r][i],p[r][j],q[r][j],q[r][i]]],out,win);
      }
    }
  }
  for(let i=0;i<buffers[0].length;i++)for(let k=0;k<4;k++)pixels[i*4+k]=buffers[k][i];
  return {pixels,buildings,vertices,omitted};
}
// CPU diagnostic/sample helper with a clear edge fade, mirrors shader limits.
export function sampleCityShadow(field:ShadowRaster,win:ShadowWindow,x:number,z:number,level=0){
  const u=(x-win.x1)/(win.x2-win.x1),v=(z-win.z1)/(win.z2-win.z1);
  if(u<=0||u>=1||v<=0||v>=1)return 0;
  const t=clamp(Math.min(u,v,1-u,1-v)/.12,0,1),fade=t*t*(3-2*t);
  const at=(Math.min(win.size-1,Math.floor(v*win.size))*win.size+Math.min(win.size-1,Math.floor(u*win.size)))*4+Math.round(clamp(level,0,3));
  return field.pixels[at]/255*fade;
}
