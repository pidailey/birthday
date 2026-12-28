import * as THREE from "three";
import {TILE,type Manifest} from "./model.ts";
import {empireFarSource,graceFarSource} from "./historical-crown.ts";
export type FootprintTile={id:string;ix:number;iz:number;parts:number;points:number;roofIndices:number;shapeVertices?:number;shapeIndices?:number;body:DataView;identity?:DataView};
const maxPoints=16384,maxParts=2048;
function check(ok:unknown):asserts ok{if(!ok)throw Error("Invalid distant building data.")}
export function readFootprintPack(raw:ArrayBuffer,m:Manifest,name:string):FootprintTile[]{
  const view=new DataView(raw);
  check(view.byteLength>=6&&view.getUint32(0)===0x4e594833);
  const count=view.getUint16(4,true),tiles:FootprintTile[]=[],seen=new Set<string>();let offset=6;
  const expected=Object.values(m.tiles).filter(r=>r[0]===name&&r[3]>0).length;
  check(count===expected&&count>0&&count<=256);
  for(let t=0;t<count;t++){
    check(offset+28<=raw.byteLength);
    const ix=view.getInt16(offset,true),iz=view.getInt16(offset+2,true),id=ix+","+iz,
      parts=view.getUint16(offset+4,true),points=view.getUint16(offset+6,true),
      roofIndices=view.getUint32(offset+8,true),length=view.getUint32(offset+12,true),shapeVertices=view.getUint32(offset+16,true),shapeIndices=view.getUint32(offset+20,true),identityLength=view.getUint32(offset+24,true),ref=m.tiles[id];
    offset+=28;
    check(!seen.has(id)&&ref?.[0]===name&&ref[3]===parts&&parts>0&&parts<=maxParts&&
      points>=parts*3&&points<=maxPoints&&roofIndices%3===0&&roofIndices<=points*6&&
      shapeVertices<=maxPoints&&shapeIndices%3===0&&shapeIndices<=shapeVertices*12&&points*2+shapeVertices+2048<=65535&&
      length>=parts*8&&identityLength>=7*parts&&identityLength<=6*parts+points/3&&length+identityLength<=raw.byteLength-offset);
    seen.add(id);tiles.push({id,ix,iz,parts,points,roofIndices,shapeVertices,shapeIndices,body:new DataView(raw,offset,length),identity:new DataView(raw,offset+length,identityLength)});offset+=length+identityLength;
  }
  check(offset===raw.byteLength);return tiles;
}
// Linear RGB palette, derived appearance families only: no invented survey
// material labels. Nearby qualified facade textures remain authoritative.
const palette=[0x96796d,0xa38476,0x9a776a,0xa08e82,0xa8a49c,0x9c9c97,0xaba69b,0x9b9a95,0x84949d,0x849ba5,0x89979c,0x8d9ba5]
  .map(h=>new THREE.Color(h).toArray().map(v=>Math.round(v*255)));
