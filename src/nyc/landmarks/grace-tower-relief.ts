// Grace Church runtime material and mesh ownership. Pure source qualification
// and geometry are isolated from Three.js allocation. Public API unchanged.
import {Mesh,BufferGeometry,Float32BufferAttribute,MeshStandardMaterial,MeshPhysicalMaterial,type Material} from "three";
import type {HistoricalCrown} from "../historical-crown.ts";
import type {CityMaterials} from "../materials.ts";
import {graceTowerRelief,type GraceRole} from "./grace-tower/geometry.ts";
export {graceTowerComplementInput,graceTowerRelief,type GracePoint,type GraceRole,type GraceFace,type GraceRelief} from "./grace-tower/geometry.ts";
export type GraceDetailMaterials={readonly marble:MeshStandardMaterial;readonly pane:MeshPhysicalMaterial};
const materials=new WeakMap<Material,GraceDetailMaterials>();
export function graceDetailMaterials(owner:Material):GraceDetailMaterials{
  const prior=materials.get(owner);if(prior)return prior;
  const proxy=owner as MeshStandardMaterial;
  // Original pale honed marble-like proxy; shared existing local texture
  // maps are borrowed, no material scan/real church surface claimed.
  const marble=new MeshStandardMaterial({color:0xf6f3ed,map:proxy.map??null,bumpMap:proxy.bumpMap??null,bumpScale:.004,roughness:.59,metalness:0,vertexColors:true,side:proxy.side});
  if(proxy.map)marble.color.setRGB(1.10,1.16,1.29); // neutral pale marble-like original proxy
  const pane=new MeshPhysicalMaterial({color:0xffffff,roughness:.28,metalness:0,ior:1.52,clearcoat:.22,clearcoatRoughness:.26,transmission:0,vertexColors:true,side:proxy.side});
  const m={marble,pane};materials.set(owner,m);const release=()=>{owner.removeEventListener("dispose",release);materials.delete(owner);try{marble.dispose()}catch{/* owner teardown must continue */}try{pane.dispose()}catch{/* owner teardown must continue */}};owner.addEventListener("dispose",release);return m;
}

export type GraceDetailMeshes={readonly replaced:ReadonlySet<number>;readonly meshes:readonly Mesh[];readonly metadata:{readonly original:true;readonly replacedSourceTriangles:number;readonly shellTriangles:number;readonly ornamentTriangles:number;readonly openingCount:number;readonly maxDepth:number}};
/** Prepare every material-role mesh before the unchanged source owner may
 * suppress any face. A failed proxy/geometry allocation cannot leave a hole
 * or a partial source replacement. Shared material owner remains CityMaterials. */
export function buildGraceDetailMeshes(source:HistoricalCrown,m:CityMaterials):GraceDetailMeshes|undefined{
  const detail=graceTowerRelief(source);if(!detail||!m.closeTrim||m.closeTrim.userData.cityDisposed)return;
  const meshes:Mesh[]=[],geometries:BufferGeometry[]=[];
  try{
    const proxy=graceDetailMaterials(m.closeTrim),roleMaterial:Record<GraceRole,Material>={stone:m.closeStone,marble:proxy.marble,wood:m.closeWood,recess:m.closeRecess,pane:proxy.pane,lead:m.closeMetal};
    const buckets=new Map<GraceRole,{position:number[];uv:number[];color:number[]}>();
    for(const f of detail.faces){let b=buckets.get(f.role);if(!b){b={position:[],uv:[],color:[]};buckets.set(f.role,b)}
      for(let i=0;i<3;i++){b.position.push(...f.vertices[i]);b.uv.push(...f.uv[i]);b.color.push(...f.tint)}
    }
    for(const [role,b] of buckets){const material=roleMaterial[role];if(!material?.isMaterial||!b.position.length||!b.position.every(Number.isFinite)||!b.uv.every(Number.isFinite)||!b.color.every(Number.isFinite))throw Error("Grace role mesh invalid");
      const g=new BufferGeometry();geometries.push(g);g.setAttribute("position",new Float32BufferAttribute(b.position,3));g.setAttribute("uv",new Float32BufferAttribute(b.uv,2));g.setAttribute("color",new Float32BufferAttribute(b.color,3));g.computeVertexNormals();g.computeBoundingSphere();if(!g.attributes.normal.array.every(Number.isFinite)||!Number.isFinite(g.boundingSphere?.radius))throw Error("Grace role normal/bounds invalid");
      const mesh=new Mesh(g,material);mesh.name="Grace original building facades / "+role;meshes.push(mesh);
    }
    if(meshes.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0)!==detail.faces.length)throw Error("Grace role triangle budget mismatch");
    return {replaced:detail.replaced,meshes,metadata:{original:true,replacedSourceTriangles:detail.replaced.size,shellTriangles:detail.shellTriangles,ornamentTriangles:detail.ornamentTriangles,openingCount:detail.openings.length,maxDepth:detail.maxDepth}};
  }catch{for(const g of geometries)try{g.dispose()}catch{/* keep optional source fallback */}return undefined}
}
