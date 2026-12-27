// Shared horizontal metric geometry for clearance checks. All inputs are
// finite metre coordinates; source rings retain their decimetre precision.
export type XZ={x:number;z:number};
const EPS=1e-8;
const cross=(a:XZ,b:XZ,c:XZ)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
export function pointSegmentDistance(p:XZ,a:XZ,b:XZ){
  const x=b.x-a.x,z=b.z-a.z,d=x*x+z*z,at=d?Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/d)):0;
  return Math.hypot(p.x-a.x-x*at,p.z-a.z-z*at);
}
export function segmentsTouch(a:XZ,b:XZ,c:XZ,d:XZ){
  if(Math.max(a.x,b.x)+EPS<Math.min(c.x,d.x)||Math.max(c.x,d.x)+EPS<Math.min(a.x,b.x)||
     Math.max(a.z,b.z)+EPS<Math.min(c.z,d.z)||Math.max(c.z,d.z)+EPS<Math.min(a.z,b.z))return false;
  const v=cross(a,b,c),w=cross(a,b,d),x=cross(c,d,a),y=cross(c,d,b);
  return (v<=EPS&&w>=-EPS||w<=EPS&&v>=-EPS)&&(x<=EPS&&y>=-EPS||y<=EPS&&x>=-EPS);
}
export function segmentDistance(a:XZ,b:XZ,c:XZ,d:XZ){
  return segmentsTouch(a,b,c,d)?0:Math.min(pointSegmentDistance(c,a,b),pointSegmentDistance(d,a,b),
      pointSegmentDistance(a,c,d),pointSegmentDistance(b,c,d));
}
export function insideMetricRing(r:readonly XZ[],p:XZ){
  let inside=false;
  for(let i=0,j=r.length-1;i<r.length;j=i++){
    const a=r[i],b=r[j];
    if((a.z>p.z)!==(b.z>p.z)&&p.x<(b.x-a.x)*(p.z-a.z)/(b.z-a.z)+a.x)inside=!inside;
  }
  return inside;
}
export function ringEdges(r:readonly XZ[],visit:(a:XZ,b:XZ)=>boolean){
  for(let i=0,j=r.length-1;i<r.length;j=i++)if(visit(r[j],r[i]))return true;
  return false;
}
export function ringTouchesRing(a:readonly XZ[],b:readonly XZ[]){
  return ringEdges(a,(u,v)=>ringEdges(b,(x,z)=>segmentsTouch(u,v,x,z)));
}
