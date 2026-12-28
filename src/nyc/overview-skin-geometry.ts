import * as THREE from "three";
import {appearance,type Building} from "./model.ts";
import {coarseFacadeLayout} from "./facade-architecture/coarse.ts";
import type {FootprintTile} from "./building-overview-geometry.ts";

// Keep the shared footprint positions and all source roofs. An edge needs a
// different pattern from its neighbours; do not split every wall vertex or
// retain per-building meshes. Alternate horizontal anchors on the ring (the
// last anchor on an odd ring is 2). Opposing corners hold the same flat edge
// descriptor: both first-vertex WGSL and last-vertex GLSL provoking rules
// select that edge. Color RGB is unchanged for conventional/photo materials.
function anchor(i:number,n:number){return i===n-1&&n%2===1?2:i%2}
const direction=(a:number,b:number)=>a*2+(b>a?b-1:b);
function valid(v:unknown):asserts v{if(!v)throw Error("Invalid distant facade identity.")}
export function dressFootprint(g:THREE.BufferGeometry,t:FootprintTile){
 const {body,identity}=t;valid(identity);
 const pos=g.getAttribute("position") as THREE.BufferAttribute,color=g.getAttribute("color") as THREE.BufferAttribute,idx=g.getIndex();valid(idx);
 const frame=new Uint16Array(pos.count*2),old=idx.array,order=new Uint16Array(old.length);
 const wallIndices=t.points*6;let from=0,roofOut=wallIndices,wallOut=0,vi=0,off=0,io=0;
 for(let b=0;b<t.parts;b++){
  valid(off+8<=body.byteLength&&io+6<=identity.byteLength);
  const base=body.getInt16(off,true),height=body.getUint16(off+2,true),flags=body.getUint8(off+4),rings=body.getUint8(off+5),roof=body.getUint16(off+6,true),start=vi;
  const bin=identity.getUint32(io,true),year=identity.getUint16(io+4,true);io+=6;off+=8;
  const building:Building=[height,base,year,bin,0,[]],look=appearance(building);
  const family=look.material==="brick"?0:look.material==="stone"?1:2;
  valid(family===Math.floor((flags&127)/4));
  const layer=family*2+Number((year>0&&year<1920)||bin%3===0);
  // Six bits capture the resident linear tint/temperature within 2.5%: far
  // geometry remains below its 22 MiB cap including the new UV attributes.
  const tint=Math.min(7,Math.max(0,Math.round((look.tint-.75)/.045)));
  const warmth=Math.round(((Math.imul(bin,15731)>>>0)%31)/30*7),tone=tint*8+warmth;
  let sv=0,si=0,xz=0;
  if(flags&128){sv=body.getUint16(off+4,true);si=body.getUint16(off+6,true);xz=body.getUint8(off+8);off+=9}
  let sourceEdge=0;
  for(let r=0;r<rings;r++){
   const n=body.getUint16(off,true),jflags=identity.getUint8(io++),reversed=!!(jflags&1),closed=!!(jflags&2);off+=2;
   valid(jflags<=3);
   for(let j=0;j<n;j++){
    const k=(j+1)%n,v0=(vi+j)*2,v1=(vi+k)*2,loU=anchor(j,n),hiU=anchor(k,n);
    const ax=body.getInt16(off+j*4,true)/10,az=body.getInt16(off+j*4+2,true)/10,bx=body.getInt16(off+k*4,true)/10,bz=body.getInt16(off+k*4+2,true)/10;
    const edge=sourceEdge+(reversed?(n-2-j+n)%n:j),layout=coarseFacadeLayout(building,Math.hypot(bx-ax,bz-az),edge);
    // All verified source edges are under 331 m / 175 bays, use a bounded
    // 8-bit count (fail closed on an out-of-range future pack).
    valid(layout.columns<=255);
    const code=Math.round(layout.phaseU*4)+4*direction(reversed?hiU:loU,reversed?loU:hiU)+24*layer;
    for(const [v,u] of [[v0,loU],[v1+1,hiU]]){
     frame[v*2]=u+4*layout.columns+1024*tone;
     const vv=layout.phaseV+(pos.getY(v)-base/10)/layout.repeatY,encoded=Math.round((vv+1)*1024);
     valid(encoded>=0&&encoded<=65535);frame[v*2+1]=encoded;
     (color.array as Uint8Array)[v*4+3]=code;
    }
    // Cyclic rotation preserves the first triangle's winding and geometry.
    order[wallOut++]=old[from+1];order[wallOut++]=old[from+2];order[wallOut++]=old[from];from+=3;
    order[wallOut++]=old[from++];order[wallOut++]=old[from++];order[wallOut++]=old[from++];
   }
   off+=n*4;vi+=n;sourceEdge+=n+Number(closed);
  }
  // Source-backed splice only removes a flat cap when its original ring and
  // projected height matched in the authoritative footprint decoder. Check
  // the produced geometry, not a bare tile ID / ordinal.
  const historic=!(flags&128)&&((t.id==="10,1"&&b===159)||(t.id==="10,4"&&b===216))&&pos.getY(start*2+1)!==Math.fround((base+height)/10);
  const keep=historic?0:roof;
  order.set(old.subarray(from,from+keep+si),roofOut);roofOut+=keep+si;from+=keep+si;
  off+=roof*((vi-start)>255?2:1)+(flags&128?xz*8+sv+si:0);
 }
 valid(io===identity.byteLength&&off===body.byteLength&&vi===t.points&&wallOut===wallIndices&&from<=old.length);
 order.set(old.subarray(from),roofOut);roofOut+=old.length-from;valid(roofOut===order.length);
 // Three r187 widens a standalone unnormalized Uint16 vertex attribute to
 // uint32 on WebGPU upload. A native four-byte uint16x2 view keeps the
 // packed bytes and shared footprint buffer budget on both renderers.
 g.setAttribute("overviewFrame",new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(frame,2),2,0,false));
 g.setIndex(new THREE.BufferAttribute(order,1));g.clearGroups();g.addGroup(0,wallIndices,0);
 if(wallIndices<order.length)g.addGroup(wallIndices,order.length-wallIndices,1);
 return g;
}
