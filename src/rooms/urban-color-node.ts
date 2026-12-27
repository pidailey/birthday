import type {Node} from "three/webgpu";
import {Fn,If,dot,smoothstep,vec3} from "three/tsl";
import {URBAN_GRADE as P} from "./urban-color-grade.ts";

// The uniform is renderer-local. One bounded arithmetic branch inside the
// existing output transform; no LUT image, separate pass or render target.
export const applyUrbanGrade=Fn(([input,exposure,strength]:[Node<"vec3">,Node<"float">,Node<"float">])=>{
  const color=input.toVar();
  If(strength.greaterThan(.000001),()=>{
    const y=dot(color,vec3(...P.luma)).toVar(),level=y.mul(exposure).toVar();
    const w=strength.mul(smoothstep(2.5,6,level).oneMinus()).toVar();
    If(w.greaterThan(.000001).and(y.greaterThan(0)),()=>{
      const shadow=smoothstep(.08,.55,level).oneMinus().toVar();
      const warm=smoothstep(.42,1.6,level).mul(smoothstep(2.2,4,level).oneMinus());
      const tint=vec3(1).add(vec3(...P.shadowTint).mul(shadow).add(vec3(...P.warmTint).mul(warm)).mul(w));
      const tinted=color.mul(tint).toVar();
      const neutral=tinted.mul(y.div(dot(tinted,vec3(...P.luma)).max(.000001)));
      const sat=w.mul(-P.desaturation).add(1);
      const toe=shadow.mul(w).mul(-P.shadowToe).add(1);
      color.assign(vec3(y).add(neutral.sub(vec3(y)).mul(sat)).mul(toe).clamp(0,P.maxInput));
    });
  });
  return color;
});
