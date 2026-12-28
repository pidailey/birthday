import {SUITES,UPPER} from "./layout.ts";
import {ORIGINAL_ROOM,LEGACY_HEIGHT} from "./legacy-room/layout.ts";
export type HousePracticalRole="desk"|"bed";
type RGB=readonly[number,number,number];
export type PracticalReceiverBounds={min:RGB;max:RGB;room:string};
type Profile={kelvin:number;oldHex:number;sceneCd:number;range:number;sourceY:number;shadeBottom:number;shadeHeight:number;bottomRadius:number;topRadius:number;linenTransmission:number};
// Actual moving runtime lamp-kit dimensions, not real-world fixture surveys.
// Scene candela preserves the original authored dimmer output, not a claimed
// laboratory measurement. These lamps do not enter the immutable House bake.
export const HOUSE_PRACTICAL={
  desk:{kelvin:3100,oldHex:16761466,sceneCd:3.2,range:3.6,sourceY:1.15,shadeBottom:.78+.35,shadeHeight:.15,bottomRadius:.12,topRadius:.085,linenTransmission:.62},
  bed:{kelvin:2700,oldHex:16760688,sceneCd:2.4,range:3.6,sourceY:.295,shadeBottom:.27,shadeHeight:.2,bottomRadius:.14,topRadius:.1,linenTransmission:.48}
} as const satisfies Record<HousePracticalRole,Profile>;
export const HOUSE_PRACTICAL_PENUMBRA=.065,RECEIVER_EDGE={outer:-.18,inner:-.02} as const;
const sat=(x:number|boolean)=>Math.min(1,Math.max(0,typeof x==="boolean"?Number(x):Number.isFinite(x)?x:0));
const smooth=(a:number,b:number,x:number)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)};
export const photopic=(rgb:RGB)=>.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
const srgb=(v:number)=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
export function authoredLinearRGB(hex:number):RGB{return [srgb((hex>>16&255)/255),srgb((hex>>8&255)/255),srgb((hex&255)/255)]}
const normalizeY=(rgb:RGB,Y:number):RGB=>{const l=Math.max(1e-10,photopic(rgb));return rgb.map(x=>x*Y/l) as unknown as RGB};

// CIE xy Planckian-locus approximation in the 2500–5000K fixture interval,
// XYZ to linear sRGB. Normalize photopic energy, not channel maxima.
export function housePracticalWhite(kelvin:number):RGB{
  const t=Math.min(5000,Math.max(2500,Number.isFinite(kelvin)?kelvin:3100)),t2=t*t,t3=t2*t;
  const x=t<=4000?-.2661239e9/t3-.2343580e6/t2+.8776956e3/t+.179910:
    -3.0258469e9/t3+2.1070379e6/t2+.2226347e3/t+.240390;
  const y=t<=4000?-.9549476*x*x*x-1.37418593*x*x+2.09137015*x-.16748867:
    3.0817580*x*x*x-5.87338670*x*x+3.75112997*x-.37001483;
  const X=x/y,Z=(1-x-y)/y;
  return normalizeY([Math.max(0,3.2406*X-1.5372-.4986*Z),Math.max(0,-.9689*X+1.8758+.0415*Z),Math.max(0,.0557*X-.2040+1.0570*Z)],1);
}
export const HOUSE_ROOM_CCT={L1:{desk:3100,bed:2700},L2:{desk:3350,bed:2800},
  L3:{desk:3000,bed:2550},L4:{desk:3450,bed:2900},L5:{desk:3200,bed:2750}} as const;
export function housePracticalTemperature(role:HousePracticalRole,room?:string){
  return HOUSE_ROOM_CCT[room as keyof typeof HOUSE_ROOM_CCT]?.[role]??HOUSE_PRACTICAL[role].kelvin;
}
export function housePracticalColor(role:HousePracticalRole,room?:string):RGB{
  const p=HOUSE_PRACTICAL[role];
  return normalizeY(housePracticalWhite(housePracticalTemperature(role,room)),photopic(authoredLinearRGB(p.oldHex)));
}
export function housePracticalPower(role:HousePracticalRole,level:number|boolean,brightness:number){
  return HOUSE_PRACTICAL[role].sceneCd*sat(level)*(.5+.5*sat(brightness));
}
/** Calculate directions which genuinely reach the top or bottom openings of
 * the existing tapered shade rather than cross its linen side. Soft edge
 * accounts for finite bulb and diffuser; normalize the angular integral to
 * preserve the original authored outgoing photopic power.
 */
