import {groundSampler} from "./street-dressing.ts";
import {blockedStems,treeHabits} from "./tree-habit.ts";
import {crownGeometry,leafTint,treeForm,treeSeed} from "./tree-clusters.ts";
import {trackBatch,retireBatch} from "./retire.ts";
import * as THREE from "three";
import type { CityMaterials } from "./materials.ts";
import {roofPatchFor} from "./roof-patches.ts";
import {buildContactShading} from "./contact-shading.ts";
import {cutGateApproach} from "./estate-seam.ts";
import {MATERIAL_SPAN_METRES,concretePavementUV} from "./material-scale.ts";
import { appearance, GRID, TILE, tileHeight,tileOrigin, type Poly, type Ring, type Tile } from "./model.ts";
type Point=[number,number,number];
const WHITE=new THREE.Color(0xffffff);
class Batch {
  positions:number[]=[];uv:number[]=[];colors:number[]=[];
  tri(a:Point,b:Point,c:Point,ta:[number,number],tb:[number,number],tc:[number,number],tint=WHITE){
    this.positions.push(...a,...b,...c);this.uv.push(...ta,...tb,...tc);
    for(let i=0;i<3;i++)this.colors.push(tint.r,tint.g,tint.b);
  }
  flat(a:Point,b:Point,c:Point,scale:number,tint=WHITE){
    // y-facing winding for roofs and ground.
    if((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])>0)[b,c]=[c,b];
    this.tri(a,b,c,[a[0]/scale,a[2]/scale],[b[0]/scale,b[2]/scale],[c[0]/scale,c[2]/scale],tint);
  }
  wall(ax:number,az:number,bx:number,bz:number,y0:number,y1:number,tint:THREE.Color,repeatX=3.8,repeatY=6.5){
    const length=Math.hypot(bx-ax,bz-az);if(length<.025||y1<=y0)return;
    const u=length/repeatX,v=(y1-y0)/repeatY;
    const a:Point=[ax,y0,az],b:Point=[bx,y0,bz],c:Point=[bx,y1,bz],d:Point=[ax,y1,az];
    this.tri(a,b,c,[0,0],[u,0],[u,v],tint);this.tri(a,c,d,[0,0],[u,v],[0,v],tint);
  }
  mesh(material:THREE.Material,label:string){
    if(!this.positions.length)return null;
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute(this.uv,2));
    g.setAttribute("color",new THREE.Float32BufferAttribute(this.colors,3));
    g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,material);mesh.name=label;return mesh;
  }
}
function points(r:Ring){const out:THREE.Vector2[]=[];for(let i=0;i<r.length;i+=2)out.push(new THREE.Vector2(r[i]/10,r[i+1]/10));return out}
function groundFlat(batch:Batch,tile:Tile,a:Point,b:Point,c:Point,scale:number,tint=WHITE){
  for(const [x,y,z] of cutGateApproach(tile.id,[a,b,c]))batch.flat(x,y,z,scale,tint);
}
function flatPoly(batch:Batch,poly:Poly,y:(x:number,z:number)=>number,scale=4,tint=WHITE,tessellate=false,groundTile?:Tile){
  const rings=poly.map(points);if(!rings[0]||rings[0].length<3)return;
  const triangles=THREE.ShapeUtils.triangulateShape(rings[0],rings.slice(1)),all=rings.flat();
  const add=(a:THREE.Vector2,b:THREE.Vector2,c:THREE.Vector2,depth=0)=>{
    if(tessellate&&depth<9){
      const lengths=[a.distanceToSquared(b),b.distanceToSquared(c),c.distanceToSquared(a)];
      const n=lengths.indexOf(Math.max(...lengths));
      if(lengths[n]>144){
        if(n===0){const m=a.clone().lerp(b,.5);add(a,m,c,depth+1);add(m,b,c,depth+1)}
        else if(n===1){const m=b.clone().lerp(c,.5);add(a,b,m,depth+1);add(a,m,c,depth+1)}
        else{const m=c.clone().lerp(a,.5);add(a,b,m,depth+1);add(m,b,c,depth+1)}
        return;
      }
    }
    const pa:Point=[a.x,y(a.x,a.y),a.y],pb:Point=[b.x,y(b.x,b.y),b.y],pc:Point=[c.x,y(c.x,c.y),c.y];
    if(groundTile)groundFlat(batch,groundTile,pa,pb,pc,scale,tint);else batch.flat(pa,pb,pc,scale,tint);
  };
  for(const t of triangles){const [a,b,c]=t.map(i=>all[i]);add(a,b,c)}
}
function edgeWall(batch:Batch,poly:Poly,bottom:number,top:number,tint:THREE.Color){
  for(const r of poly)for(let i=0;i<r.length;i+=2){
    const j=(i+2)%r.length;batch.wall(r[i]/10,r[i+1]/10,r[j]/10,r[j+1]/10,bottom,top,tint)
  }
}
function attach(group:THREE.Group,b:Batch,m:THREE.Material,name:string){
  const mesh=b.mesh(m,name);if(mesh)group.add(mesh);
}
function lineRibbon(batch:Batch,r:Ring,width:number,y:(x:number,z:number)=>number,dashes=false){
  for(let i=2;i<r.length;i+=2){
    const ax=r[i-2]/10,az=r[i-1]/10,bx=r[i]/10,bz=r[i+1]/10,dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
    if(len<.01)continue;
    const nx=-dz/len*width/2,nz=dx/len*width/2;
    for(let at=0;at<len;at+=dashes?9:len){
      const end=Math.min(len,at+(dashes?3.2:len)),a=at/len,b=end/len;
      const sx=ax+dx*a,sz=az+dz*a,ex=ax+dx*b,ez=az+dz*b;
      const p=(x:number,z:number):Point=>[x,y(x,z),z];
      const q0=p(sx+nx,sz+nz),q1=p(ex+nx,ez+nz),q2=p(ex-nx,ez-nz),q3=p(sx-nx,sz-nz);
      if(!Number.isFinite(q0[1]+q1[1]+q2[1]+q3[1]))continue;
      if(dashes){
        // Tessellated asphalt can cross a slope break within one stripe.
        // Skip unsupported spans instead of projecting paint through a gap.
        const middle=y((sx+ex)/2,(sz+ez)/2);
        if(!Number.isFinite(middle)||Math.abs(middle-(q0[1]+q2[1])*.5)>.005)continue;
      }
      batch.flat(q0,q1,q2,4);batch.flat(q0,q2,q3,4);
    }
  }
}
export function buildTileGeometry(tile:Tile,m:CityMaterials,mobile:boolean,sourceTile=tile){
  const g=new THREE.Group();g.name="Manhattan chunk "+tile.id;
  const height=(x:number,z:number)=>tileHeight(tile,x,z);
  const land=new Batch();
  const n=TILE/GRID;
  for(const i of tile.land){
    const ax=(i%n)*GRID,az=Math.floor(i/n)*GRID,bx=ax+GRID,bz=az+GRID;
    const p=(x:number,z:number):Point=>[x,height(x,z),z];
    groundFlat(land,tile,p(ax,az),p(bx,az),p(bx,bz),5);groundFlat(land,tile,p(ax,az),p(bx,bz),p(ax,bz),5);
  }
  for(const poly of tile.coast)flatPoly(land,poly,height,5,WHITE,false,tile);
  attach(g,land,m.ground,"Actual borough land terrain");
  const surfaces:[Poly[],number,THREE.Material,string,number][]=[
    [tile.parks,.025,m.park,"Mapped parks",6],
    [tile.roads,.15,m.road,"Recorded streets",5],
    [tile.path,.17,m.walkway,"Mapped paths",MATERIAL_SPAN_METRES.concretePavement],
    [tile.walk,.22,m.walkway,"Illustrative sidewalk strips",MATERIAL_SPAN_METRES.concretePavement],
  ];
  for(const [polys,offset,mat,name,scale] of surfaces){
    const batch=new Batch();for(const p of polys)flatPoly(batch,p,(x,z)=>height(x,z)+offset,scale,WHITE,true,tile);
    // Existing path/sidewalk polygons share the same real concrete asset.
    // Keep all triangle positions, normals and clipping unchanged; only
    // these two texture batches get a seamless city-space phase.
    if(name==="Mapped paths"||name==="Illustrative sidewalk strips"){
      const origin=tileOrigin(tile.id);
      for(let i=0;i<batch.positions.length;i+=3){
        const [u,v]=concretePavementUV(origin.x+batch.positions[i],origin.z+batch.positions[i+2]);batch.uv[i/3*2]=u;batch.uv[i/3*2+1]=v;
      }
    }
    attach(g,batch,mat,name);
  }
  const roof=new Batch(),cornice=new Batch(),walls={brick:new Batch(),brick2:new Batch(),stone:new Batch(),stone2:new Batch(),glass:new Batch(),glass2:new Batch()};
  let surveyedBuildings=0,measuredTriangles=0,fallbackTriangles=0;
  for(const b of tile.b){
    const [h,base,year,id,approx,poly]=b,look=appearance(b);
    const tone=(year>0&&year<1920||id%3===0)?(look.material+"2") as "brick2"|"stone2"|"glass2":look.material;
    const warmth=((Math.imul(id,15731)>>>0)%31-15)/140;
    const c=new THREE.Color(look.tint*(1+warmth),look.tint,look.tint*(1-warmth));const y0=base/10,y1=y0+h/10;
    const plinth=Math.min(y0+3.3,y1);
    edgeWall(walls[tone],poly,y0-.8,plinth,c.clone().multiplyScalar(.78));
    if(y1>plinth)edgeWall(walls[tone],poly,plinth,y1,c);
    if(y1-y0>5){edgeWall(cornice,poly,y1-.24,y1+.08,c.clone().multiplyScalar(.72));}
    const tint=new THREE.Color(approx ? .68 : look.tint,approx ? .68 : look.tint,approx ? .68 : look.tint);
    const patch=roofPatchFor(sourceTile,b);
    if(patch){
      // Replace exactly this matched cap, never draw the original full cap
      // under measured triangles. Retain original shared material/UV batch.
      for(const part of [patch.measured,patch.fallback])for(const f of part.triangles)
        roof.flat(part.vertices[f[0]],part.vertices[f[1]],part.vertices[f[2]],5,tint);
      surveyedBuildings++;measuredTriangles+=patch.measured.triangles.length;fallbackTriangles+=patch.fallback.triangles.length;
    }else flatPoly(roof,poly,()=>y1,5,tint);
  }
  for(const k of ["brick","brick2","stone","stone2","glass","glass2"] as const)attach(g,walls[k],m[k],"Original "+k+" building facades");
  const contact=buildContactShading(tile,m.contact,mobile,height);if(contact)g.add(contact);
  attach(g,cornice,m.roof,"Original building cornice bands");
  attach(g,roof,m.roof,"Measured-height building massing tops");
  if(surveyedBuildings)g.userData.surveyRoof={surveyYear:2017,buildings:surveyedBuildings,measuredTriangles,fallbackTriangles};
  const marking=new Batch(),bridge=new Batch(),rails=new Batch();
  const surface=groundSampler(g,height);
  for(const [,kind,width,r] of tile.centers){
    // Visual centerline paint is illustrative, not mapped marking inventory.
    if(kind===1&&width>=62&&width<450)lineRibbon(marking,r,.085,(x,z)=>surface("road",x,z)+.008,true);
  }
  for(const [,width,lo,hi,r] of tile.bridges){
    const grade=Math.max(0,Math.min(3,(lo+hi)/2-13)),deck=(x:number,z:number)=>Math.max(4,height(x,z))+grade*3.5+3;
    lineRibbon(bridge,r,Math.max(5,width/10),deck);
    // Elevated deck edges and railings along the actual centerline.
    for(let i=2;i<r.length;i+=2){
      const ax=r[i-2]/10,az=r[i-1]/10,bx=r[i]/10,bz=r[i+1]/10,len=Math.hypot(bx-ax,bz-az);
      if(len<1)continue;
      const w=Math.max(5,width/10)/2,nx=-(bz-az)/len*w,nz=(bx-ax)/len*w;
      for(const sign of [-1,1]){
        const a:Point=[ax+nx*sign,deck(ax,az),az+nz*sign],b:Point=[bx+nx*sign,deck(bx,bz),bz+nz*sign];
        const c:Point=[b[0],b[1]+1.04,b[2]],d:Point=[a[0],a[1]+1.04,a[2]];
        rails.tri(a,b,c,[0,0],[len,0],[len,1]);rails.tri(a,c,d,[0,0],[len,1],[0,1]);
      }
    }
  }
  attach(g,marking,m.stripe,"Procedural road markings");
  attach(g,bridge,m.bridge,"Mapped bridge alignments, illustrative decks");
  attach(g,rails,m.railing,"Original generic bridge railings");
  // Actual mapped street-tree positions, approximate crown style and sizes.
  if(tile.trees.length){
    const codes=treeHabits(tile),blocked=blockedStems(tile),n=Math.min(tile.trees.length,mobile?180:320),matrix=new THREE.Matrix4(),obj=new THREE.Object3D();
    const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.52,1,1,6),m.trunk,n);
    const crowns=new THREE.InstancedMesh(crownGeometry(false,mobile),m.closeFoliage,n);
    const colour=new THREE.Color();
    let count=0;
    for(let i=0;i<n;i++){
      if(blocked.includes(i))continue;
      const [px,pz,dbh]=tile.trees[i],x=px/10,z=pz/10,b=height(x,z),seed=treeSeed(px,pz,tile.id);
      const {h,r,trunk,theta}=treeForm(dbh,seed,codes[i]);
      obj.position.set(x,b+h*.385,z);obj.scale.set(trunk,h*.77,trunk);obj.updateMatrix();matrix.copy(obj.matrix);trunks.setMatrixAt(count,matrix);
      obj.position.set(x,b+h*.78,z);obj.rotation.y=theta;obj.scale.set(r,h*.28,r);obj.updateMatrix();crowns.setMatrixAt(count,obj.matrix);
      crowns.setColorAt(count++,leafTint(colour,seed,1,codes[i]));
    }
    crowns.count=trunks.count=count;
    trunks.instanceMatrix.needsUpdate=true;crowns.instanceMatrix.needsUpdate=true;
    trunks.computeBoundingSphere();crowns.computeBoundingSphere();trunks.name="Surveyed street tree trunks";crowns.name="Original approximated tree crowns";g.add(trunks,crowns);
  }
  for(const o of g.children)if((o as THREE.Mesh).isMesh)trackBatch(o as THREE.Mesh);
  return g;
}
export function disposeGroup(group:THREE.Group){
  // Retiring a rendered batch may detach it. Finish traversal first.
  const meshes:THREE.Mesh[]=[];
  group.traverse(o=>{if((o as THREE.Mesh).isMesh)meshes.push(o as THREE.Mesh)});
  group.removeFromParent();
  for(const mesh of meshes)retireBatch(mesh);
}
