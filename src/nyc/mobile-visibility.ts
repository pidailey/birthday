import * as THREE from "three";

// Exact existing reciprocal House/street visibility contract. Glass foyer,
// upstairs/gallery and other exterior-facing zones remain visible.
export function cityVisibleFromHouse(onStreet:boolean,zone:string|null|undefined):boolean{
  return onStreet||zone!=="L1"&&!(["archive","elevator","auditorium","speaker-gallery"] as readonly (string|null|undefined)[]).includes(zone);
}
export function warmCityVisible(mobile:boolean,onStreet:boolean,zone:string|null|undefined):boolean{
  return !mobile||cityVisibleFromHouse(onStreet,zone);
}

// Three still updates matrices below invisible Groups. A sealed indoor
// mobile view needs neither those transforms nor any change to visible
// geometry. Force one full refresh when the exterior becomes visible again.
export class MobileExteriorFrame extends THREE.Group{
  private skipped=false;
  override updateMatrixWorld(force?:boolean){
    if(!this.visible){this.skipped=true;return}
    super.updateMatrixWorld(force||this.skipped);this.skipped=false;
  }
}
