import type {CubeTexture} from "three";

// Three r187 allocates immutable ordinary texture storage at first upload on
// both renderer backends. needsUpdate alone uploads pixels to the old size.
// Retire native storage and cached PMREM before replacing differently sized
// faces, retaining the CubeTexture identity shared by materials and nodes.
export function publishReflectionFaces(map:CubeTexture,faces:HTMLCanvasElement[],size:number,alreadyRetired=false){
 const previous=map.images[0] as HTMLCanvasElement|undefined;
 if(!alreadyRetired&&previous&&(previous.width!==size||previous.height!==size))map.dispose();
 map.images=faces;
 map.userData.reflectionResolution=size;
 map.needsUpdate=true;
 map.needsPMREMUpdate=true;
}
