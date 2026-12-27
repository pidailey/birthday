// Fresh original generic, fictional metric vehicles; no logos or plates.
export const kinds=["compact","suv","van","delivery","taxi"] as const;
export type Kind=typeof kinds[number];
export type LOD="near"|"mid";
export type Spec={length:number;width:number;height:number;wheelbase:number;radius:number;tire:number;deck:number};
const specs:Record<Kind,Spec>={
 compact:{length:4.15,width:1.78,height:1.48,wheelbase:2.57,radius:.30,tire:.19,deck:.89},
 suv:{length:4.72,width:1.96,height:1.82,wheelbase:2.84,radius:.36,tire:.24,deck:1.03},
 van:{length:5.18,width:2.04,height:2.19,wheelbase:3.19,radius:.34,tire:.22,deck:1.02},
 delivery:{length:6.48,width:2.35,height:3.08,wheelbase:3.82,radius:.43,tire:.25,deck:1.19},
 taxi:{length:4.76,width:1.88,height:1.53,wheelbase:2.83,radius:.32,tire:.21,deck:.94}
};
export const spec=(kind:Kind)=>specs[kind];
export const palette=[0x374857,0xaaaeb2,0x282c2d,0x6f3833,0x879086,0xc9c4b9] as const;
export function recipe(seed:number){const kind=kinds[seed%kinds.length];return {kind,color:kind==="taxi"?0xe7b428:palette[Math.floor(seed/kinds.length)%palette.length]}}
export function wheelAnchors(d:Spec){const out:{x:number;z:number}[]=[];for(const x of [-1,1])for(const z of [-1,1])out.push({x:x*(d.width/2-d.tire/2-.015),z:z*d.wheelbase/2});return out}
