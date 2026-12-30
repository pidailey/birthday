import {BufferAttribute,Sphere,Vector3,type BufferGeometry} from "three";

// Only for unindexed static triangles owned by the city batch builders.
// Compute the same normal once per triangle and collect the AABB in that
// pass. Keep Three's intermediate float32 rounding and exact culling radius.
export function finishTriangles(geometry:BufferGeometry){
  const pos=geometry.getAttribute("position"),p=pos.array;
  if(geometry.index||pos.itemSize!==3||!(p instanceof Float32Array)||!p.length||
    p.length%9||"isInterleavedBufferAttribute" in pos||pos.normalized||geometry.morphAttributes.position){
    geometry.computeVertexNormals();geometry.computeBoundingSphere();return;
  }
  const normals=new Float32Array(p.length);
  let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
  for(let i=0;i<p.length;i+=9){
    const ax=p[i],ay=p[i+1],az=p[i+2],bx=p[i+3],by=p[i+4],bz=p[i+5],cx=p[i+6],cy=p[i+7],cz=p[i+8];
    lx=Math.min(lx,ax,bx,cx);ly=Math.min(ly,ay,by,cy);lz=Math.min(lz,az,bz,cz);
    hx=Math.max(hx,ax,bx,cx);hy=Math.max(hy,ay,by,cy);hz=Math.max(hz,az,bz,cz);
    const ux=cx-bx,uy=cy-by,uz=cz-bz,vx=ax-bx,vy=ay-by,vz=az-bz;
    const nx=Math.fround(uy*vz-uz*vy),ny=Math.fround(uz*vx-ux*vz),nz=Math.fround(ux*vy-uy*vx);
    const inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
    normals[i]=normals[i+3]=normals[i+6]=nx*inv;
    normals[i+1]=normals[i+4]=normals[i+7]=ny*inv;
    normals[i+2]=normals[i+5]=normals[i+8]=nz*inv;
  }
  const center=new Vector3((lx+hx)*.5,(ly+hy)*.5,(lz+hz)*.5);
  let radiusSq=0;
  for(let i=0;i<p.length;i+=3){
    const x=center.x-p[i],y=center.y-p[i+1],z=center.z-p[i+2];
    radiusSq=Math.max(radiusSq,x*x+y*y+z*z);
  }
  geometry.setAttribute("normal",new BufferAttribute(normals,3));
  geometry.boundingSphere=new Sphere(center,Math.sqrt(radiusSq));
}
