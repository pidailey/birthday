// Distances are metres. A single active physical plane is shared by compatible
// fragments; never reuse its image on a different floor or crossing façade.
export type PlanarKind="water"|"river"|"puddle"|"glass";
export const PLANAR={near:.085,pickMs:240,range:36,riverRange:115,glassRange:28,clipBias:.018} as const;
export function planarBudget(width:number,height:number,mobile:boolean){
 const cap=mobile?320:896,ratio=mobile?.35:.62;
 const w=Math.max(1,Number.isFinite(width)?width:1),h=Math.max(1,Number.isFinite(height)?height:1);
 const scale=Math.min(ratio,cap/Math.max(w,h));
 return {width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale)),interval:mobile?180:72};
}
// A negative score rejects hidden, near-vertical puddles and nonvertical panes.
export function planarScore(kind:PlanarKind,distance:number,ny:number,weight:number){
 const range=kind==="river"?PLANAR.riverRange:kind==="glass"?PLANAR.glassRange:PLANAR.range;
 if(!Number.isFinite(distance+ny+weight)||distance<=PLANAR.near||distance>range)return -1;
 if(kind==="glass"?Math.abs(ny)>.22:Math.abs(ny)<.97)return -1;
 return weight*(kind==="water"?1.5:kind==="puddle"?1.15:1)/(1+distance*.10);
}
