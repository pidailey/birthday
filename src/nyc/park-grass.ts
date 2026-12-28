import * as THREE from "three";
import {surfaceIndexes,indexStreetPolygons} from "./street-surface-index.ts";
import {renderedRoadHeight} from "./surface-height.ts";
import {tileOrigin,type Tile} from "./model.ts";
import {onApproach,withinProperty} from "./site.ts";
import type {LocalClearance} from "./clearance.ts";

const bounds=new WeakMap<Tile,ReturnType<typeof indexStreetPolygons>>();
const dot=(x:number,z:number,s:number)=>{let v=Math.imul(x,0x9e3779b1)^Math.imul(z,0x6c8e9cf5)^s;v=Math.imul(v^v>>>15,0x85ebca6b);return ((v^v>>>13)>>>0)/4294967296};
export function turfMaterial(){const m=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.89,side:THREE.DoubleSide,vertexColors:true});m.userData.cityTurf=true;return m}
// Six folded, bent triangular faces per blade. No alpha squares or flat
// camera-facing cards. A single instanced draw can contain many tufts.
export function turfGeometry(mobile:boolean){
  const p:number[]=[],c:number[]=[];
  const t=(v:number[],s:number)=>{p.push(...v);const lin=new THREE.Color().setRGB(.040+.045*s,.085+.118*s,.018+.029*s);c.push(lin.r,lin.g,lin.b)};
  for(let i=0;i<(mobile?7:11);i++){
    const a=i*2.39996+.36,b=Math.sin(a),d=Math.cos(a),radius=.053*Math.sqrt((i+.5)/11),x=radius*d,z=radius*b,w=.0038+dot(i,1,1)*.002,h=.052+dot(i,2,2)*.104;
    const bend=.019+.017*dot(i,7,3),left=[x-b*w,0,z+d*w],mid=[x+.0018*d,.001,z+.0018*b],right=[x+b*w,0,z-d*w];
    const crest=[x+d*bend*.31,h*.59,z+b*bend*.31],lt=[crest[0]-b*w*.52,crest[1],crest[2]+d*w*.52],rt=[crest[0]+b*w*.52,crest[1],crest[2]-d*w*.52],tip=[x+d*bend,h,z+b*bend];
    crest[0]+=.002*d;crest[2]+=.002*b;
    t(left,.10);t(mid,.18);t(crest,.65);t(left,.10);t(crest,.65);t(lt,.55);
    t(mid,.18);t(right,.12);t(rt,.55);t(mid,.18);t(rt,.55);t(crest,.65);
    t(lt,.55);t(crest,.65);t(tip,1);t(crest,.65);t(rt,.55);t(tip,1);
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.setAttribute("color",new THREE.Float32BufferAttribute(c,3));g.computeVertexNormals();g.computeBoundingSphere();return g;
}
export function parkTurf(tile:Tile,base:THREE.Group|undefined,material:THREE.MeshStandardMaterial|undefined,focus:{x:number;z:number},mobile:boolean,space?:LocalClearance){
  const geom=(base?.getObjectByName("Mapped parks") as THREE.Mesh|undefined)?.geometry;
  if(!material?.userData.cityTurf||!geom||!tile.parks.length)return null;
  const exact=renderedRoadHeight(geom),ix=surfaceIndexes(tile),o=tileOrigin(tile.id);
  let buildings=bounds.get(tile);if(!buildings){buildings=indexStreetPolygons(tile.b.map(b=>b[5]));bounds.set(tile,buildings)}
  const radius=mobile?12:21,spacing=mobile?.84:.64,accepted:{x:number;y:number;z:number;roll:number;scale:number;hue:number;distance:number}[]=[];
  for(let j=Math.floor((o.z+focus.z-radius)/spacing);j<=Math.floor((o.z+focus.z+radius)/spacing);j++)
    for(let i=Math.floor((o.x+focus.x-radius)/spacing);i<=Math.floor((o.x+focus.x+radius)/spacing);i++){
      const x=(i+.12+.76*dot(i,j,901))*spacing-o.x,z=(j+.12+.76*dot(i,j,399))*spacing-o.z,distance=Math.hypot(x-focus.x,z-focus.z);
      if(x<.11||x>511.89||z<.11||z>511.89||distance>radius||!ix.parks(x,z))continue;
      if(withinProperty(o.x+x,o.z+z,.16)||onApproach(o.x+x,o.z+z))continue;
      const quad=[{x:x-.10,z:z-.1},{x:x+.1,z:z-.1},{x:x+.1,z:z+.1},{x:x-.1,z:z+.1}];
      if(!ix.parks.containsPolygon(quad)||ix.path.touchesPolygon(quad)||ix.road.touchesPolygon(quad)||ix.walk.touchesPolygon(quad)||buildings.touchesPolygon(quad)||space?.boxClear({x,z,dx:1,dz:0,halfWidth:.1,halfLength:.1})===false)continue;
      const y=exact(x,z);if(y==null||!Number.isFinite(y))continue;
      accepted.push({x,y,z,distance,roll:dot(i,j,39),scale:.72+.50*dot(i,j,732),hue:dot(i,j,11)});
    }
  if(!accepted.length)return null;
  accepted.sort((a,b)=>a.distance-b.distance||a.x-b.x||a.z-b.z);accepted.length=Math.min(accepted.length,mobile?290:1420);
  const mesh=new THREE.InstancedMesh(turfGeometry(mobile),material,accepted.length),pose=new THREE.Object3D(),color=new THREE.Color();
  accepted.forEach((p,i)=>{pose.position.set(p.x,p.y-.002,p.z);pose.rotation.y=p.roll*Math.PI*2;pose.scale.setScalar(p.scale);pose.updateMatrix();
    mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,color.setRGB(.75+.37*p.hue,.82+.24*p.hue,.8+.15*(1-p.hue)))});
  mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;mesh.computeBoundingSphere();mesh.name="Park turf (illustrative)";mesh.receiveShadow=true;return mesh;
}
