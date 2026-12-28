import * as THREE from "three";
import type {CityMaterials} from "./materials.ts";
import type {Tile,Building} from "./model.ts";
import {Batch,type Edge} from "./facade-architecture/batch.ts";
import {canonicalStorefrontPaint} from "./facade-architecture/storefront-paint.ts";
import {primaryStorefront} from "./facade-architecture/storefront-identity.ts";
import {originalRoofWallTop} from "./facade-architecture/original-roof-owner.ts";
import {historicalCrownFor} from "./historical-crown.ts";
import {merchantPart} from "./merchant-identity.ts";
import {carnegiePart} from "./landmarks/carnegie-identity.ts";
import {trackBatch,retireBatch} from "./retire.ts";

export function sourceFrontage(b:Building,edgeIndex:number):Edge|undefined {
  const ring=b[5][0],i=edgeIndex*2;
  if(!ring||i+1>=ring.length)return;
  let area=0;for(let k=0;k<ring.length;k+=2){const j=(k+2)%ring.length;area+=ring[k]*ring[j+1]-ring[j]*ring[k+1]}
  const j=(i+2)%ring.length,ax=ring[i]/10,az=ring[i+1]/10,dx=ring[j]/10-ax,dz=ring[j+1]/10-az,length=Math.hypot(dx,dz),sign=area>0?1:-1;
  if(!Number.isFinite(length)||length<5.4||length>120)return;
  const bottom=b[1]/10,top=originalRoofWallTop(b)??bottom+b[0]/10;
  return {ax,az,tx:dx/length,tz:dz/length,nx:sign*dz/length,nz:-sign*dx/length,length,clip:{bottom,top}};
}

/** One resident, camera-invariant group with at most three shared material
 * draws. Actual source-backed exceptions and blocked/party walls are omitted.
 * The set identifies precisely those panes/signs whose near renderer must
 * not duplicate. It is scoped to the resident tile, never a global cache. */
export function buildResidentStorefronts(tile:Tile,m:CityMaterials,clear:(b:Building,e:Edge,depth:number)=>boolean){
  const group=new THREE.Group();group.name="Canonical resident storefront panes";
  const owners=new Set<Building>(),lit=new Batch(1),glass=new Batch(1),shut=new Batch(2);
  for(const b of tile.b){
    const pick=primaryStorefront(tile,b);
    if(!pick||merchantPart(tile,b)||carnegiePart(tile,b)||historicalCrownFor(tile,b)?.wholeSource)continue;
    const e=sourceFrontage(b,pick.edgeIndex);if(!e||!clear(b,e,.48))continue;
    if(canonicalStorefrontPaint(b,e,pick.edgeIndex,pick.business,lit,glass,m.closeShutter?shut:undefined))owners.add(b);
  }
  try{
    for(const [batch,material,label] of [[lit,m.closeLit,"lit"],[glass,m.closeGlass,"glass"],[shut,m.closeShutter,"shutter"]] as const){
      const mesh=batch.mesh(material,"Resident shop "+label);if(mesh){mesh.receiveShadow=true;trackBatch(mesh);group.add(mesh)}
    }
  }catch(error){disposeResidentStorefronts(group);throw error}
  group.userData.storefronts=owners.size;
  return {group,owners};
}

/** A driver disposal listener must not strand the remaining optional cards. */
export function disposeResidentStorefronts(group:THREE.Group){
  group.removeFromParent();
  for(const mesh of [...group.children])if(mesh instanceof THREE.Mesh){
    try{retireBatch(mesh)}catch{try{mesh.dispose()}catch{/* continue retiring independent pages */}}
  }
  group.clear();
}