export function footprintGeometry(t:FootprintTile):THREE.BufferGeometry{
  const {body,points,roofIndices}=t,shapeVertices=t.shapeVertices??0,shapeIndices=t.shapeIndices??0,source=t.id==="10,1"?empireFarSource():t.id==="10,4"?graceFarSource():undefined,extra=source?.vertices.length??0;
  const position=new Float32Array((points*2+shapeVertices+extra)*3),color=new Uint8Array((points*2+shapeVertices+extra)*4),
    indices=new Uint16Array(points*6+roofIndices+shapeIndices+(source?.triangles.length??0)*3);
  check(points*2+shapeVertices+extra<=65535);
  let sourceUsed=false,removedRoof=0,shapeVi=0,shapeIi=0,sourceTint:number[]|undefined;
  let off=0,vi=0,ii=0,lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
  for(let b=0;b<t.parts;b++){
    check(off+8<=body.byteLength);
    const base=body.getInt16(off,true),height=body.getUint16(off+2,true),flags=body.getUint8(off+4),tint=palette[flags&127],
      rings=body.getUint8(off+5),roof=body.getUint16(off+6,true),start=vi;
    off+=8;
    const shaped=!!(flags&128),top=(base+height)/10;
    let shapedTop=top,sv=0,si=0,xzCount=0;
    check(tint&&height>0&&height<=6000&&rings>0&&roof%3===0);
    if(shaped){
      check(!roof&&off+9<=body.byteLength);
      shapedTop=body.getFloat32(off,true);sv=body.getUint16(off+4,true);si=body.getUint16(off+6,true);xzCount=body.getUint8(off+8);off+=9;
      check(Number.isFinite(shapedTop)&&shapedTop>=base/10&&shapedTop<top&&sv>=3&&sv<=255&&xzCount>=3&&xzCount<=127&&xzCount<=sv&&si>=3&&si<=288&&si%3===0&&shapeVi+sv<=shapeVertices&&shapeIi+si<=shapeIndices);
    }
    // Match the resident plinth below surveyed ground, then stop exactly at
    // the existing roof datum. Three measured pitched roofs refine nearby.
    const original=source?.originalRing;
    const sourcePin=t.id==="10,1"?[159,152,3776,24]:[216,134,326,90];
    const historic=!!(!shaped&&source&&b===sourcePin[0]&&base===sourcePin[1]&&height===sourcePin[2]&&rings===1&&roof===sourcePin[3]&&original&&off+2+original.length*2<=body.byteLength&&body.getUint16(off,true)*2===original.length&&original.every((v,i)=>body.getInt16(off+2+i*2,true)===v));
    if(historic){sourceUsed=true;removedRoof=roof;sourceTint=palette[4]}
    const low=(base-8)/10,high=historic?source!.wallTop:shapedTop;ly=Math.min(ly,low);hy=Math.max(hy,high);
    let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
    for(let r=0;r<rings;r++){
      check(off+2<=body.byteLength);const n=body.getUint16(off,true),begin=vi;off+=2;
      check(n>=3&&vi+n<=points&&off+n*4<=body.byteLength&&ii+n*6<=indices.length);
      for(let j=0;j<n;j++,vi++){
        const x=body.getInt16(off,true)/10,z=body.getInt16(off+2,true)/10;off+=4;
        lx=Math.min(lx,x);hx=Math.max(hx,x);lz=Math.min(lz,z);hz=Math.max(hz,z);
        minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
        const p=vi*6;position[p]=x;position[p+1]=low;position[p+2]=z;position[p+3]=x;position[p+4]=high;position[p+5]=z;
        const c=vi*8;color[c]=color[c+4]=tint[0];color[c+1]=color[c+5]=tint[1];color[c+2]=color[c+6]=tint[2];color[c+3]=color[c+7]=255;
        const a=vi*2,k=(begin+(j+1)%n)*2;
        indices[ii++]=a;indices[ii++]=k+1;indices[ii++]=k;
        indices[ii++]=a;indices[ii++]=a+1;indices[ii++]=k+1;
      }
    }
    const n=vi-start,w=n>255?2:1;
    check(ii+roof<=indices.length&&off+roof*w<=body.byteLength);
    for(let k=0;k<roof;k++){
      const i=w===2?body.getUint16(off,true):body.getUint8(off);off+=w;check(i<n);
      if(!historic)indices[ii++]=(start+i)*2+1;
    }
    if(shaped){
      check(off+xzCount*8+sv+si<=body.byteLength&&ii+si<=indices.length);
      const start=points*2+shapeVi;
      let maxY=-Infinity;
      const xz:number[][]=[];
      for(let k=0;k<xzCount;k++){
        const x=body.getFloat32(off,true),z=body.getFloat32(off+4,true);off+=8;
        check(Number.isFinite(x)&&Number.isFinite(z)&&x>=minX-.0001&&x<=maxX+.0001&&z>=minZ-.0001&&z<=maxZ+.0001);
        xz.push([x,z]);
      }
      for(let k=0;k<sv;k++){
        const code=body.getUint8(off++),p=xz[code&127],y=code&128?top:shapedTop;
        check(p);position.set([p[0],y,p[1]],(start+k)*3);color.set([...tint,255],(start+k)*4);maxY=Math.max(maxY,y);
      }
      check(maxY===top);
      for(let k=0;k<si;k++){const n=body.getUint8(off++);check(n<sv);indices[ii++]=start+n}
      shapeVi+=sv;shapeIi+=si;hy=Math.max(hy,maxY);
    }
  }
  check(off===body.byteLength&&vi===points&&shapeVi===shapeVertices&&shapeIi===shapeIndices&&ii===points*6+roofIndices-removedRoof+shapeIndices);
  if(sourceUsed&&source&&sourceTint){
    for(let i=0;i<source.vertices.length;i++){
      const v=source.vertices[i],at=points*2+shapeVertices+i,p=at*3,c=at*4;
      position.set(v,p);color.set([...sourceTint,255],c);
      lx=Math.min(lx,v[0]);ly=Math.min(ly,v[1]);lz=Math.min(lz,v[2]);hx=Math.max(hx,v[0]);hy=Math.max(hy,v[1]);hz=Math.max(hz,v[2]);
    }
    for(const f of source.triangles)for(const i of f)indices[ii++]=points*2+shapeVertices+i;
  }
  const count=points*2+shapeVertices+(sourceUsed?extra:0),geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.BufferAttribute(position.subarray(0,count*3),3));
  geo.setAttribute("color",new THREE.BufferAttribute(color.subarray(0,count*4),4,true));
  geo.setIndex(new THREE.BufferAttribute(indices.subarray(0,ii),1));
  geo.boundingBox=new THREE.Box3(new THREE.Vector3(lx,ly,lz),new THREE.Vector3(hx,hy,hz));
  // Bounds include owner-crossing rings, not just the nominal 512m block.
  geo.boundingSphere=geo.boundingBox.getBoundingSphere(new THREE.Sphere());return geo;
}
export function makeFootprintTile(t:FootprintTile,material:THREE.Material){
  const mesh=new THREE.Mesh(footprintGeometry(t),material);mesh.name="Manhattan footprint HLOD "+t.id;
  mesh.position.set(t.ix*TILE,0,t.iz*TILE);mesh.matrixAutoUpdate=false;mesh.updateMatrix();
  // Coarse solids are render-only. They never change ground, collision,
  // lighting receiver registration, shadow caster sets or resident city data.
  return mesh;
}
