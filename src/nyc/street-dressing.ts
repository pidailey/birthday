import type * as THREE from "three";
import type {LocalClearance} from "./clearance.ts";
import {tileIsLand,distanceToSegment,type Tile} from "./model.ts";
import {renderedRoadHeight} from "./surface-height.ts";
import {surfacePolygonFits,type XZ} from "./street-surface-detail.ts";
import {treeRandom} from "./tree-appearance.ts";
import {treeSeed} from "./tree-clusters.ts";

type P=[number,number,number];
type Pen={room(n:number):boolean;tri(a:P,b:P,c:P,hex:number):void;top(a:P,b:P,c:P,d:P,hex:number):void};
type Surface="road"|"walk"|"soil";
const samplePoints=new WeakMap<ReturnType<typeof renderedRoadHeight>,Map<string,number>>();
const HEIGHT_SAMPLES=4096;
/** Sample the emitted, clipped triangles rather than assuming the coarser
 * terrain grid and the tessellated pavement interpolate to the same height.
 * Cache ownership follows geometry, including after tile eviction. */
export function groundSampler(mesh:THREE.Group|undefined,height:(x:number,z:number)=>number,cacheSamples=false){
  const sample=(name:string,offset:number)=>{
    const geom=(mesh?.getObjectByName(name) as THREE.Mesh|undefined)?.geometry;
    if(!geom)return (x:number,z:number)=>mesh?NaN:height(x,z)+offset;
    let at:ReturnType<typeof renderedRoadHeight>|undefined;
    let points:Map<string,number>|undefined;
    return (x:number,z:number)=>{
      at??=renderedRoadHeight(geom);
      // Exact floating coordinate key: no grid-quantisation or stale height.
      // Focus rebuilds reuse stable curb, seam and cover proposals. FIFO cap
      // follows the geometry's lifetime and cannot accumulate on every walk.
      if(!cacheSamples)return at(x,z)??NaN;
      if(!points){
        points=samplePoints.get(at);
        if(!points){points=new Map();samplePoints.set(at,points)}
      }
      const key=x+","+z,prior=points.get(key);
      if(prior!==undefined)return prior;
      const y=at(x,z)??NaN;
      if(points.size>=HEIGHT_SAMPLES)points.delete(points.keys().next().value!);
      points.set(key,y);return y;
    };
  };
  const surfaces={road:sample("Recorded streets",.15),walk:sample("Illustrative sidewalk strips",.22),soil:height};
  return (kind:Surface,x:number,z:number)=>surfaces[kind](x,z);
}

type Context={
  tile:Tile;mobile:boolean;focus:XZ;pen:Pen;space?:LocalClearance;
  ground:ReturnType<typeof groundSampler>;
  eligible:(kind:Surface,x:number,z:number)=>boolean;
  footprint?:(kind:Surface,poly:readonly XZ[])=>boolean;
};
const TAU=Math.PI*2;
const leafColors=[0xc59b4a,0x775337,0x937342,0xa3522d,0xd3a752,0x8c673d,0x63513a];
/** Keep soil rings only if their complete footprint fits the same surface.
 * Some surveyed points lie on bare land between the walk and the building,
 * or even in the derived road. Do not relocate the stem or paint a pit over
 * a carriageway. Loose curled leaves can collect along any supported edge. */
