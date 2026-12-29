import {drainSteps,disposeUnpublished,type StreamSteps} from "./stream-budget.ts";
import {registerStreetLampGroup,streetLampPhotometry,type StreetLampEmitter} from "./street-lamp-lighting.ts";
import * as THREE from "three";
import type {LocalClearance} from "./clearance.ts";
import {dressTreeBases,groundSampler} from "./street-dressing.ts";
import type { CityMaterials } from "./materials.ts";
import { tileOrigin, TILE, distanceToSegment, type Tile } from "./model.ts";
import { CITY_SITE,withinProperty, onApproach } from "./site.ts";
import {emitStreetSurfaceDetails,surfacePolygonFits} from "./street-surface-detail.ts";
import {streetBuildingIndex,surfaceIndexes} from "./street-surface-index.ts";
import {parkTurf} from "./park-grass.ts";
import {supportedCover,ironBatch,type CoverPose} from "./street-iron.ts";
import {dressedCurb} from "./curb-block.ts";
import {curbObservation} from "./curb-observations.ts";
import {supportedCurb,supportedStamp} from "./street-surface-support.ts";
import type {VehicleBox} from "./streetscape-vehicles/collision.ts";
import {furnitureRecipe,type FurnitureKind,type FurnitureLOD} from "./street-furniture/recipes.ts";
import {createFurniturePlacement,placementBounds,recipePlacement,worldPoint,type Pose,type FurniturePlacement} from "./street-furniture/placement.ts";
import {admitOctagonalLamps,octagonalNeighborCheck} from "./street-furniture/octagonal-lamp.ts";
import {replaceStreetLamps,lampMaterialsReady,type LampSpan} from "./street-furniture/lamp-replacement.ts";
import {emitFurniture,type LampGlow} from "./street-furniture/adapter.ts";

type P=[number,number,number];
type XZ={x:number;z:number};
type Segment={centerIndex:number;pointIndex:number;name:string;kind:number;half:number;ax:number;az:number;bx:number;bz:number;dx:number;dz:number;length:number;seed:number};
type Intended=Exclude<FurnitureKind,"sign">|"street-name"|"grate";
type Anchor=XZ&{segment:Segment;side:number;seed:number;intended:Intended};
type Candidate=Anchor&{distance:number};
const palette=new Map<number,THREE.Color>();
const C=(hex:number)=>{let c=palette.get(hex);if(!c){c=new THREE.Color(hex);palette.set(hex,c)}return c};
function hash(s:string){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
function choose(seed:number,values:number[]){return values[seed%values.length]}
function distance(a:XZ,b:XZ){return Math.hypot(a.x-b.x,a.z-b.z)}
function contained(index:ReturnType<typeof streetBuildingIndex>,x:number,z:number){return index(x,z)}
function nearbySegment(s:Segment,focus:XZ,r:number){return distanceToSegment(focus.x,focus.z,s.ax,s.az,s.bx,s.bz).distance<=r}
const p=(x:number,y:number,z:number):P=>[x,y,z];

// Single flat-normal, vertex-colour mesh per tile; the shared PBR material is
// owned/disposed by CityMaterials. No lights, textures or draw per prop.
class Detail {
  readonly positions:number[]=[];readonly colors:number[]=[];
  readonly cap:number;constructor(cap:number){this.cap=cap}
  room(triangles:number){return this.positions.length/9+triangles<=this.cap}
  tri(a:P,b:P,c:P,hex:number){if(!this.room(1))return;this.positions.push(...a,...b,...c);const color=C(hex);for(let i=0;i<3;i++)this.colors.push(color.r,color.g,color.b)}
  quad(a:P,b:P,c:P,d:P,hex:number){this.tri(a,b,c,hex);this.tri(a,c,d,hex)}
  top(a:P,b:P,c:P,d:P,hex:number){if((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])>0)this.quad(a,d,c,b,hex);else this.quad(a,b,c,d,hex)}
  box(x:number,y:number,z:number,w:number,h:number,d:number,dx:number,dz:number,hex:number,top=hex){
    const q=(a:number,b:number,c:number)=>p(x+dx*a-dz*c,y+b,z+dz*a+dx*c);
    const a=q(-w/2,-h/2,-d/2),b=q(w/2,-h/2,-d/2),c=q(w/2,-h/2,d/2),e=q(-w/2,-h/2,d/2);
    const f=q(-w/2,h/2,-d/2),g=q(w/2,h/2,-d/2),j=q(w/2,h/2,d/2),k=q(-w/2,h/2,d/2);
    this.quad(a,f,g,b,hex);this.quad(b,g,j,c,hex);this.quad(c,j,k,e,hex);this.quad(e,k,f,a,hex);this.top(f,g,j,k,top);this.quad(a,b,c,e,hex);
  }
  tube(a:P,b:P,r0:number,r1:number,hex:number,sides=8){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),axis=end.clone().sub(start);if(axis.lengthSq()<1e-6)return;axis.normalize();
    const u=new THREE.Vector3(Math.abs(axis.y)>.95?1:0,Math.abs(axis.y)>.95?0:1,0).cross(axis).normalize(),v=axis.clone().cross(u);
    const ring=(pos:THREE.Vector3,r:number,i:number):P=>{const angle=i*Math.PI*2/sides;return p(pos.x+r*(u.x*Math.cos(angle)+v.x*Math.sin(angle)),pos.y+r*(u.y*Math.cos(angle)+v.y*Math.sin(angle)),pos.z+r*(u.z*Math.cos(angle)+v.z*Math.sin(angle)))};
    for(let i=0;i<sides;i++){const j=(i+1)%sides,A=ring(start,r0,i),B=ring(start,r0,j),D=ring(end,r1,i),E=ring(end,r1,j);this.quad(A,B,E,D,hex);if(r0>0)this.tri(a,B,A,hex);if(r1>0)this.tri(b,D,E,hex)}
  }
  finish(m:CityMaterials){if(!this.positions.length)return null;const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(this.positions,3));g.setAttribute("color",new THREE.Float32BufferAttribute(this.colors,3));g.computeVertexNormals();g.computeBoundingSphere();const mesh=new THREE.Mesh(g,m.streetDetail);mesh.name="Original curb and street furniture, illustrative";return mesh}
}

