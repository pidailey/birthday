// The photo camera is a local thin-lens approximation, not an autofocus or
// ray-tracing claim. A positive focus is axial view depth in metres.
export type PhotoDepthOfField={focusM:number;focalMm:number;fNumber:number};
export const PHOTO_DOF={minFocusM:.30,maxFocusM:300,minFocalMm:8,maxFocalMm:100,
  apertures:[1.4,2,2.8,4,5.6,8,11,16] as const,maxRadiusPx:22,subpixel:.35,fullBlend:1.2,depthOverlapFull:.035,depthOverlapNone:.22} as const;

export function photoFocusForZone(zone:string|null){
  return zone==="grounds"?28:zone==="gallery"||zone==="foyer"?6:
    /cinema|auditorium|hall|speaker/.test(zone??"")?8:/^L[1-5]$/.test(zone??"")?2.8:3.5;
}
export function validPhotoDepthOfField(p:PhotoDepthOfField|undefined|null):p is PhotoDepthOfField{
  return !!p&&Number.isFinite(p.focusM)&&p.focusM>=PHOTO_DOF.minFocusM&&p.focusM<=PHOTO_DOF.maxFocusM&&
    Number.isFinite(p.focalMm)&&p.focalMm>=PHOTO_DOF.minFocalMm&&p.focalMm<=PHOTO_DOF.maxFocalMm&&
    PHOTO_DOF.apertures.some(x=>x===p.fNumber)&&p.focusM>p.focalMm/1000;
}
/** Thin lens circle of confusion *radius*, in screen pixels.
 * c = f² |z-s| /(N z (s-f)); f,s,z use consistent units.
 * Same 35mm equivalent film width/height convention as photoVerticalFov.
 */
export function photoBlurScalePerPixel(p:PhotoDepthOfField,aspect:number):number{
  if(!validPhotoDepthOfField(p)||!Number.isFinite(aspect)||aspect<=0)return 0;
  const s=p.focusM*1000,sensorHeight=35/Math.max(1,aspect);
  return p.focalMm*p.focalMm/(2*p.fNumber*(s-p.focalMm)*sensorHeight);
}
export function photoBlurRadius(p:PhotoDepthOfField,viewDepthM:number,pixelHeight:number,aspect:number){
  if(!validPhotoDepthOfField(p)||!Number.isFinite(viewDepthM)||viewDepthM<=0||!Number.isFinite(pixelHeight)||pixelHeight<=0)return 0;
  return Math.min(PHOTO_DOF.maxRadiusPx,photoBlurScalePerPixel(p,aspect)*pixelHeight*
    Math.abs(viewDepthM-p.focusM)/viewDepthM);
}
export function photoPresentFocus(focus:PhotoDepthOfField|undefined,eligible:boolean,rendered:boolean){
  return eligible&&rendered&&validPhotoDepthOfField(focus)?focus:undefined;
}

/** Conservative raster overlap: never pull through an in-focus silhouette,
 * opposite focal half-space, or large relative depth discontinuity.
 */
export function photoDepthSampleWeight(centerM:number,sampleM:number,focusM:number){
  if(![centerM,sampleM,focusM].every(Number.isFinite)||Math.min(centerM,sampleM,focusM)<=0||
    (centerM-focusM)*(sampleM-focusM)<0)return 0;
  const r=Math.abs(sampleM-centerM)/Math.max(centerM,.35);
  const t=Math.max(0,Math.min(1,(r-PHOTO_DOF.depthOverlapFull)/(PHOTO_DOF.depthOverlapNone-PHOTO_DOF.depthOverlapFull)));
  return 1-t*t*(3-2*t);
}
