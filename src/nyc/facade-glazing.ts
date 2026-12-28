import {DoubleSide} from "three";
import {MeshPhysicalNodeMaterial} from "three/webgpu";
import {attribute,cameraPosition,float,mix,normalView,normalWorldGeometry,positionViewDirection,positionWorld,smoothstep,texture,uniform,uv,vec2,vec3} from "three/tsl";
import {installPlanarSurface} from "../rooms/planar-surface.ts";
import {SIGN} from "./facade-architecture/frontage.ts";
import {interiorAtlas} from "./facade-architecture/rooms.ts";

// Original non-transparent optical impression. The mapped coarse wall remains
// behind every aperture; these are not photographed rooms, tenants or occupancy.
export const openingKinds=["window","storefront","lobby","door","transom"] as const;
export type OpeningKind=typeof openingKinds[number];
export function openingKind(ground:boolean,street:"residential"|"storefront"|"lobby",door=false):OpeningKind{
  return !ground?"window":door?"door":street==="residential"?"window":street;
}
// One existing uv attribute, disjoint 1-unit panes with a full unit separator.
// Normalized local aperture coords keep blinds/transoms proportional rather
// than slicing the same metre-period pattern through every opening.
export function openingUV(kind:OpeningKind,u:number,v:number):[number,number]{
  const code=openingKinds.indexOf(kind);
  return [code*2+Math.max(0,Math.min(1,u)),Math.max(0,Math.min(1,v))];
}

export function glazing(occupied:boolean){
  const m=new MeshPhysicalNodeMaterial({side:DoubleSide,vertexColors:false,ior:1.52,roughness:.10,metalness:0});
  const tint=attribute("color","vec3"),seed=tint.dot(vec3(23.1,36.3,18.7)).fract();
  const coords=uv(),code=coords.x.mul(.5).floor(),u=coords.x.sub(code.mul(2)).clamp(0,1),v=coords.y.clamp(0,1);
  const profile=(i:number)=>float(1).sub(smoothstep(.12,.42,code.sub(i).abs()));
  const store=profile(1),lobby=profile(2),door=profile(3),transom=profile(4),window=profile(0);
  // Angle dependence complements the physical environment reflection: a
  // near-normal viewer sees subdued original room cues, grazing views read
  // more like glass. No extra scene pass, texture, or transparent objects.
  const facing=normalView.dot(positionViewDirection).abs().clamp(0,1);
  const inside=smoothstep(.20,.87,facing);
  const edge=u.min(float(1).sub(u)).min(v.min(float(1).sub(v)));
  const reveal=smoothstep(0,.12,edge).mul(.72).add(.28);
  // Two opaque, view-projected room layers. Preserve the physical aspect
  // ratio of each opening and let neighbouring bays share a continuous view.
  // Project only inside the aperture; the back wall fades into side returns.
  const layout=attribute("roomLayout","vec4");
  const index=layout.x.add(.5).floor(),sign=smoothstep(SIGN-1,SIGN,index);
  const ray=positionWorld.sub(cameraPosition).normalize().div(facing.max(.34));
  const right=vec3(normalWorldGeometry.z,0,normalWorldGeometry.x.negate());
  const shift=vec2(ray.dot(right).mul(layout.w),ray.y).mul(sign.oneMinus());
  const aperture=vec2(u.mul(layout.z).add(layout.y),v);
  const rear=aperture.add(shift.mul(.55)),front=aperture.add(shift.mul(.17));
  const atlas=interiorAtlas(m);
  // Inset by a few texels so mip filtering cannot expose a neighbouring sign.
  const backCell=index.add(sign.mul(SIGN));
  const backOrigin=vec2(backCell.mod(4),backCell.div(4).floor());
  const backUV=backOrigin.add(vec2(rear.x,rear.y.oneMinus()).clamp(.025,.975)).div(vec2(4,8));
  const nearCell=index.min(SIGN-1).add(SIGN);
  const nearOrigin=vec2(nearCell.mod(4),nearCell.div(4).floor());
  const nearUV=nearOrigin.add(vec2(front.x,front.y.oneMinus()).clamp(.025,.975)).div(vec2(4,8));
  const behind=texture(atlas,backUV).rgb,cutout=texture(atlas,nearUV);
  const outside=rear.sub(.5).abs(),returnWall=smoothstep(.46,.53,outside.x.max(outside.y));
  const side=mix(vec3(.16,.13,.10),vec3(.44,.40,.34),v);
  const frontEdge=front.sub(.5).abs();
  const frontCoverage=smoothstep(.48,.54,frontEdge.x.max(frontEdge.y)).oneMinus();
  const interior=mix(mix(behind,side,returnWall),cutout.rgb,cutout.a.mul(frontCoverage));
  // Keep blinds and curtains on the front plane.
  const drop=seed.mul(.49).add(.20);
  const blind=smoothstep(drop,drop.add(.022),v).mul(smoothstep(.60,.72,seed));
  const slat=v.mul(12).add(seed).fract().mul(2).sub(1).abs();
  const curtains=smoothstep(.09,.24,u.min(u.oneMinus())).oneMinus().mul(smoothstep(.24,.42,seed).oneMinus());
  const fabric=blind.mul(slat.mul(.15).add(.69)).max(curtains.mul(u.mul(33).sin().mul(.15).add(.75))).mul(window);
  const fabricTone=mix(vec3(.58,.55,.48),vec3(.78,.80,.77),seed);
  const room=mix(interior,fabricTone,fabric);
  // Cool outdoor glazing, quiet visible interiors and optically smooth
  // reflective carrier. Shared environment lighting provides the actual
  // sky reflection; angle-dependent interior coverage is an approximation,
  // not a photographed or ray-traced reconstruction of surrounding buildings.
  const glass=mix(vec3(.11,.18,.26),vec3(.31,.43,.53),seed);
  const vision=inside.mul(window.mul(.68).add(store.mul(.92)).add(lobby.mul(.83)).add(door.mul(.74)).add(transom.mul(.40)));
  const pane=mix(glass,room.mul(reveal),vision).add(tint.mul(.027));
  // Smooth external pane covers both the shade and room. An illustrative
  // solar-control coating on selected commercial panels has a higher effective
  // normal reflectance; storefront signage remains a rough, opaque print.
  const coat=lobby.mul(.85).add(store.mul(.54)).add(transom.mul(.72)).clamp(0,1);
  m.iorNode=mix(seed.mul(.055).add(1.51).add(coat.mul(.34)),float(1.46),sign);
  m.colorNode=mix(pane.mul(inside.mul(.20).add(.68)),behind,sign);
  m.roughnessNode=mix(seed.mul(.067).add(.050).add(transom.mul(.025)),float(.54),sign);
  if(occupied){
    // The shared weather track controls light. Fixtures retain their colour
    // through dusk while glass at grazing angles still reflects the sky.
    const glow=room.mul(vec3(1.15,1,.79)).add(vec3(.06,.045,.025));
    const light=mix(glow.mul(vision).mul(reveal),behind.mul(1.6),sign);
    m.emissiveNode=light.mul(uniform(0).onObjectUpdate(()=>m.emissiveIntensity));
  }
  installPlanarSurface(m,"glass",sign.oneMinus());
  return m;
}
