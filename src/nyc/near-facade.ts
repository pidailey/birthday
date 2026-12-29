import {drainSteps,disposeUnpublished,type StreamSteps} from "./stream-budget.ts";
import {charlesFrontage} from "./landmarks/charles-identity.ts";
import {historicalCrownFor} from "./historical-crown.ts";
import {carnegiePart,hasCarnegiePart,tagCarnegieFallback} from "./landmarks/carnegie-identity.ts";
import {hasMerchantPart,merchantPart,tagMerchantFallback} from "./merchant-identity.ts";
import {originalRoofWallTop} from "./facade-architecture/original-roof-owner.ts";
import {doorPull} from "./facade-architecture/door-pull.ts";
import {stoneSill} from "./facade-architecture/stone-sill.ts";
import {projectedCornice} from "./facade-architecture/projected-cornice.ts";
import {prepareAlloy} from "./alloy-finish.ts";
import {finishMaterial} from "./street-materials.ts";
import * as THREE from "three";
import type {CityMaterials} from "./materials.ts";
import type {DetailRecipe,TileDetail} from "./detail-sidecars.ts";
import {appearance,buildingBounds,distanceToSegment,type Tile,type Building} from "./model.ts";
import {architecturePlan,facadeRandom,qualifiedEdgeRecipe} from "./facade-architecture/plan.ts";
import {accessoryBay,frontageStreet,HOME,LOBBY,SIGN,shopIndex} from "./facade-architecture/frontage.ts";
import type {LocalClearance} from "./clearance.ts";
import {MATERIAL_SPAN_METRES} from "./material-scale.ts";
import {canonicalStorefrontPaint} from "./facade-architecture/storefront-paint.ts";
import {primaryStorefront} from "./facade-architecture/storefront-identity.ts";
import {streetLevelPlan} from "./facade-architecture/storefront-pick.ts";
export {streetLevelPlan} from "./facade-architecture/storefront-pick.ts";
import {openingKind} from "./facade-glazing.ts";
import {apertureProfile} from "./facade-architecture/openings.ts";
import {apertureShell,Batch,box,face,pane,white,type Edge} from "./facade-architecture/batch.ts";
import {illustrativePbrWall,isNearPbrKey,NEAR_PBR,prepareNearPbr,type NearPbrKey} from "./near-pbr.ts";

