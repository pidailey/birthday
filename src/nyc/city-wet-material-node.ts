import type {Material} from "three";
import type {MeshStandardNodeMaterial,Node} from "three/webgpu";
import {Fn,If,float,mix,positionWorld,smoothstep,uniform,renderGroup,materialColor,materialRoughness,vec2} from "three/tsl";
import {FACADE_PANE,facadePaneOpticsNode} from "./facade-pane-optics.ts";
import {CLADDING,FILM,WET_NORMAL_F0,type WetCladding} from "./city-wet-material-model.ts";

export function createFacadeWeather(){
  return {wet:uniform(0).setGroup(renderGroup),rain:uniform(0).setGroup(renderGroup)};
}
export type FacadeWeather=ReturnType<typeof createFacadeWeather>;
const owners=new WeakMap<Material,FacadeWeather>();
export function registerFacadeWeather(owner:Material,state:FacadeWeather){
  if(!owners.has(owner))owner.addEventListener("dispose",()=>owners.delete(owner));
  owners.set(owner,state);
}
export function setFacadeWeather(owner:Material,wet:number,rain:number){
  const state=owners.get(owner),sat=(x:number)=>Math.min(1,Math.max(0,Number.isFinite(x)?x:0));
  if(state){state.wet.value=sat(wet);state.rain.value=sat(rain);}
}
export function facadeWetCoverageNode(state:FacadeWeather,kind:WetCladding){
  const p=CLADDING[kind];
  return Fn(()=>{
    const result=float(0).toVar();
    // Identical dry material values; no runoff work while completely dry.
    If(state.wet.greaterThan(FILM.wetStart).or(state.rain.greaterThan(0)),()=>{
      const w=smoothstep(FILM.wetStart,FILM.wetFull,state.wet),amount=w.oneMinus().mul(state.rain.mul(.28).oneMinus()).oneMinus();
      const runoff=positionWorld.x.mul(6.31).add(positionWorld.z.mul(4.17))
        .add(positionWorld.y.mul(.31).add(positionWorld.x.mul(.17)).sin().mul(.57)).sin().mul(.5).add(.5);
      const patches=positionWorld.x.mul(1.37).sub(positionWorld.z.mul(1.83)).add(positionWorld.y.mul(.24)).sin().mul(.5).add(.5);
      result.assign(amount.mul(p.uptake).mul(mix(float(1),runoff.mul(.42).add(patches.mul(.20)).add(.38),p.drain)).clamp(0,1));
    });return result;
  })();
}
const installed=new WeakSet<MeshStandardNodeMaterial>();
/** Preserve source maps and existing custom color/roughness graphs. On a
 * mixed coarse atlas only masonry receives porous darkening; glass has a
 * nonporous film and small irregular specular broadening.
 */
export function installExteriorFilm(m:MeshStandardNodeMaterial,state:FacadeWeather,kind:WetCladding,pane?:Node<"float">){
  if(installed.has(m))return;
  installed.add(m);
  const coverage=facadeWetCoverageNode(state,kind),p=CLADDING[kind];
  const color=(m.colorNode as Node<"vec3">|null)??materialColor.rgb;
  const rough=(m.roughnessNode as Node<"float">|null)??materialRoughness;
  const wallRough=rough.mul(mix(float(1),float(p.roughScale),coverage));
  if(!pane&&kind!=="glass"){
    m.colorNode=color.mul(coverage.mul(p.darken).oneMinus());m.roughnessNode=wallRough;
    m.userData.originalWeatherFilm=kind;return;
  }
  const wetGlass=kind==="glass"?coverage:facadeWetCoverageNode(state,"glass");
  const glassRough=rough.add(rough.oneMinus().mul(.11).mul(wetGlass)).min(1);
  const mask=pane??float(kind==="glass"?1:0);
  m.colorNode=color.mul(coverage.mul(p.darken).mul(mask.oneMinus()).oneMinus());
  m.roughnessNode=mix(wallRough,glassRough,mask);
  m.userData.originalWeatherFilm=kind;
}
function reflection(na:number,ca:Node<"float">,nb:number,cb:Node<"float">){
  const s=ca.mul(na).sub(cb.mul(nb)).div(ca.mul(na).add(cb.mul(nb))).toVar();
  const p=ca.mul(nb).sub(cb.mul(na)).div(ca.mul(nb).add(cb.mul(na))).toVar();
  return [s.mul(s),p.mul(p)] as const;
}
function stack(a:Node<"float">,b:Node<"float">){return a.add(a.oneMinus().pow(2).mul(b).div(a.mul(b).oneMinus().max(1e-7)))}
export function wetFacadePaneNode(viewCos:Node<"float">,coating:Node<"float">,coverage:Node<"float">){
  const P=FACADE_PANE,water=FILM.waterIor,dry=facadePaneOpticsNode(viewCos,coating);
  const pair=Fn(()=>{
    const out=vec2(dry.relativeTransmission,dry.effectiveIor).toVar();
    If(coverage.greaterThan(0),()=>{
      const c=viewCos.abs().clamp(0,1).toVar(),coat=coating.clamp(0,1).toVar();
      const q=c.mul(c).oneMinus(),cw=q.div(water*water).oneMinus().sqrt().toVar(),cg=q.div(P.ior*P.ior).oneMinus().sqrt().toVar();
      const a=reflection(1,c,water,cw),b=reflection(water,cw,P.ior,cg),d=reflection(P.ior,cg,1,c);
      const wetR=stack(a[0],stack(b[0],d[0])).add(stack(a[1],stack(b[1],d[1]))).mul(.5).toVar();
      const r=wetR.add(wetR.oneMinus().mul(coat).mul(P.coatingReflection));
      const f0=((P.ior-1)/(P.ior+1))**2,slab=2*f0/(1+f0);
      const dryNormal=coat.mul((1-slab)*P.coatingReflection).add(slab);
      const wetNormal=coat.mul((1-WET_NORMAL_F0)*P.coatingReflection).add(WET_NORMAL_F0);
      const loss=coat.mul(P.coatedAbsorption).add(P.normalAbsorption);
      const trans=r.oneMinus().mul(loss.div(cg).oneMinus()).mul(float(FILM.waterAbsorption).div(cw).oneMinus());
      const relative=trans.div(dryNormal.oneMinus().mul(loss.oneMinus()));
      const root=mix(dryNormal,wetNormal,coverage).sqrt().toVar();
      out.assign(vec2(mix(dry.relativeTransmission,relative,coverage),root.add(1).div(root.oneMinus())));
    });return out;
  })().toVar();
  return {relativeTransmission:pair.x,effectiveIor:pair.y};
}
export function projectedPaneShiftNode(viewCos:Node<"float">,coverage:Node<"float">){
  const c=viewCos.abs().clamp(0,1),q=c.mul(c).oneMinus(),g=FACADE_PANE.ior,n=FILM.waterIor;
  const slab=c.div(q.div(g*g).oneMinus().sqrt().mul(g)).oneMinus().mul(FILM.glassM);
  const water=c.div(q.div(n*n).oneMinus().sqrt().mul(n)).oneMinus().mul(FILM.waterM).mul(coverage);
  return slab.add(water).div(FILM.nominalPaneHeightM).min(FILM.maxShift);
}
