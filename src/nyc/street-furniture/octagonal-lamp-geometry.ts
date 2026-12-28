/** Original NYC-standard-family illustration, not a scan or a pole inventory.
 * Object-local metres: +Y up, +Z toward road, pole base at (0,0,0).
 * Only the three labelled dimensions below come from the NYC DOT catalogue.
 * Housing, base profile, fasteners, optics and arm curve are independently authored. */
import {BufferGeometry,Color,Float32BufferAttribute} from 'three';

export const OCTAGONAL_DIMENSIONS=Object.freeze({
  attachmentY:30*.3048, armZ:8*.3048, transformerY:22*.0254,
});
export type LampTier='near'|'medium';
export function octagonalEmitterCells(tier:LampTier){
  const near=tier==='near',nr=near?4:1,out:{x:number;z:number;r:number;rz:number}[]=[];
  const opticsZ=OCTAGONAL_DIMENSIONS.armZ+.235+.051;
  for(let k=0;k<nr;k++)for(const side of [-1,1]){
    const z=opticsZ+(nr===1?0:(k-(nr-1)/2)*(.23/(nr-1))),x=side*.052;
    const r=near?.022:.034,rz=near?r:.117;out.push({x,z,r,rz});
  }
  return out;
}
export type LampSurface='galvanized'|'housing'|'optic'|'emitters';
export const LAMP_SURFACES:readonly LampSurface[]=['galvanized','housing','optic','emitters'];
type V=[number,number,number];
type XZ=readonly [number,number];
type Section={y:number;rx:number;rz:number;x?:number;z?:number};
const tau=2*Math.PI;
const up:V=[0,1,0], down:V=[0,-1,0];
const add=(p:V,b:V):V=>[p[0]+b[0],p[1]+b[1],p[2]+b[2]];
const diff=(p:V,b:V):V=>[p[0]-b[0],p[1]-b[1],p[2]-b[2]];
const cross=(a:V,b:V):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:V,b:V)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const ellipse=(count:number,offset=0):XZ[]=>Array.from({length:count},(_,i)=>[Math.cos(tau*i/count+offset),Math.sin(tau*i/count+offset)]);
const roundSquare:XZ[]=[[-.75,-1],[.75,-1],[1,-.75],[1,.75],[.75,1],[-.75,1],[-1,.75],[-1,-.75]];
// A broad driver bay tapers at the rear socket; a slender curved nose at the front.
// Coordinates are original normalized sections, not traced from a drawing.
const headOutline:XZ[]=[[-.18,-1],[.18,-1],[.59,-.83],[.91,-.49],[1,.05],[.9,.55],[.63,.85],[.22,1],[-.22,1],[-.63,.85],[-.9,.55],[-1,.05],[-.91,-.49],[-.59,-.83]];
const opticsOutline:XZ[]=[[-.65,-1],[.65,-1],[.97,-.78],[1,.43],[.77,.83],[.37,1],[-.37,1],[-.77,.83],[-1,.43],[-.97,-.78]];

