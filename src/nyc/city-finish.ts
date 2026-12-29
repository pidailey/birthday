import {RepeatWrapping,SRGBColorSpace,type Texture} from "three";
import {MeshStandardNodeMaterial,type WebGPURenderer} from "three/webgpu";
import {attribute,float,mix,smoothstep,texture,uniform,uv,vec2,vec3,positionLocal,normalWorldGeometry,positionWorld,cameraPosition} from "three/tsl";

// Each baked quad is a complete bay. Its opening comes from the same physical
// sill, jamb and lintel as the recessed mesh. Filter thin trim at a distance.
export function cityFinish(){
  const m=new MeshStandardNodeMaterial(),night=uniform(0);
  const a=attribute("aperture","vec4"),finish=attribute("finishSeed","vec4"),p=uv();
  const edge=p.sub(a.xy).min(a.zw.sub(p));
  const d=edge.x.min(edge.y),aa=p.fwidth().max(.001);
  const blur=aa.x.max(aa.y).min(.14);
  const opening=smoothstep(blur.negate(),blur,d);
  const trim=smoothstep(blur.negate().sub(.035),blur.sub(.035),d);
  const q=p.sub(a.xy).div(a.zw.sub(a.xy).max(.001));
  const vertical=q.x.sub(.5).abs(),horizontal=q.y.sub(.53).abs();
  const bars=smoothstep(.012,blur.add(.025),vertical.min(horizontal));
  const glass=smoothstep(blur.negate().add(.024),blur.add(.024),d).mul(bars);
  // The recess shifts with the view direction, while masonry, sill and
  // mullions stay anchored to the outer wall. Collapse the fine lines below
  // a few pixels to avoid distant shimmer.
  const n=normalWorldGeometry,eye=cameraPosition.sub(positionWorld).normalize();
  const view=vec2(eye.xz.dot(n.zx.mul(vec2(1,-1))),eye.y);
  const inside=q.sub(view.div(eye.dot(n).abs().max(.3)).mul(.09));
  const reveal=inside.min(inside.oneMinus());
  const daylight=smoothstep(0,blur.add(.04),reveal.x.min(reveal.y));
  const blinds=smoothstep(finish.w.mul(.58).add(.38),finish.w.mul(.58).add(.43),inside.y);
  const weave=inside.y.mul(96).sin().mul(.055).mul(smoothstep(.01,.05,blur).oneMinus()).add(1);
  const window=mix(vec3(.03,.053,.075).mul(finish.w.add(.55)),vec3(.28,.255,.21).mul(weave),blinds)
    .mul(q.y.clamp(0,1).mul(.45).add(.7)).mul(daylight.mul(.79).add(.21));
  const frame=mix(vec3(.042,.038,.035),window,glass);
  const lit=smoothstep(.48,.51,finish.w).mul(night).mul(glass).mul(opening);
  m.emissiveNode=vec3(.86,.51,.24).mul(lit);
  m.roughnessNode=mix(float(.86),float(.19),glass.mul(opening));
  m.metalnessNode=glass.mul(opening).mul(.24);
  const ledge=smoothstep(.05,.08,a.y.sub(p.y)).mul(smoothstep(.07,.145,a.y.sub(p.y)).oneMinus())
    .mul(smoothstep(-.07,-.025,edge.x)).mul(smoothstep(.04,.12,blur).oneMinus());
  const wall=finish.rgb.mul(mix(float(1),float(1.45),trim)).mul(ledge.mul(.46).oneMinus());
  m.colorNode=mix(wall,frame,opening);
  m.name="Manhattan intermediate masonry and glazing";
  let map:Texture|undefined,disposed=false;
  async function enhance(renderer:WebGPURenderer){
    const {KTX2Loader}=await import("three/addons/loaders/KTX2Loader.js");
    if(disposed)return;
    const loader=new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
    try{
      const t=await loader.loadAsync(import.meta.env.BASE_URL+"nyc-data/textures/city-brick.ktx2");
      if(disposed){t.dispose();return}
      map=t;t.colorSpace=SRGBColorSpace;t.wrapS=t.wrapT=RepeatWrapping;t.anisotropy=4;t.needsUpdate=true;
      // Stable metric projection across bays. Desaturate the brick relief so
      // the authored masonry tint remains in control. Glass/stone stay plain.
      const masonry=smoothstep(.13,.18,finish.r.sub(finish.b));
      const coords=positionLocal.xz.dot(attribute("normal","vec3").zx.mul(vec2(1,-1)));
      const grain=texture(t,vec2(coords,positionLocal.y).div(2.8)).r.mul(1.75).add(.55).clamp(.52,1.48);
      m.colorNode=mix(wall.mul(mix(float(1),grain,masonry)),frame,opening);
      m.needsUpdate=true;
    }finally{loader.dispose()}
  }
  return {material:m,night,enhance,compressed:()=>!!map,dispose(){disposed=true;map?.dispose();m.dispose()}};
}
