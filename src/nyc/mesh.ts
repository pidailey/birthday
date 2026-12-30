import {finishTriangles} from "./triangle-batch.ts";
import {drainSteps,disposeUnpublished,type StreamSteps} from "./stream-budget.ts";
import {buildCharlesFacade} from "./landmarks/charles-facade.ts";
import {buildGraceDetailMeshes} from "./landmarks/grace-tower-relief.ts";
import {carnegiePart,hasCarnegiePart,tagCarnegieFallback} from "./landmarks/carnegie-identity.ts";
import type {CarnegieResidualPlan} from "./landmarks/carnegie-residual.ts";
import {hasMerchantPart,merchantPart,tagMerchantFallback} from "./merchant-identity.ts";
import {corniceLevels,emitCornice} from "./facade-architecture/cornice.ts";
import {groundSampler} from "./street-dressing.ts";
import {buildCoarseTrees} from "./tree-detail.ts";
import {trackBatch,retireBatch} from "./retire.ts";
import * as THREE from "three";
import type { CityMaterials } from "./materials.ts";
import {residentOriginalRoof} from "./facade-architecture/original-roof-owner.ts";
import {roofPatchFor} from "./roof-patches.ts";
import {historicalCrownFor} from "./historical-crown.ts";
import {coarseFacadeLayout} from "./facade-architecture/coarse.ts";
import {contactShadingSteps} from "./contact-shading.ts";
import {cutGateApproach} from "./estate-seam.ts";
import {MATERIAL_SPAN_METRES,concretePavementUV} from "./material-scale.ts";
import { appearance, GRID, TILE, tileHeight,tileOrigin, type Poly, type Ring, type Tile, type Building } from "./model.ts";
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
  wall(ax:number,az:number,bx:number,bz:number,y0:number,y1:number,tint:THREE.Color,repeatX=3.8,repeatY=6.5,u0=0,v0=0){
    const length=Math.hypot(bx-ax,bz-az);if(length<.025||y1<=y0)return;
    const u=length/repeatX,v=(y1-y0)/repeatY;
    const a:Point=[ax,y0,az],b:Point=[bx,y0,bz],c:Point=[bx,y1,bz],d:Point=[ax,y1,az];
    this.tri(a,b,c,[u0,v0],[u0+u,v0],[u0+u,v0+v],tint);this.tri(a,c,d,[u0,v0],[u0+u,v0+v],[u0,v0+v],tint);
  }
  mesh(material:THREE.Material,label:string){
    if(!this.positions.length)return null;
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute(this.uv,2));
    g.setAttribute("color",new THREE.Float32BufferAttribute(this.colors,3));
    finishTriangles(g);
    const mesh=new THREE.Mesh(g,material);mesh.name=label;return mesh;
  }
}
function points(r:Ring){const out:THREE.Vector2[]=[];for(let i=0;i<r.length;i+=2)out.push(new THREE.Vector2(r[i]/10,r[i+1]/10));return out}
function groundFlat(batch:Batch,tile:Tile,a:Point,b:Point,c:Point,scale:number,tint=WHITE){
  for(const [x,y,z] of cutGateApproach(tile.id,[a,b,c]))batch.flat(x,y,z,scale,tint);
}
function flatPoly(...args:Parameters<typeof flatPolySteps>){drainSteps(flatPolySteps(...args))}
function* flatPolySteps(batch:Batch,poly:Poly,y:(x:number,z:number)=>number,scale=4,tint=WHITE,tessellate=false,groundTile?:Tile){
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
  for(const t of triangles){yield;const [a,b,c]=t.map(i=>all[i]);add(a,b,c)}
}
function edgeWall(batch:Batch,poly:Poly,bottom:number,top:number,tint:THREE.Color,building?:Building){
  let edge=0;
  for(const r of poly)for(let i=0;i<r.length;i+=2){
    const j=(i+2)%r.length,ax=r[i]/10,az=r[i+1]/10,bx=r[j]/10,bz=r[j+1]/10;
    if(building){
      const layout=coarseFacadeLayout(building,Math.hypot(bx-ax,bz-az),edge);
      // Whole bays end at the building corner; the ground band and the upper
      // massing share an uninterrupted vertical pattern, not two restarted
      // strips. Surveyed vertex coordinates are unchanged.
      batch.wall(ax,az,bx,bz,bottom,top,tint,layout.repeatX,layout.repeatY,layout.phaseU,layout.phaseV+(bottom-building[1]/10)/layout.repeatY);
    }else batch.wall(ax,az,bx,bz,bottom,top,tint);
    edge++;
  }
}
function attach(group:THREE.Group,b:Batch,m:THREE.Material,name:string,merchant=false,carnegie=false){
  const mesh=b.mesh(m,name);if(mesh){if(merchant)tagMerchantFallback(mesh);if(carnegie)tagCarnegieFallback(mesh);group.add(mesh)};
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
export function buildTileGeometry(tile:Tile,m:CityMaterials,mobile:boolean,sourceTile=tile){return drainSteps(tileGeometrySteps(tile,m,mobile,sourceTile))}
export function* tileGeometrySteps(tile:Tile,m:CityMaterials,mobile:boolean,sourceTile=tile):StreamSteps<THREE.Group>{
  const g=new THREE.Group();g.name="Manhattan chunk "+tile.id;
  let complete=false;try{
  const height=(x:number,z:number)=>tileHeight(tile,x,z);
  const land=new Batch();
  const n=TILE/GRID;
  for(const i of tile.land){
    yield;
    const ax=(i%n)*GRID,az=Math.floor(i/n)*GRID,bx=ax+GRID,bz=az+GRID;
    const p=(x:number,z:number):Point=>[x,height(x,z),z];
    groundFlat(land,tile,p(ax,az),p(bx,az),p(bx,bz),5);groundFlat(land,tile,p(ax,az),p(bx,bz),p(ax,bz),5);
  }
  for(const poly of tile.coast){yield;yield* flatPolySteps(land,poly,height,5,WHITE,false,tile)}
  yield;attach(g,land,m.ground,"Actual borough land terrain");
  const surfaces:[Poly[],number,THREE.Material,string,number][]=[
    [tile.parks,.025,m.park,"Mapped parks",6],
    [tile.roads,.15,m.road,"Recorded streets",5],
    [tile.path,.17,m.walkway,"Mapped paths",MATERIAL_SPAN_METRES.concretePavement],
    [tile.walk,.22,m.walkway,"Illustrative sidewalk strips",MATERIAL_SPAN_METRES.concretePavement],
  ];
  for(const [polys,offset,mat,name,scale] of surfaces){
    const batch=new Batch();for(const p of polys){yield;yield* flatPolySteps(batch,p,(x,z)=>height(x,z)+offset,scale,WHITE,true,tile)}
    // Existing path/sidewalk polygons share the same real concrete asset.
    // Keep all triangle positions, normals and clipping unchanged; only
    // these two texture batches get a seamless city-space phase.
    if(name==="Mapped paths"||name==="Illustrative sidewalk strips"){
      const origin=tileOrigin(tile.id);
      for(let i=0;i<batch.positions.length;i+=3){
        if(i%768===0)yield;
        const [u,v]=concretePavementUV(origin.x+batch.positions[i],origin.z+batch.positions[i+2]);batch.uv[i/3*2]=u;batch.uv[i/3*2+1]=v;
      }
    }
    yield;attach(g,batch,mat,name);
  }
  const batches=()=>({roof:new Batch(),cornice:new Batch(),walls:{brick:new Batch(),brick2:new Batch(),stone:new Batch(),stone2:new Batch(),glass:new Batch(),glass2:new Batch()}});
  const normal=batches(),merchant=hasMerchantPart(tile)?batches():undefined,carnegie=hasCarnegiePart(tile)?batches():undefined,historicCrownStone=new Batch(),historicCrownRoof=new Batch(),historicCrownFacade=new Batch(),historicCrownMetal=new Batch();
  const generatedRoofWalls={brick:new Batch(),stone:new Batch(),metal:new Batch()},generatedCoping=new Batch();
  let surveyedBuildings=0,measuredTriangles=0,fallbackTriangles=0,historicalSourceTriangles=0,historicalLoftTriangles=0,originalRoofParts=0,originalRoofTriangles=0;
  for(const b of tile.b){
    yield;
    const {walls,roof,cornice}=merchant&&merchantPart(tile,b)?merchant:carnegie&&carnegiePart(tile,b)?carnegie:normal;
    const [h,base,year,id,approx,poly]=b,look=appearance(b);
    const tone=(year>0&&year<1920||id%3===0)?(look.material+"2") as "brick2"|"stone2"|"glass2":look.material;
    const warmth=((Math.imul(id,15731)>>>0)%31-15)/140;
    const c=new THREE.Color(look.tint*(1+warmth),look.tint,look.tint*(1-warmth));const y0=base/10,y1=y0+h/10;
    const historical=historicalCrownFor(sourceTile,b),patch=roofPatchFor(sourceTile,b);
    const originalRoof=residentOriginalRoof(b,historical?"historical":patch?"survey":(merchantPart(tile,b)||carnegiePart(tile,b))?"actual-model":"unmatched");
    const wallTop=historical?.wallTop??originalRoof?.wallTop??y1;
    const charles=buildCharlesFacade(tile,b,m,wallTop);
    if(charles){g.add(...charles.children.slice());g.userData.charlesFacade=charles.userData.charlesFacade}
    const plinth=Math.min(y0+3.3,wallTop);
    edgeWall(walls[tone],poly,y0-.8,plinth,c.clone().multiplyScalar(.84),b);
    // The former flat roof band overlapped the original wall for 24 cm.
    // Split the same envelope into disjoint surfaces; preserve roof heights
    // and all registered survey triangles. Conservative tile geometry cap.
    const crown=!historical&&y1-y0>5?Math.min(.23,(y1-y0)*.025):0;
    if(wallTop-crown>plinth)edgeWall(walls[tone],poly,plinth,wallTop-crown,c,b);
    if(crown){
      const rings=poly.reduce((sum,r)=>sum+r.length/2,0);
      const shaped=!approx&&(normal.cornice.positions.length+(merchant?.cornice.positions.length??0)+(carnegie?.cornice.positions.length??0))/9+rings*(mobile?6:12)<(mobile?10500:24500);
      emitCornice(cornice,poly,wallTop,corniceLevels(crown,look.material==="glass",mobile,shaped),c.clone().multiplyScalar(.80));
    }
    const tint=new THREE.Color(approx ? .68 : look.tint,approx ? .68 : look.tint,approx ? .68 : look.tint);
    if(historical){
      const cTint=c;
      // Optional original carved details replace only their exact admitted
      // Grace source faces after every role mesh is completely prepared.
      // Other source/roof/spire and all distant source geometry remain exact.
      const grace=sourceTile.id==="10,4"&&id===1008997&&historical.wholeSource?buildGraceDetailMeshes(historical,m):undefined;
      if(grace){g.add(...grace.meshes);g.userData.graceTowerRelief=grace.metadata}
      // Actual historical crown faces retain their source winding and relative
      // depth; only its rigid placement and original lower loft are adapted.
      // Use existing tile-owned batches and shared city material proxies.
      for(const [faceIndex,f] of historical.triangles.entries()){
    yield;
        if(grace?.replaced.has(faceIndex))continue;
        const [a,b,c]=f.map(i=>historical.vertices[i]);
        const normal=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).cross(new THREE.Vector3(c[0]-a[0],c[1]-a[1],c[2]-a[2]));
        const topFace=normal.y>0&&Math.abs(normal.y)>Math.max(Math.abs(normal.x),Math.abs(normal.z));
        const coord=(p:Point):[number,number]=>topFace?[p[0]/5,p[2]/5]:Math.abs(normal.x)>Math.abs(normal.z)?[p[2]/1.35,p[1]/1.35]:[p[0]/1.35,p[1]/1.35];
        const empireBody=historical.visualTop!==undefined&&!historical.wholeSource;
        const meanY=(a[1]+b[1]+c[1])/3;
        // Genuine source vertical body planes receive the existing physical
        // stone/window skin at metric continuous coordinates; no claim that
        // its illustrative window placement is an individually surveyed face.
        const bodyWall=empireBody&&meanY<y0+315.405&&Math.abs(normal.y)<normal.length()*1e-4&&Math.max(a[1],b[1],c[1])-Math.min(a[1],b[1],c[1])>1;
        if(bodyWall){
          const length=Math.hypot(normal.x,normal.z),tx=-normal.z/length,tz=normal.x/length;
          const uv=(p:Point):[number,number]=>[(p[0]*tx+p[2]*tz)/8.92,(p[1]-y0)/14.94];
          historicCrownFacade.tri(a,b,c,uv(a),uv(b),uv(c),cTint);
        }else{
          const mast=empireBody&&meanY>y0+381.492;
          (mast?historicCrownMetal:topFace?historicCrownRoof:historicCrownStone).tri(a,b,c,coord(a),coord(b),coord(c),topFace?tint:WHITE);
        }
      }
      historicalSourceTriangles+=historical.sourceTriangles;historicalLoftTriangles+=historical.loftTriangles;
    }else if(patch){
      // Replace exactly this matched cap, never draw the original full cap
      // under measured triangles. Retain original shared material/UV batch.
      for(const part of [patch.measured,patch.fallback])for(const f of part.triangles)
        roof.flat(part.vertices[f[0]],part.vertices[f[1]],part.vertices[f[2]],5,tint);
      surveyedBuildings++;measuredTriangles+=patch.measured.triangles.length;fallbackTriangles+=patch.fallback.triangles.length;
    }else if(originalRoof){
      // Complete one upper render family: no original flat cap under these
      // surfaces. Separate original-design rooftop trim from lower facade
      // owner masks so any near promotion retains the cap and parapet.
      const key=look.material==="glass"?"metal":look.material;
      for(const f of originalRoof.near){
    yield;
        const [a,b,c]=f.p.map(p=>[...p] as Point);
        if(f.surface==="roof")roof.flat(a,b,c,5,tint);
        else if(f.surface==="coping")generatedCoping.flat(a,b,c,1.35,tint);
        else{
          const nx=(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),nz=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),len=Math.hypot(nx,nz);
          const uv=(p:Point):[number,number]=>[(p[0]*nz-p[2]*nx)/len/1.35,(p[1]-y0)/1.35];
          generatedRoofWalls[key].tri(a,b,c,uv(a),uv(b),uv(c),tint);
        }
      }
      originalRoofParts++;originalRoofTriangles+=originalRoof.near.length;
    }else yield* flatPolySteps(roof,poly,()=>y1,5,tint);
  }
  for(const k of ["brick","brick2","stone","stone2","glass","glass2"] as const){yield;attach(g,normal.walls[k],m[k],"Original "+k+" building facades");}
  const contact=yield* contactShadingSteps(tile,m.contact,mobile,height);if(contact)g.add(contact);
  yield;attach(g,normal.cornice,m.roof,"Original building cornice bands");
  yield;attach(g,normal.roof,m.roof,"Measured-height building massing tops");
  if(merchant){
    for(const k of ["brick","brick2","stone","stone2","glass","glass2"] as const){yield;attach(g,merchant.walls[k],m[k],"Original "+k+" building facades",true);}
    yield;attach(g,merchant.cornice,m.roof,"Original building cornice bands",true);
    yield;attach(g,merchant.roof,m.roof,"Measured-height building massing tops",true);
  }
  if(carnegie){
    for(const k of ["brick","brick2","stone","stone2","glass","glass2"] as const){yield;attach(g,carnegie.walls[k],m[k],"Original "+k+" building facades",false,true);}
    yield;attach(g,carnegie.cornice,m.roof,"Original building cornice bands",false,true);
    yield;attach(g,carnegie.roof,m.roof,"Measured-height building massing tops",false,true);
  }
  yield;attach(g,generatedRoofWalls.brick,m.closeBrick,"Original generated roof masonry");
  yield;attach(g,generatedRoofWalls.stone,m.closeStone,"Original generated roof stone");
  yield;attach(g,generatedRoofWalls.metal,m.closeMetal,"Original generated roof metal");
  yield;attach(g,generatedCoping,m.closeTrim,"Original generated roof coping");
  if(originalRoofParts)g.userData.originalRoof={parts:originalRoofParts,triangles:originalRoofTriangles,generated:true};
  yield;attach(g,historicCrownRoof,m.roof,"Historical source landmark roof");
  yield;attach(g,historicCrownStone,m.closeStone,"Historical source landmark crown stone");
  yield;attach(g,historicCrownFacade,m.stone,"Historical source landmark body facade");
  yield;attach(g,historicCrownMetal,m.closeMetal,"Historical source landmark antenna");
  if(historicalSourceTriangles)g.userData.historicalCrown={sourceTriangles:historicalSourceTriangles,loftTriangles:historicalLoftTriangles,approximate:true};
  if(surveyedBuildings)g.userData.surveyRoof={surveyYear:2017,buildings:surveyedBuildings,measuredTriangles,fallbackTriangles};
  const marking=new Batch(),bridge=new Batch(),rails=new Batch();
  const surface=groundSampler(g,height);
  for(const [,kind,width,r] of tile.centers){
    yield;
    // Visual centerline paint is illustrative, not mapped marking inventory.
    if(kind===1&&width>=62&&width<450)lineRibbon(marking,r,.085,(x,z)=>surface("road",x,z)+.008,true);
  }
  for(const [,width,lo,hi,r] of tile.bridges){
    yield;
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
  yield;attach(g,marking,m.stripe,"Procedural road markings");
  yield;attach(g,bridge,m.bridge,"Mapped bridge alignments, illustrative decks");
  yield;attach(g,rails,m.railing,"Original generic bridge railings");
  // Every accepted census point remains represented, including outside
  // the detailed tile's near-tree budget.
  yield;buildCoarseTrees(g,tile,m,mobile,height);
  for(const o of g.children)if((o as THREE.Mesh).isMesh)trackBatch(o as THREE.Mesh);
  complete=true;return g;
  }finally{if(!complete)disposeUnpublished(g)}
}
export function disposeGroup(group:THREE.Group){
  // Retiring a rendered batch may detach it. Finish traversal first.
  const meshes:THREE.Mesh[]=[];
  group.traverse(o=>{if((o as THREE.Mesh).isMesh)meshes.push(o as THREE.Mesh)});
  group.removeFromParent();
  for(const mesh of meshes)retireBatch(mesh);
}

