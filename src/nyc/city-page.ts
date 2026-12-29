import {BufferAttribute,BufferGeometry,InterleavedBuffer,InterleavedBufferAttribute} from "three";
import {CITY_LAYOUT,validPage,pageBytes,type Page} from "./city-page-data.ts";
export {CITY_LAYOUT,validPage,pageBytes,type Page} from "./city-page-data.ts";
export function unpackPage(raw:ArrayBuffer,p:Page){
  if(!validPage(p)||raw.byteLength!==pageBytes(p.cells))throw Error("Invalid city geometry size");
  const floats=p.cells*4*CITY_LAYOUT.stride;
  const data=new InterleavedBuffer(new Float32Array(raw,0,floats),CITY_LAYOUT.stride);
  const indices=new Uint32Array(raw,floats*4);
  for(let i=0;i<indices.length;i++)if(indices[i]>=data.count)throw Error("City page index out of bounds");
  for(let i=0;i<floats;i++)if(!Number.isFinite(data.array[i]))throw Error("Invalid city vertex");
  const g=new BufferGeometry();
  for(const [name,size,offset] of [
    ["position",3,0],["normal",3,3],["uv",2,6],["aperture",4,8],["finishSeed",4,12]
  ] as const)g.setAttribute(name,new InterleavedBufferAttribute(data,size,offset));
  g.setIndex(new BufferAttribute(indices,1));
  g.computeBoundingSphere();
  return g;
}