export function houseShadeParams(role:HousePracticalRole){
  const p=HOUSE_PRACTICAL[role],bottom=p.sourceY-p.shadeBottom,top=p.shadeBottom+p.shadeHeight-p.sourceY;
  const bottomCos=bottom/Math.hypot(bottom,p.bottomRadius),topCos=top/Math.hypot(top,p.topRadius);
  const open=(2-bottomCos-topCos)/2,side=p.linenTransmission,mean=side+(1-side)*open;
  return {bottomCos,topCos,side,mean,penumbra:HOUSE_PRACTICAL_PENUMBRA};
}
export function houseShadeGain(role:HousePracticalRole,outgoingCosY:number){
  const {bottomCos,topCos,side,mean,penumbra}=houseShadeParams(role),y=Number.isFinite(outgoingCosY)?Math.max(-1,Math.min(1,outgoingCosY)):0;
  const open=Math.max(smooth(topCos-penumbra,topCos+penumbra,y),smooth(bottomCos-penumbra,bottomCos+penumbra,-y));
  return (side+(1-side)*open)/mean;
}
export function housePracticalIncident(role:HousePracticalRole,distance:number,outgoingCosY:number,level=1,brightness=1){
  const r=HOUSE_PRACTICAL[role].range;if(!Number.isFinite(distance)||distance<=0||distance>=r)return 0;
  return housePracticalPower(role,level,brightness)*houseShadeGain(role,outgoingCosY)*(1-(distance/r)**4)**2/Math.max(.01,distance*distance);
}
/** This movable rig follows the existing active L1–L5 device placement.
 * Keep its unshadowed native light at its receiving room, without adding
 * lamp shadows or light leaks into the city / another floor.
 */
export function housePracticalReceiverBounds(position:RGB):PracticalReceiverBounds|null{
  if(position.length!==3||!position.every(Number.isFinite))return null;
  const [x,y,z]=position;
  const within=(p:{x1:number;x2:number;z1:number;z2:number})=>x>=p.x1&&x<=p.x2&&z>=p.z1&&z<=p.z2;
  if(y>=0&&y<=LEGACY_HEIGHT&&within(ORIGINAL_ROOM))return {room:"L1",min:[ORIGINAL_ROOM.x1,0,ORIGINAL_ROOM.z1],max:[ORIGINAL_ROOM.x2,LEGACY_HEIGHT,ORIGINAL_ROOM.z2]};
  if(y>=UPPER&&y<=8.7){
    const s=SUITES.find(within);if(s)return {room:s.id,min:[s.x1,UPPER,s.z1],max:[s.x2,8.7,s.z2]};
  }
  return null;
}
export function houseReceiverGain(bounds:PracticalReceiverBounds|null,p:RGB){
  if(!bounds||!p.every(Number.isFinite))return 0;
  const d=Math.min(...p.map((v,i)=>Math.min(v-bounds.min[i],bounds.max[i]-v)));
  return smooth(RECEIVER_EDGE.outer,RECEIVER_EDGE.inner,d);
}
// Visual bulbs and lit fabric share the direct fixture chromaticity while
// keeping their existing local brightness curves and off-state substrate.
export function housePracticalEmission(role:HousePracticalRole,authored:RGB,gain:number,power:number|boolean=1,room?:string):RGB{
  const white=housePracticalWhite(housePracticalTemperature(role,room)),illuminated=normalizeY([
    authored[0]*white[0],authored[1]*white[1],authored[2]*white[2]],photopic(authored));
  const t=sat(power),g=Number.isFinite(gain)?Math.max(0,gain):0;
  return authored.map((v,i)=>(v+(illuminated[i]-v)*t)*g) as unknown as RGB;
}