export function buildOriginalFacadeFoundation(b:Building,m:CityMaterials){
  const g=new THREE.Group();g.name="Mapped below-grade facade foundation";
  const [,base,year,id,,poly]=b,look=appearance(b);
  const tone=(year>0&&year<1920||id%3===0)?(look.material+"2") as "brick2"|"stone2"|"glass2":look.material;
  const warmth=((Math.imul(id,15731)>>>0)%31-15)/140;
  const c=new THREE.Color(look.tint*(1+warmth),look.tint,look.tint*(1-warmth)),y0=base/10,foundation=new Batch();
  edgeWall(foundation,poly,y0-.8,y0,c.multiplyScalar(.84),b);
  attach(g,foundation,m[tone],"Mapped below-grade facade foundation");
  return g;
}

// Original townhouse upper facade is supplied by the complete staged shared
// architectural owner. These complementary exact-source UV foundation, cap
// and low residual footings retain the original masonry family; no stacked
// old townhouse wall, no source Tile/StreetSpace/collision mutation.
export function buildCarnegieResidualShell(plan:CarnegieResidualPlan,m:CityMaterials){
  const out=new THREE.Group();out.name="Carnegie original residual foundations and townhouse cap";
  const b=plan.source,[,base,year,id]=b,look=appearance(b),tone=(year>0&&year<1920||id%3===0)?(look.material+"2") as "brick2"|"stone2"|"glass2":look.material;
  const warmth=((Math.imul(id,15731)>>>0)%31-15)/140;
  const wallTint=new THREE.Color(look.tint*(1+warmth),look.tint,look.tint*(1-warmth)).multiplyScalar(.84);
  const roofTint=new THREE.Color(look.tint,look.tint,look.tint),wall=new Batch(),roof=new Batch(),y0=base/10;
  for(const residual of [plan.townhouse,...plan.footings]){
    const top=residual.nearOriginalFamily?(base+residual.building[0])/10:y0+residual.building[0]/10;
    const wallTop=residual.nearOriginalFamily?y0:top;
    for(const e of residual.edges){
      const a:Point=[e.a[0],y0-.8,e.a[1]],b:Point=[e.b[0],y0-.8,e.b[1]],c:Point=[e.b[0],wallTop,e.b[1]],d:Point=[e.a[0],wallTop,e.a[1]];
      const v0=e.layout.phaseV-.8/e.layout.repeatY,v1=e.layout.phaseV+(wallTop-y0)/e.layout.repeatY;
      // Derived polygon winding is retained explicitly. Faces are outward;
      // exact old source-edge arclength survives as original material U phase.
      const r=residual.building[5][e.ring],signed=r.reduce((v,x,i)=>i%2?v:v+x*r[(i+3)%r.length]-r[i+1]*r[(i+2)%r.length],0);
      const A:[number,number]=[e.uAtA,v0],B:[number,number]=[e.uAtB,v0],C:[number,number]=[e.uAtB,v1],D:[number,number]=[e.uAtA,v1];
      if((signed>0)===(e.ring===0)){wall.tri(a,c,b,A,C,B,wallTint);wall.tri(a,d,c,A,D,C,wallTint)}
      else{wall.tri(a,b,c,A,B,C,wallTint);wall.tri(a,c,d,A,C,D,wallTint)}
    }
    flatPoly(roof,residual.building[5],()=>top,5,roofTint);
  }
  attach(out,wall,m[tone],"Original Carnegie residual masonry foundations");
  attach(out,roof,m.roof,"Original Carnegie residual and townhouse cap");
  out.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=true;o.receiveShadow=true;trackBatch(o)}});
  return out;
}
