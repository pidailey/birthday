export type PracticalAirPoint=readonly[number,number,number];
/** Read-only descriptor of an actual, admitted, currently lit city receiver.
 * All positions and aim points are in the current scene's world metres;
 * intensity and linear RGB are the actual runtime photometric values.
 */
export type PracticalAirSource={readonly key:string;readonly position:PracticalAirPoint;readonly target:PracticalAirPoint;
 readonly color:PracticalAirPoint;readonly intensity:number;readonly outer:number;readonly penumbra:number;readonly range:number};
export type ActivePracticalAirSource={key:string;position:PracticalAirPoint;direction:PracticalAirPoint;
 color:PracticalAirPoint;intensity:number;cosOuter:number;cosInner:number;range:number};
export const PRACTICAL_AIR={slots:3,maxRange:36,nearEmitterM:.65,maxSourceSceneCandela:1000,
  maxSampleIrradiance:18,maxVisibleRadiance:.22,phaseG:.39,albedo:.83,minRangeM:2,eyeMargin:13} as const;
const P=PRACTICAL_AIR,clamp=(x:number,a=0,b=1)=>Math.max(a,Math.min(b,x));
const length=(a:PracticalAirPoint)=>Math.hypot(...a);
const finite=(p:PracticalAirPoint|undefined):p is PracticalAirPoint=>!!p&&p.length===3&&p.every(Number.isFinite);
const sub=(a:PracticalAirPoint,b:PracticalAirPoint):PracticalAirPoint=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a:PracticalAirPoint,b:PracticalAirPoint)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=(a:PracticalAirPoint):PracticalAirPoint=>{const n=length(a);return n>1e-8?[a[0]/n,a[1]/n,a[2]/n]:[0,0,0]};
const smooth=(e0:number,e1:number,v:number)=>{const t=clamp((v-e0)/Math.max(1e-6,e1-e0));return t*t*(3-2*t)};
/** Only actual exterior, active downward lamp descriptors qualify; nearest
 * already-resident sources share one bounded set. No inferred indoor lights.
 */
export function selectPracticalAir(sources:readonly PracticalAirSource[]|undefined,eye:PracticalAirPoint|undefined,exterior:boolean):ActivePracticalAirSource[]{
  if(!exterior||!finite(eye)||!sources?.length)return [];
  const slots:{source:ActivePracticalAirSource;distance:number}[]=[],seen=new Set<string>();
  for(const s of sources){
    if(!s.key||seen.has(s.key)||!finite(s.position)||!finite(s.target)||!finite(s.color)||
       s.color.some(x=>x<0||x>3)||!s.color.some(x=>x>0)||
       !Number.isFinite(s.intensity)||s.intensity<=0||s.intensity>P.maxSourceSceneCandela||
       !Number.isFinite(s.range)||s.range<P.minRangeM||s.range>P.maxRange||
       !Number.isFinite(s.outer)||s.outer<.05||s.outer>=Math.PI/2||
       !Number.isFinite(s.penumbra)||s.penumbra<0||s.penumbra>1)continue;
    const axis=sub(s.target,s.position),direction=unit(axis),distance=length(sub(s.position,eye));
    if(direction[1]>=-.2||distance>s.range+P.eyeMargin)continue;
    // Copy small numeric descriptors; no layer holds light/pool/mesh objects.
    const source:ActivePracticalAirSource={key:s.key,position:[...s.position],direction,color:[...s.color],
      intensity:s.intensity,cosOuter:Math.cos(s.outer),cosInner:Math.cos(s.outer*(1-s.penumbra)),range:s.range};
    slots.push({source,distance});seen.add(s.key);
  }
  return slots.sort((a,b)=>a.distance-b.distance||a.source.key.localeCompare(b.source.key)).slice(0,P.slots).map(x=>x.source);
}
export function practicalAirPhase(cosTheta:number){
  const c=clamp(Number.isFinite(cosTheta)?cosTheta:0,-1,1),g=P.phaseG;
  return (1-g*g)/(4*Math.PI*(1+g*g-2*g*c)**1.5);
}
/** Incident calibrated spot irradiance times the normalized HG scattering
 * lobe and aerosol albedo. Existing atmospheric transmittance/step length
 * integrates it; never add this as an unattenuated surface light.
 */
export function practicalAirSample(s:ActivePracticalAirSource,p:PracticalAirPoint,viewRay:PracticalAirPoint):PracticalAirPoint{
  if(!finite(p)||!finite(viewRay))return [0,0,0];
  const delta=sub(p,s.position),d=length(delta);
  if(d<1e-6||d>=s.range)return [0,0,0];
  const ray=unit(viewRay);if(length(ray)<.9)return [0,0,0];
  const incoming=unit(delta),cone=smooth(s.cosOuter,s.cosInner,dot(incoming,s.direction));
  const edge=(1-(d/s.range)**4)**2;
  const q=Math.min(P.maxSampleIrradiance,s.intensity*cone*edge/Math.max(d*d,P.nearEmitterM**2))*
    practicalAirPhase(-dot(incoming,ray))*P.albedo;
  return [s.color[0]*q,s.color[1]*q,s.color[2]*q];
}
