// Offline compiler. Reuses the game's attributed NYC snapshots, exact derived gate
// seam and footprint/roof convention. No network, credentials or new asset licence.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {ShapeUtils,Vector2} from 'three';
import {appearance} from '../src/nyc/model.ts';
import {residentOriginalRoof} from '../src/nyc/facade-architecture/original-roof-owner.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
const sourceRoot=fileURLToPath(new URL('../public/nyc-data/',import.meta.url));
const repo=fileURLToPath(new URL('../',import.meta.url));
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const word=(v,signed=false)=>{const b=Buffer.allocUnsafe(2);signed?b.writeInt16LE(v):b.writeUInt16LE(v);return b};
const u32=v=>{const b=Buffer.allocUnsafe(4);b.writeUInt32LE(v);return b};
function encodeTile(t){
  const chunks=[],identities=[],wordCount={points:0,roofIndices:0,shapeVertices:0,shapeIndices:0};
  for(const b of projectEstateSeam(t).b){
    const [height,base,year,bin,,poly]=b;
    const identity=Buffer.alloc(6+poly.length);identity.writeUInt32LE(bin);identity.writeUInt16LE(year,4);identities.push(identity);
    // ShapeUtils removes duplicate closing vertices. Do so before indexing both
    // walls and roofs so source and baked triangle indices always agree.
    const rings=poly.map((r,k)=>{
      const pts=[];for(let i=0;i<r.length;i+=2)pts.push(new Vector2(r[i],r[i+1]));
      const closed=pts.length>3&&pts[0].equals(pts.at(-1));if(closed)pts.pop();
      if(pts.length<3)throw Error('Short footprint ring');
      // Always wind outer CCW in x/z, holes CW; reversed source rings exist.
      const reversed=(ShapeUtils.area(pts)<0)!==(k>0);if(reversed)pts.reverse();identity[6+k]=(reversed?1:0)+(closed?2:0);return pts;
    });
    const plan=residentOriginalRoof(b,"unmatched"),replace=plan?.far;
    const faces=replace?[]:ShapeUtils.triangulateShape(rings[0],rings.slice(1)),points=rings.flat(),wide=points.length>255;
    // Optional exact float32 indexed original silhouette. Primary near/far
    // shape is the same; parapet retains the original outer flat envelope.
    const shapePoints=[],shapeFaces=[],seen=new Map(),xzPoints=[],xzSeen=new Map(),vertexCodes=[];
    if(replace)for(const t of replace)for(const v of t.p){
      const key=v.join(',');let i=seen.get(key);
      if(i===undefined){
        i=shapePoints.length;seen.set(key,i);shapePoints.push(v);
        const xz=[v[0],v[2]],xzKey=xz.join(',');let j=xzSeen.get(xzKey);
        if(j===undefined){j=xzPoints.length;xzSeen.set(xzKey,j);xzPoints.push(xz)}
        if(v[1]!==plan.wallTop&&v[1]!==plan.topM)throw Error("Unsupported intermediate roof datum");
        vertexCodes.push(j+(v[1]===plan.topM?128:0));
      }
      shapeFaces.push(i);
    }
    const mat=appearance(b).material,family=mat==='brick'?0:mat==='stone'?1:2;
    const head=Buffer.alloc(8);head.writeInt16LE(base);head.writeUInt16LE(height,2);head[4]=family*4+((bin>>>0)%4)+(replace?128:0);head.writeUInt8(rings.length,5);head.writeUInt16LE(faces.length*3,6);chunks.push(head);
    if(replace){
      if(shapePoints.length>255||shapeFaces.length>288||xzPoints.length>127||!shapePoints.length||!shapeFaces.length||!xzPoints.length)throw Error("Original roof shape exceeds budget");
      const shape=Buffer.allocUnsafe(9);shape.writeFloatLE(plan.wallTop);shape.writeUInt16LE(shapePoints.length,4);shape.writeUInt16LE(shapeFaces.length,6);shape[8]=xzPoints.length;chunks.push(shape);
    }
    for(const ring of rings){
      const bytes=Buffer.allocUnsafe(2+ring.length*4);bytes.writeUInt16LE(ring.length);
      ring.forEach(({x,y},i)=>{bytes.writeInt16LE(x,2+i*4);bytes.writeInt16LE(y,4+i*4)});chunks.push(bytes);
    }
    const idx=Buffer.allocUnsafe(faces.length*3*(wide?2:1));let n=0;
    for(const tri of faces){
      let [a,b,c]=tri;const p=points[a],q=points[b],r=points[c];
      if((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x)>0)[b,c]=[c,b]; // up in Y
      for(const i of [a,b,c]){if(wide)idx.writeUInt16LE(i,n++*2);else idx.writeUInt8(i,n++)}
    }
    chunks.push(idx);wordCount.points+=points.length;wordCount.roofIndices+=n;
    if(replace){
      // All proposed silhouettes have only two Y levels; encode X/Z
      // exactly once per unique pair, preserving GPU Float32 precision.
      const v=Buffer.allocUnsafe(xzPoints.length*8);
      xzPoints.forEach((p,n)=>p.forEach((x,k)=>v.writeFloatLE(x,n*8+k*4)));
      chunks.push(v,Buffer.from(vertexCodes),Buffer.from(shapeFaces));
      wordCount.shapeVertices+=shapePoints.length;wordCount.shapeIndices+=shapeFaces.length;
    }
  }
  const body=Buffer.concat(chunks),[x,z]=t.id.split(',').map(Number);
  return Buffer.concat([word(x,true),word(z,true),word(t.b.length),word(wordCount.points),u32(wordCount.roofIndices),u32(body.length),u32(wordCount.shapeVertices),u32(wordCount.shapeIndices),u32(identities.reduce((n,b)=>n+b.length,0)),body,...identities]);
}
export function compileOverview(){
  const raw=readFileSync(join(sourceRoot,'manifest.json')),m=JSON.parse(raw),packs={},skylineSkins={},files=new Map();
  for(const name of Object.keys(m.packSizes).sort()){
    const src=readFileSync(join(sourceRoot,name)),records=[];if(src.length!==m.packSizes[name])throw Error('Wrong map pack size');
    for(const [id,[n,start,len,parts]] of Object.entries(m.tiles)){
      if(n!==name||!parts)continue;
      const t=JSON.parse(gunzipSync(src.subarray(start,start+len)));if(t.id!==id||t.b.length!==parts)throw Error('Wrong map member');records.push(encodeTile(t));
      // Manifest rows follow the canonical source-part order and the original
      // >=55m test (four heights round to 550dm just below that threshold).
      const rows=m.skyline[id]??[];let cursor=0;const codes=[];
      for(const row of rows){
        let found;
        while(cursor<t.b.length){
          const b=t.b[cursor++];if(b[0]!==row[4]||b[1]!==row[5])continue;
          const ring=b[5][0],xs=[],zs=[];for(let i=0;i<ring.length;i+=2){xs.push(ring[i]);zs.push(ring[i+1])}
          if(Math.abs(Math.max(...xs)-Math.min(...xs)-row[2])>2||Math.abs(Math.max(...zs)-Math.min(...zs)-row[3])>2)continue;
          const kind=appearance(b).material,layer=(kind==='brick'?0:kind==='stone'?2:4)+Number((b[2]>0&&b[2]<1920)||b[3]%3===0);
          found=layer+8*Number(b[2]>0&&b[2]<1940);break;
        }
        if(found===undefined)throw Error('Unmatched skyline facade '+id);codes.push(found);
      }
      if(codes.length)skylineSkins[id]=Buffer.from(codes).toString('base64');
    }
    if(!records.length)continue;
    const bytes=Buffer.concat([Buffer.from('NYH3'),word(records.length),...records]),gz=gzipSync(bytes,{level:9}),sha=hash(gz);
    if(gz.length>450000||bytes.length>1500000)throw Error('Overview pack exceeds budget');
    const fname=name.slice(0,-4)+'-'+sha.slice(0,16)+'.bin';
    files.set('public/nyc-hlod/'+fname,gz);
    packs[name]={file:fname,bytes:gz.length,raw:bytes.length,sha256:sha};
  }
  files.set('src/nyc/building-overview-index.json',Buffer.from(JSON.stringify({version:3,sourceManifestSha256:hash(raw),canonicalSha256:hash(JSON.stringify(m)),skylineSkins,packs},null,2)+'\n'));
  return files;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const check=process.argv.includes('--check'),files=compileOverview();
  for(const [file,data] of files){const path=join(repo,file);if(check){if(!data.equals(readFileSync(path)))throw Error('Stale '+file)}else{mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data)}}
  console.log(`${check?'Verified':'Compiled'} ${files.size-1} local footprint packs; ${[...files].filter(([n])=>n.endsWith('.bin')).reduce((a,[,b])=>a+b.length,0)} bytes compressed.`);
}
