import {DoubleSide,type Texture} from "three";
import {MeshStandardNodeMaterial} from "three/webgpu";
import {cameraViewMatrix,normalViewGeometry,positionWorld,time,vec4} from "three/tsl";
import {installPlanarSurface} from "../rooms/planar-surface.ts";

// Metre-scaled crossing wind waves. The normal is the analytic slope of a
// travelling three-component height field; crests do not slide as one image.
export function riverSurface(map:Texture){
 const m=new MeshStandardNodeMaterial({map,color:0x97b6bb,roughness:.215,metalness:0,side:DoubleSide});
 const x=positionWorld.x,z=positionWorld.z;
 const a=x.mul(2.8).add(z.mul(1.15)).sub(time.mul(1.7)).cos().mul(.024),
       b=x.mul(-4.1).add(z.mul(5.6)).sub(time.mul(2.4)).cos().mul(.010),
       c=x.mul(.92).add(z.mul(-1.5)).add(time.mul(.78)).cos().mul(.036);
 const sx=a.mul(2.8).sub(b.mul(4.1)).add(c.mul(.92)),sz=a.mul(1.15).add(b.mul(5.6)).sub(c.mul(1.5));
 m.normalNode=normalViewGeometry.add(cameraViewMatrix.mul(vec4(sx.negate(),0,sz.negate(),0)).xyz).normalize();
 installPlanarSurface(m,"river");return m;
}
