import {TILE,clamp,type Manifest,type BuildingCollision} from "./model.ts";
export type View={x:number;z:number;scale:number;horizontalScale?:number};
type Focus={x:number;z:number};
type Block={id:string;d:number;focus:Focus;held:boolean;extent?:BuildingCollision["bounds"];surfaces:BuildingCollision[]};

// Score projected footprint size with a soft horizontal frustum weight.
// Near and crossing tiles are retained independently of view direction:
// a player turning, looking up, or standing just outside a tile must not
// expose a suddenly simplified wall or strip of street.
function metrics(b:Block,view:View){
  const {x,z}=b.focus;
  const length=Math.hypot(view.x,view.z);
  const dxView=length>.15?view.x/length:0,dzView=length>.15?view.z/length:0;
  const fovScale=Math.max(.1,view.horizontalScale??view.scale);
  const facingWeight=(dx:number,dz:number,dist:number)=>{
    if(!dist||length<=.15)return 1;
    const forward=(dx*dxView+dz*dzView)/dist,side=Math.sqrt(Math.max(0,1-forward*forward));
    // Frustum-edge feather: shape has finite width and the head can turn.
    return .28+.72*clamp((forward-side*fovScale+.55)/.9,0,1);
  };
  let best=0,nearest=b.d;
  // Use actual footprint bounds. Buildings can project beyond their tile.
  const box=b.extent;
  const outside=box&&(x<box.x1-90||x>box.x2+90||z<box.z1-90||z>box.z2+90);
  if(!outside)for(const {bounds:r} of b.surfaces){
    const dx=clamp(x,r.x1,r.x2)-x,dz=clamp(z,r.z1,r.z2)-z;
    if(Math.abs(dx)>90||Math.abs(dz)>90)continue;
    const dist=Math.hypot(dx,dz);
    nearest=Math.min(nearest,dist);
    const span=clamp(Math.max(r.x2-r.x1,r.z2-r.z1),3,22);
    best=Math.max(best,Math.min(1,view.scale*span/(dist+3))*facingWeight(dx,dz,dist));
  }
  const tx=clamp(x,0,TILE)-x,tz=clamp(z,0,TILE)-z;
  const facing=(tx*dxView+tz*dzView)/Math.max(1,b.d);
  const priority=(b.d===0?5:nearest<=12?2:0)+best+15/(16+nearest)+facing*.22+(b.held?.24:0);
  return {nearest,priority};
}
export function detailPriority(b:Block,view:View){return metrics(b,view).priority}
export function visibleBlocks<T extends Block>(blocks:T[],view:View,compact:boolean){
  const reach=compact?48:72,limit=compact?2:4;
  const candidates=blocks.map(b=>({b,...metrics(b,view)})).filter(({b,nearest})=>nearest<reach+(b.held?12:0));
  candidates.sort((a,b)=>b.priority-a.priority||a.b.id.localeCompare(b.b.id));
  // An owner whose footprint extends beyond its tile still needs consideration.
  // Hard cap extra crossing tiles; malformed bounds cannot raise the budget.
  return candidates.filter(({nearest},i)=>i<limit||nearest<=12&&i<4).map(({b,priority})=>({...b,priority}));
}

// Keep current/crossing chunks safe, while giving already requested chunks a
// modest lead over similarly distant newcomers. No expanded residency radius,
// extra network requests or memory beyond the selected quality's tile limit.
export function stableTileResidency(m:Manifest,x:number,z:number,radius:number,limit:number,held:ReadonlySet<string>,view?:View){
  const cx=Math.floor(x/TILE),cz=Math.floor(z/TILE);
  const candidates:{id:string;cross:number;score:number}[]=[];
  for(let dz=-radius;dz<=radius;dz++)for(let dx=-radius;dx<=radius;dx++){
    const ix=cx+dx,iz=cz+dz,id=ix+","+iz;
    if(!m.tiles[id])continue;
    const ox=ix*TILE,oz=iz*TILE,near=Math.hypot(Math.max(0,ox-x,x-ox-TILE),Math.max(0,oz-z,z-oz-TILE));
    const cross=dx===0&&dz===0?2:near<=80?1:0;
    const vx=ox+TILE/2-x,vz=oz+TILE/2-z,distance=Math.hypot(vx,vz),vlen=view?Math.hypot(view.x,view.z):0;
    // Prefetch intact source tiles before their buildings occupy the screen.
    // Bias only the outer ring; pitch near vertical is deliberately neutral.
    // Crossing safety, previous-request hysteresis & the hard caps still win.
    let ahead=0;
    if(view&&vlen>.15&&distance>0&&cross===0){
      const forward=clamp((vx*view.x+vz*view.z)/(distance*vlen),-1,1);
      const side=Math.sqrt(Math.max(0,1-forward*forward));
      const projected=TILE*clamp(view.scale,.25,3)/Math.max(TILE,distance);
      ahead=clamp((forward-side*clamp(view.horizontalScale??view.scale,.2,3)+.35)/1.15,0,1)*clamp(projected*96,24,160);
    }
    const score=distance-ahead-(held.has(id)?64:0);
    candidates.push({id,cross,score});
  }
  return candidates.sort((a,b)=>b.cross-a.cross||a.score-b.score||a.id.localeCompare(b.id)).slice(0,limit).map(v=>v.id);
}

// A single monotonic scheduler shared by regular streaming ticks, quality
// selection, waitAt and asynchronous tile-load completions. Those forced
// calls may occur in the same animation frame.
export class DetailWorkBudget {
  private next=-Infinity;
  take(now:number,compact:boolean){
    if(!Number.isFinite(now)||now<this.next)return false;
    this.next=now+(compact?240:180);
    return true;
  }
  finish(now:number,compact:boolean){
    // A long synchronous build can itself overrun the interval. Do not then
    // start another one immediately in a queued load callback before a draw.
    this.next=Math.max(this.next,now+(compact?240:180));
  }
}
export function detailLight(mobile:boolean,compact:boolean,distance:number,previous?:boolean){
  return mobile||(compact&&(previous===true?distance>14:distance>24));
}
export function detailRefreshDistance(compact:boolean,distance:number){
  // Keep immediate geometry accurately centred. More peripheral detail
  // remains resident over a larger movement window instead of rebuilding
  // the whole block every dozen metres.
  return (compact?16:12)+Math.min(16,Math.max(0,distance-18)*.35);
}
type Work={id:string;priority:number;missing:boolean;dirty:boolean;drift:number;refreshAt:number};
export function orderedDetailWork<T extends Work>(work:T[]){
  return work.filter(v=>v.missing||v.dirty||v.drift>=v.refreshAt)
    .map(w=>({w,score:w.priority+(w.missing?2.5:w.dirty?1.5:Math.min(3,w.drift/w.refreshAt))}))
    .sort((a,b)=>b.score-a.score||a.w.id.localeCompare(b.w.id)).map(v=>v.w);
}
