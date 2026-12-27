import {TILE,clamp,type BuildingCollision} from "./model.ts";
export type View={x:number;z:number;scale:number};
type Focus={x:number;z:number};
type Block={id:string;d:number;focus:Focus;held:boolean;surfaces:BuildingCollision[]};

// An angular-size proxy discounts peripheral blocks and short façades.
// Always retain the immediate crossing, even if the player looks back.
export function detailPriority(b:Block,view:View){
  const {x,z}=b.focus;
  let best=0;
  for(const {bounds:r} of b.surfaces){
    const dx=clamp(x,r.x1,r.x2)-x,dz=clamp(z,r.z1,r.z2)-z;
    if(Math.abs(dx)>90||Math.abs(dz)>90)continue;
    const dist=Math.hypot(dx,dz),front=(dx*view.x+dz*view.z)/Math.max(.1,dist);
    const span=clamp(Math.max(r.x2-r.x1,r.z2-r.z1),3,22);
    best=Math.max(best,Math.min(1,view.scale*span/(dist+3))*(.4+.6*clamp(front+.15,0,1)));
  }
  const tx=clamp(x,0,TILE)-x,tz=clamp(z,0,TILE)-z;
  const facing=(tx*view.x+tz*view.z)/Math.max(1,b.d);
  return (b.d===0?5:b.d<=12?2:0)+best+15/(16+b.d)+facing*.22+(b.held?.24:0);
}
export function visibleBlocks<T extends Block>(blocks:T[],view:View,compact:boolean){
  const reach=compact?48:72;
  const candidates=blocks.filter(b=>b.d<reach+(b.held?12:0)).map(b=>({b,weight:detailPriority(b,view)}));
  candidates.sort((a,b)=>b.weight-a.weight||a.b.id.localeCompare(b.b.id));
  const limit=compact?2:4;
  return candidates.filter(({b},i)=>i<limit||b.d<=12).map(v=>v.b);
}
