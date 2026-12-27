import * as THREE from "three";
import type {CityMaterials} from "./materials.ts";
import type {DetailRecipe,TileDetail} from "./detail-sidecars.ts";
import {appearance,buildingBounds,distanceToSegment,type Tile,type Building} from "./model.ts";
import {architecturePlan,facadeRandom,qualifiedEdgeRecipe} from "./facade-architecture/plan.ts";
import {MATERIAL_SPAN_METRES} from "./material-scale.ts";
import {openingKind,openingUV,type OpeningKind} from "./facade-glazing.ts";
import {illustrativePbrWall,isNearPbrKey,NEAR_PBR,prepareNearPbr,type NearPbrKey} from "./near-pbr.ts";

type V=[number,number,number];
type Edge={ax:number;az:number;tx:number;tz:number;nx:number;nz:number;length:number;clip?:{bottom:number;top:number}};
type Palette="closeBrick"|"closeBrick2"|"closeStone"|"closeTrim"|"closeMetal"|"closeGlass"|"closeLit"|"closeRecess"|"closeWood"|NearPbrKey;
type MeshMap=Record<Palette,Batch>;
type Decoration={batch:Batch;edge:Edge;u:number;y:number;w:number;h:number;depth:number;back:number;tint:THREE.Color};
const white=new THREE.Color(0xffffff);
const rng=(id:number,i:number)=>((Math.imul(id^i,1664525)+1013904223)>>>0)/4294967296;
export function nearFacadeBudget(mobile:boolean){return {radius:mobile?32:58,edges:mobile?6:14,cells:mobile?74:240,triangles:mobile?17000:52000};}
// Source height is retained. Floor counts, storefront treatment and window
// layouts are original plausible visual details, not surveyed NYC elevations.
export function facadePlan(b:Building,len:number,recipe?:DetailRecipe,edgeIndex=0){
  const [height,,year,id]=b,h=height/10,isGlass=appearance(b).material==="glass";
  const groundHeight=Math.min(h,year>=1980?3.7:3.8),originalFloor=year>0&&year<1940?3.25:3.35;
  // A source-supported administrative floor hint is a scale hint only.
  // Retain the same mapped height and maximum four near represented bands.
  const hint=recipe?.floorHint,floorHeight=hint&&hint>1?Math.max(2.1,Math.min(6,(h-groundHeight)/(hint-1))):originalFloor;
  const floors=Math.max(1,Math.min(4,1+Math.floor((h-groundHeight+.06)/floorHeight),recipe?.bands??4));
  const module=isGlass?1.85:year>0&&year<1940?2.25:2.65;
  const requested=recipe?.bays[edgeIndex],columns=requested?Math.max(1,Math.min(requested,Math.floor(len/1.25))):Math.max(1,Math.round(len/module));
  return {h,groundHeight,floorHeight,floors,columns,isGlass,variation:id%9};
}
// Original street-level archetypes keyed to a mapped building, not a
// reconstruction of its actual entrance, tenant or historic appearance.
export function streetLevelPlan(b:Building,length:number,columns:number,edgeIndex:number,recipe?:DetailRecipe){
  const [,,,id]=b,glass=appearance(b).material==="glass",wide=length>=5.4&&columns>=2;
  const roll=(salt:number)=>{let x=Math.imul(id|0,0x9e3779b1)^Math.imul(edgeIndex+salt,0x85ebca6b);x=Math.imul(x^(x>>>16),0x7feb352d);return ((x^(x>>>15))>>>0)/4294967296;};
  // Unknown construction year does not imply a known use: variation remains
  // explicitly illustrative, including unbranded storefront-like fronts.
  const kind:"residential"|"storefront"|"lobby"=recipe?(
    recipe.profile==="commercial"||recipe.profile==="mixed"?wide?"storefront":"lobby":
    recipe.profile==="elevator"||recipe.profile==="civic"||recipe.profile==="industrial"||recipe.profile==="utility"?"lobby":"residential"
  ):glass?"lobby":wide&&roll(113)>.60?"storefront":"residential";
  const entrance=length>=3.1&&columns>0?Math.min(columns-1,Math.floor(columns*(.27+.46*roll(117)))):-1;
  const plinth=kind==="residential"?.33+.20*roll(129):kind==="storefront"?.24:.13;
  return {kind,entrance,plinth};
}
class Batch{
  pos:number[]=[];uv:number[]=[];colors:number[]=[];
  readonly scale:number;constructor(scale:number){this.scale=scale;}
  tri(a:V,b:V,c:V,ta:[number,number],tb:[number,number],tc:[number,number],tint=white){
    this.pos.push(...a,...b,...c);this.uv.push(...ta,...tb,...tc);for(let k=0;k<3;k++)this.colors.push(tint.r,tint.g,tint.b);
  }
  quad(a:V,b:V,c:V,d:V,u:number,v:number,w:number,h:number,tint=white){
    const s=this.scale,uvA:[number,number]=[u/s,v/s],uvB:[number,number]=[(u+w)/s,v/s],uvC:[number,number]=[(u+w)/s,(v+h)/s],uvD:[number,number]=[u/s,(v+h)/s];
    this.tri(a,b,c,uvA,uvB,uvC,tint);this.tri(a,c,d,uvA,uvC,uvD,tint);
  }
  mesh(material:THREE.Material,name:string){
    if(!this.pos.length)return null;const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(this.pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(this.uv,2));g.setAttribute("color",new THREE.Float32BufferAttribute(this.colors,3));g.computeVertexNormals();g.computeBoundingSphere();const m=new THREE.Mesh(g,material);m.name=name;return m;
  }
}
function box(b:Batch,e:Edge,u:number,y:number,w:number,h:number,depth:number,back:number,tint=white){
  if(e.clip){
    if(![u,y,w,h,depth,back].every(Number.isFinite))return;
    const right=Math.min(e.length,u+w),top=Math.min(e.clip.top,y+h);
    u=Math.max(0,u);y=Math.max(e.clip.bottom,y);w=right-u;h=top-y;
    depth=Math.min(.95,Math.max(.02,depth));back=Math.max(.005,Math.min(depth,back));
  }
  if(w<=.008||h<=.008)return;
  const p=(x:number,z:number,d:number):V=>[e.ax+e.tx*x+e.nx*d,z,e.az+e.tz*x+e.nz*d];
  const a=p(u,y,depth),c=p(u+w,y+h,depth),bb=p(u+w,y,depth),d=p(u,y+h,depth);
  // Choose the actual outward winding for physical normal shading.
  const front=e.tx*e.nz-e.tz*e.nx>0;
  if(front)b.quad(a,bb,c,d,u,y,w,h,tint);else b.quad(bb,a,d,c,u,y,w,h,tint);
  if(depth-back<.008)return;
  const aa=p(u,y,back),bbb=p(u+w,y,back),cc=p(u+w,y+h,back),dd=p(u,y+h,back);
  b.quad(aa,a,d,dd,back,y,depth-back,h,tint);
  b.quad(bb,bbb,cc,c,back,y,depth-back,h,tint);
  b.quad(d,c,cc,dd,u,back,w,depth-back,tint);
  b.quad(aa,bbb,bb,a,u,back,w,depth-back,tint);
}
function face(b:Batch,e:Edge,u:number,y:number,w:number,h:number,depth:number,tint=white){box(b,e,u,y,w,h,depth,depth,tint)}
// Same mapped aperture and outward winding as face(), but normalized
// profile-local UVs for the two existing glazing material batches only.
function pane(b:Batch,e:Edge,u:number,y:number,w:number,h:number,depth:number,kind:OpeningKind,tint:THREE.Color){
  if(![u,y,w,h,depth].every(Number.isFinite)||w<=.008||h<=.008)return;
  const x0=u,y0=y,w0=w,h0=h;
  if(e.clip){const right=Math.min(e.length,u+w),top=Math.min(e.clip.top,y+h);u=Math.max(0,u);y=Math.max(e.clip.bottom,y);w=right-u;h=top-y;depth=Math.min(.95,Math.max(.02,depth))}
  if(w<=.008||h<=.008)return;
  const p=(x:number,z:number):V=>[e.ax+e.tx*x+e.nx*depth,z,e.az+e.tz*x+e.nz*depth];
  const a=p(u,y),bb=p(u+w,y),c=p(u+w,y+h),d=p(u,y+h);
  const x1=(u-x0)/w0,x2=(u+w-x0)/w0,z1=(y-y0)/h0,z2=(y+h-y0)/h0;
  const aa=openingUV(kind,x1,z1),tb=openingUV(kind,x2,z1),tc=openingUV(kind,x2,z2),td=openingUV(kind,x1,z2);
  if(e.tx*e.nz-e.tz*e.nx>0){b.tri(a,bb,c,aa,tb,tc,tint);b.tri(a,c,d,aa,tc,td,tint)}
  else{b.tri(bb,a,d,tb,aa,td,tint);b.tri(bb,d,c,tb,td,tc,tint)}
}
function materialFor(b:Building):Palette{
  const kind=appearance(b).material;if(kind==="glass")return "closeMetal";
  if(kind==="stone")return "closeStone";
  return b[3]%3===0||b[2]>0&&b[2]<1915?"closeBrick2":"closeBrick";
}
export function buildNearFacade(tile:Tile,m:CityMaterials,mobile:boolean,focus:{x:number;z:number},detail?:TileDetail){
  const out=new THREE.Group();out.name="High detail original recessed facades";
  const budget=nearFacadeBudget(mobile),keys:Palette[]=["closeBrick","closeBrick2","closeStone","closeTrim","closeMetal","closeGlass","closeLit","closeRecess","closeWood","closeAshlar","closeConcrete"];
  const batches=Object.fromEntries(keys.map(k=>[k,new Batch(isNearPbrKey(k)?NEAR_PBR[k].metres:k==="closeBrick"?MATERIAL_SPAN_METRES.redBrick:k==="closeBrick2"?MATERIAL_SPAN_METRES.brownBrick:k==="closeStone"?1.35:1)])) as MeshMap;
  const candidates:{building:Building;edge:Edge;distance:number;edgeIndex:number}[]=[];
  for(const b of tile.b){
    const [h,base,,,approx,poly]=b;
    if(h<35||!Number.isFinite(base)||approx||!poly[0]||poly[0].length<6)continue;
    const bounds=buildingBounds(poly);if(Math.hypot(Math.max(0,bounds.x1-focus.x,focus.x-bounds.x2),Math.max(0,bounds.z1-focus.z,focus.z-bounds.z2))>budget.radius+3)continue;
    const ring=poly[0];
    let area=0;for(let i=0;i<ring.length;i+=2){const j=(i+2)%ring.length;area+=ring[i]*ring[j+1]-ring[j]*ring[i+1]}
    const sign=area>0?1:-1;
    for(let i=0;i<ring.length;i+=2){
      const j=(i+2)%ring.length,ax=ring[i]/10,az=ring[i+1]/10,bx=ring[j]/10,bz=ring[j+1]/10,dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
      if(length<2.4||length>120)continue;
      const projection=distanceToSegment(focus.x,focus.z,ax,az,bx,bz),nx=sign*dz/length,nz=-sign*dx/length;
      if(projection.distance>budget.radius||(focus.x-projection.x)*nx+(focus.z-projection.z)*nz<-1.5)continue;
      candidates.push({building:b,edge:{ax,az,tx:dx/length,tz:dz/length,nx,nz,length},distance:projection.distance,edgeIndex:i/2});
    }
  }
  candidates.sort((a,b)=>a.distance-b.distance||a.building[3]-b.building[3]||a.edgeIndex-b.edgeIndex);
  let cells=0,edges=0,streetEntrances=0,sidecarRecipeEdges=0;const streetLevelTypes=new Set<string>();
  const architectureFamilies=new Set<string>(),decorations:Decoration[]=[];
  const queue=(batch:Batch,edge:Edge,u:number,y:number,w:number,h:number,depth:number,back:number,tint:THREE.Color)=>{
    // At most 360 queued boxes (10 triangles each), all using existing batches.
    if(!mobile&&decorations.length<360&&w>.008&&h>.008)
      decorations.push({batch,edge,u,y,w,h,depth,back,tint});
  };
  const triangleCount=()=>keys.reduce((n,k)=>n+batches[k].pos.length/9,0);
  for(const {building:b,edge:e,edgeIndex} of candidates){
    if(edges>=budget.edges||cells>=budget.cells||triangleCount()>=budget.triangles)break;
    const [,base,year,id]=b,y0=base/10,available=detail?.recipes.get(b),recipe=qualifiedEdgeRecipe(b,e.length,edgeIndex,available),plan=facadePlan(b,e.length,recipe,edgeIndex),palette=materialFor(b),metal=batches.closeMetal,trim=batches.closeTrim,recess=batches.closeRecess;
    const arch=mobile?undefined:architecturePlan(b,edgeIndex,recipe);
    const selected=recipe&&palette==="closeStone"?illustrativePbrWall((arch??architecturePlan(b,edgeIndex,recipe)).family,palette,true):undefined;
    const wall=batches[selected&&m[selected]?selected:palette];
    if(arch)e.clip={bottom:y0,top:y0+plan.h};
    const outer=arch?.depth??(plan.isGlass?.13:.215),inner=arch?.inner??.037,cellW=e.length/plan.columns,street=streetLevelPlan(b,e.length,plan.columns,edgeIndex,recipe);
    // Work in complete frontage strips rather than overlaying just a
    // window rectangle. The base mapped wall remains behind each real recess.
    const maxFloors=Math.min(plan.floors,Math.max(1,Math.floor((budget.cells-cells)/plan.columns)));
    if(maxFloors<1||plan.columns>budget.cells-cells||triangleCount()+maxFloors*plan.columns*150+plan.columns*38>budget.triangles)continue;
    const before=keys.map(k=>[batches[k].pos.length,batches[k].uv.length,batches[k].colors.length] as const);
    const beforeCells=cells,beforeEntrances=streetEntrances,beforeDecor=decorations.length;
    const warm=arch?new THREE.Color(...arch.trimTint):new THREE.Color().setHSL(.075+rng(id,edgeIndex)*.035,.11+rng(id,edgeIndex+1)*.16,.65+rng(id,edgeIndex+3)*.13);
    const panelTint=arch?new THREE.Color(...arch.wallTint):new THREE.Color().setScalar(.75+rng(id,edgeIndex+12)*.2);
    for(let floor=0;floor<maxFloors;floor++){
      const bottom=y0+(floor===0?0:plan.groundHeight+(floor-1)*plan.floorHeight),height=Math.min(floor===0?plan.groundHeight:plan.floorHeight,y0+plan.h-bottom);
      if(height<1.5)continue;
      for(let col=0;col<plan.columns;col++){
        const u=col*cellW,seed=(edgeIndex*91+floor*41+col*71)|0,style=rng(id,seed);
        const surfaceTint=arch?panelTint.clone().multiplyScalar(.91+.09*facadeRandom(id,edgeIndex,seed)):panelTint;
        const ground=floor===0,store=ground&&street.kind==="storefront",residential=ground&&street.kind==="residential",lobby=ground&&street.kind==="lobby";
        const door=ground&&col===street.entrance,woodDoor=door&&residential;
        const shape=!ground?recipe?.window:undefined;
        const jamb=Math.min(cellW*.34,shape?cellW*shape.left:door&&residential?Math.max(.30,(cellW-1.35)*.5):plan.isGlass?.105:store?.19:arch?.family==="prewar-brick"?.32+.04*(arch.module-2)+.10*style:arch?.family==="prewar-stone"?.29+.04*(arch.module-2)+.09*style:arch?.family==="postwar-masonry"?.22+.04*(arch.module-2)+.10*style:.30+.10*style),windowW=Math.max(.38,cellW-2*jamb);
        const sill=shape?height*shape.bottom:ground?(door?.085:residential?.84+.19*style:store?.39:.29):.67,lintel=shape?height*(1-shape.top):ground?(door?.52:store?.35:lobby?.39:.64):.50,windowH=Math.max(.48,height-sill-lintel);
        const wx=u+jamb,wy=bottom+sill;
        // Four solid masonry/metal strips form a true aperture with
        // visible sides, measured in metres and textured at world scale.
        box(wall,e,u,bottom,jamb,height,outer,inner,surfaceTint);
        box(wall,e,u+cellW-jamb,bottom,jamb,height,outer,inner,surfaceTint);
        box(wall,e,wx,bottom,windowW,sill,outer,inner,surfaceTint);
        if(height-sill-windowH>.025)box(wall,e,wx,wy+windowH,windowW,height-sill-windowH,outer,inner,surfaceTint);
        // Slight dark backing at the aperture hides the previous coarse
        // texture without a false transparent room reconstruction.
        face(recess,e,wx,wy,windowW,windowH,inner+.005);
        const frameWidth=arch?.frame??(plan.isGlass?.055:store?.053:.063),glassGap=.013;
        const framing=woodDoor||store&&style>.68?batches.closeWood:metal;
        box(framing,e,wx,wy,frameWidth,windowH,inner+.075,inner+.02);
        box(framing,e,wx+windowW-frameWidth,wy,frameWidth,windowH,inner+.075,inner+.02);
        box(framing,e,wx+frameWidth,wy,windowW-2*frameWidth,frameWidth,inner+.075,inner+.02);
        box(framing,e,wx+frameWidth,wy+windowH-frameWidth,windowW-2*frameWidth,frameWidth,inner+.075,inner+.02);
        const wi=windowW-2*(frameWidth+glassGap),hi=windowH-2*(frameWidth+glassGap),gx=wx+frameWidth+glassGap,gy=wy+frameWidth+glassGap;
        const glassTint=arch?new THREE.Color(...arch.glassTint).multiplyScalar(.65+.28*facadeRandom(id,edgeIndex,seed+7)):new THREE.Color().setHSL(.52+style*.085,.15+.12*style,.37+.14*rng(id,seed+2));
        const target=rng(id,seed+3)>.38?batches.closeLit:batches.closeGlass;
        if(door){
          streetEntrances++;
          // A real-volume but non-interactive illustrated entrance: separate
          // transom, door panel and kickplate, not another generic window.
          const transom=Math.min(.47,hi*.19),doorH=hi-transom-.055,dark=new THREE.Color().setHSL(.045+style*.04,.23,.32+style*.10);
          if(woodDoor){
            face(batches.closeWood,e,gx,gy,wi,doorH,inner+.038,dark);
            const insetW=Math.max(.08,wi-.24),insetH=Math.max(.10,doorH*.31),panel=new THREE.Color().setHSL(.065,.19,.22+.06*style);
            face(batches.closeWood,e,gx+.12,gy+.19,insetW,insetH,inner+.052,panel);
            face(batches.closeWood,e,gx+.12,gy+doorH*.53,insetW,insetH,inner+.052,panel);
            // Low plinth and stone surround, with no protruding stairs or
            // claimed real doorway / collision change.
            box(trim,e,wx-.075,wy, .075,doorH+.08,outer+.064,outer-.01,warm);
            box(trim,e,wx+windowW,wy,.075,doorH+.08,outer+.064,outer-.01,warm);
            box(trim,e,wx-.075,wy+windowH+.025,windowW+.15,.11,outer+.095,outer-.02,warm);
          }else{
            pane(target,e,gx,gy,wi,doorH,inner+.037,"door",glassTint);
            if(wi>1.05)box(framing,e,gx+wi*.50-.027,gy,.054,doorH,inner+.082,inner+.028);
          }
          pane(batches.closeGlass,e,gx,gy+doorH+.055,wi,transom,inner+.038,"transom",glassTint.clone().multiplyScalar(.83));
          box(framing,e,gx,gy+doorH,wi,.055,inner+.084,inner+.027);
          box(metal,e,gx,gy,wi,.115,inner+.087,inner+.025);
          box(trim,e,gx+wi*(wi>1.05?.54:.80),gy+doorH*.45,.035,.19,inner+.13,inner+.071);
        }else{
          pane(target,e,gx,gy,wi,hi,inner+.037,openingKind(ground,street.kind),glassTint);
          if(windowW>.9){const mid=wx+windowW/2;box(framing,e,mid-.024,gy,.048,hi,inner+.079,inner+.03)}
          if(!store&&windowH>1.2&&(!plan.isGlass||style>.67))box(framing,e,gx,wy+windowH*.54,wi,.043,inner+.077,inner+.032);
        }
        if(ground&&!door&&!plan.isGlass){
          // A narrow weathered base course grounds the lower masonry wall.
          const baseHeight=Math.min(sill-.045,street.plinth),baseTint=new THREE.Color().setHSL(.065,.10,.51+.12*style);
          if(baseHeight>.08){face(trim,e,u+.004,bottom+.012,cellW-.008,baseHeight,outer+.008,baseTint);box(trim,e,u,bottom+baseHeight,cellW,.042,outer+.055,outer-.004,warm.clone().multiplyScalar(.86))}
        }
        if(!plan.isGlass&&!store&&!door){
          box(trim,e,wx-.045,wy-.07,windowW+.09,.085,outer+.13,outer-.04,warm);
          if(year>0&&year<1940&&floor===1)box(trim,e,wx-.04,wy+windowH+.025,windowW+.08,.10,outer+.09,outer-.025,warm);
        }
        if(store){
          // Restrained blank fascia and door kickplate; never invent a
          // real tenant, signage, address, or business.
          if(col===0){
            // One coherent unlettered entablature over the complete frontage,
            // with a narrow drip edge, instead of repeated disconnected signs.
            box(trim,e,.05,bottom+height-.30,e.length-.10,.22,outer+.025,outer-.02,warm);
            box(trim,e,.05,bottom+height-.33,e.length-.10,.035,outer+.065,outer-.012,warm.clone().multiplyScalar(.82));
          }
          if(!mobile&&style>.76&&floor===0&&triangleCount()<budget.triangles-80){
            const awningTint=new THREE.Color().setHSL(.40+style*.08,.18,.39);
            box(batches.closeWood,e,u+.10,bottom+height-.55,cellW-.20,.08,outer+.52,outer-.02,awningTint);
            box(metal,e,u+.13,bottom+height-.59,.035,.16,outer+.50,outer,awningTint);
          }
        }
        if(arch){
          // Shallow, metre-scaled ornament; queued after the original complete
          // frontage strips so the extra relief never displaces a core cell.
          const project=outer+arch.trimProjection,shade=warm.clone().multiplyScalar(.82);
          if(!ground&&!plan.isGlass){
            if(arch.ornament==="lintel"){
              queue(trim,e,wx-.06,wy+windowH+.07,windowW+.12,.105,project,outer-.014,warm);
              if(style>.5)queue(trim,e,wx+windowW*.44,wy+windowH+.07,windowW*.12,.16,project+.025,outer,shade);
            }else if(arch.ornament==="pilaster"&&col%2===0){
              queue(trim,e,u+.035,bottom+.19,Math.min(.14,jamb*.49),height-.36,project,outer-.005,warm);
              queue(trim,e,u+.018,bottom+height-.23,Math.min(.19,jamb*.65),.12,project+.04,outer,shade);
            }else if(arch.ornament==="course"){
              queue(trim,e,u,bottom+height-.15,cellW,.065,project,outer-.01,shade);
            }
          }
          if(arch.ornament==="spandrel"&&!door){
            const strip=Math.min(.17,Math.max(.06,sill*.24));
            queue(metal,e,u+.035,bottom+strip,cellW-.07,strip,outer+.024,outer-.005,glassTint.clone().multiplyScalar(.62));
          }
          if(store&&!door){
            // Unbranded shop-window volume: inset dark jambs and deep
            // sill/side returns, not transparent access to an invented tenant.
            queue(recess,e,gx,gy+.035,Math.min(.08,wi*.16),hi-.07,inner+.063,inner+.012,shade);
            queue(recess,e,gx+wi-Math.min(.08,wi*.16),gy+.035,Math.min(.08,wi*.16),hi-.07,inner+.063,inner+.012,shade);
            queue(framing,e,gx,gy+.04,wi,.065,outer-.025,inner+.038,warm);
            if(wi>1.35&&style>.35)queue(framing,e,gx+wi*.33,gy,.038,hi,inner+.105,inner+.02,shade);
          }
          if(ground&&arch.accessory==="vent"&&col===0&&jamb>.24){
            const v=Math.min(.22,jamb-.08),x=u+.045,y=bottom+.29;
            queue(recess,e,x,y,v,.29,outer+.025,outer-.007,shade);
            for(let j=0;j<3;j++)queue(metal,e,x+.022,y+.04+j*.075,v-.044,.023,outer+.046,outer+.016,warm);
          }
        }
        cells++;
      }
      // A continuous drip/cornice line visually joins the elevated detail
      // to the coarse mapped facade above rather than a floating overlay.
      if(!plan.isGlass&&floor===maxFloors-1)box(trim,e,0,bottom+height-.09,e.length,.10,outer+.10,outer-.01,warm);
    }
    // Original NYC-inspired shallow fire-escape platforms on a bounded
    // subset of older masonry fronts. These are visual architecture only,
    // not measured fire-escape records and never change collision geometry.
    if(!mobile&&(arch?.accessory==="escape"||rng(id,edgeIndex+61)>.62)&&palette!=="closeMetal"&&year>0&&year<1940&&plan.h>9&&e.length>7&&triangleCount()<budget.triangles-600){
      const mid=e.length*(.32+.30*rng(id,edgeIndex+62)),w=Math.min(2.55,e.length*.42),left=Math.max(.25,Math.min(e.length-w-.25,mid-w/2)),dark=new THREE.Color(0x393f41);
      for(let floor=1;floor<=Math.min(2,maxFloors-1);floor++){
        const y=y0+plan.groundHeight+(floor-1)*plan.floorHeight+.16;
        box(metal,e,left,y,w,.065,outer+.62,outer-.01,dark);
        const front=outer+.64;
        box(metal,e,left,y+.94,w,.045,front+.04,front,dark);
        box(metal,e,left,y+.43,w,.033,front+.025,front,dark);
        for(let k=0;k<=5;k++)box(metal,e,left+k*w/5-.025,y+.06,.045,.88,front+.038,front,dark);
        box(metal,e,left,y+.05,.055,.92,front,outer,dark);
        box(metal,e,left+w-.05,y+.05,.055,.92,front,outer,dark);
        if(floor===1){const ladder=left+w-.29;
          box(metal,e,ladder,y+.05,.034,Math.min(plan.floorHeight-0.1,2.81),front+.13,front,dark);
          box(metal,e,ladder+.23,y+.05,.034,Math.min(plan.floorHeight-.1,2.81),front+.13,front,dark);
          for(let r=1;r<=9;r++)box(metal,e,ladder,y+r*.29,.27,.03,front+.13,front+.04,dark);
        }
      }
    }
    // A shallow real-volume cornice follows the mapped roof perimeter;
    // no invented tower/floor extends above the reported roof height.
    if(!plan.isGlass&&plan.h>6&&plan.h<36&&triangleCount()<budget.triangles-30)box(trim,e,0,y0+plan.h-.23,e.length,.20,outer+.16,outer-.02,warm);
    if(arch?.accessory==="balcony"&&maxFloors>1&&e.length>5&&cellW>1.4){
      const y=y0+plan.groundHeight+.16,span=Math.min(2.1,cellW*.87),left=Math.max(.12,Math.min(e.length-span-.12,e.length*.5-span*.5)),front=Math.min(.88,outer+.53);
      queue(trim,e,left,y,span,.105,front,outer-.004,warm);
      queue(metal,e,left,y+.92,span,.045,front+.035,front-.015,warm);
      for(let j=0;j<=5;j++)queue(metal,e,left+j*(span-.05)/5,y+.11,.05,.81,front+.035,front-.01,warm);
      queue(metal,e,left,y+.11,.045,.81,front,outer,warm);
      queue(metal,e,left+span-.045,y+.11,.045,.81,front,outer,warm);
    }
    // An entire frontage is atomic even for pathological but finite inputs.
    if(triangleCount()>budget.triangles){
      keys.forEach((k,i)=>{batches[k].pos.length=before[i][0];batches[k].uv.length=before[i][1];batches[k].colors.length=before[i][2]});
      cells=beforeCells;streetEntrances=beforeEntrances;decorations.length=beforeDecor;continue;
    }
    edges++;if(recipe)sidecarRecipeEdges++;streetLevelTypes.add(street.kind);if(arch)architectureFamilies.add(arch.family);
  }
  const coreTriangles=triangleCount();let reliefBoxes=0;
  // Decoration retains the original nine batches and geometry budget; at most
  // two additional wall-only batches use metric PBR UVs.
  for(const d of decorations){
    if(triangleCount()+10>budget.triangles||triangleCount()+10>coreTriangles+3600)break;
    const before=triangleCount();box(d.batch,d.edge,d.u,d.y,d.w,d.h,d.depth,d.back,d.tint);
    if(triangleCount()>before)reliefBoxes++;
  }
  const pbrWallFamilies:NearPbrKey[]=[];
  for(const k of keys){
    if(!batches[k].pos.length)continue;
    const mesh=batches[k].mesh(m[k],"Recessed original facade "+k);
    if(mesh){out.add(mesh);if(isNearPbrKey(k)){pbrWallFamilies.push(k);void prepareNearPbr(m[k],k)}}
  }
  out.userData={cells,edges,streetEntrances,sidecarRecipeEdges,sidecarQualifiedEdges:sidecarRecipeEdges,streetLevelTypes:[...streetLevelTypes],triangles:triangleCount(),coreTriangles,reliefBoxes,architectureFamilies:[...architectureFamilies],pbrWallFamilies,geometry:"original facade relief on measured footprint"};
  return out;
}
