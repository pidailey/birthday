import type {SurfaceMaps} from "./surface-preparation.ts";
import {finishBuild} from "../build-steps.ts";
import {buildKitchenControls} from "./rooms/kitchen-controls.ts";
import {estateStandingClear} from "../resume-position.ts";
import { buildKitchen } from "./rooms/kitchen";
import { buildBathroom } from "./rooms/bathroom";
import { buildBilliards } from "./rooms/billiards";
import { buildTableTennis } from "./rooms/table-tennis";
import * as THREE from "three";
import { Batch } from "../auditorium/prop";
import { createCollisionGrid } from "../collision-grid";
import { hingedDoor, mansionShell } from "./architecture";
import { dressMansion } from "./furnishings";
import { buildKit, finishes, type Block, type Interact, type Seating } from "./kit";
import { CORE, EYE, FRONT, SUITES, UPPER, type Point } from "./layout";
import { buildStairs } from "./stairs";
import { slidingGlassDoor } from "./sliding-door";
import { buildBalcony } from "./balcony";
import { guestDeviceBounds } from "./device-rooms";
import { suiteCurtains } from "./curtains";

import { buildEstateDetails } from "./detailing";
import { buildRotunda } from "./rotunda";

export function buildMansion(root: THREE.Group, interact: Interact, sit?: (spot: Seating) => void) {
  return finishBuild(mansionSteps(root,interact,sit));
}

export function* mansionSteps(root:THREE.Group,interact:Interact,sit?: (spot: Seating)=>void,surfaces?:SurfaceMaps){
  const batch = new Batch();
  const blocks: Block[] = guestDeviceBounds().map(b => ({ ...b, bottom: UPPER, top: UPPER + 2.25 }));
  const kit = buildKit(batch, finishes(surfaces), blocks);
  surfaces=undefined;
  const { materials: m } = kit;
  yield;
  mansionShell(kit);
  buildStairs(kit);
  yield;
  // Dimensioned bronze fascia, entrance soffit and narrow pressure caps.
  // Keep every pane, door opening and column of the original shell.
  kit.box(6.32,.12,2.07,[18,3.83,21.04],m.iron);
  kit.box(6.38,.035,.09,[18,3.86,22.09],m.brass);
  for(let i=0;i<32;i++)kit.box(.104,.035,1.94,[15.055+i*.19,3.75,21.04],m.walnut);
  for(const side of [-1,1]){
    kit.box(.065,2.86,.083,[18+side*1.74,1.43,20.12],m.brass);
    for(let i=0;i<5;i++){
      const x=18+side*(4.55+i*1.99);
      kit.box(.065,8.59,.10,[x,4.31,20.12],m.iron);
      kit.box(.019,8.59,.013,[x,4.31,20.175],m.brass);
    }
  }
  kit.box(28.28,.13,.31,[18,8.77,20],m.iron);
  kit.box(28.27,.034,.33,[18,8.68,20],m.brass);

  const furniture = new Batch();
  const interiors = buildKit(furniture, m, blocks);
  const { animate } = dressMansion(root, interiors, interact, sit);
  yield;
  buildKitchen(interiors);
  const kitchenControls=buildKitchenControls(root,interact);
  buildBathroom(root, interiors, interact);
  yield;
  const billiards = buildBilliards(root, interiors, interact);
  const tableTennis = buildTableTennis(root, interiors, interact);
  yield;
  furniture.flush(root, "Mansion furniture", 14);
  yield;
  const doors = [
    buildBalcony(root, kit, interact),
    slidingGlassDoor(root, kit, interact, FRONT.x, FRONT.z, FRONT.width, "Grand entrance"),
    slidingGlassDoor(root, kit, interact, 14, CORE.z1, 2.6, "Veranda doors"),
    hingedDoor(root, kit, interact, "z", CORE.x2, 5.5, 2.62, 0, "East exterior door", 1, false, true),
    hingedDoor(root, kit, interact, "z", 10.8, 1.2, 2.2, 0, "Billiards door"),
    hingedDoor(root, kit, interact, "x", -3, 28.6, 1.65, 0, "Bathroom door", -1, true),
    ...SUITES.map(s => hingedDoor(root, kit, interact, s.doorAxis, s.doorAt, s.door, 1.48, UPPER, s.name,
      s.z1 < 0 ? 1 : -1)),
    hingedDoor(root, kit, interact, "z", CORE.x1, 5.5, 2.62, 0, "West exterior door", -1, false, true),
    hingedDoor(root, kit, interact, "x", -3, 7.4, 1.65, 0, "Kitchen door"),
    ...[7.4,28.6].map(x=>hingedDoor(root,kit,interact,"x",11.7,x,1.6,0,x<18?"West lounge":"East lounge")),
    ...[10.8,25.2].flatMap(x=>[1.2,9.6,16.6].flatMap((z,i)=>
      x===10.8 && i===0 ? [] : [hingedDoor(root,kit,interact,"z",x,z,[2.2,2,2.1][i],0,
        (x<18?"West ":"East ")+(i===2?"lounge doors":"games doors"),x<18?1:-1)])),
  ];
  buildRotunda(kit);
  yield;
  const curtains = SUITES.map(suite => suiteCurtains(root, m, interact, suite));
  buildEstateDetails(kit, root);
  yield;
  batch.flush(root, "Mansion architecture", 14);
  const collision=createCollisionGrid(blocks);

  return {
    materials: m,
    bakeOccluders: blocks,
    step(p: Point, dt: number) {
      for (const update of doors) update(p, dt);
      for (const update of curtains) update(dt);
      kitchenControls(p);
      animate(dt);
      billiards(dt);
      tableTennis(dt);
    },
    walkable(x: number, z: number, from: Point, margin: number) {
      return estateStandingClear(x,z,from.y-EYE,margin,()=>collision.candidates(x,z,margin));
    },
  };
}
