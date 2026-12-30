// Offline room fixtures share the same cube handles as their builders.
// Keep archived PNGs outside the browser game's dependency graph.
import {bakedReflection} from "../src/rooms/mansion/baked-reflections.ts";
import {publishReflectionFaces} from "../src/rooms/reflection-texture.ts";
import type {CompactReflectionRoom} from "../src/rooms/mansion/reflection-probes.ts";

export async function archivedReflection(room:CompactReflectionRoom){
  const map=bakedReflection(room,false);
  if(map.userData.reflectionResolution===128)return map;
  const image=new Image();
  image.src="/src/assets/mansion-reflections-"+room+"-compact.png";
  await image.decode();
  const size=image.naturalHeight;
  if(size!==128||image.naturalWidth!==6*size)throw Error("Invalid archived capture "+room);
  const faces=Array.from({length:6},(_,i)=>{
    const face=document.createElement("canvas");
    face.width=face.height=size;
    face.getContext("2d")!.drawImage(image,-i*size,0);
    return face;
  });
  publishReflectionFaces(map,faces,size);
  return map;
}
