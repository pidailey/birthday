// A restrained scene-linear cinematic color response. The existing AgX/SDR
// and extended-filmic HDR output transforms still happen exactly once.
export const URBAN_GRADE={
  luma:[.2126,.7152,.0722] as const,
  shadowTint:[-.035,.004,.036] as const,
  warmTint:[.020,.003,-.022] as const,
  shadowToe:.045,
  desaturation:.040,
  maxInput:65504,
} as const;
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,Number.isFinite(v)?v:lo));
function smooth(a:number,b:number,x:number){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
const luminance=(rgb:readonly number[])=>rgb.reduce((n,v,i)=>n+v*URBAN_GRADE.luma[i],0);
// CPU reference for the shader, used to lock zero-strength parity, finite
// HDR values, unaltered bright emissives and black display invariants.
export function urbanGradeLinear(rgb:readonly [number,number,number],exposure:number,strength:number):[number,number,number]{
  const c=rgb.map(v=>clamp(v,0,URBAN_GRADE.maxInput)) as [number,number,number];
  const y=luminance(c),level=y*clamp(exposure,0,16),w=clamp(strength,0,1)*(1-smooth(2.5,6,level));
  if(!w||!y)return c;
  const shadow=1-smooth(.08,.55,level),warm=smooth(.42,1.6,level)*(1-smooth(2.2,4,level));
  const tinted=c.map((v,i)=>v*(1+w*(shadow*URBAN_GRADE.shadowTint[i]+warm*URBAN_GRADE.warmTint[i])));
  const scale=y/Math.max(luminance(tinted),.000001),sat=1-URBAN_GRADE.desaturation*w;
  // Preserve luminance before the tiny shadow-toe adjustment, no crushed
  // channels; black remains black and the highest HDR values are untouched.
  return tinted.map(v=>clamp((y+(v*scale-y)*sat)*(1-URBAN_GRADE.shadowToe*shadow*w),0,URBAN_GRADE.maxInput)) as [number,number,number];
}