export function dressTreeBases(c:Context){
  const {tile,mobile,focus,pen,space,ground,eligible}=c;
  const fits=(kind:Surface,poly:readonly XZ[])=>c.footprint&&kind!=="soil"?c.footprint(kind,poly):
    surfacePolygonFits(poly,(x,z)=>eligible(kind,x,z)&&(kind!=="soil"||tileIsLand(tile,x,z)))&&c.footprint?.(kind,poly)!==false;
  const trees=tile.trees.map(([px,pz,d])=>({x:px/10,z:pz/10,trunk:Math.max(.055,Math.min(.48,d*.0127)),
    seed:treeSeed(px,pz,tile.id),dist:Math.hypot(px/10-focus.x,pz/10-focus.z)}))
    .filter(t=>t.dist<(mobile?26:43)&&(!space||space.isTree(t.x,t.z)))
    .sort((a,b)=>a.dist-b.dist||a.seed-b.seed).slice(0,mobile?6:14);
  let pits=0,leaves=0;
  const rings:{x:number;z:number;radius:number}[]=[];
  for(const {x,z,trunk} of trees){
    if(pits>=(mobile?4:10)||!pen.room(64))break;
    const kind=eligible("walk",x,z)?"walk":"soil";
    for(const radius of [.67,.50,.36]){
      // Manhattan tree pits are usually square cuts aligned to the street,
      // not concentric raised circles. A chamfered original outline keeps
      // the full rim credible while retaining the exact surveyed stem.
      const bound=radius*Math.SQRT2;
      if(radius<trunk+.13||rings.some(t=>Math.hypot(x-t.x,z-t.z)<bound+t.radius+.05))continue;
      if(trees.some(t=>(t.x!==x||t.z!==z)&&Math.hypot(x-t.x,z-t.z)<bound+t.trunk+.09))continue;
      let nearest=18,dx=1,dz=0;
      for(const [,code,,r] of tile.centers){
        if(code!==1)continue;
        for(let i=2;i<r.length;i+=2){
          const a=r[i-2]/10,b=r[i-1]/10,e=r[i]/10,f=r[i+1]/10,length=Math.hypot(e-a,f-b);
          if(length<.5)continue;
          const q=distanceToSegment(x,z,a,b,e,f);
          if(q.distance<nearest){nearest=q.distance;dx=(e-a)/length;dz=(f-b)/length}
        }
      }
      const bevel=.06,unit=[[-1+bevel,-1],[1-bevel,-1],[1,-1+bevel],[1,1-bevel],[1-bevel,1],[-1+bevel,1],[-1,1-bevel],[-1,-1+bevel]];
      const rim=unit.map(([a,b])=>({x:x+radius*(dx*a-dz*b),z:z+radius*(dz*a+dx*b)}));
      if(!fits(kind,rim))continue;
      const y=ground(kind,x,z);
      const corners=rim.map(t=>ground(kind,t.x,t.z));
      if(!Number.isFinite(y)||corners.some(v=>!Number.isFinite(v)||Math.abs(v-y)>.055))continue;
      const center:P=[x,y+.009,z];
      const corner=(i:number,k:number,h:number):P=>{
        const n=i%rim.length,a=rim[n];
        return [x+(a.x-x)*k,y+(corners[n]-y)*k+h,z+(a.z-z)*k];
      };
      // Darker lipped iron rim and a shallow sloping soil fan. Bury the
      // outer face beneath the paving to avoid a visible open underside.
      for(let i=0;i<rim.length;i++){
        const a=corner(i,.87,.011),b=corner(i+1,.87,.011);
        const d=corner(i,1,.018),e=corner(i+1,1,.018);
        pen.tri(center,b,a,[0x443429,0x4b3a2d,0x473529][(i+pits)%3]);
        pen.top(a,b,e,d,0x504e47);
        pen.top(d,e,corner(i+1,1,-.015),corner(i,1,-.015),0x393a36);
      }
      pits++;rings.push({x,z,radius:bound});break;
    }
  }
  const occupied:XZ[]=[];
  for(const t of trees){
    const r=treeRandom(t.seed^0x9a82),direction=r()*TAU;
    for(let i=0;i<(mobile?11:20)&&pen.room(2);i++){
      const a=direction+(r()-.5)*(i%3?2.5:TAU),reach=.39+r()*r()*2.2;
      const x=t.x+reach*Math.cos(a),z=t.z+reach*Math.sin(a);
      if(reach<t.trunk+.14||space?.free(x,z,.085)===false)continue;
      if(rings.some(p=>Math.hypot(p.x-x,p.z-z)<p.radius+.08)||occupied.some(p=>Math.hypot(p.x-x,p.z-z)<.135))continue;
      const kind=eligible("walk",x,z)?"walk":eligible("road",x,z)?"road":null;
      if(!kind)continue;
      const spin=r()*TAU,cs=Math.cos(spin),sn=Math.sin(spin),length=.038+r()*.044,width=length*(.36+.27*r());
      const pos=(u:number,v:number)=>({x:x+cs*u-sn*v,z:z+sn*u+cs*v});
      const poly=[pos(-length,0),pos(.006,width),pos(length,0),pos(-.005,-width*.9)];
      if(!fits(kind,poly))continue;
      const points=poly.map(({x,z},i):P=>[x,ground(kind,x,z)+(i===1?.013:i===3?.009:.004),z]);
      if(points.some(q=>!Number.isFinite(q[1])))continue;
      const [b,d,e,f]=points,color=leafColors[Math.floor(r()*leafColors.length)];
      pen.tri(b,d,e,color);pen.tri(b,e,f,color-0x0c0905);occupied.push({x,z});leaves++;
    }
  }
  return {pits,leaves};
}
