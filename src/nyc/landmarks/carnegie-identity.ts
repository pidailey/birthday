import type {Object3D} from "three";
import type {Building,Manifest,Tile} from "../model.ts";
import {readLimited} from "../pack-cache.ts";
import {CARNEGIE_SOURCE,prepareCarnegieResidualPlan,type CarnegieResidualPlan} from "./carnegie-residual.ts";
export const CARNEGIE_TILE=CARNEGIE_SOURCE.tileId;
export const CARNEGIE_BIN=CARNEGIE_SOURCE.bin;
export const CARNEGIE_MODEL_BYTES=21835108;
export const CARNEGIE_MODEL_SHA="61d08d274e128f679c72c9167ea125bbbf7cdd2ebc77daab711b680d857a6ef7";
// Ordered static byte segments of the exact lossless GLB, not separate meshes.
// Never request or publish a duplicate full GLB beside these files.
export const CARNEGIE_MODEL_PARTS=[
  {file:"nyc-landmarks/carnegie-exterior-part-01-294ffe76cbf7c9f9.bin",offset:0,bytes:10917554,sha256:"294ffe76cbf7c9f9abd3d22c03cd4d41e2846b9c8776cf052667b815a2afca8b"},
  {file:"nyc-landmarks/carnegie-exterior-part-02-ff6695601da2a33e.bin",offset:10917554,bytes:10917554,sha256:"ff6695601da2a33eccd3dc1863d15c20fae71cb0a45f35c5cbc7ea512631deed"},
] as const;
export const CARNEGIE_TRIANGLES=203807;
export const CARNEGIE_TEXTURE_MIPS=286736560;
export const CARNEGIE_MAX_TEXTURE_DIMENSION=4572;
export const CARNEGIE_CENTER={x:15*512+258.0394892127387,z:-7*512+242.82486116961};
const admission="nyc-landmarks/carnegie-admission-69918534c491d7ad.json",residual="nyc-landmarks/carnegie-residual-8bdc8dd4f3babd0b.json";
const proofs=new WeakMap<Tile,{tuple:string;map:Manifest;member:ArrayBuffer}>();
const verification=new WeakMap<Tile,object>();
// Pin the exact compact member location as well as its checked digest.
function exactMember(t:Tile,map:Manifest,member:ArrayBuffer){
  const ref=map.tiles[t.id];
  return hasCarnegiePart(t)&&!!ref&&ref[0]==="row--02-00.bin"&&ref[1]===281609&&ref[2]===15577&&ref[3]===t.b.length&&t.b.length===215&&member.byteLength===ref[2];
}
const digest=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),v=>v.toString(16).padStart(2,"0")).join("");
export function carnegiePart(t:Tile,b:Building){
  return t.id===CARNEGIE_TILE&&b[3]===CARNEGIE_BIN&&t.b[CARNEGIE_SOURCE.partIndex]===b&&t.b.filter(x=>x[3]===CARNEGIE_BIN).length===1&&JSON.stringify(b)===CARNEGIE_TUPLE;
}
export function hasCarnegiePart(t:Tile){const b=t.b[CARNEGIE_SOURCE.partIndex];return !!b&&carnegiePart(t,b)}
export async function prepareCarnegieIdentity(t:Tile,member:ArrayBuffer,map:Manifest){
  // Invalid or overlapping later admission revokes the prior proof first.
  const token={};verification.set(t,token);proofs.delete(t);
  if(!exactMember(t,map,member))return;
  try{
    if(await digest(member)!==CARNEGIE_SOURCE.memberSha256||await digest(new TextEncoder().encode(CARNEGIE_TUPLE).buffer)!==CARNEGIE_SOURCE.tupleSha256||verification.get(t)!==token||!exactMember(t,map,member))return;
    proofs.set(t,{tuple:CARNEGIE_TUPLE,map,member});
  }catch{/* No verified source, keep ordinary mapped rendering. */}
}
export function carnegieVerified(t:Tile){const p=proofs.get(t);return !!p&&exactMember(t,p.map,p.member)}
export async function carnegieLocalBytes(path:string,bytes:number,signal:AbortSignal):Promise<ArrayBuffer>{
  const url=new URL(import.meta.env.BASE_URL+path,location.href);
  if(url.origin!==location.origin||url.username||url.password||url.search||url.hash)throw Error("Carnegie asset must be immutable and local.");
  const r=await fetch(url.href,{signal,cache:"force-cache",credentials:"omit",redirect:"error"});
  if(!r.ok||r.status!==200)throw Error("Carnegie asset unavailable.");
  const data=await readLimited(r,bytes);if(data.byteLength!==bytes)throw Error("Carnegie asset size mismatch.");return data;
}
/** Sequential static reads: one final contiguous GLB and at most one part
 * response at a time. A failed or canceled part never starts the next read,
 * and no GLTF/image decode occurs until every part and the whole source pass. */
export async function loadCarnegieBytes(signal:AbortSignal,readPart=carnegieLocalBytes):Promise<ArrayBuffer>{
  const check=()=>{if(signal.aborted)throw Error("Carnegie model request canceled.")};
  check();
  const out=new Uint8Array(CARNEGIE_MODEL_BYTES);let offset=0;
  for(const part of CARNEGIE_MODEL_PARTS){
    check();
    if(part.offset!==offset||part.bytes<=0||offset+part.bytes>out.length)throw Error("Carnegie part layout mismatch.");
    const bytes=await readPart(part.file,part.bytes,signal);check();
    if(bytes.byteLength!==part.bytes)throw Error("Carnegie part size mismatch.");
    if(await digest(bytes)!==part.sha256)throw Error("Carnegie part checksum mismatch.");
    check();out.set(new Uint8Array(bytes),offset);offset+=part.bytes;
  }
  check();
  if(offset!==out.length||await digest(out.buffer)!==CARNEGIE_MODEL_SHA)throw Error("Carnegie reconstructed model checksum mismatch.");
  check();return out.buffer;
}
export async function loadCarnegieResidual(t:Tile,signal:AbortSignal):Promise<CarnegieResidualPlan>{
  const p=proofs.get(t);if(!p||!carnegieVerified(t))throw Error("Unverified Carnegie member.");
  const [a,b]=await Promise.all([carnegieLocalBytes(admission,498771,signal),carnegieLocalBytes(residual,30193,signal)]);
  if(signal.aborted||proofs.get(t)!==p||!carnegieVerified(t))throw Error("Canceled Carnegie request.");
  const plan=await prepareCarnegieResidualPlan(t,p.map,p.member,a,b);if(!plan||signal.aborted||proofs.get(t)!==p||!carnegieVerified(t))throw Error("Carnegie residual data mismatch.");return plan;
}
export function tagCarnegieFallback(o:Object3D){o.userData.carnegieFallback=true}
export function carnegieFallbackVisible(root:Object3D,visible:boolean){let count=0;root.traverse(o=>{if(o.userData.carnegieFallback===true){o.visible=visible;count++}});return count}
const CARNEGIE_TUPLE="[232,329,1901,1046980,0,[[2400,2239,2462,2273,2465,2267,2704,2395,2701,2401,2757,2431,2741,2461,2768,2476,2780,2454,2885,2510,2842,2590,2831,2583,2817,2610,2831,2617,2823,2632,2844,2643,2790,2742,2796,2746,2803,2732,2869,2767,2722,3040,2652,3002,2738,2842,2653,2796,2706,2697,2728,2709,2793,2588,2766,2574,2770,2590,2740,2645,2732,2648,2697,2629,2693,2621,2697,2610,2669,2595,2664,2604,2606,2572,2601,2581,2360,2452,2365,2443,2308,2412]]]";