/** Deduplicate coplanar shared vertices, retaining hard creases in the folded steel. */
class Component {
  private points:number[]=[];private normals:number[]=[];private colors:number[]=[];private indices:number[]=[];
  private byKey=new Map<string,number>();private linear=new Map<number,Color>();
  face(a:V,b:V,c:V,out:V,hex:number){
    let n=cross(diff(b,a),diff(c,a));const len=Math.hypot(...n);
    if(!Number.isFinite(len)||len<1e-11)throw new Error('Degenerate streetlamp face');
    if(dot(n,out)<0){[b,c]=[c,b];n=[-n[0],-n[1],-n[2]]}
    const normal=n.map(v=>v/len) as V;
    let color=this.linear.get(hex);if(!color){color=new Color(hex);this.linear.set(hex,color)}
    for(const p of [a,b,c]){
      const key=p.concat(normal).map(v=>Math.round(v*1e7)).join(',')+':'+hex;
      let i=this.byKey.get(key);if(i===undefined){i=this.points.length/3;this.byKey.set(key,i);this.points.push(...p);this.normals.push(...normal);this.colors.push(color.r,color.g,color.b)}
      this.indices.push(i);
    }
  }
  quad(a:V,b:V,c:V,d:V,out:V,hex:number){this.face(a,b,c,out,hex);this.face(a,c,d,out,hex)}
  finish(){
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(this.points,3));
    g.setAttribute('normal',new Float32BufferAttribute(this.normals,3));
    g.setAttribute('color',new Float32BufferAttribute(this.colors,3));g.setIndex(this.indices);
    g.computeBoundingBox();g.computeBoundingSphere();return g;
  }
}
function stacked(dst:Component,outline:readonly XZ[],ss:readonly Section[],tint:number,cap=true){
  const ring=(s:Section):V[]=>outline.map(([x,z])=>[(s.x??0)+x*s.rx,s.y,(s.z??0)+z*s.rz]);
  const rings=ss.map(ring);const m=outline.length;
  for(let j=0;j<ss.length-1;j++)for(let i=0;i<m;i++){
    const k=(i+1)%m,a=rings[j][i],b=rings[j][k],c=rings[j+1][k],d=rings[j+1][i];
    // Outward edge normal independent of origin (concave rows are not used).
    dst.quad(a,b,c,d,[b[2]-a[2],0,a[0]-b[0]],tint);
  }
  if(cap)for(const [j,dir] of [[0,down],[ss.length-1,up]] as const){
    for(let i=1;i<m-1;i++)dst.face(rings[j][0],rings[j][i],rings[j][i+1],dir,tint);
  }
}
function cuboid(dst:Component,c:V,dx:number,dy:number,dz:number,tint:number){
  const square:XZ[]=[[-1,-1],[1,-1],[1,1],[-1,1]];
  stacked(dst,square,[{x:c[0],z:c[2],y:c[1]-dy/2,rx:dx/2,rz:dz/2},{x:c[0],z:c[2],y:c[1]+dy/2,rx:dx/2,rz:dz/2}],tint);
}
// Sweep in the Y/Z plane. Oriented cross-sections follow the arm tangent without
// independent segment caps or seams inside bends.
function swept(dst:Component,path:{p:V;r:number}[],sides:number,tint:number){
  const rings:V[][]=[];const outlines=ellipse(sides);
  for(let i=0;i<path.length;i++){
    const tangent=diff(path[Math.min(i+1,path.length-1)].p,path[Math.max(i-1,0)].p),l=Math.hypot(tangent[1],tangent[2]);
    if(!l)throw new Error('Invalid arm tangent');
    rings.push(outlines.map(([x,b])=>add(path[i].p,[x*path[i].r,b*path[i].r*tangent[2]/l,-b*path[i].r*tangent[1]/l])));
  }
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<sides;i++){
    const k=(i+1)%sides,a=rings[j][i],b=rings[j][k],c=rings[j+1][k],d=rings[j+1][i];
    dst.quad(a,b,c,d,add(diff(a,path[j].p),diff(b,path[j].p)),tint);
  }
  for(const [j,neighbor] of [[0,1],[path.length-1,path.length-2]] as const){
    const out=diff(path[j].p,path[neighbor].p);for(let i=0;i<sides;i++)dst.face(path[j].p,rings[j][i],rings[j][(i+1)%sides],out,tint);
  }
}
const s=(y:number,rx:number,rz=rx,z=0,x=0):Section=>({y,rx,rz,z,x});

