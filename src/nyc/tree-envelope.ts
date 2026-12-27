/** Original illustrative crown form. A survey stem remains anchored. When
 * nearby walls force a small radial crown, permit a longer axis only if the
 * entire stretched envelope fits within an explicitly checked capsule. */
type Clear=(x:number,z:number,r:number)=>boolean;
export type CrownStretch={minor:number;major:number;angle:number};
const envelope=1.53;
export function expandCrownAxis(x:number,z:number,accepted:number,nominal:number,theta:number,clear:Clear):CrownStretch|null{
 if(!Number.isFinite(x+z+accepted+nominal+theta)||accepted<.28||nominal<accepted*1.35)return null;
 const minor=accepted*.88,cap=Math.min(nominal,accepted*1.8);
 for(const major of [cap,Math.min(cap,accepted*1.45)]){
  if(major*minor<accepted*accepted*1.16)continue;
  const a=major*envelope,b=minor*envelope,half=a-b;
  const steps=Math.max(1,Math.ceil(2*half/Math.min(.5,b*.5))),step=2*half/steps;
  // An ellipse is enclosed by its capsule of half-length a-b and radius b.
  // Inflating sampled disks by half their spacing covers that *entire*
  // capsule (triangle inequality), not merely its centreline samples. This
  // fails conservatively beside a wall, corner, or protected boundary.
  for(let k=0;k<4;k++){
   const angle=theta+k*Math.PI/4,dx=Math.cos(angle),dz=Math.sin(angle);
   let safe=true;
   for(let i=0;i<=steps;i++){
    const t=-half+step*i;
    if(!clear(x+dx*t,z+dz*t,b+step*.5)){safe=false;break}
   }
   if(safe)return {minor,major,angle};
  }
 }
 return null;
}
/** Stretch only the plan positions of branches, not physical stem radii or
 * leaf texture dimensions. The unscaled supporting root stays identical. */
export function stretchCrownPoint(x:number,z:number,cx:number,cz:number,shape?:CrownStretch){
 if(!shape)return {x,z};
 const dx=Math.cos(shape.angle),dz=Math.sin(shape.angle),t=((x-cx)*dx+(z-cz)*dz)*(shape.major/shape.minor-1);
 return {x:x+dx*t,z:z+dz*t};
}
