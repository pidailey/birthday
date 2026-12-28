// Shared pure facade geometry primitives, indexed role batches and metric UVs.
// Architectural recipe selection, caching and all shape/order decisions remain
// in regenerated-components.ts. This module has no scene or renderer state.
export type GeneratedFamily = "brownstone"|"prewar-masonry"|"postwar-residential"|"commercial"|"industrial"|"civic"|"curtain-wall"|"service";
export type GeneratedBand = "ground"|"entry"|"upper"|"crown"|"solid"|"flat";
export type FacadeRole = "wall"|"trim"|"accent"|"frame"|"glass"|"wood"|"spandrel"|"recess";
export type TemplateKey = `${GeneratedFamily}:${GeneratedBand}:${0|1}`|`${GeneratedFamily}:${GeneratedBand}:${0|1}:p:${string}`;
export type Vec3=readonly [number,number,number];
export type Bounds=readonly [number,number,number,number];
export type Pt=readonly [number,number];
export type SharedFacadeGeometry={readonly position:Float32Array;readonly normal:Float32Array;readonly uv:Float32Array;readonly metricUvAxes:Uint8Array;readonly index:Uint16Array};
export type SharedFacadeComponent={readonly key:TemplateKey;readonly roles:Readonly<Partial<Record<FacadeRole,SharedFacadeGeometry>>>;readonly triangles:number};
const ROLE_NAMES:readonly FacadeRole[]=["wall","trim","accent","frame","glass","wood","spandrel","recess"];
export const EPS=1e-9;
export const P=(x:number,y:number,z:number):Vec3=>[x,y,z];
function cross(a:Vec3,b:Vec3,c:Vec3):Vec3 {const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]}
export class Parts {
  count=0;private readonly countOnly:boolean;constructor(countOnly=false){this.countOnly=countOnly}
  readonly data=new Map<FacadeRole,{p:number[];n:number[];uv:number[];axes:number[];i:number[]}>();
  face(role:FacadeRole,points:readonly Vec3[],glassUv?:Bounds){
    if(this.countOnly){for(let i=1;i<points.length-1;i++)if(Math.hypot(...cross(points[0],points[i],points[i+1]))>EPS)this.count++;return;}
    // Polygon is convex with outward winding. Some arch transitions end
    // at a shared corner; omit exact zero-area triangles rather than NaNs.
    let normal:Vec3|undefined;
    for(let i=1;i<points.length-1;i++){const q=cross(points[0],points[i],points[i+1]),s=Math.hypot(...q);if(s>EPS){normal=[q[0]/s,q[1]/s,q[2]/s];break}}
    if(!normal)return;
    let d=this.data.get(role);if(!d){d={p:[],n:[],uv:[],axes:[],i:[]};this.data.set(role,d)}
    const start=d.p.length/3;
    if(start+points.length>65535)throw new Error("Original facade template index overflow");
    const [a,b,c]=normal.map(Math.abs);
    const axes=c>=a&&c>=b?[0,1]:a>=b?[2,1]:[0,2];
    for(const p of points){
      d.p.push(...p);d.n.push(...normal);
      // Glass UVs are aperture-local and independent of metric texture
      // coordinates, allowing an opaque truthful optical pane adapter.
      if(glassUv){const [x,y,X,Y]=glassUv;d.uv.push((p[0]-x)/(X-x),(p[1]-y)/(Y-y));d.axes.push(255,255)}
      else {d.uv.push(p[axes[0]],p[axes[1]]);d.axes.push(...axes)}
    }
    for(let i=1;i<points.length-1;i++)if(Math.hypot(...cross(points[0],points[i],points[i+1]))>EPS){d.i.push(start,start+i,start+i+1);this.count++;}
  }
  rect(role:FacadeRole,r:Bounds,z:number,glassUv?:Bounds){const [x,y,X,Y]=r;if(X-x<=EPS||Y-y<=EPS)return;this.face(role,[P(x,y,z),P(X,y,z),P(X,Y,z),P(x,Y,z)],glassUv)}
  ring(role:FacadeRole,outer:readonly Pt[],inner:readonly Pt[],front:number,back:number){
    if(outer.length!==inner.length)throw Error("Facade mismatched ring");
    for(let i=0;i<outer.length;i++){const j=(i+1)%outer.length;this.face(role,[P(...outer[i],front),P(...outer[j],front),P(...inner[j],back),P(...inner[i],back)])}
  }
  bar(role:FacadeRole,r:Bounds,front:number,back:number){
    // Open rear: sash bars meet glass/support; no invisible back faces or
    // coplanar front overlaps with the perimeter frame.
    const [x,y,X,Y]=r;if(X-x<=EPS||Y-y<=EPS||front<back)return;
    this.rect(role,r,front);if(front-back<=EPS)return;
    const c=polygon(r,0);for(let i=0;i<c.length;i++){const j=(i+1)%c.length;this.face(role,[P(...c[j],front),P(...c[i],front),P(...c[i],back),P(...c[j],back)])}
  }
  finish(key:TemplateKey):SharedFacadeComponent{
    const roles:Partial<Record<FacadeRole,SharedFacadeGeometry>>={};let triangles=0;
    for(const role of ROLE_NAMES){const d=this.data.get(role);if(!d?.i.length)continue;triangles+=d.i.length/3;roles[role]=Object.freeze({position:Float32Array.from(d.p),normal:Float32Array.from(d.n),uv:Float32Array.from(d.uv),metricUvAxes:Uint8Array.from(d.axes),index:Uint16Array.from(d.i)})}
    return Object.freeze({key,roles:Object.freeze(roles),triangles});
  }
}
export function polygon(r:Bounds,arch:number):Pt[]{
  const [x,y,X,Y]=r;if(!arch)return [[x,y],[X,y],[X,Y],[x,Y]];
  // Original shallow elliptical top, twelve segments. Actual source floor
  // count/dimensions constrain its envelope; this is not a surveyed opening.
  const spring=Y-(Y-y)*arch,c=(x+X)*.5,w=(X-x)*.5;
  const p:Pt[]=[[x,y],[X,y]];
  for(let i=0;i<=12;i++){const t=Math.PI*i/12;p.push([i===0?X:i===12?x:c+w*Math.cos(t),spring+(Y-spring)*Math.sin(t)])}
  return p;
}
export const inset=(r:Bounds,x:number,y=x):Bounds=>[r[0]+x,r[1]+y,r[2]-x,r[3]-y];

// Standard texture maps use metre spans; glass retains its semantic pane UV.
// This exact CPU helper also permits a non-instanced metric fallback. An
// instanced shader uses the same metricUvAxes and instance dimensions.
export function metricFacadeUV(g:SharedFacadeGeometry,dimensions:Vec3,span:number,origin:Vec3=[0,0,0]):Float32Array{
  if(!Number.isFinite(span)||span<=0||!dimensions.every(n=>Number.isFinite(n)&&n>=0)||!origin.every(Number.isFinite))throw Error("Invalid facade metric UV dimensions");
  return Float32Array.from(g.uv,(n,i)=>g.metricUvAxes[i]===255?n:(n*dimensions[g.metricUvAxes[i]]+origin[g.metricUvAxes[i]])/span);
}