/** Geometry is free of network loads, textures, scene references and collision data. */
export function octagonalGeometry(tier:LampTier):Record<LampSurface,BufferGeometry>{
  const near=tier==='near',gal=new Component(),shell=new Component(),glass=new Component(),led=new Component();
  const {attachmentY:H,armZ:A,transformerY:B}=OCTAGONAL_DIMENSIONS;
  const zinc=0xb2bbbc,edge=0x959fa1,flange=0x929c9f,caseTint=0xb0b7b6,recess=0x3f4a4c;
  const shaft=ellipse(8,Math.PI/8);
  // Original chamfered enclosure, silver eight-facet shaft and mast hardware.
  stacked(gal,roundSquare,[s(0,.184),s(.028,.19),s(.067,.185),s(B-.032,.142),s(B,.130)],flange);
  stacked(gal,shaft,[s(B-.006,.129),s(8.48,.066),s(8.54,.056)],zinc);
  if(near){
    stacked(gal,shaft,[s(B,.137),s(B+.021,.133)],edge);
    cuboid(shell,[0,.276,-.166],.211,.323,.012,recess);
    cuboid(gal,[0,.276,-.175],.197,.304,.011,0xa3abad);
    cuboid(shell,[.061,.40,-.182],.036,.012,.010,recess);
    for(const sign of [-1,1]){cuboid(gal,[-.099,.27+.111*sign,-.171],.022,.029,.017,edge)}
    stacked(gal,shaft,[s(8.533,.07),s(8.566,.072),s(8.606,.03)],edge);
    for(const y of [8.31,8.46])stacked(gal,shaft,[s(y-.018,.083),s(y+.018,.083)],0x98a4a8);
  }
  const count=near?11:4;
  const arm=Array.from({length:count+1},(_,i)=>{
    const t=i/count;return {p:[0,H-.79*(1-t)**1.6,A*t] as V,r:.065-.029*t};
  });
  swept(gal,arm,near?10:6,zinc);
  if(near){swept(gal,[{p:[0,H-.004,A-.104],r:.049},{p:[0,H,A+.012],r:.046}],10,edge)}
  // Height datum is the slip-fitter/arm axis, not the upper surface of the driver.
  const cz=A+.235;
  const headProfile=near?headOutline:[[-.32,-1],[.32,-1],[1,-.39],[.94,.40],[.56,.86],[0,1],[-.56,.86],[-.94,.40],[-1,-.39]] as XZ[];
  const lensProfile=near?opticsOutline:[[-.70,-1],[.70,-1],[1,-.6],[1,.43],[.55,1],[-.55,1],[-1,.43],[-1,-.6]] as XZ[];
  stacked(shell,headProfile,[s(H-.066,.153,.350,cz),s(H-.049,.173,.368,cz),s(H+.024,.166,.358,cz),s(H+.078,.116,.253,cz-.041)],caseTint);
  stacked(shell,lensProfile,[s(H-.076,.123,.181,cz+.051),s(H-.065,.137,.193,cz+.051)],recess);
  // LED board sits above the clear lens and below the housing; neither surface
  // is a white slab blocking the optics. Lamp glow is independent of exposure.
  const opticsZ=cz+.051;
  if(near){
    for(let i=0;i<5;i++)cuboid(shell,[(i-2)*.035,H+.079,cz-.071],.009,.017,.20-Math.abs(i-2)*.025,0x8c9696);
    for(const side of [-1,1])cuboid(shell,[side*.143,H-.052,cz+.078],.021,.017,.051,recess);
    stacked(shell,ellipse(10),[s(H+.060,.028,.028,cz-.190),s(H+.105,.023,.023,cz-.190)],0x536970);
  }
  for(const {x,z,r,rz} of octagonalEmitterCells(tier)){
    stacked(led,ellipse(near?8:5),[s(H-.080,r*.80,rz*.80,z,x),s(H-.075,r,rz,z,x)],0xf2e6b9);
  }
  stacked(glass,lensProfile,[s(H-.095,.086,.137,opticsZ),s(H-.087,.121,.172,opticsZ),s(H-.0762,.122,.180,opticsZ)],0xffffff);
  return {galvanized:gal.finish(),housing:shell.finish(),optic:glass.finish(),emitters:led.finish()};
}
