import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {electStorefronts,storefrontGeometryKey} from '../src/nyc/facade-architecture/storefront-pick.ts';
import {validateIndex,validateTemplates,validateTileDetail,DETAIL_MANIFEST_SHA} from '../src/nyc/detail-sidecars.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
const source=new URL('../public/nyc-data/',import.meta.url),detailUrl=new URL('../offline/nyc-building-detail/',import.meta.url);
const dst=new URL('../src/nyc/facade-architecture/storefront-index.json',import.meta.url);
const hash=b=>createHash('sha256').update(b).digest('hex');
export async function makeStorefrontIndex(){
  const manifestBytes=readFileSync(new URL('manifest.json',source)),manifest=JSON.parse(manifestBytes),
    indexBytes=readFileSync(new URL('coverage-manifest.json',detailUrl)),index=validateIndex(JSON.parse(indexBytes),manifest);
  if(hash(indexBytes)!==DETAIL_MANIFEST_SHA)throw Error('Invalid source coverage manifest.');
  const templatesBytes=readFileSync(new URL(index.templates.file,detailUrl));
  if(hash(templatesBytes)!==index.templates.sha256)throw Error('Invalid source templates.');
  const templates=validateTemplates(JSON.parse(templatesBytes)),packs=new Map,tiles={};
  const get=url=>{let v=packs.get(url.href);if(!v){v=readFileSync(url);packs.set(url.href,v)}return v};
  let parts=0,shops=0,qualifiedOnly=0;
  for(const [id,[name,at,n]] of Object.entries(manifest.tiles)){
    const bytes=get(new URL(name,source)).subarray(at,at+n),tile=JSON.parse(gunzipSync(bytes)),ref=index.tiles[id];
    const member=get(new URL(ref.pack,detailUrl)).subarray(ref.offset,ref.offset+ref.length),raw=gunzipSync(member);
    if(tile.id!==id||hash(member)!==ref.compressedSha256||hash(raw)!==ref.decodedSha256)throw Error('Tile mismatch: '+id);
    const detail=await validateTileDetail(JSON.parse(raw),tile,templates),projected=projectEstateSeam(tile);
    const records=electStorefronts(projected,detail);
    // Sparse sorted records contain ONLY authored illustration keys, no labels,
    // addresses or personal identities; HLOD and resident geometry share them.
    const encoded=[];let lastPart=0, lastBin=0;
    const varuint=n=>{if(!Number.isSafeInteger(n)||n<0||n>0xffffffff)throw Error('Invalid storefront integer');while(n>=128){encoded.push((n%128)|128);n=Math.floor(n/128)}encoded.push(n)};
    varuint(tile.b.length);
    const key=storefrontGeometryKey(projected);for(let i=0;i<4;i++)encoded.push((key>>>(i*8))&255);
    for(const r of records){
      varuint(r.part-lastPart);lastPart=r.part;
      const delta=r.bin-lastBin;varuint(delta<0?-2*delta-1:2*delta);lastBin=r.bin;
      varuint(r.edge*2+(r.fallback?0:1));if(!r.fallback)qualifiedOnly++;
    }
    tiles[id]=Buffer.from(encoded).toString('base64');parts+=tile.b.length;shops+=records.length;
  }
  return {schema:1,source:hash(manifestBytes),detail:hash(indexBytes),parts,shops,qualifiedOnly,tiles};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const data=await makeStorefrontIndex(),out=JSON.stringify(data)+'\n';
  if(process.argv.includes('--check')){if(readFileSync(dst,'utf8')!==out)throw Error('Storefront descriptor index is stale.')}
  else writeFileSync(dst,out);
  console.log(JSON.stringify({parts:data.parts,shops:data.shops,qualifiedOnly:data.qualifiedOnly,bytes:out.length,gzipBytes:gzipSync(out).length,sha256:hash(out)}));
}
