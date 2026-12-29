// Three's native five-mip pyramid blends symmetric weights by radius.
// Rebalance its energy toward a sharper core and faint long optical wing;
// total weighted intensity is unchanged, with no additional passes.
const factors=[1,.8,.6,.4,.2] as const;
export function opticalMipProfile(radius:number,mobile:boolean){
  const r=Math.max(0,Math.min(1,Number.isFinite(radius)?radius:0));
  const lobes=mobile?[1.05,1.03,.96,.95,1.02]:[1.16,1.04,.82,.90,1.17];
  let energy=0,adjusted=0;
  for(let i=0;i<factors.length;i++){
    const weight=factors[i]*(1-r)+(1.2-factors[i])*r;
    energy+=weight;adjusted+=weight*lobes[i];
  }
  return lobes.map(v=>v*energy/adjusted);
}
