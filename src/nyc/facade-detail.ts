import {drainSteps,disposeUnpublished,type StreamSteps} from "./stream-budget.ts";
import {charlesFrontage} from "./landmarks/charles-identity.ts";
import {carnegiePart,hasCarnegiePart,tagCarnegieFallback} from "./landmarks/carnegie-identity.ts";
import {originalRoofWallTop} from "./facade-architecture/original-roof-owner.ts";
import {historicalCrownFor} from "./historical-crown.ts";
import {hasMerchantPart,merchantPart,tagMerchantFallback} from "./merchant-identity.ts";
import * as THREE from "three";
import type {Tile} from "./model.ts";
import {appearance,buildingBounds,distanceToSegment} from "./model.ts";
import type {CityMaterials} from "./materials.ts";
import type {LocalClearance} from "./clearance.ts";
import {coarseFacadeLayout,coarseOpenings,ATLAS_BAYS} from "./facade-architecture/coarse.ts";
import {architecturePlan} from "./facade-architecture/plan.ts";
type Trim={x:number;y:number;z:number;w:number;h:number;d:number;angle:number;color:THREE.Color};
// Original, restrained architectural relief around surveyed footprint
// outlines. Not a surveyed inventory of windows, entrances or cornices.
export function buildFacadeDetail(tile:Tile,m:CityMaterials,mobile:boolean,focus:{x:number;z:number},space?:LocalClearance,merchantActive=false,carnegieActive=false){return drainSteps(facadeDetailSteps(tile,m,mobile,focus,space,merchantActive,carnegieActive))}
export function* facadeDetailSteps(tile:Tile,m:CityMaterials,mobile:boolean,focus:{x:number;z:number},space?:LocalClearance,merchantActive=false,carnegieActive=false):StreamSteps<THREE.Group>{
  const g=new THREE.Group();let complete=false;try{g.name="Near-street original facade relief";
  const normal={stone:[] as Trim[],metal:[] as Trim[]},merchant=hasMerchantPart(tile)?{stone:[] as Trim[],metal:[] as Trim[]}:undefined,carnegie=hasCarnegiePart(tile)?{stone:[] as Trim[],metal:[] as Trim[]}:undefined,budget=mobile?700:1700,radius=mobile?60:125;
  let suppressedCornices=0;
  const spent=()=>normal.stone.length+normal.metal.length+(merchant?.stone.length??0)+(merchant?.metal.length??0)+(carnegie?.stone.length??0)+(carnegie?.metal.length??0)+suppressedCornices;
  const sorted=tile.b.map(b=>({b,dist:Math.hypot((buildingBounds(b[5]).x1+buildingBounds(b[5]).x2)/2-focus.x,(buildingBounds(b[5]).z1+buildingBounds(b[5]).z2)/2-focus.z)})).sort((a,b)=>a.dist-b.dist);
  for(const {b,dist} of sorted){
    yield;
    if(dist>radius+50||spent()>budget)break;
    if(historicalCrownFor(tile,b)?.wholeSource)continue;
    const {stone,metal}=merchant&&merchantPart(tile,b)?merchant:carnegie&&carnegiePart(tile,b)?carnegie:normal;
    const [height,base,year,id,approx,poly]=b,y0=base/10,roofTop=originalRoofWallTop(b),y1=roofTop??(y0+height/10);if(approx||height<34)continue;
    const look=appearance(b),glass=look.material==="glass";
    const ring=poly[0];if(!ring||ring.length<6)continue;
    let area=0;
    for(let i=0;i<ring.length;i+=2){const j=(i+2)%ring.length;area+=ring[i]*ring[j+1]-ring[j]*ring[i+1]}
    const sign=area>0?1:-1;
    for(let i=0;i<ring.length;i+=2){
      if(charlesFrontage(tile,b,i/2))continue;
      const j=(i+2)%ring.length,ax=ring[i]/10,az=ring[i+1]/10,bx=ring[j]/10,bz=ring[j+1]/10;
      const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
      if(len<1.5||distanceToSegment(focus.x,focus.z,ax,az,bx,bz).distance>radius)continue;
      const nx=sign*dz/len,nz=-sign*dx/len,angle=-Math.atan2(dz,dx),edge={ax,az,tx:dx/len,tz:dz/len,nx,nz,length:len};
      if(space?.frontage(b,edge,.30)===false)continue;
      const arch=architecturePlan(b,i/2),layout=coarseFacadeLayout(b,len,i/2);
      const variant=year>0&&year<1920||id%3===0?1:0,openings=coarseOpenings(look.material,variant);
      const add=(target:Trim[],at:number,y:number,w:number,h:number,d:number,color:THREE.Color)=>{
        if(spent()>=budget||roofTop!==undefined&&y+h/2>roofTop+1e-7)return;
        const t=at/len;target.push({x:ax+dx*t+nx*d*.32,y,z:az+dz*t+nz*d*.32,w,h,d,angle,color})
      };
      const trimColor=new THREE.Color(...arch.trimTint).multiplyScalar(glass?.62:1);
      const steelColor=new THREE.Color(...arch.frameTint).multiplyScalar(.68);
      // Ground plinth, a taller first-floor lintel and shallow cornice.
      add(glass?metal:stone,len/2,y0+.32,len,.36,.16,trimColor);
      if(y1-y0>4.1)add(glass?metal:stone,len/2,y0+3.3,len,.18,.19,trimColor);
      if(y1-y0>7&&!glass){
        // Retain the original admission slot so suppressing the overlapping
        // source crown cannot change unrelated lower/neighbor relief.
        if(historicalCrownFor(tile,b)){if(spent()<budget)suppressedCornices++}
        else add(stone,len/2,y1-.18,len,.28,.27,trimColor);
      }
      // Modest, metrically scaled sills. Older masonry has stronger relief;
      // no invented signs/business names or reconstructed real facade claims.
      const floors=Math.min(glass?3:year>0&&year<1945?4:3,layout.floors),spacing=len/layout.columns,floorHeight=(height/10)/layout.floors;
      for(let floor=0;floor<floors;floor++){
        const row=ATLAS_BAYS-1-((floor+Math.round(layout.phaseV*ATLAS_BAYS))%ATLAS_BAYS);
        for(let k=0;k<layout.columns&&k<24;k++){
          const col=(k+Math.round(layout.phaseU*ATLAS_BAYS))%ATLAS_BAYS,opening=openings[row*ATLAS_BAYS+col];
          const y=y0+floor*floorHeight+(64-opening.y%64-opening.h)/64*floorHeight-.04,at=(k+.5)*spacing;
          if(y<y0+.20||y+.08>y1)continue;
          if(glass&&floor===0){add(metal,at,y+floorHeight*.40,.055,floorHeight*.70,.085,steelColor);continue;}
          if(!glass)add(stone,at,y,Math.min(spacing*.95,spacing*opening.w/64+.14),.08,.16,trimColor);
        }
      }
    }
  }
  for(const [batch,isMerchant,isCarnegie] of [[normal,false,false],...(merchant?[[merchant,true,false] as const]:[]),...(carnegie?[[carnegie,false,true] as const]:[])] as const)for(const [list,material,label] of [[batch.stone,m.rockTrim,"Measured-outline stone trim"],[batch.metal,m.darkTrim,"Measured-outline metal trim"]] as const){
    if(!list.length)continue;
    const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,list.length),o=new THREE.Object3D();
    for(let i=0;i<list.length;i++){const r=list[i];o.position.set(r.x,r.y,r.z);o.rotation.y=r.angle;o.scale.set(r.w,r.h,r.d);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);mesh.setColorAt(i,r.color);}
    mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.name=label;if(isMerchant){tagMerchantFallback(mesh);mesh.visible=!merchantActive}if(isCarnegie){tagCarnegieFallback(mesh);mesh.visible=!carnegieActive}g.add(mesh);
  }
  complete=true;return g;
  }finally{if(!complete)disposeUnpublished(g)}
}
