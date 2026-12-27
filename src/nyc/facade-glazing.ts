import {DoubleSide} from "three";
import {MeshStandardNodeMaterial} from "three/webgpu";
import {attribute,float,mix,normalView,positionViewDirection,smoothstep,uniform,uv,vec3} from "three/tsl";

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
  const m=new MeshStandardNodeMaterial({side:DoubleSide,vertexColors:true,roughness:.19,metalness:.08});
  const tint=attribute("color","vec3"),seed=tint.dot(vec3(23.1,36.3,18.7)).fract();
  const coords=uv(),code=coords.x.mul(.5).floor(),u=coords.x.sub(code.mul(2)).clamp(0,1),v=coords.y.clamp(0,1);
  const profile=(i:number)=>float(1).sub(smoothstep(.12,.42,code.sub(i).abs()));
  const store=profile(1),lobby=profile(2),door=profile(3),transom=profile(4),window=profile(0);
  // Angle dependence complements the physical environment reflection: a
  // near-normal viewer sees subdued original room cues, grazing views read
  // more like glass. No extra scene pass, texture, or transparent objects.
  const facing=normalView.dot(positionViewDirection).abs().clamp(0,1);
  const inside=smoothstep(.12,.86,facing);
  const edge=u.min(float(1).sub(u)).min(v.min(float(1).sub(v)));
  const reveal=smoothstep(0,.12,edge).mul(.72).add(.28);
  const floor=float(1).sub(smoothstep(.12,.24,v));
  const ceiling=smoothstep(.81,.94,v);
  const side=float(1).sub(smoothstep(.14,.26,u.min(float(1).sub(u))));
  const bay=smoothstep(.28,.31,u).mul(float(1).sub(smoothstep(.69,.72,u)));
  const litWall=mix(vec3(.18,.17,.14),vec3(.38,.33,.26),seed).mul(v.mul(.33).add(.67));
  // Different room-scale silhouettes: generic shelving and a back wall in
  // shops, stone/wood lobby volume, no named business or actual furniture.
  const shelf=(v.mul(3.7).add(.12).fract()).mul(2).sub(1).abs();
  const shelfBand=smoothstep(.72,.96,shelf).mul(float(1).sub(smoothstep(.54,.72,v))).mul(side);
  const shopRoom=mix(litWall.mul(.60),litWall.mul(1.35),bay.mul(.63).add(ceiling.mul(.32))).mul(float(1).sub(shelfBand.mul(.39)).mul(float(1).sub(floor.mul(.60))));
  const lobbyWall=mix(vec3(.10,.13,.14),vec3(.34,.33,.28),bay.mul(.55).add(v.mul(.28)));
  const lobbyRoom=lobbyWall.mul(float(1).sub(floor.mul(.50))).add(ceiling.mul(.08));
  // Residential windows alone receive blinds or curtains. A controlled
  // number of broad slats avoids dense moire as the player walks away.
  const drop=seed.mul(.49).add(.20);
  const blind=smoothstep(drop,drop.add(.022),v).mul(smoothstep(.30,.43,seed));
  const slat=v.mul(12).add(seed).fract().mul(2).sub(1).abs();
  const curtains=side.mul(float(1).sub(smoothstep(.30,.43,seed))).mul(v.mul(.18).add(.77));
  const fabric=blind.mul(slat.mul(.14).add(.74)).max(curtains.mul(u.mul(21).sin().mul(.07).add(.75))).clamp(0,1);
  const homeRoom=mix(litWall.mul(.42),vec3(.57,.52,.44),fabric);
  const doorRoom=mix(vec3(.10,.13,.14),lobbyRoom,bay.mul(.55).add(.15));
  const transomRoom=mix(vec3(.18,.22,.23),vec3(.32,.33,.29),v.mul(.34).add(seed.mul(.25)));
  const room=homeRoom.mul(window).add(shopRoom.mul(store)).add(lobbyRoom.mul(lobby)).add(doorRoom.mul(door)).add(transomRoom.mul(transom));
  const glass=mix(vec3(.095,.145,.17),vec3(.17,.23,.25),seed);
  const vision=inside.mul(window.mul(.76).add(store.mul(.85)).add(lobby.mul(.78)).add(door.mul(.58)).add(transom.mul(.30)));
  m.colorNode=mix(glass,room.mul(reveal),vision).mul(.86).add(tint.mul(.075));
  m.roughnessNode=float(.14).add(fabric.mul(window).mul(.21)).add(transom.mul(.12)).add(float(1).sub(inside).mul(.04));
  if(occupied){
    // Weather already drives emissiveIntensity from the shared day/night
    // track. Profiles only shape the original indoor impression, not an
    // observed occupancy or a light source outside the building.
    const glow=mix(vec3(1,.58,.31),vec3(1,.87,.70),seed);
    const indoorMask=window.mul(float(1).sub(fabric.mul(.58))).add(store.mul(float(1).sub(shelfBand.mul(.55))).mul(.66)).add(lobby.mul(.70)).add(door.mul(.36)).add(transom.mul(.20));
    m.emissiveNode=glow.mul(indoorMask).mul(reveal).mul(vision).mul(v.mul(.21).add(.44)).mul(smoothstep(.28,.46,seed)).mul(uniform(0).onObjectUpdate(()=>m.emissiveIntensity));
  }
  return m;
}