type Palette="closePlaster"|"closeShutter"|"closeFactory"|"closeBuff"|"closeBrick"|"closeBrick2"|"closeStone"|"closeTrim"|"closeMetal"|"closeGlass"|"closeLit"|"closeRecess"|"closeWood"|NearPbrKey;
type MeshMap=Record<Palette,Batch>;
type Decoration={batch:Batch;edge:Edge;u:number;y:number;w:number;h:number;depth:number;back:number;tint:THREE.Color};
const coreFacadeBudget=(mobile:boolean)=>({radius:mobile?32:58,edges:mobile?6:14,cells:mobile?74:240,triangles:mobile?17000:52000});
// Full desktop near detail can spend an independent, bounded allocation on
// qualified upper rows *after* every original frontage and ornament is built.
const UPPER={bands:12,cells:96,triangles:12000,triangleAllowancePerCell:180} as const;
export function nearFacadeBudget(mobile:boolean){
  const b=coreFacadeBudget(mobile);
  return mobile?b:{...b,cells:b.cells+UPPER.cells,triangles:b.triangles+UPPER.triangles};
}
// Source height is retained. Floor counts, storefront treatment and window
// layouts are original plausible visual details, not surveyed NYC elevations.
export function facadePlan(b:Building,len:number,recipe?:DetailRecipe,edgeIndex=0){
  const [height,,year,id]=b,h=height/10,isGlass=appearance(b).material==="glass";
  const groundHeight=Math.min(h,year>=1980?3.7:3.8),originalFloor=year>0&&year<1940?3.25:3.35;
  // A source-supported administrative floor hint is a scale hint only.
  // The original four represented bands remain the core quality guarantee.
  const hint=recipe?.floorHint,floorHeight=hint&&hint>1?Math.max(2.1,Math.min(6,(h-groundHeight)/(hint-1))):originalFloor;
  const floors=Math.max(1,Math.min(4,1+Math.floor((h-groundHeight+.06)/floorHeight),recipe?.bands??4));
  const module=architecturePlan(b,edgeIndex,recipe).module;
  const requested=recipe?.bays[edgeIndex],columns=requested?Math.max(1,Math.min(requested,Math.floor(len/1.25))):Math.max(1,Math.round(len/module));
  return {h,groundHeight,floorHeight,floors,columns,isGlass,variation:id%9};
}
// Only administrative floor counts that agree with the original exact
// dimensional plan allow additional original geometry. Never extend unknown
// counts or a floor height that required clamping to become plausible.
function upperBandLimit(plan:ReturnType<typeof facadePlan>,recipe?:DetailRecipe){
  const hint=recipe?.floorHint;
  if(!recipe||hint==null||!Number.isSafeInteger(hint)||hint<=4)return plan.floors;
  const floor=(plan.h-plan.groundHeight)/(hint-1);
  if(floor<2.1||floor>6||Math.abs(floor-plan.floorHeight)>1e-8)return plan.floors;
  return Math.max(plan.floors,Math.min(hint,recipe.bands,UPPER.bands));
}
function materialFor(b:Building):Palette{
  const kind=appearance(b).material;if(kind==="glass")return "closeMetal";
  if(kind==="stone")return "closeStone";
  return b[3]%3===0||b[2]>0&&b[2]<1915?"closeBrick2":"closeBrick";
}
export function buildNearFacade(tile:Tile,m:CityMaterials,mobile:boolean,focus:{x:number;z:number},detail?:TileDetail,space?:LocalClearance,merchantActive=false,carnegieActive=false,persistentStorefronts?:ReadonlySet<Building>){return drainSteps(nearFacadeSteps(tile,m,mobile,focus,detail,space,merchantActive,carnegieActive,persistentStorefronts))}
export function* nearFacadeSteps(tile:Tile,m:CityMaterials,mobile:boolean,focus:{x:number;z:number},detail?:TileDetail,space?:LocalClearance,merchantActive=false,carnegieActive=false,persistentStorefronts?:ReadonlySet<Building>):StreamSteps<THREE.Group>{
  const out=new THREE.Group();let complete=false;try{out.name="High detail original recessed facades";
  const budget=coreFacadeBudget(mobile),keys:Palette[]=["closePlaster","closeShutter","closeFactory","closeBuff","closeBrick","closeBrick2","closeStone","closeTrim","closeMetal","closeGlass","closeLit","closeRecess","closeWood","closeAshlar","closeConcrete"];
  const makeBatches=()=>Object.fromEntries(keys.map(k=>[k,new Batch(isNearPbrKey(k)?NEAR_PBR[k].metres:k==="closePlaster"||k==="closeShutter"?2:k==="closeWood"?1.2:k==="closeFactory"?1.5:k==="closeBuff"?1.9:k==="closeBrick"?MATERIAL_SPAN_METRES.redBrick:k==="closeBrick2"?MATERIAL_SPAN_METRES.brownBrick:k==="closeStone"?1.35:1)])) as MeshMap;
  const normal=makeBatches(),merchant=hasMerchantPart(tile)?makeBatches():undefined,carnegie=hasCarnegiePart(tile)?makeBatches():undefined;
  const candidates:{building:Building;edge:Edge;distance:number;edgeIndex:number}[]=[];
  for(const b of tile.b){
    yield;
    if(historicalCrownFor(tile,b)?.wholeSource)continue;
    const [h,base,,,approx,poly]=b;
    if(h<35||!Number.isFinite(base)||approx||!poly[0]||poly[0].length<6)continue;
    const bounds=buildingBounds(poly);if(Math.hypot(Math.max(0,bounds.x1-focus.x,focus.x-bounds.x2),Math.max(0,bounds.z1-focus.z,focus.z-bounds.z2))>budget.radius+3)continue;
    const ring=poly[0];
    let area=0;for(let i=0;i<ring.length;i+=2){const j=(i+2)%ring.length;area+=ring[i]*ring[j+1]-ring[j]*ring[i+1]}
    const sign=area>0?1:-1;
    for(let i=0;i<ring.length;i+=2){
      if(charlesFrontage(tile,b,i/2))continue;
      const j=(i+2)%ring.length,ax=ring[i]/10,az=ring[i+1]/10,bx=ring[j]/10,bz=ring[j+1]/10,dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
      if(length<2.4||length>120)continue;
      const projection=distanceToSegment(focus.x,focus.z,ax,az,bx,bz),nx=sign*dz/length,nz=-sign*dx/length;
      if(projection.distance>budget.radius||(focus.x-projection.x)*nx+(focus.z-projection.z)*nz<-1.5)continue;
      candidates.push({building:b,edge:{ax,az,tx:dx/length,tz:dz/length,nx,nz,length},distance:projection.distance,edgeIndex:i/2});
    }
  }
  candidates.sort((a,b)=>a.distance-b.distance||a.building[3]-b.building[3]||a.edgeIndex-b.edgeIndex);
  let cells=0,edges=0,streetEntrances=0,sidecarRecipeEdges=0;const streetLevelTypes=new Set<string>();
  const shops=new Set<number>();
  const architectureFamilies=new Set<string>(),architectureStyles=new Set<string>(),decorations:Decoration[]=[];
  const queue=(batch:Batch,edge:Edge,u:number,y:number,w:number,h:number,depth:number,back:number,tint:THREE.Color)=>{
    // At most 360 queued boxes (10 triangles each), all using existing batches.
    if(!mobile&&decorations.length<360&&w>.008&&h>.008)
      decorations.push({batch,edge,u,y,w,h,depth,back,tint});
  };
  const upper:{first:number;limit:number;columns:number;emit:(floor:number,top:boolean,extra:boolean)=>StreamSteps<void>;batches:MeshMap}[]=[];
  const triangleCount=()=>keys.reduce((n,k)=>n+(normal[k].pos.length+(merchant?.[k].pos.length??0)+(carnegie?.[k].pos.length??0))/9,0);
  for(const {building:b,edge:e,edgeIndex} of candidates){
    yield;
    if(edges>=budget.edges||cells>=budget.cells||triangleCount()>=budget.triangles)break;
    if(space?.frontage(b,e,.48)===false)continue;
    const isMerchant=!!merchant&&merchantPart(tile,b),isCarnegie=!!carnegie&&carnegiePart(tile,b),batches=isMerchant?merchant!:isCarnegie?carnegie!:normal;
    const picked=tile.centers?primaryStorefront(tile,b,detail):undefined,isShop=!!picked&&picked.edgeIndex===edgeIndex;
    // The original illustrated primary street side is not a parcel-use hint.
    // Its bay spacing, sign and lit room cannot switch when an optional
    // administrative sidecar arrives. Keep other eligible elevations intact.
    const [,base,year,id]=b,y0=base/10,available=detail?.recipes.get(b),recipe=isShop?undefined:qualifiedEdgeRecipe(b,e.length,edgeIndex,available),plan=facadePlan(b,e.length,recipe,edgeIndex),palette=materialFor(b),metal=batches.closeMetal,trim=batches.closeTrim,recess=batches.closeRecess;
    const arch=architecturePlan(b,edgeIndex,recipe);
    const selected=recipe&&palette==="closeStone"?illustrativePbrWall(arch.family,palette,true):undefined;
    const variant=palette==="closeBrick"&&(arch.style==="industrial"||id%4===1)?"closeFactory":
      palette==="closeBrick2"&&id%5===0?"closeBuff":palette==="closeStone"&&!selected&&id%4===1?"closePlaster":
      palette==="closeStone"&&!selected&&arch.style==="postwar-apartment"&&id%5===2?"closeBuff":undefined;
    const wall=batches[selected&&m[selected]&&m[selected]!==m[palette]?selected:variant&&m[variant]&&m[variant]!==m[palette]?variant:palette];
    // Preserve the original lower row pitch and exact qualified prefixes.
    // Only the upper row/crown can be sliced by the installed roof seam.
    const roofTop=originalRoofWallTop(b)??(y0+plan.h);
    e.clip={bottom:y0,top:roofTop};
    const outer=arch.depth,inner=arch.inner,cellW=e.length/plan.columns,street=streetLevelPlan(b,e.length,plan.columns,edgeIndex,recipe);
    const facingStreet=!!frontageStreet(e,tile.centers);
    if(tile.centers){
      if(isShop&&facingStreet){street.kind="storefront";street.plinth=.24}
      else if(!facingStreet||street.kind==="storefront"){
        // Camera ordering may decide which detailed meshes fit a frame,
        // never the mapped side on which a business is illustrated.
        street.kind="residential";street.entrance=-1;
      }
    }
    const business=shopIndex(id),sharedShop=isShop&&facingStreet;
    // Work in complete frontage strips rather than overlaying just a
    // window rectangle. The base mapped wall remains behind each real recess.
    const spare=budget.triangles-triangleCount();
    // Fit the whole street-facing ground band before adding upper levels.
    // Cheaper open wall shells remove previously hidden box faces. Keep the
    // atomic rollback below as the authoritative triangle limit.
    const maxFloors=Math.min(plan.floors,Math.floor((budget.cells-cells)/plan.columns),Math.floor((spare-plan.columns*32)/(plan.columns*106)));
    if(maxFloors<1)continue;
    const projected=(!mobile&&(street.kind==="storefront"||arch.accessory==="escape"))||arch.accessory==="balcony";
    const canProject=projected&&space?.frontage(b,e,.95)!==false;
    const before=keys.map(k=>[batches[k].pos.length,batches[k].uv.length,batches[k].colors.length,batches[k].room.length] as const);
    const beforeCells=cells,beforeEntrances=streetEntrances,beforeDecor=decorations.length;
    const warm=new THREE.Color(...arch.trimTint);
    const panelTint=new THREE.Color(...arch.wallTint),frameTint=new THREE.Color(...arch.frameTint);
    // The same cell emitter owns lower and additional qualified bands, so
    // real apertures, panes, framing and sills remain dimensionally continuous.
    const emitFloor=function*(floor:number,top:boolean,extra:boolean):StreamSteps<void>{
      const bottom=y0+(floor===0?0:plan.groundHeight+(floor-1)*plan.floorHeight),height=Math.min(floor===0?plan.groundHeight:plan.floorHeight,roofTop-bottom);
      if(height<1.5)return;
      for(let col=0;col<plan.columns;col++){
        yield;
        const u=col*cellW,seed=(edgeIndex*91+floor*41+col*71)|0,style=facadeRandom(id,edgeIndex,seed);
        const surfaceTint=panelTint.clone().multiplyScalar(.94+.06*facadeRandom(id,edgeIndex,seed));
        const ground=floor===0,store=ground&&street.kind==="storefront",residential=ground&&street.kind==="residential",lobby=ground&&street.kind==="lobby";
        const door=ground&&col===street.entrance,woodDoor=door&&residential;
        const shape=!ground?recipe?.window:undefined;
        const use=!ground?"window":door?"entrance":store?"storefront":lobby?"lobby":"residential";
        const opening=apertureProfile(arch,use,cellW,height,style,shape);
        const jamb=opening.jamb,sill=opening.sill,lintel=store?Math.max(.70,opening.lintel):opening.lintel;
        const windowW=opening.width,windowH=height-sill-lintel,wx=u+jamb,wy=bottom+sill;
        // Surround the real aperture with one open masonry shell. The
        // visible reveals stay extruded; closed boxes' internal faces vanish.
        apertureShell(wall,e,u,bottom,cellW,height,jamb,sill,lintel,outer,inner,surfaceTint,{left:col===0,right:col===plan.columns-1,bottom:ground,top});
        // Slight dark backing at the aperture hides the previous coarse
        // texture without a false transparent room reconstruction.
        face(recess,e,wx,wy,windowW,windowH,inner+.005);
        const frameWidth=arch.frame,glassGap=.013;
        const framing=woodDoor||store&&business%3===0?batches.closeWood:metal;
        box(framing,e,wx,wy,frameWidth,windowH,inner+.075,inner+.02,frameTint);
        box(framing,e,wx+windowW-frameWidth,wy,frameWidth,windowH,inner+.075,inner+.02,frameTint);
        box(framing,e,wx+frameWidth,wy,windowW-2*frameWidth,frameWidth,inner+.075,inner+.02,frameTint);
        box(framing,e,wx+frameWidth,wy+windowH-frameWidth,windowW-2*frameWidth,frameWidth,inner+.075,inner+.02,frameTint);
        const wi=windowW-2*(frameWidth+glassGap),hi=windowH-2*(frameWidth+glassGap),gx=wx+frameWidth+glassGap,gy=wy+frameWidth+glassGap;
        const glassTint=new THREE.Color(...arch.glassTint).multiplyScalar(.78+.22*facadeRandom(id,edgeIndex,seed+7));
        const target=store||lobby||facadeRandom(id,edgeIndex,seed+3)>.48?batches.closeLit:batches.closeGlass;
        const room=store?business:lobby?LOBBY:HOME+Math.floor(3*style);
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
            if(!store||!sharedShop)pane(target,e,gx,gy,wi,doorH,inner+.037,"door",glassTint,room);
            if(wi>1.05)box(framing,e,gx+wi*.50-.027,gy,.054,doorH,inner+.082,inner+.028);
          }
          if(!store||!sharedShop)pane(batches.closeGlass,e,gx,gy+doorH+.055,wi,transom,inner+.038,"transom",glassTint.clone().multiplyScalar(.83),room);
          box(framing,e,gx,gy+doorH,wi,.055,inner+.084,inner+.027);
          box(metal,e,gx,gy,wi,.115,inner+.087,inner+.025);
          doorPull(metal,e,gx+wi*(wi>1.05?.54:.80),gy+doorH*.45,inner+.032,warm,mobile);
        }else{
          // Give shop bays a common interior behind the external framing.
          const span=store||lobby?Math.min(3,plan.columns-Math.floor(col/3)*3):1;
          // A small illustrative subset of stores has a closed shutter bay;
          // no claim about opening hours. Never cover the actual doorway.
          const shutter=store&&!!m.closeShutter&&facadeRandom(id,edgeIndex,906)>.89;
          if(!store||!sharedShop){
            if(shutter)face(batches.closeShutter,e,gx,gy,wi,hi,inner+.08,frameTint);
            else pane(target,e,gx,gy,wi,hi,inner+.037,openingKind(ground,street.kind),glassTint,room,span>1?col%3:0,span);
          }
          if(!shutter&&windowW>.9){const mid=wx+windowW/2;box(framing,e,mid-.024,gy,.048,hi,inner+.079,inner+.03,frameTint)}
          if(!store&&windowH>1.2&&(!plan.isGlass||style>.67)){
            const bar=arch.style==="postwar-apartment"?.72:arch.style==="industrial"?.43:.54;
            box(framing,e,gx,wy+windowH*bar,wi,.043,inner+.077,inner+.032,frameTint);
          }
        }
        if(ground&&!door&&!plan.isGlass){
          // A narrow weathered base course grounds the lower masonry wall.
          const baseHeight=Math.min(sill-.045,street.plinth),baseTint=new THREE.Color().setHSL(.065,.10,.51+.12*style);
          if(baseHeight>.08){face(trim,e,u+.004,bottom+.012,cellW-.008,baseHeight,outer+.008,baseTint);box(trim,e,u,bottom+baseHeight,cellW,.042,outer+.055,outer-.004,warm.clone().multiplyScalar(.86))}
        }
        if(!plan.isGlass&&!store&&!door){
          stoneSill(trim,e,wx-.045,wy-.07,windowW+.09,.085,outer+.13,outer-.04,warm);
          if(year>0&&year<1940&&floor===1&&arch?.ornament!=="lintel")box(trim,e,wx-.04,wy+windowH+.025,windowW+.08,.10,outer+.09,outer-.025,warm);
        }
        if(store&&col===0){
          // Original names and designs share a single atlas with the rooms.
          // The backing, sign and drip stay within the clipped lintel band.
          const y=bottom+height-.62,signWidth=Math.min(e.length-.36,3.6+(business%3)*.65),x=(e.length-signWidth)*.5;
          box(metal,e,.05,y,e.length-.10,.57,outer+.045,outer-.02);
          if(!sharedShop)pane(batches.closeLit,e,x,y+.02,signWidth,.53,outer+.065,"transom",white,SIGN+business);
          else if(!persistentStorefronts?.has(b))canonicalStorefrontPaint(b,e,edgeIndex,business,batches.closeLit,batches.closeGlass,m.closeShutter?batches.closeShutter:undefined);
          box(trim,e,.04,y+.57,e.length-.08,.044,outer+.10,outer-.012,warm);
          if(canProject&&height>3.55&&facadeRandom(id,edgeIndex,404)>.43){
            const fabric=new THREE.Color([0x974b39,0x267166,0x695b55][business%3]);
            box(trim,e,.08,y-.065,e.length-.16,.065,outer+.55,outer,fabric);
            box(trim,e,.08,y-.17,e.length-.16,.11,outer+.56,outer+.515,fabric);
          }
        }
        if(arch&&!extra){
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
          if(!ground&&wi>1.08&&hi>1.17&&!plan.isGlass&&arch.accessory==="none"&&style>.89){
            // A window unit rests on one side of the sash. Its grille lies
            // inside the main .48 m swept clearance, clear of the mid rail.
            const w=Math.min(.61,wi*.45),top=outer+.13,x=gx+.018,y=gy+.01;
            queue(trim,e,x,y,w,.29,top,inner+.087,shade);
            queue(recess,e,x+.026,y+.032,w-.052,.226,top+.006,top+.006,shade);
            for(let k=0;k<4;k++)queue(trim,e,x+.033,y+.06+.049*k,w-.066,.014,top+.016,top+.016,warm);
          }
          if(arch.profile==="industrial"&&!ground&&wi>1.1){
            for(const t of [.26,.78])queue(metal,e,gx,gy+hi*t,wi,.029,inner+.078,inner+.052,shade);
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
      if(!plan.isGlass&&top)projectedCornice(trim,e,0,bottom+height-.09,e.length,.10,outer+.10,outer-.01,warm);
    };
    for(let floor=0;floor<maxFloors;floor++)yield* emitFloor(floor,floor===maxFloors-1,false);
    // Original NYC-inspired shallow fire-escape platforms on a bounded
    // subset of older masonry fronts. These are visual architecture only,
    // not measured fire-escape records and never change collision geometry.
    const bay=canProject?accessoryBay(plan.columns,cellW,street.entrance):null;
    if(bay&&arch?.accessory==="escape"&&palette!=="closeMetal"&&year>0&&year<1940&&plan.h>9&&e.length>7&&triangleCount()<budget.triangles-600){
      const {left,span:w,ladder}=bay,dark=new THREE.Color(0x626565);
      for(let floor=1;floor<=Math.min(2,maxFloors-1);floor++){
        const y=y0+plan.groundHeight+(floor-1)*plan.floorHeight+.16;
        box(metal,e,left,y,w,.065,outer+.62,outer-.01,dark);
        const front=outer+.64;
        box(metal,e,left,y+.94,w,.045,front+.04,front,dark);
        box(metal,e,left,y+.43,w,.033,front+.025,front,dark);
        for(let k=0;k<=10;k++)box(metal,e,left+k*w/10-.015,y+.06,.031,.88,front+.038,front,dark);
        box(metal,e,left,y+.05,.055,.92,front,outer,dark);
        box(metal,e,left+w-.05,y+.05,.055,.92,front,outer,dark);
        if(floor===1&&maxFloors>2&&ladder+.27<=left+w+.08){
          box(metal,e,ladder,y+.05,.034,Math.min(plan.floorHeight-0.1,2.81),front+.13,front,dark);
          box(metal,e,ladder+.23,y+.05,.034,Math.min(plan.floorHeight-.1,2.81),front+.13,front,dark);
          for(let r=1;r<=9;r++)box(metal,e,ladder,y+r*.29,.27,.03,front+.13,front+.04,dark);
        }
      }
    }
    // A shallow real-volume cornice follows the mapped roof perimeter;
    // no invented tower/floor extends above the reported roof height.
    if(!plan.isGlass&&plan.h>6&&plan.h<36&&triangleCount()<budget.triangles-30)projectedCornice(trim,e,0,roofTop-.23,e.length,.20,outer+.16,outer-.02,warm);
    if(bay&&arch.accessory==="balcony"&&maxFloors>1&&e.length>5){
      // Repeated balcony stacks form a coherent vertical bay, not a lone
      // floating platform. Limit the silhouette to already represented floors
      // and validated projections; mobile uses compact solid parapets.
      const span=bay.span,left=bay.left,front=Math.min(.88,outer+.53),frames=new THREE.Color(.54,.63,.69);
      for(let floor=1;floor<maxFloors;floor++){
        if(triangleCount()+80>budget.triangles)break;
        const y=y0+plan.groundHeight+(floor-1)*plan.floorHeight+.16;
        box(trim,e,left,y,span,.105,front,outer-.004,warm);
        box(metal,e,left,y+.92,span,.045,front+.035,front-.015,frames);
        // Solid, tinted inset guards read as opaque reflective balcony glass,
        // avoiding alpha sorting/cost in the surrounding city.
        face(metal,e,left+.06,y+.15,span-.12,.70,front+.005,frames);
        face(metal,e,left+.06,y+.15,.065,.70,front+.017,frames);
        face(metal,e,left+span-.105,y+.15,.04,.70,front+.017,frames);
        box(metal,e,left,y+.11,.045,.81,front,outer,frames);
        box(metal,e,left+span-.045,y+.11,.045,.81,front,outer,frames);
        if(mobile&&floor>=2)break;
      }
    }
    // An entire frontage is atomic even for pathological but finite inputs.
    if(triangleCount()>budget.triangles){
      keys.forEach((k,i)=>{batches[k].pos.length=before[i][0];batches[k].uv.length=before[i][1];batches[k].colors.length=before[i][2];batches[k].room.length=before[i][3]});
      cells=beforeCells;streetEntrances=beforeEntrances;decorations.length=beforeDecor;continue;
    }
    if(street.kind==="storefront")shops.add(id);
    if(space&&street.entrance>=0&&!(merchantActive&&isMerchant)&&!(carnegieActive&&isCarnegie)){
      const entryU=(street.entrance+.5)*cellW;
      space.reserve("door",e.ax+entryU*e.tx+e.nx*.72,e.az+entryU*e.tz+e.nz*.72,.85);
    }
    const upperLimit=upperBandLimit(plan,recipe);
    if(!mobile&&maxFloors===4&&upperLimit>maxFloors)upper.push({first:maxFloors,limit:upperLimit,columns:plan.columns,emit:emitFloor,batches});
    edges++;if(recipe)sidecarRecipeEdges++;streetLevelTypes.add(street.kind);architectureFamilies.add(arch.family);architectureStyles.add(arch.style);
  }
  const legacyCoreTriangles=triangleCount();let reliefBoxes=0;
  // Decoration retains the original nine batches and geometry budget; at most
  // two additional wall-only batches use metric PBR UVs.
  for(const d of decorations){
    yield;
    if(triangleCount()+10>budget.triangles||triangleCount()+10>legacyCoreTriangles+3600)break;
    const before=triangleCount();box(d.batch,d.edge,d.u,d.y,d.w,d.h,d.depth,d.back,d.tint);
    if(triangleCount()>before)reliefBoxes++;
  }
  const legacyTriangles=triangleCount(),legacyCells=cells;
  let upperBands=0;
  // Never take budget away from the original street-level view. Continue
  // only a complete, admitted four-band frontage, in its existing sort order.
  // Each extra strip is emitted atomically with the same metric cell routine.
  for(const request of upper){
    yield;
    const {batches}=request;
    const remaining=UPPER.triangles-(triangleCount()-legacyTriangles);
    const rows=Math.min(request.limit-request.first,Math.floor((UPPER.cells-(cells-legacyCells))/request.columns),
      Math.floor(remaining/(UPPER.triangleAllowancePerCell*request.columns+10)));
    if(rows<1)continue;
    const before=keys.map(k=>[batches[k].pos.length,batches[k].uv.length,batches[k].colors.length,batches[k].room.length] as const),beforeCells=cells;
    for(let f=request.first;f<request.first+rows;f++)yield* request.emit(f,f===request.first+rows-1,true);
    if(triangleCount()-legacyTriangles>UPPER.triangles||cells-legacyCells>UPPER.cells||cells-beforeCells!==rows*request.columns){
      keys.forEach((k,i)=>{batches[k].pos.length=before[i][0];batches[k].uv.length=before[i][1];batches[k].colors.length=before[i][2];batches[k].room.length=before[i][3]});
      cells=beforeCells;continue;
    }
    upperBands+=rows;
  }
  const upperTriangles=triangleCount()-legacyTriangles,upperCells=cells-legacyCells,coreTriangles=legacyCoreTriangles+upperTriangles;
  const pbrWallFamilies:NearPbrKey[]=[];
  for(const [batches,isMerchant,isCarnegie] of [[normal,false,false],...(merchant?[[merchant,true,false] as const]:[]),...(carnegie?[[carnegie,false,true] as const]:[])] as const)for(const k of keys){
    if(!batches[k].pos.length)continue;
    const mesh=batches[k].mesh(m[k],"Recessed original facade "+k);
    if(mesh){if(isMerchant){tagMerchantFallback(mesh);mesh.visible=!merchantActive}if(isCarnegie){tagCarnegieFallback(mesh);mesh.visible=!carnegieActive}out.add(mesh);if(k==="closeMetal")prepareAlloy(m[k]);if(k==="closeStone"||k==="closeFactory"||k==="closeBuff"||k==="closeWood"||k==="closePlaster"||k==="closeShutter")finishMaterial(m[k],k);if(isNearPbrKey(k)){pbrWallFamilies.push(k);void prepareNearPbr(m[k],k)}}
  }
  out.userData={cells,edges,streetEntrances,shops:shops.size,sidecarRecipeEdges,sidecarQualifiedEdges:sidecarRecipeEdges,streetLevelTypes:[...streetLevelTypes],triangles:triangleCount(),coreTriangles,reliefBoxes,upperCells,upperBands,upperTriangles,architectureFamilies:[...architectureFamilies],architectureStyles:[...architectureStyles],pbrWallFamilies,geometry:"original facade relief on measured footprint"};
  complete=true;return out;
  }finally{if(!complete)disposeUnpublished(out)}
}
