export const CITY_LAYOUT={version:1,stride:16,maxCells:50000,maxPacked:4_000_000} as const;
import {BufferAttribute,BufferGeometry,InterleavedBuffer,InterleavedBufferAttribute} from "three";
import {download,readLimited} from "./pack-cache.ts";

export type Page={sha:string;cells:number;fronts:number;bytes:number};
export function pageBytes(n:number){return n*(CITY_LAYOUT.stride*16+24)}
export function validPage(p:Page){
  return !!p&&/^[\da-f]{64}$/.test(p.sha)&&Number.isSafeInteger(p.cells)&&p.cells>0&&p.cells<=CITY_LAYOUT.maxCells&&
    Number.isSafeInteger(p.fronts)&&p.fronts>0&&p.fronts<=p.cells&&Number.isSafeInteger(p.bytes)&&p.bytes>0&&p.bytes<=CITY_LAYOUT.maxPacked;
}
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
export async function loadPage(base:string,p:Page,signal:AbortSignal){
  if(!validPage(p))throw Error("Invalid city page header");
  const {bytes}=await download(base+p.sha+".bin",p.bytes,undefined,(url,init)=>fetch(url,{...init,signal:AbortSignal.any([signal,init.signal!])}),30000);
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  if(bytes.byteLength!==p.bytes||Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")!==p.sha)throw Error("City page mismatch");
  const decoded=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const raw=await readLimited(new Response(decoded),pageBytes(p.cells));
  signal.throwIfAborted();
  return unpackPage(raw,p);
}
