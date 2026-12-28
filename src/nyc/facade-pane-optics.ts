import type {Node} from "three/webgpu";
import {float} from "three/tsl";

// Original architectural-glass proxy, not a material survey. Real optical
// index is close to architectural soda-lime vision glass; the additional
// layer is an illustrative, modest solar-control reflectance and absorption.
// Opaque near panes use an equivalent single specular lobe. Never use real
// framebuffer transmission through the coarse solid building behind them.
export const FACADE_PANE={ior:1.52,normalAbsorption:.018,coatedAbsorption:.018,coatingReflection:.026} as const;
const P=FACADE_PANE;
const interfaceF0=((P.ior-1)/(P.ior+1))**2;
const slabF0=2*interfaceF0/(1+interfaceF0);
const unit=(v:number)=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));

// CPU optical reference; follows the same two-interface Fresnel summation as
// the House glass. The absorption is an illustrative bounded thin-sheet loss.
export function facadePaneOptics(viewCos:number,coating:number){
  const c=unit(Math.abs(viewCos)),coat=unit(coating),ct=Math.sqrt(1-(1-c*c)/(P.ior*P.ior));
  const rs=(c-P.ior*ct)/(c+P.ior*ct),rp=(c*P.ior-ct)/(c*P.ior+ct);
  const f=.5*(rs*rs+rp*rp),slab=2*f/(1+f);
  const reflected=slab+(1-slab)*coat*P.coatingReflection;
  const normalReflectance=slabF0+(1-slabF0)*coat*P.coatingReflection;
  const absorption=P.normalAbsorption+coat*P.coatedAbsorption;
  const transmitted=(1-reflected)*(1-absorption/ct);
  const normalTransmission=(1-normalReflectance)*(1-absorption);
  // Three r187 computes dielectric F0 as ((ior-1)/(ior+1))^2. This
  // effective *one-lobe* index represents both interfaces at normal
  // incidence; it is not a claimed physical refractive index of the pane.
  const root=Math.sqrt(normalReflectance);
  return {reflected,transmitted,relativeTransmission:unit(transmitted/normalTransmission),normalReflectance,
    effectiveIor:(1+root)/(1-root)};
}

export function facadePaneOpticsNode(viewCos:Node<"float">,coating:Node<"float">){
  const c=viewCos.abs().clamp(0,1).toVar(),coat=coating.clamp(0,1).toVar();
  const ct=c.mul(c).oneMinus().div(P.ior*P.ior).oneMinus().sqrt().toVar();
  const rs=c.sub(ct.mul(P.ior)).div(c.add(ct.mul(P.ior))).toVar();
  const rp=c.mul(P.ior).sub(ct).div(c.mul(P.ior).add(ct)).toVar();
  const f=rs.mul(rs).add(rp.mul(rp)).mul(.5).toVar(),slab=f.mul(2).div(f.add(1)).toVar();
  const reflected=slab.add(slab.oneMinus().mul(coat).mul(P.coatingReflection));
  const normalReflectance=coat.mul((1-slabF0)*P.coatingReflection).add(slabF0).toVar();
  const absorption=coat.mul(P.coatedAbsorption).add(P.normalAbsorption).toVar();
  const transmission=reflected.oneMinus().mul(absorption.div(ct).oneMinus());
  const normalTransmission=normalReflectance.oneMinus().mul(absorption.oneMinus());
  const root=normalReflectance.sqrt().toVar();
  return {relativeTransmission:transmission.div(normalTransmission).clamp(0,1),
    effectiveIor:root.add(1).div(float(1).sub(root))};
}
