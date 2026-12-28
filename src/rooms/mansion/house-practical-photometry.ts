import {PointLight,Vector3,type Material,type MeshStandardMaterial,type Color} from "three";
import {PointLightNode,type NodeBuilder,type NodeFrame,type Node} from "three/webgpu";
import {cameraViewMatrix,uniform,renderGroup,positionWorld,vec3,vec4,float,min,smoothstep,mix} from "three/tsl";
import {isCityExterior} from "../../nyc/lighting-scope.ts";
import {scatterMaterial} from "./thin-scatter.ts";
import {HOUSE_PRACTICAL,housePracticalColor,housePracticalPower,houseShadeParams,housePracticalReceiverBounds,
  housePracticalEmission,authoredLinearRGB,RECEIVER_EDGE,type HousePracticalRole,type PracticalReceiverBounds} from "./house-practical-photometry-model.ts";

export class HousePracticalPointLight extends PointLight {}
function roleOf(light:PointLight|null):HousePracticalRole|undefined{
  const role=light?.userData.housePracticalRole;
  return role==="desk"||role==="bed"?role:undefined;
}
export class HousePracticalPointLightNode extends PointLightNode{
  private readonly low=uniform(new Vector3()).setGroup(renderGroup);
  private readonly high=uniform(new Vector3()).setGroup(renderGroup);
  private readonly valid=uniform(0).setGroup(renderGroup);
  private readonly worldPosition=new Vector3();
  private readonly role:HousePracticalRole|undefined;
  // Proxy clones retain their profile via the existing Light.copy userData.
  constructor(light:PointLight|null=null){super(light);this.role=roleOf(light)}
  override update(frame:NodeFrame):boolean|undefined{
    const result=super.update(frame);
    const l=this.light;let bounds:PracticalReceiverBounds|null=null;
    if(l&&l.intensity>0){const p=l.getWorldPosition(this.worldPosition);bounds=housePracticalReceiverBounds([p.x,p.y,p.z]);}
    if(bounds){this.low.value.set(...bounds.min);this.high.value.set(...bounds.max)}
    this.valid.value=bounds?1:0;return result;
  }
  override setupDirect(builder:NodeBuilder){
    if(!this.role||isCityExterior(builder.object))return undefined;
    const direct=super.setupDirect(builder);if(!direct)return undefined;
    const p=houseShadeParams(this.role);
    // Native point attenuation is unchanged. Add a physically bounded
    // angular diffuser using world-up transformed to the same view basis.
    const up=cameraViewMatrix.mul(vec4(0,1,0,0)).xyz.normalize();
    const y=vec3(direct.lightDirection as Node<"vec3">).dot(up).negate().clamp(-1,1);
    const top=smoothstep(p.topCos-p.penumbra,p.topCos+p.penumbra,y);
    const bottom=smoothstep(p.bottomCos-p.penumbra,p.bottomCos+p.penumbra,y.negate());
    const angular=mix(float(p.side),float(1),top.max(bottom)).div(p.mean);
    const edge=min(positionWorld.sub(this.low),this.high.sub(positionWorld));
    const region=smoothstep(RECEIVER_EDGE.outer,RECEIVER_EDGE.inner,min(edge.x,min(edge.y,edge.z))).mul(this.valid);
    return {...direct,lightColor:vec3(direct.lightColor as Node<"vec3">).mul(angular).mul(region)};
  }
}
HousePracticalPointLight.registerNode(HousePracticalPointLightNode);
export function createHousePracticalLight(role:HousePracticalRole,room?:string){
  const p=HOUSE_PRACTICAL[role],light=new HousePracticalPointLight(0xffffff,0,p.range,2);
  light.color.setRGB(...housePracticalColor(role,room));light.userData.housePracticalRole=role;return light;
}
export function setHousePracticalRoom(light:PointLight,room:string){
  const role=roleOf(light);if(role)light.color.setRGB(...housePracticalColor(role,room));
}
export function setHousePracticalPower(light:PointLight,level:number|boolean,brightness:number){
  const role=roleOf(light);if(role)light.intensity=housePracticalPower(role,level,brightness);
}
type ColorMaterial=Material&{color:Color};
export function setHousePracticalGlow(material:ColorMaterial,role:HousePracticalRole,gain:number,level:number|boolean=1,room?:string){
  material.color.setRGB(...housePracticalEmission(role,[1,.95,.8],gain,level,room));
}
export function setHousePracticalShadeColor(material:ColorMaterial,role:HousePracticalRole,base:readonly[number,number,number],gain:number,level:number|boolean,room?:string){
  material.color.setRGB(...housePracticalEmission(role,base,gain,level,room));
}
export function setHousePracticalShadeEmission(material:MeshStandardMaterial,role:HousePracticalRole,authoredHex:number,room?:string){
  material.emissive.setRGB(...housePracticalEmission(role,authoredLinearRGB(authoredHex),1,1,room));
}
export function setHousePracticalHalo(material:ColorMaterial,role:HousePracticalRole,authoredHex:number,room?:string){
  material.color.setRGB(...housePracticalEmission(role,authoredLinearRGB(authoredHex),1,1,room));
}
export function makeHousePracticalShade(source:MeshStandardMaterial,role:HousePracticalRole,authoredHex:number,room?:string){
  // Native and WebGL2 already support this thin linen redistribution model.
  // Never change the captured House bake or add fake unpowered emission.
  source.userData.thinScatter="linen";source.userData.housePracticalShade=role;
  setHousePracticalShadeEmission(source,role,authoredHex,room);
  const target=scatterMaterial(source);
  if(target){source.dispose();return target}
  return source;
}
