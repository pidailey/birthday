import * as THREE from "three";
import type { CityMaterials } from "./materials.ts";
import {applyConcreteApproachUV} from "./material-scale.ts";
import { CITY_SITE } from "./site.ts";
import {createPropertySlabs} from "./property-slabs.ts";
import {createGateApproachMesh} from "./gate-approach-mesh.ts";
import { Batch } from "../rooms/auditorium/prop";

function propertyFrame(){
  const group=new THREE.Group();group.name="Fictional glass mansion parcel, Charles Street";
  group.position.set(CITY_SITE.x,CITY_SITE.y,CITY_SITE.z);group.rotation.y=CITY_SITE.theta;
  return group;
}
export function createPropertyGround(m:CityMaterials){
  const g=propertyFrame();
  // A shallow fictional foundation under the parcel perimeter bridges the
  // decimetre-quantized clipping seam without changing the actual street line.
  // Do not emit concrete at y=0 beneath the coplanar mansion marble.
  // Also leave its lift shaft clear and give the separate ramp sole
  // ownership of the apron surface.
  const {foundations,paving}=createPropertySlabs(m.driveway);
  g.add(...foundations,...paving);
  const approach=createGateApproachMesh(m.walkway);g.add(approach);
  for(const x of [-2.68,2.68]){
    const pier=new THREE.Mesh(new THREE.BoxGeometry(.5,1.8,.5),m.curb);
    pier.position.set(x,.9,22.6);g.add(pier);
    const cap=new THREE.Mesh(new THREE.BoxGeometry(.64,.1,.64),m.railing);cap.position.set(x,1.84,22.6);g.add(cap)
  }
  // Preserve the parcel and the walkable plane. Keep stone cuts at metre
  // scale even on the long approach and give drainage covers real depth.
  for(const slab of [...paving,approach,...foundations]){
    const {position,uv}=slab.geometry.attributes;
    // Same concrete material as city sidewalks. Align only the existing
    // fictional approach, keeping parcel/driveway procedural UVs at 3m.
    if(slab===approach)applyConcreteApproachUV(slab);
    else for(let i=0;i<position.count;i++)uv.setXY(i,(position.getX(i)+slab.position.x)/3,(position.getZ(i)+slab.position.z)/3);
    slab.receiveShadow=true;
  }
  const metal=new Batch(),unit=new THREE.BoxGeometry();
  for(const side of [-1,1]){
    const x=side*2.09;
    // Keep original drains on the flat parcel; the raised ramp is a
    // continuous pedestrian surface rather than submerged flat grates.
    metal.add(unit,m.darkTrim,[x,.004,19.05],[0,0,0],[.135,.008,7.5]);
    for(let i=0;i<47;i++)metal.add(unit,m.railing,[x,.012,15.3+i*.16],[0,0,0],[.145,.01,.034]);
    for(let i=0;i<4;i++)metal.add(unit,m.darkTrim,[side*2.68,1.37+i*.085,22.6],[0,0,0],[.512,.017,.512]);
  }
  unit.dispose();metal.flush(g,"Slotted approach drains");
  return g;
}
