import {Color,Group,InstancedMesh,Matrix4,Object3D,SpotLight,Vector3} from "three";
import {SpotLightNode,type NodeBuilder} from "three/webgpu";
import {isCityExterior} from "./lighting-scope.ts";

// Original plausible photometric design, not a surveyed luminaire/IES match.
// The game's exposure is not calibrated in physical lux: retain explicit
// lumen/candela design values and a conservative scene intensity calibration.
export const STREET_LAMP_SCENE_SCALE=.095;
export type LampPoint=readonly[number,number,number];
export type StreetLampEmitter={readonly key:string;readonly source:LampPoint;readonly target:LampPoint;readonly upgraded:boolean;readonly poolIndex:number};
export type StreetLampScatterSource={readonly key:string;readonly position:LampPoint;readonly target:LampPoint;readonly color:readonly[number,number,number];readonly intensity:number;readonly outer:number;readonly penumbra:number;readonly range:number};
export type StreetLampPhotometry={readonly kelvin:number;readonly lumens:number;readonly outer:number;readonly penumbra:number;readonly candela:number;readonly sceneCandela:number;readonly range:number;readonly color:readonly[number,number,number]};
const clamp=(n:number,a=0,b=1)=>Math.max(a,Math.min(b,n));
const finitePoint=(p:readonly number[])=>p.length===3&&p.every(Number.isFinite);
const smooth=(x:number)=>{const n=clamp(x);return n*n*(3-2*n)};
function seed(s:string){let v=2166136261;for(let i=0;i<s.length;i++)v=Math.imul(v^s.charCodeAt(i),16777619);return (v>>>0)/4294967296}
// CIE xy Planckian locus approximation, converted from Y=1 XYZ to linear
// sRGB. Normalization preserves luminance across illustrative lamp CCTs.
export function streetLampColor(kelvin:number):readonly[number,number,number]{
  const t=clamp(Number.isFinite(kelvin)?kelvin:3500,2500,5000),t2=t*t,t3=t2*t;
  const x=t<=4000?-.2661239e9/t3-.2343580e6/t2+.8776956e3/t+.179910:-3.0258469e9/t3+2.1070379e6/t2+.2226347e3/t+.240390;
  const y=t<=4000?-.9549476*x*x*x-1.37418593*x*x+2.09137015*x-.16748867:3.0817580*x*x*x-5.87338670*x*x+3.75112997*x-.37001483;
  const X=x/y,Z=(1-x-y)/y;
  const rgb=[Math.max(0,3.2406*X-1.5372-.4986*Z),Math.max(0,-.9689*X+1.8758+.0415*Z),Math.max(0,.0557*X-.2040+1.0570*Z)] as const;
  const l=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];return [rgb[0]/l,rgb[1]/l,rgb[2]/l];
}
// Three r187 uses smoothstep(cosOuter, cosInner, angleCos) for SpotLight.
// Its exact azimuth-integrated solid angle equals the full inner cone plus
// half of the penumbral cosine interval. Flux divided by this gives cd.
export function streetLampSolidAngle(outer:number,penumbra:number){
  const a=clamp(outer,.05,Math.PI*.499),p=clamp(penumbra),co=Math.cos(a),ci=Math.cos(a*(1-p));return 2*Math.PI*(1-(co+ci)*.5);
}
export function streetLampPhotometry(e:Pick<StreetLampEmitter,"key"|"upgraded"|"source"|"target">):StreetLampPhotometry|null{
  if(!finitePoint(e.source)||!finitePoint(e.target)||!e.key)return null;
  const h=e.source[1]-e.target[1];if(h<2||h>18)return null;
  const s=seed(e.key),v=seed(e.key+"/flux"),kelvin=e.upgraded?3000+Math.round(s*750):2800+Math.round(s*1150);
  const lumens=e.upgraded?3800+Math.round(v*1500):2700+Math.round(v*1400),outer=e.upgraded?1.04:.97,penumbra=e.upgraded?.42:.46;
  const candela=lumens/streetLampSolidAngle(outer,penumbra),range=Math.min(36,h*3.55);
  return {kelvin,lumens,outer,penumbra,candela,sceneCandela:candela*STREET_LAMP_SCENE_SCALE,range,color:streetLampColor(kelvin)};
}
export function streetLampNightFactor(dayStrength:number){
  if(!Number.isFinite(dayStrength))return 0;
  const night=1-clamp(dayStrength/.45);return night*smooth((night-.22)/.16);
}
// r187 LightUtils.js distance attenuation: inverse square with a smooth
// fourth-power finite cutoff, analytic smooth angular spot penumbra.
// This is a controlled CPU mirror for photometric tests and evidence, not a
// separate gameplay draw pass or a claim of physically calibrated scene lux.
export function streetLampIncident(p:StreetLampPhotometry,source:LampPoint,target:LampPoint,receiver:LampPoint,normal:LampPoint,night=1){
  if(![source,target,receiver,normal].every(finitePoint)||!Number.isFinite(night))return 0;
  const d=[receiver[0]-source[0],receiver[1]-source[1],receiver[2]-source[2]],axis=[target[0]-source[0],target[1]-source[1],target[2]-source[2]];
  const r=Math.hypot(...d),a=Math.hypot(...axis),n=Math.hypot(...normal);if(r<1e-6||a<1e-6||n<1e-6||r>=p.range)return 0;
  const cos=d.reduce((v,x,k)=>v+x*axis[k],0)/(r*a),co=Math.cos(p.outer),ci=Math.cos(p.outer*(1-p.penumbra));
  const angular=smooth((cos-co)/Math.max(1e-7,ci-co)),distance=clamp(1-(r/p.range)**4)**2/Math.max(.01,r*r),facing=Math.max(0,-d.reduce((v,x,k)=>v+x*normal[k],0)/(r*n));
  return p.sceneCandela*angular*distance*facing*clamp(night);
}
// The same documented r187 SpotLightNode supplies normal/material-aware
// direct receiver lighting on both WebGPU and WebGPU's WebGL2 backend.
// House meshes and baked fixture/probe resources are not modified.
export class CityStreetSpotLight extends SpotLight {}
export class CityStreetSpotLightNode extends SpotLightNode{
  override setupDirect(builder:NodeBuilder){return isCityExterior(builder.object)?super.setupDirect(builder):undefined;}
}
CityStreetSpotLight.registerNode(CityStreetSpotLightNode);

