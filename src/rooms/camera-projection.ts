import type {Camera} from "three";

// The cinema/studio proxy cameras use the renderer-owned camera's exact
// projection, including WebGPU's 0..1 clip range. The read-only reversedDepth
// getter belongs to the renderer, so keep that source convention separately
// for CPU visibility rather than modifying Three's private camera field.
const depthConvention=new WeakMap<Camera,boolean>();
export function roomProjectionReversedDepth(camera:Camera){
  return depthConvention.get(camera)??camera.reversedDepth;
}
export function copyRoomProjection(target:Camera,source:Camera){
  target.projectionMatrix.copy(source.projectionMatrix);
  target.projectionMatrixInverse.copy(source.projectionMatrixInverse);
  target.coordinateSystem=source.coordinateSystem;
  depthConvention.set(target,roomProjectionReversedDepth(source));
}
