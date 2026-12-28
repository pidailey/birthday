// Pressed 12 mm EQ fader with two turned-over shoulders and a saddle finger
// rest. Native instancing and the 62 channel values/matrices stay unchanged.
import {BufferGeometry,Float32BufferAttribute} from "three";
export function faderCap(){
  // y,z cross-section, normalized to the existing 8 × 17 mm envelope.
  const profile=[[-1,-1],[1,-1],[1,.56],[.86,.86],[.58,1],[.34,.88],
    [0,.69],[-.34,.88],[-.58,1],[-.86,.86],[-1,.56]];
  const xs=[-.006,-.0052,.0052,.006],p:number[]=[],uv:number[]=[],idx:number[]=[];
  for(let i=0;i<xs.length;i++)for(const [y,z] of profile){
    const shoulder=i===0||i===xs.length-1?.90:1;
    p.push(xs[i],y*.004*shoulder,z*.0085*(z>0?shoulder:1));uv.push(xs[i]/.012+.5,y*.5+.5);
  }
  const N=profile.length;
  for(let i=1;i<xs.length;i++)for(let j=0;j<N;j++){
    const a=(i-1)*N+j,b=(i-1)*N+(j+1)%N;
    idx.push(a,b,b+N,a,b+N,a+N);
  }
  for(const i of [0,3]){
    const c=p.length/3;p.push(xs[i],0,0);uv.push(.5,.5);
    for(let j=0;j<N;j++){
      const a=i*N+j,b=i*N+(j+1)%N;
      if(i===0)idx.push(c,b,a);else idx.push(c,a,b);
    }
  }
  const g=new BufferGeometry();g.setAttribute("position",new Float32BufferAttribute(p,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
