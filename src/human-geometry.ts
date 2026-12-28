import * as THREE from "three";

/** Elliptic jaw, cheekbones, brow, rounded cranium. Front is +Z. */
export function headShape(mobile:boolean){
 const profile=[[-.50,0],[-.47,.22],[-.41,.30],[-.33,.38],[-.21,.435],[-.09,.49],[.04,.50],[.16,.485],
  [.28,.455],[.38,.38],[.45,.275],[.488,.128],[.50,0]];
 const g=new THREE.LatheGeometry(profile.map(([y,r])=>new THREE.Vector2(r,y)),mobile?14:24);
 const p=g.attributes.position;for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i),front=Math.max(0,z)*2;
  // Forehead and gently projecting brow; tuck in the temple and eye
  // sockets instead of leaving a perfectly spherical generic head.
  const cheek=.047*Math.exp(-(((y+.09)/.14)**2))*(1-Math.min(1,Math.abs(x)*2));
  const socket=.047*Math.exp(-(((y-.035)/.09)**2))*Math.exp(-(((Math.abs(x)-.20)/.17)**2));
  const jaw=.055*Math.exp(-(((y+.37)/.16)**2));
  p.setZ(i,z+front*(cheek-socket+jaw));
 }
 g.computeVertexNormals();return g;
}
export function shoeShape(mobile:boolean){
 // Rounded toe box at +Z, fitted heel, curved instep. Unit envelope is
 // unchanged from the old boot so the two-link foot contact stays exact.
 const profile=[[-.50,0,0,.35],[-.475,.30,.44,.41],[-.38,.43,.48,.39],[-.18,.45,.50,.40],
  [.03,.47,.43,.29],[.22,.49,.36,.21],[.36,.42,.31,.19],[.45,.30,.25,.19],[.50,0,0,.16]];
 const n=mobile?10:16,positions:number[]=[],indices:number[]=[];
 for(const [z,w,h,c] of profile)for(let i=0;i<n;i++){
  const a=2*Math.PI*i/n;positions.push(w*Math.cos(a),Math.max(-.5,c-.5+Math.sin(a)*h),z);
 }
 for(let k=1;k<profile.length;k++)for(let j=0;j<n;j++){
  const a=(k-1)*n+j,b=(k-1)*n+(j+1)%n,c=k*n+(j+1)%n,d=k*n+j;
  if(profile[k-1][1]>0)indices.push(a,b,c);if(profile[k][1]>0)indices.push(a,c,d);
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
