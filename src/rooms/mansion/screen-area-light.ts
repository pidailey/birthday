import {SCREEN} from "../auditorium/layout.ts";
import {cinemaWorld} from "./basement.ts";

// Three adjacent chord patches on the real curved panel. A band illuminates
// specular surfaces from its own finite area, not a point at screen centre.
export const SCREEN_PATCHES=Array.from({length:3},(_,i)=>{
 const arc=SCREEN.panelWidth/SCREEN.radius,theta=(1-i)*arc/3;
 const c=Math.cos(theta),s=Math.sin(theta),halfWidth=SCREEN.radius*Math.sin(arc/6);
 const p=cinemaWorld({x:SCREEN.apex+SCREEN.radius*(1-c),y:SCREEN.bottom+SCREEN.panelHeight*.5,z:SCREEN.z+SCREEN.radius*s});
 return {p,normal:[-s,0,-c] as [number,number,number],tangent:[c,0,-s] as [number,number,number],halfWidth,halfHeight:SCREEN.panelHeight/2};
});
