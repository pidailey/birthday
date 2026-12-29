import type { Node } from "three/webgpu";
import { Fn, dot, smoothstep, vec3, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { opticalMipProfile } from "./optical-bloom-profile.ts";
import { DISPLAY_PHOTOMETRY as P, roomBloomProfile } from "./display-photometry.ts";

// One existing high-pass and five blur scales. On Ultra the normal buffer's
// unused alpha stores 2 + emitted peak: clear/background alpha (0..1) is dark.
// A matching bright reflection still blooms without a material-emission tag.
export function opticalBloom(
 color: Node<"vec4">, exposure:number, mobile:boolean, compact:boolean, emissionTag?:Node<"float">,
) {
 const profile=roomBloomProfile(exposure);
 const glow=bloom(color,mobile?P.bloomMobileStrength:P.bloomStrength,P.bloomRadius,profile.threshold);
 glow.smoothWidth.value=profile.knee;
 const weights=opticalMipProfile(P.bloomRadius,mobile || compact);
 for(let i=0;i<weights.length;i++)glow.bloomTintColors[i].setScalar(weights[i]);
 glow.setResolutionScale(mobile || compact ? .25 : .5);
 const extract=Fn(([input,threshold,knee]:[Node<"vec4">,Node<"float">,Node<"float">])=>{
   const rgb=input.rgb.clamp(0,P.maxLinear).toVar();
   const y=dot(rgb,vec3(...P.luma)).toVar();
   const peak=rgb.r.max(rgb.g).max(rgb.b).toVar();
   // Keep neutral diffuse white below the gate; don't erase saturated signage
   // simply because eyes are less sensitive to red and blue than to green.
   const level=y.add(peak.sub(y).mul(P.bloomChromaWeight)).toVar();
   const gate=smoothstep(threshold,threshold.add(knee),level);
   let weight=gate;
   if(emissionTag){
     const emitted=emissionTag.sub(P.bloomTagBase).clamp(0,P.bloomTagMax).min(peak).toVar();
     const start=threshold.mul(P.bloomEmitterFloor);
     const share=emitted.div(peak.max(.000001));
     const emitter=smoothstep(start,start.add(knee.mul(P.bloomEmitterKnee)),emitted)
       .mul(share).mul(P.bloomEmitterStrength);
     weight=gate.max(emitter); // never double-count fixtures that already passed
   }
   const shoulder=threshold.mul(mobile?P.bloomMobileShoulder:P.bloomShoulder).toVar();
   const over=level.sub(shoulder).max(0).toVar();
   const limited=shoulder.add(over.div(over.div(shoulder).add(1)));
   const gain=limited.div(level.max(.000001)).min(1);
   // Only scattered RGB is added. Source alpha isn't a quantity of light.
   return vec4(rgb.mul(weight).mul(gain),0);
 });
 glow.highPassFn=({input,threshold,smoothWidth})=>extract(input,threshold,smoothWidth);
 return glow;
}