const FONT:Record<string,string[]>={
 A:["01110","10001","10001","11111","10001","10001","10001"],B:["11110","10001","10001","11110","10001","10001","11110"],
 C:["01111","10000","10000","10000","10000","10000","01111"],D:["11110","10001","10001","10001","10001","10001","11110"],
 E:["11111","10000","10000","11110","10000","10000","11111"],F:["11111","10000","10000","11110","10000","10000","10000"],
 G:["01111","10000","10000","10111","10001","10001","01111"],H:["10001","10001","10001","11111","10001","10001","10001"],
 I:["111","010","010","010","010","010","111"],J:["00111","00010","00010","00010","10010","10010","01100"],
 K:["10001","10010","10100","11000","10100","10010","10001"],L:["10000","10000","10000","10000","10000","10000","11111"],
 M:["10001","11011","10101","10101","10001","10001","10001"],N:["10001","11001","10101","10011","10001","10001","10001"],
 O:["01110","10001","10001","10001","10001","10001","01110"],P:["11110","10001","10001","11110","10000","10000","10000"],
 Q:["01110","10001","10001","10001","10101","10010","01101"],R:["11110","10001","10001","11110","10100","10010","10001"],
 S:["01111","10000","10000","01110","00001","00001","11110"],T:["11111","00100","00100","00100","00100","00100","00100"],
 U:["10001","10001","10001","10001","10001","10001","01110"],V:["10001","10001","10001","10001","10001","01010","00100"],
 W:["10001","10001","10001","10101","10101","11011","10001"],X:["10001","10001","01010","00100","01010","10001","10001"],
 Y:["10001","10001","01010","00100","00100","00100","00100"],Z:["11111","00001","00010","00100","01000","10000","11111"],
 "0":["01110","10001","10011","10101","11001","10001","01110"],"1":["010","110","010","010","010","010","111"],
 "2":["01110","10001","00001","00010","00100","01000","11111"],"3":["11110","00001","00001","01110","00001","00001","11110"],
 "4":["00010","00110","01010","10010","11111","00010","00010"],"5":["11111","10000","10000","11110","00001","00001","11110"],
 "6":["01110","10000","10000","11110","10001","10001","01110"],"7":["11111","00001","00010","00100","01000","01000","01000"],
 "8":["01110","10001","10001","01110","10001","10001","01110"],"9":["01110","10001","10001","01111","00001","00001","01110"],
 ".":["0","0","0","0","0","0","1"],"-":["000","000","000","111","000","000","000"]
};
function bladeSpec(c:Candidate){
  const text=c.segment.name.toUpperCase().replace(/[^A-Z0-9 .-]/g,"").slice(0,22).trim();if(!text)return null;
  const chars=[...text],length=chars.reduce((n,v)=>n+(FONT[v]?.[0].length??3)+1,0)-1,width=Math.max(1.05,Math.min(1.9,length*.026+.14)),scale=Math.min(.025,(width-.14)/length);
  const triangles=40+chars.reduce((n,ch)=>n+(FONT[ch]?.reduce((q,row)=>q+[...row].filter(v=>v==="1").length,0)??0),0)*2;
  const center=-c.side*width*.37;
  return {chars,length,width,scale,triangles,placement:placementBounds({x1:-.05,x2:.05,z1:-.05,z2:.05},{x1:Math.min(-.05,center-width/2),x2:Math.max(.05,center+width/2),z1:-.05,z2:.05})};
}
function streetBlade(b:Detail,c:Candidate,y:number,spec:NonNullable<ReturnType<typeof bladeSpec>>,reserve:number){
  const {chars,length,width,scale,triangles}=spec;if(!b.room(triangles+reserve))return false;
  const {x,z,segment:{dx,dz}}=c;
  b.tube(p(x,y,z),p(x,y+3.12,z),.037,.028,0x626862,7);
  // The name is the recorded centerline label; the blade and pole are illustrative.
  const sx=x+dx*width*.37,sz=z+dz*width*.37,sy=y+2.92;
  b.box(sx,sy,sz,width,.245,.032,dx,dz,0x295c43,0x31684b);
  let offset=-length*scale/2;
  const q=(u:number,v:number)=>p(sx+dx*u-dz*.018,sy+v,sz+dz*u+dx*.018);
  for(const char of chars){const glyph=FONT[char];if(glyph)for(let r=0;r<glyph.length;r++)for(let col=0;col<glyph[r].length;col++)if(glyph[r][col]==="1"){
    const a=offset+col*scale,top=(3.5-r)*scale;
    b.quad(q(a,top),q(a+scale*.86,top),q(a+scale*.86,top-scale*.86),q(a,top-scale*.86),0xe7e7da)
  }offset+=((glyph?.[0].length??3)+1)*scale}
  return true;
}
function furniturePose(c:Candidate,forward:number):Pose{
  const dx=-c.segment.dx*c.side,dz=-c.segment.dz*c.side;
  return {x:c.x-dz*forward,z:c.z+dx*forward,dx,dz};
}
function grate(b:Detail,c:Candidate,y:(x:number,z:number)=>number){
  const s=c.segment,nx=-s.dz*c.side,nz=s.dx*c.side,x=c.x-nx*1.08,z=c.z-nz*1.08,cy=y(x,z)+.164;
  b.box(x,cy,z,.63,.016,.30,s.dx,s.dz,0x3b4243);
  for(let i=-2;i<=2;i++)b.box(x+s.dx*i*.11,cy+.01,z+s.dz*i*.11,.023,.014,.25,s.dx,s.dz,0x666963);
}
function segments(tile:Tile):Segment[]{
  const out:Segment[]=[];
  for(const [centerIndex,[name,kind,width,r]] of tile.centers.entries()){
    // Sidewalk strips use these actual centerline classes; bridges and
    // non-road paths intentionally never receive generic street furniture.
    if(![1,8,10].includes(kind)||width<45||width>420)continue;
    for(let i=2;i+1<r.length;i+=2){
      const ax=r[i-2]/10,az=r[i-1]/10,bx=r[i]/10,bz=r[i+1]/10,length=Math.hypot(bx-ax,bz-az);
      if(length<.65||!Number.isFinite(length))continue;
      out.push({centerIndex,pointIndex:i,name,kind,half:width/20,ax,az,bx,bz,dx:(bx-ax)/length,dz:(bz-az)/length,length,seed:hash(tile.id+":"+name+":"+r[i-2]+":"+r[i-1])})
    }
  }return out;
}
// The decoded/projected tile is immutable for its residency. Reuse the small
// CPU-only spatial indices across successive near-detail focus rebuilds;
// WeakMap ownership follows the retained tile and cannot retain evicted packs.
const streetIndices=new WeakMap<Tile,ReturnType<typeof makeStreetIndex>>();
function makeStreetIndex(tile:Tile){return {...surfaceIndexes(tile),buildings:streetBuildingIndex(tile),street:segments(tile),anchors:new Map<boolean,Anchor[]>(),validation:{token:undefined as object|undefined,cache:new Map<string,boolean>()}}}
function junction(c:Pick<Anchor,"segment"|"x"|"z">,street:readonly Segment[]){
 const s=c.segment;if(s.kind!==1)return false;
 const endpoints=[{x:s.ax,z:s.az},{x:s.bx,z:s.bz}];
 return endpoints.some(e=>distance(c,e)<8.2&&street.some(t=>t!==s&&t.kind===1&&t.name!==s.name&&Math.abs(t.dx*s.dx+t.dz*s.dz)<.86&&
   (Math.hypot(t.ax-e.x,t.az-e.z)<4||Math.hypot(t.bx-e.x,t.bz-e.z)<4)));
}
function canonicalAnchors(tile:Tile,indices:ReturnType<typeof makeStreetIndex>,mobile:boolean,inside:(x:number,z:number,margin?:number)=>boolean){
 const prior=indices.anchors.get(mobile);if(prior)return prior;
 const {walk,parks,buildings,street}=indices,all:Anchor[]=[];
 const step=mobile?25:19;
 for(const s of street)for(const side of [-1,1]){
   const nx=-s.dz*side,nz=s.dx*side,phase=3+(s.seed%13);
   for(let at=phase;at<s.length-2;at+=step){
     const x=s.ax+s.dx*at+nx*(s.half+.77),z=s.az+s.dz*at+nz*(s.half+.77),seed=hash(s.seed+":"+side+":"+Math.round(at));
     if(!inside(x,z,1.2)||!contained(walk,x,z)||contained(buildings,x,z)||tile.trees.some(t=>Math.hypot(t[0]/10-x,t[1]/10-z)<.72))continue;
     const kind=seed%8,where={x,z,segment:s};let intended:Intended="grate";
     if(kind<3)intended="streetlight";else if(kind===3&&s.name.trim())intended="street-name";else if(kind===4)intended="hydrant";else if(kind===5)intended="bin";
     else if(kind===6&&contained(parks,x-s.dz*side*1.4,z+s.dx*side*1.4))intended="bench";
     else if(kind===6&&junction(where,street))intended="signal";else if(kind===7&&junction(where,street))intended="bollard";
     all.push({x,z,seed,segment:s,side,intended});
   }
 }
 // Deduplicate once in stable tile space, before proximity/LOD selection.
 // Rare park benches and intersection landmarks take precedence over an
 // overlapping generic drain. 6.2m covers two possible .31m curb shifts.
 const priority:Record<Intended,number>={bench:0,signal:1,"street-name":2,streetlight:2,hydrant:3,bin:3,bollard:4,grate:5};
 all.sort((a,b)=>priority[a.intended]-priority[b.intended]||a.seed-b.seed||a.x-b.x||a.z-b.z||a.side-b.side);
 const gap=6.2,grid=new Map<string,Anchor[]>(),kept:Anchor[]=[];
 for(const c of all){
   const ix=Math.floor(c.x/gap),iz=Math.floor(c.z/gap);let overlap=false;
   for(let z=iz-1;z<=iz+1&&!overlap;z++)for(let x=ix-1;x<=ix+1&&!overlap;x++)if(grid.get(x+","+z)?.some(a=>distance(a,c)<gap))overlap=true;
   if(overlap)continue;kept.push(c);const key=ix+","+iz;let a=grid.get(key);if(!a){a=[];grid.set(key,a)}a.push(c);
 }
 indices.anchors.set(mobile,kept);return kept;
}
function unionPlacement(a:FurniturePlacement,b:FurniturePlacement):FurniturePlacement{
 const bounds=(x:typeof a.ground,y:typeof b.ground)=>({x1:Math.min(x.x1,y.x1),x2:Math.max(x.x2,y.x2),z1:Math.min(x.z1,y.z1),z2:Math.max(x.z2,y.z2)});
 return {ground:bounds(a.ground,b.ground),envelope:bounds(a.envelope,b.envelope),lane:bounds(a.lane,b.lane)};
}
export function buildStreetDetail(tile:Tile,m:CityMaterials,mobile:boolean,height:(x:number,z:number)=>number,focus:XZ={x:TILE/2,z:TILE/2},space?:LocalClearance,base?:THREE.Group){return drainSteps(streetDetailSteps(tile,m,mobile,height,focus,space,base))}
export function* streetDetailSteps(tile:Tile,m:CityMaterials,mobile:boolean,height:(x:number,z:number)=>number,focus:XZ={x:TILE/2,z:TILE/2},space?:LocalClearance,base?:THREE.Group):StreamSteps<THREE.Group>{
  const group=new THREE.Group();let complete=false;try{group.name="Illustrative street detail";
  yield;const grass=parkTurf(tile,base,m.parkTurf,focus,mobile,space);if(grass)group.add(grass);
  if(!tile.walk.length||!tile.centers.length){complete=true;return group}
  let indices=streetIndices.get(tile);if(!indices){indices=makeStreetIndex(tile);streetIndices.set(tile,indices)}
  const b=new Detail(mobile?5200:10500),{walk,road,buildings,parks,path}=indices,o=tileOrigin(tile.id);
  const ground=groundSampler(base,height,true);
  const radius=mobile?72:100,nearEstate=CITY_SITE.x>=o.x-100&&CITY_SITE.x<=o.x+TILE+100&&CITY_SITE.z>=o.z-100&&CITY_SITE.z<=o.z+TILE+100;
  const inside=(x:number,z:number,margin=.2)=>x>=margin&&z>=margin&&x<=TILE-margin&&z<=TILE-margin&&(!nearEstate||(!withinProperty(o.x+x,o.z+z,.35)&&!onApproach(o.x+x,o.z+z)));
  const street=indices.street.filter(s=>nearbySegment(s,focus,radius+15)).sort((a,b)=>
    distanceToSegment(focus.x,focus.z,a.ax,a.az,a.bx,a.bz).distance-distanceToSegment(focus.x,focus.z,b.ax,b.az,b.bx,b.bz).distance||a.seed-b.seed);
  const eligible=(kind:"road"|"walk"|"soil",x:number,z:number)=>inside(x,z)&&
    !buildings(x,z)&&(kind==="walk"?walk(x,z):!walk(x,z)&&!path(x,z)&&(kind==="road"?road(x,z):!road(x,z)&&!parks(x,z)));
  let footprintRejected=0,curbs=0,stoneBlocks=0,curbUnsupported=0,surveyedCurbs=0,surveyedFallbacks=0;
  const validation=indices.validation;
  if(validation.token!==space?.structureToken){validation.cache.clear();validation.token=space?.structureToken}
  const cached=(kind:string,poly:readonly XZ[],check:()=>boolean)=>{
    const key=kind+":"+poly.map(q=>q.x+","+q.z).join(";"),prior=validation.cache.get(key);
    if(prior!==undefined)return prior;
    const result=check();
    if(validation.cache.size>=4096)validation.cache.delete(validation.cache.keys().next().value!);
    validation.cache.set(key,result);return result;
  };
  const clearFootprint=(poly:readonly XZ[])=>{
    // Tight oriented bounding rectangle, rather than a large world-axis box
    // that would reject many diagonal West Village slab joints.
    let longest=0,dx=0,dz=1;
    for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],d=Math.hypot(b.x-a.x,b.z-a.z);if(d>longest){longest=d;dx=(b.x-a.x)/d;dz=(b.z-a.z)/d}}
    const uu=poly.map(q=>q.x*dx+q.z*dz),vv=poly.map(q=>q.x*dz-q.z*dx),u1=Math.min(...uu),u2=Math.max(...uu),v1=Math.min(...vv),v2=Math.max(...vv);
    const u=(u1+u2)/2,v=(v1+v2)/2;
    // Optional overlays must be wholly supported, not just sampled at their
    // vertices. Include cross-tile structures and the protected estate.
    const box:VehicleBox={x:u*dx+v*dz,z:u*dz-v*dx,dx,dz,halfWidth:Math.max(.005,(v2-v1)/2),halfLength:Math.max(.005,(u2-u1)/2)};
    return poly.every(q=>inside(q.x,q.z))&&(space?space.boxClear(box):!buildings.touchesPolygon(poly));
  };
  const footprint=(kind:"road"|"walk"|"soil",poly:readonly XZ[])=>{
    const ok=cached(kind,poly,()=>
      // Exact positive containment and all exclusions supersede dense
      // point-sampling, except for the no-space fallback or bare land.
      (kind==="walk"?walk.containsPolygon(poly):
       (kind==="road"?road.containsPolygon(poly):!road.touchesPolygon(poly)&&!parks.touchesPolygon(poly))&&!walk.touchesPolygon(poly)&&!path.touchesPolygon(poly))&&
      (space||surfacePolygonFits(poly,(x,z)=>eligible(kind,x,z)))&&clearFootprint(poly));
    if(!ok)footprintRejected++;
    return ok;
  };
  const fits=(kind:"road"|"walk"|"soil",poly:readonly XZ[])=>footprint(kind,poly);
  function stamp(kind:"road"|"walk",poly:readonly XZ[],tone:number,offset:number){
    const q=supportedStamp(poly,(x,z)=>ground(kind,x,z),offset,p=>fits(kind,p));
    if(!q||!b.room(q.length-2))return false;
    for(let i=1;i<q.length-1;i++){const a=q[0],d=q[i],e=q[i+1];if((d[0]-a[0])*(e[2]-a[2])-(d[2]-a[2])*(e[0]-a[0])>0)b.tri(a,e,d,tone);else b.tri(a,d,e,tone)}
    return true;
  }
  // Share the existing triangle/draw cap, prioritising the real near-player
  // pavement before ornamental objects. No new collision or surface layer.
  const covers:CoverPose[]=[];
  const cover=m.streetIron?.userData.alloy==="cast"&&base?(p:XZ,r:number,seed:number)=>{
    const pose=supportedCover(p,r,seed,(x,z)=>ground("road",x,z),poly=>footprint("road",poly));
    if(pose)covers.push(pose);return !!pose;
  }:undefined;
  group.userData.streetSurface=emitStreetSurfaceDetails({mobile,segments:street,focus,height,ground:base?ground:undefined,eligible,footprint,pen:b,cover});
  const curbSeen=new Set<string>();
  // Sidewalk adjacency—not centerline guessing alone—validates every curb.
  // Gaps at junctions and tile boundaries follow the mapped pavement.
  for(const s of street)for(const side of [-1,1]){
    const nx=-s.dz*side,nz=s.dx*side,edge=s.half;
    let shift=(_at:number):number=>0;
    const center=(at:number,off:number)=>({x:s.ax+s.dx*at+nx*(off+shift(at)),z:s.az+s.dz*at+nz*(off+shift(at))});
    const kerb=(at:number)=>{const inner=center(at,edge-.21),outer=center(at,edge+.27);return eligible("road",inner.x,inner.z)&&eligible("walk",outer.x,outer.z)};
    const curbStep=3.4,n=Math.ceil(s.length/curbStep);
    for(let i=0;i<n&&b.room(8);i++){
    yield;
      shift=()=>0;
      const a=i*s.length/n+.025,d=(i+1)*s.length/n-.025,mid=(a+d)/2,x=center(mid,edge);
      const curbKey=Math.round(x.x*4)+","+Math.round(x.z*4);
      if(d-a<.2||distance(x,focus)>radius+10||curbSeen.has(curbKey))continue;
      const profile=(at:number)=>{
        const roadPoint=center(at,edge-.21),walkPoint=center(at,edge+.27);
        return {road:ground("road",roadPoint.x,roadPoint.z),walk:ground("walk",walkPoint.x,walkPoint.z)};
      };
      const valid=()=>kerb(a)&&kerb(mid)&&kerb(d)&&
        cached("curb",[center(a,edge-.035),center(d,edge-.035),center(d,edge+.14),center(a,edge+.14)],()=>clearFootprint([center(a,edge-.035),center(d,edge-.035),center(d,edge+.14),center(a,edge+.14)]))&&
        supportedCurb(profile(a),profile(d),profile(mid));
      const observation=curbObservation(tile,s.centerIndex,s.pointIndex,side,i);
      let confirmed=false;
      if(observation){
        shift=at=>observation.a+(observation.b-observation.a)*Math.max(0,Math.min(1,(at-a)/(d-a)));
        confirmed=valid();
        if(confirmed)surveyedCurbs++;
        else{surveyedFallbacks++;shift=()=>0}
      }
      // Keep the visible curb only where both support meshes agree. Survey
      // alignment may not fit the existing inferred pavement: don't move it,
      // engrave a fake edge or remove the supported original in that case.
      if(!confirmed&&!valid()){curbUnsupported++;continue}
      curbSeen.add(curbKey);
      const A=profile(a),D=profile(d);
      const q=(at:number,off:number,y:number):P=>{const v=center(at,off);return p(v.x,y,v.z)};
      const topA=A.walk+.019,topD=D.walk+.019;
      const c0=q(a,edge-.035,A.road),c1=q(d,edge-.035,D.road),
        c2=q(d,edge-.035,topD),c3=q(a,edge-.035,topA),d2=q(d,edge+.14,topD),d3=q(a,edge+.14,topA);
      // Flush narrow gutter shadow and individual slab seam; support each
      // overlay on the actual rendered surface and skip uncertain joins.
      if(distance(x,focus)<42&&b.room(10)){
        stamp("road",[center(a,edge-.25),center(d,edge-.25),center(d,edge-.045),center(a,edge-.045)],0x3d3b38,.004);
        stamp("walk",[center(a,edge+.15),center(a+.014,edge+.15),center(a+.014,edge+1.48),center(a,edge+1.48)],0x696661,.007);
      }
      const pieces=distance(x,focus)<(mobile?17:26)&&stoneBlocks<(mobile?18:45)?dressedCurb(b,a,d,A,D,(u,off,y)=>q(u,edge-.035+off,y),s.seed+i,mobile):0;
      if(pieces){stoneBlocks+=pieces}
      else if(distance(x,focus)<42&&b.room(6)){
        const f0=q(a,edge-.035,topA-.018),f1=q(d,edge-.035,topD-.018),f2=q(d,edge-.010,topD),f3=q(a,edge-.010,topA);
        b.quad(c0,c1,f1,f0,choose(s.seed+i,[0x93918a,0x999a91,0x858680]));
        b.top(f0,f1,f2,f3,0xb1aea3);b.top(f3,f2,d2,d3,choose(s.seed+i,[0xb4b1a6,0xa9aaa0,0xbcb9ad]));
      }else{b.quad(c0,c1,c2,c3,choose(s.seed+i,[0x8c8c83,0x999a91,0x878a83]));
        b.top(c3,c2,d2,d3,choose(s.seed+i,[0xb4b1a6,0xa9aaa0,0xbcb9ad]));}
      curbs++;
    }
  }
  const candidates:Candidate[]=canonicalAnchors(tile,indices,mobile,inside).map(c=>({...c,distance:distance(c,focus)})).filter(c=>c.distance<=radius);
  candidates.sort((a,z)=>a.distance-z.distance||a.seed-z.seed);
  const placed:XZ[]=[];const glow:LampGlow[]=[];let signs=0,lamps=0,props=0;
  const validPlacement=createFurniturePlacement(tile,o,height),reserve=mobile?246:520;
  const propRadius=({ground:r}:FurniturePlacement)=>Math.hypot(Math.max(Math.abs(r.x1),Math.abs(r.x2)),Math.max(Math.abs(r.z1),Math.abs(r.z2)));
  const reserveProp=(p:Pose,f:FurniturePlacement)=>space?.reserve("prop",p.x,p.z,propRadius(f))!==false;
  type PlacedFurniture={kind:FurnitureKind|"street-name";lod:FurnitureLOD|"label";pose:Pose;placement:FurniturePlacement;triangles:number};
  const records:PlacedFurniture[]=[];
  const lampSpans:LampSpan[]=[],lampNeighbors=space&&lampMaterialsReady(m)?octagonalNeighborCheck(space):undefined;
  function originFor(c:Candidate,f: FurniturePlacement){
    // Shift only toward the road by a few centimetres if needed to keep the
    // actual pedestrian lane behind the prop clear. The strict transformed
    // footprint check rejects any intrusion into the roadway or estate.
    for(const forward of [0,.17,.31]){
      const p=furniturePose(c,forward),envelope=f.envelope,center=worldPoint(p,(envelope.x1+envelope.x2)/2,(envelope.z1+envelope.z2)/2);
      const box:VehicleBox={...center,dx:p.dx,dz:p.dz,halfLength:(envelope.x2-envelope.x1)/2,halfWidth:(envelope.z2-envelope.z1)/2};
      if(validPlacement(p,f)&&space?.boxClear(box)!==false&&space?.free(p.x,p.z,propRadius(f))!==false)return p
    }
    return null;
  }
  for(const c of candidates){
    yield;
    if(props>=(mobile?17:30)||!b.room(12+reserve))break;
    const intended=c.intended;let selected:FurnitureKind|undefined,success=false;
    if(intended==="streetlight"&&lamps<(mobile?7:12))selected="streetlight";
    else if(intended==="street-name"&&signs<(mobile?3:6)){
      const spec=bladeSpec(c),pose=spec&&originFor(c,spec.placement);
      if(spec&&pose){const point={...c,x:pose.x,z:pose.z},y=ground("walk",pose.x,pose.z)+.02;
        if(Number.isFinite(y)&&b.room(spec.triangles+reserve)&&reserveProp(pose,spec.placement)&&streetBlade(b,point,y,spec,reserve)){records.push({kind:"street-name",lod:"label",pose,placement:spec.placement,triangles:spec.triangles});signs++;placed.push(pose);success=true}}
    }else if(intended!=="streetlight"&&intended!=="street-name"&&intended!=="grate")selected=intended;
    if(selected){
      // A single validated pose and conservative envelope for both LODs;
      // a close-up can add detail without shifting the same physical prop.
      const near=furnitureRecipe(selected,"near",c.seed),medium=furnitureRecipe(selected,"medium",c.seed),f=unionPlacement(recipePlacement(near),recipePlacement(medium));
      const pose=originFor(c,f),lods=c.distance<(mobile?21:37)?[near,medium]:[medium];
      if(pose)for(const recipe of lods){
        if(!b.room(recipe.triangles+reserve))continue;
        const y=ground("walk",pose.x,pose.z)+.02;
        if(!Number.isFinite(y))break;
        const admitted=selected==="streetlight"&&lampNeighbors?admitOctagonalLamps([{kind:selected,pose}],{site:validPlacement,neighbors:lampNeighbors,groundAt:()=>y})[0]:undefined;
        if(!reserveProp(pose,f))break;
        const start=b.positions.length,result=emitFurniture(b,recipe,pose,y,reserve);if(!result)continue;
        if(result.glow&&admitted)lampSpans.push({recordIndex:records.length,lampIndex:glow.length,start,end:b.positions.length,legacyLOD:recipe.lod,admitted});
        records.push({kind:selected,lod:recipe.lod,pose,placement:f,triangles:result.triangles});if(result.glow){glow.push(result.glow);lamps++}
        placed.push(pose);success=true;break;
      }
    }
    if(!success){
      // Existing flush curb drain; retain only where the entire plate lies on
      // the mapped road away from protected/occupied surface boundaries.
      const s=c.segment,nx=-s.dz*c.side,nz=s.dx*c.side,x=c.x-nx*1.08,z=c.z-nz*1.08;
      if(!b.room(72+reserve))continue;
      const f=furniturePose(c,1.08),corners=[worldPoint(f,-.32,-.155),worldPoint(f,.32,-.155),worldPoint(f,.32,.155),worldPoint(f,-.32,.155)];
      if(!fits("road",corners))continue;
      const h=ground("road",x,z);if(!Number.isFinite(h))continue;
      const surface=supportedStamp(corners,(u,v)=>ground("road",u,v),.008,p=>fits("road",p));
      if(!surface)continue;
      // Reuse the plate recipe only on sufficiently planar support. Its
      // bottom never crosses the asphalt; decline on uncertain slopes.
      if(surface.some(p=>Math.abs(p[1]-.008-h)>.011))continue;
      grate(b,c,()=>h-.15);placed.push({x,z});success=true;
    }
    if(success)props++;
  }
  group.userData.streetFurniture={props,lamps,signs,records};
  // Restrained ladder-style crosswalks only near connected, differently
  // oriented road endpoints. These are illustrative paint, not surveyed signs.
  let crossings=0;
  for(const s of street){
    yield;
    if(crossings>=(mobile?3:6)||!b.room(80))break;if(s.kind!==1||s.half<3||s.half>12||s.length<8)continue;
    const intersection=street.find(t=>t!==s&&t.kind===1&&t.name!==s.name&&Math.abs(t.dx*s.dx+t.dz*s.dz)<.86&&(Math.hypot(t.ax-s.ax,t.az-s.az)<4||Math.hypot(t.bx-s.ax,t.bz-s.az)<4));
    if(!intersection)continue;const x=s.ax+s.dx*3.9,z=s.az+s.dz*3.9;if(distance({x,z},focus)>radius||!inside(x,z,2)||placed.some(v=>distance(v,{x,z})<3))continue;
    const nx=-s.dz,nz=s.dx,paint=(u:number,v:number):XZ=>({x:x+s.dx*u+nx*v,z:z+s.dz*u+nz*v});
    let painted=0;
    for(let v=-s.half+.65;v<s.half-.8;v+=1.12){
      const a=paint(-1.25,v),d=paint(1.25,v),e=paint(1.25,v+.47),f=paint(-1.25,v+.47);
      if(stamp("road",[a,d,e,f],choose((s.seed+Math.round(v*10))>>>0,[0xc9c6bd,0xd6d4c9,0xe0ddd1]),.009))painted++
    }if(painted){placed.push({x,z});crossings++}
  }
  group.userData.treeBases=dressTreeBases({tile,mobile,focus,pen:b,space,ground,eligible,footprint});
  group.userData.surfaceClearance={footprintRejected,curbs,stoneBlocks,curbUnsupported,surveyedCurbs,surveyedFallbacks};
  group.userData.crossings=crossings;
  const upgraded=replaceStreetLamps(b,lampSpans,records,glow,m);
  const mesh=b.finish(m);if(mesh)group.add(mesh);
  if(upgraded.plans.length){group.add(upgraded.lamps);group.userData.octagonalStreetlights=upgraded.plans}
  const iron=ironBatch(covers,m.streetIron,mobile);if(iron)group.add(iron);if(grass)group.add(grass);
  if(glow.length){
    const light=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),m.streetLampGlow,upgraded.glows.length);
    const pool=new THREE.InstancedMesh(new THREE.PlaneGeometry(5.4,5.4),m.streetLightPool,glow.length);
    const o=new THREE.Object3D();
    for(const [i,l] of upgraded.glows.entries()){o.position.set(l.x,l.y,l.z);o.rotation.set(0,l.angle,0);o.scale.set(l.width,.006,l.length);o.updateMatrix();light.setMatrixAt(i,o.matrix)}
    for(const [i,l] of upgraded.pools.entries()){o.position.set(l.x,height(l.x,l.z)+.27,l.z);o.rotation.set(-Math.PI/2,0,0);o.scale.set(1,1,1);o.updateMatrix();pool.setMatrixAt(i,o.matrix)}
    light.instanceMatrix.needsUpdate=true;pool.instanceMatrix.needsUpdate=true;light.computeBoundingSphere();pool.computeBoundingSphere();
    light.name="Illustrative street lamp glow";pool.name="Illustrative near-street lamp pools";group.add(light,pool);
    // One actual admitted lamp head per pool, regardless of whether the
    // upgraded fixture has many individual visible LED cells.
    const replacements=new Map(upgraded.plans.map(p=>[p.lampIndex,p]));
    const emitters:StreetLampEmitter[]=upgraded.pools.map((l,i)=>({
      key:`${tile.id}:${Math.round(l.x*100)},${Math.round(l.z*100)}`,source:[l.x,l.y,l.z],target:[l.x,height(l.x,l.z),l.z],upgraded:replacements.has(i),poolIndex:i,
    }));
    // Match each visible legacy lens or upgraded LED-cell cluster's color
    // to its actual original CCT. Preserve the existing weather visibility
    // and shared glow material, and do not create extra light objects.
    let cell=0;for(const e of emitters){
      const p=streetLampPhotometry(e),n=replacements.get(e.poolIndex)?.nightCells??1;
      if(p){const max=Math.max(...p.color),base=m.streetLampGlow.color,tint=new THREE.Color().setRGB(p.color[0]/(max*Math.max(.01,base.r)),p.color[1]/(max*Math.max(.01,base.g)),p.color[2]/(max*Math.max(.01,base.b)));
        for(let k=0;k<n&&cell+k<light.count;k++)light.setColorAt(cell+k,tint);
      }cell+=n;
    }if(light.instanceColor)light.instanceColor.needsUpdate=true;
    registerStreetLampGroup(group,pool,emitters);
  }
  complete=true;return group;
  }finally{if(!complete)disposeUnpublished(group)}
}