type Registration={group:Object3D;pool:InstancedMesh;emitters:readonly StreetLampEmitter[];matrices:readonly Matrix4[]};
const registry=new WeakMap<Object3D,Registration>();
export function registerStreetLampGroup(group:Object3D,pool:InstancedMesh,emitters:readonly StreetLampEmitter[]){
  if(!pool.isInstancedMesh||pool.parent!==group||registry.has(group))return false;
  const seen=new Set<number>(),good:StreetLampEmitter[]=[],matrices:Matrix4[]=[];
  for(const e of emitters){
    if(!Number.isSafeInteger(e.poolIndex)||e.poolIndex<0||e.poolIndex>=pool.count||seen.has(e.poolIndex)||!streetLampPhotometry(e))continue;
    seen.add(e.poolIndex);good.push(Object.freeze({...e,source:Object.freeze([...e.source]) as LampPoint,target:Object.freeze([...e.target]) as LampPoint}));
    const matrix=new Matrix4();pool.getMatrixAt(e.poolIndex,matrix);matrices.push(matrix);
  }
  if(!good.length)return false;registry.set(group,{group,pool,emitters:good,matrices});return true;
}
const attached=(root:Object3D,node:Object3D)=>{for(let p:Object3D|null=node;p;p=p.parent)if(p===root)return true;return false};
const visibleAttached=(root:Object3D,node:Object3D)=>{for(let p:Object3D|null=node;p;p=p.parent){if(!p.visible)return false;if(p===root)return true}return false};
function idle(light:CityStreetSpotLight){light.intensity=0;light.position.set(0,10000,0);light.target.position.set(0,9999,0);light.distance=1;}
type Candidate={registration:Registration;emitter:StreetLampEmitter;original:Matrix4;source:LampPoint;target:LampPoint;photometry:StreetLampPhotometry;distance:number};
type Slot={light:CityStreetSpotLight;candidate:Candidate|null;amount:number};
function tuple(v:Vector3):LampPoint{return [v.x,v.y,v.z]}
export function streetLampSlotCount(mobile:boolean){return mobile?4:6}
export class StreetLampLighting{
  readonly group=new Group();
  private readonly slots:Slot[]=[];
  private lastScan=-Infinity;private disposed=false;private faults=0;private lastError="";
  constructor(privateRoot:Object3D,mobile:boolean){
    this.root=privateRoot;this.limit=streetLampSlotCount(mobile);this.group.name="Local city street-lamp direct receiver lights";
    // Daytime never allocates the light objects. Once night first requests
    // them, hold a fixed slot count across weather/streaming changes.
  }
  private readonly root:Object3D;private readonly limit:number;
  private fault(stage:string,error:unknown){this.faults++;this.lastError=`${stage}: ${error instanceof Error?error.message:String(error)}`.slice(0,180)}
  private writePool(pool:InstancedMesh,index:number,matrix:Matrix4){
    try{pool.setMatrixAt(index,matrix);pool.instanceMatrix.needsUpdate=true;return true}
    catch(error){
      this.fault("pool matrix",error);
      // Equivalent CPU write used by Three.setMatrixAt; avoids stranding a
      // live fallback pool if an instrumented wrapper throws. Validate exact
      // bounds before touching the still-attached instance owner.
      try{const a=pool.instanceMatrix.array,at=index*16;if(index<0||index>=pool.count||at+16>a.length)throw Error("Pool owner retired");
        for(let i=0;i<16;i++)a[at+i]=matrix.elements[i];pool.instanceMatrix.needsUpdate=true;return true;
      }catch(e){this.fault("pool matrix fallback",e);return false}
    }
  }
  private ensure(){
    if(this.slots.length)return;
    for(let i=0;i<this.limit;i++){
      const light=new CityStreetSpotLight(0xffffff,0,1,1,.4,2);light.name="City street-light receiver slot "+(i+1);light.userData.cityStreetReceiverOnly=true;
      light.castShadow=false;light.shadow.autoUpdate=false;light.target.name="Street-light ground aim";idle(light);
      this.group.add(light,light.target);this.slots.push({light,candidate:null,amount:0});
    }
    this.root.add(this.group);
  }
  private release(slot:Slot){
    const c=slot.candidate;
    slot.candidate=null;slot.amount=0;idle(slot.light);
    if(c&&attached(this.root,c.registration.pool))this.writePool(c.registration.pool,c.emitter.poolIndex,c.original);
  }
  private candidates(details:Iterable<Object3D|undefined>,focus:{x:number;z:number}){
    this.root.updateWorldMatrix(true,false);const inverse=this.root.matrixWorld.clone().invert(),out:Candidate[]=[],keys=new Set<string>();
    for(const detail of details){if(!detail||!visibleAttached(this.root,detail))continue;
      // Street detail is a direct resident tile detail child; do not traverse
      // thousands of newly admitted façade/roof meshes or retain old owners.
      for(const g of [detail,...detail.children]){
        const r=registry.get(g);if(!r||!visibleAttached(this.root,r.pool))continue;
        g.updateWorldMatrix(true,false);const m=inverse.clone().multiply(g.matrixWorld);
        for(const [i,e] of r.emitters.entries()){
          if(keys.has(e.key))continue;
          const source=tuple(new Vector3(...e.source).applyMatrix4(m)),target=tuple(new Vector3(...e.target).applyMatrix4(m)),p=streetLampPhotometry({...e,source,target});if(!p)continue;
          const distance=Math.hypot(focus.x-source[0],focus.z-source[2]);if(!Number.isFinite(distance)||distance>p.range+7)continue;
          keys.add(e.key);out.push({registration:r,emitter:e,original:r.matrices[i],source,target,photometry:p,distance});
        }
      }
    }
    return out.sort((a,b)=>a.distance-b.distance||a.emitter.key.localeCompare(b.emitter.key));
  }
  private assign(slot:Slot,c:Candidate){
    const pool=c.registration.pool;
    // Replace the artificial pool only for the *physical* source which
    // owns this slot. Scale to a non-singular infinitesimal plane rather
    // than introducing invalid inverse matrices or global material changes.
    const hidden=c.original.clone().scale(new Vector3(1e-6,1e-6,1));if(!this.writePool(pool,c.emitter.poolIndex,hidden))return;
    const {light}=slot,p=c.photometry;light.position.set(...c.source);light.target.position.set(...c.target);light.angle=p.outer;light.penumbra=p.penumbra;light.distance=p.range;
    const color=new Color().setRGB(...p.color);light.color.copy(color);light.intensity=0;slot.amount=0;slot.candidate=c;
  }
  update(details:Iterable<Object3D|undefined>,focus:{x:number;z:number},dayStrength:number,now:number,dt:number,enabled=true){
    if(this.disposed)return;
    const night=streetLampNightFactor(dayStrength);
    if(!enabled||night<=1e-5||![focus.x,focus.z,now,dt].every(Number.isFinite)){
      for(const s of this.slots)if(s.candidate)this.release(s);this.lastScan=-Infinity;return;
    }
    this.ensure();
    // Stale tile/scene ownership must turn off immediately even between
    // slower candidate scans. Do not write a detached/disposed instance.
    let stale=false;for(const s of this.slots)if(s.candidate&&!visibleAttached(this.root,s.candidate.registration.pool)){this.release(s);stale=true;}
    if(stale||now-this.lastScan>=160||now<this.lastScan){
      this.lastScan=now;const available=this.candidates(details,focus),byKey=new Map(available.map(c=>[c.emitter.key,c]));
      const nearest=available.slice(0,this.limit),edge=nearest.at(-1)?.distance??0,selected=new Map<string,Candidate>();
      // Keep a current source briefly near the selection boundary to avoid
      // flickering on slow walks. It must still be actually resident.
      for(const s of this.slots){const c=s.candidate,valid=c&&byKey.get(c.emitter.key);
        if(valid&&valid.registration===c?.registration&&valid.distance<=edge+3&&selected.size<this.limit)selected.set(valid.emitter.key,valid);
      }
      for(const c of nearest)if(selected.size<this.limit)selected.set(c.emitter.key,c);
      for(const s of this.slots){const prior=s.candidate,match=prior&&selected.get(prior.emitter.key);
        if(prior&&(!match||match.registration!==prior.registration))this.release(s);
        else if(match){s.candidate=match;selected.delete(match.emitter.key)}
      }
      for(const c of selected.values()){const free=this.slots.find(s=>!s.candidate);if(!free)break;this.assign(free,c)}
    }
    const fade=1-Math.exp(-clamp(dt,0,.1)*9);
    for(const s of this.slots)if(s.candidate){s.amount+=(night-s.amount)*fade;s.light.intensity=s.candidate.photometry.sceneCandela*s.amount;}
  }
  // Read-only physical descriptors for an independently owned participating
  // air effect. Transform to world scene coordinates, never duplicate or
  // retain the actual direct-light/pool objects in that consumer.
  activePhysicalSources():readonly StreetLampScatterSource[]{
    const out:StreetLampScatterSource[]=[];
    for(const s of this.slots){const c=s.candidate,l=s.light;if(!c||l.intensity<=0||!visibleAttached(this.root,c.registration.pool))continue;
      out.push({key:c.emitter.key,position:tuple(l.getWorldPosition(new Vector3())),target:tuple(l.target.getWorldPosition(new Vector3())),color:[l.color.r,l.color.g,l.color.b],intensity:l.intensity,outer:l.angle,penumbra:l.penumbra,range:l.distance});
    }return out;
  }
  status(){return {faults:this.faults,lastError:this.lastError,slots:this.slots.length,active:this.slots.filter(s=>s.candidate).length,lights:this.slots.map(s=>({key:s.candidate?.emitter.key??null,intensity:s.light.intensity,kelvin:s.candidate?.photometry.kelvin??null}))}}
  dispose(){
    if(this.disposed)return;this.disposed=true;
    const slots=this.slots.splice(0);
    try{for(const s of slots){
      if(s.candidate)this.release(s);
      for(const [label,operation] of [["light detach",()=>s.light.removeFromParent()],["target detach",()=>s.light.target.removeFromParent()],["light dispose",()=>s.light.dispose()]] as const){
        try{operation()}catch(error){this.fault(label,error)}
      }
    }}finally{try{this.group.removeFromParent()}catch(error){this.fault("light group detach",error)}}
  }
}
