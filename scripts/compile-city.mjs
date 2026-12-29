// Offline desktop façade pages. Reuse the exact street, opening, landmark and
// footprint rules the pedestrian renderer uses, including tile-edge blockers.
import {readdirSync,unlinkSync,readFileSync,writeFileSync,mkdirSync,renameSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
import {StreetSpace} from '../src/nyc/clearance.ts';
import {validateTileDetail,validateTemplates,validateIndex} from '../src/nyc/detail-sidecars.ts';
import {prepareHistoricalCrown,historicalCrownFor} from '../src/nyc/historical-crown.ts';
import {prepareRoofPatches,roofPatchFor} from '../src/nyc/roof-patches.ts';
import {residentOriginalRoof} from '../src/nyc/facade-architecture/original-roof-owner.ts';
import {CHARLES_BIN} from '../src/nyc/landmarks/charles-identity.ts';
import {CARNEGIE_BIN} from '../src/nyc/landmarks/carnegie-identity.ts';
import {MERCHANT_BIN} from '../src/nyc/merchant-identity.ts';
import {primaryStorefront} from '../src/nyc/facade-architecture/storefront-identity.ts';
import {sourceFrontage} from '../src/nyc/resident-storefronts.ts';
import {frontageStreet} from '../src/nyc/facade-architecture/frontage.ts';
import {architecturePlan,qualifiedEdgeRecipe,facadeRandom} from '../src/nyc/facade-architecture/plan.ts';
import {apertureProfile} from '../src/nyc/facade-architecture/openings.ts';
import {facadePlan,streetLevelPlan} from '../src/nyc/near-facade.ts';
import {appearance} from '../src/nyc/model.ts';
import {CITY_LAYOUT} from '../src/nyc/city-page.ts';

const root=fileURLToPath(new URL('../',import.meta.url));
const base=root+'public/nyc-data/', detail=root+'offline/nyc-building-detail/';
const json=file=>JSON.parse(readFileSync(file));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const exceptions=new Set([CHARLES_BIN,MERCHANT_BIN,CARNEGIE_BIN]);

export function bakeTile(tile,recipes,space){
  const vertices=[],indices=[];
  let fronts=0;
  for(const b of tile.b){
    const [height,base,year,id,approx,poly]=b;
    if(approx||height<35||exceptions.has(id)||historicalCrownFor(tile,b)||roofPatchFor(tile,b))continue;
    residentOriginalRoof(b,'unmatched');
    const shop=primaryStorefront(tile,b),family=appearance(b).material;
    const color=family==='glass'?[.20,.25,.28]:family==='stone'?[.47,.43,.36]:
      id%3===0||year>0&&year<1915?[.29,.16,.105]:[.36,.145,.082];
    for(let i=0;i<poly[0].length/2;i++){
      const e=sourceFrontage(b,i);
      if(!e||!frontageStreet(e,tile.centers)||!space.frontageClear(tile.id,b,e,.48))continue;
      const store=shop?.edgeIndex===i;
      const recipe=store?undefined:qualifiedEdgeRecipe(b,e.length,i,recipes.get(b));
      const plan=facadePlan(b,e.length,recipe,i),arch=architecturePlan(b,i,recipe);
      const street=streetLevelPlan(b,e.length,plan.columns,i,recipe);
      if(street.kind==='storefront'&&!store){street.kind='residential';street.entrance=-1}
      const width=e.length/plan.columns,forward=e.tx*e.nz-e.tz*e.nx>0;
      // Keep resident illustrated shop signs and panes authoritative.
      const start=indices.length;
      for(let row=store?1:0;row<16;row++){
        const y=base/10+(row===0?0:plan.groundHeight+(row-1)*plan.floorHeight);
        const h=Math.min(row?plan.floorHeight:plan.groundHeight,e.clip.top-y-.24);
        if(h<1.5)break;
        for(let col=0;col<plan.columns;col++){
          const key=i*91+row*41+col*71,variation=facadeRandom(id,i,key);
          const use=row?'window':col===street.entrance?'entrance':street.kind;
          const a=apertureProfile(arch,use,width,h,variation,row?recipe?.window:undefined);
          const tint=color.map((v,k)=>v*arch.wallTint[k]*(.94+.06*variation));
          const first=vertices.length/CITY_LAYOUT.stride;
          const seed=facadeRandom(id,i,key+3);
          // In front of the massing but behind the close pass's 34 mm recess.
          for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
            const x=(col+u)*width;
            vertices.push(e.ax+e.tx*x+e.nx*.022,y+v*h,e.az+e.tz*x+e.nz*.022,
              e.nx,0,e.nz,u,v,a.jamb/width,a.sill/h,1-a.jamb/width,1-a.lintel/h,...tint,seed);
          }
          for(const n of forward?[0,1,2,0,2,3]:[0,2,1,0,3,2])indices.push(first+n);
        }
      }
      if(indices.length>start)fronts++;
    }
  }
  const cells=indices.length/6;
  if(cells>CITY_LAYOUT.maxCells)throw Error('City page exceeds cap '+tile.id);
  const bytes=Buffer.concat([Buffer.from(new Float32Array(vertices).buffer),Buffer.from(new Uint32Array(indices).buffer)]);
  return {cells,fronts,bytes};
}

// Only reuse the cache when every input and output still matches. Include the
// source modules and pinned recipes, even when their names have not changed.
function fingerprint(){
  const digest=createHash('sha256');
  for(const folder of ['src/nyc','public/nyc-data','offline/nyc-building-detail','scripts']){
    for(const f of readdirSync(root+folder,{recursive:true}).sort()){
      if(!/\.(?:ts|mjs|json|bin)$/.test(f))continue;
      digest.update(folder+'/'+f+'\0');digest.update(readFileSync(root+folder+'/'+f));
    }
  }
  return digest.update(readFileSync(root+'package-lock.json')).digest('hex');
}
export async function compileCity(out=root+'public/city-pages'){
  const inputs=fingerprint();
  try{
    const cached=json(out+'/index.json');
    if(cached.inputs===inputs&&Object.keys(cached.pages).length&&Object.values(cached.pages).every(p=>
      /^[a-f0-9]{64}$/.test(p.sha)&&hash(readFileSync(out+'/'+p.sha+'.bin'))===p.sha)){
      console.log('Verified cached city pages',cached.cells);return cached;
    }
  }catch{/* First build or incomplete cache. */}
  const manifest=json(base+'manifest.json'),index=validateIndex(json(detail+'coverage-manifest.json'),manifest);
  const templates=validateTemplates(json(detail+'facade-templates.json'));
  const packs=new Map(),tiles=new Map(),space=new StreetSpace(),pages={};
  function member(file,start,len){
    if(!packs.has(file))packs.set(file,readFileSync(file));
    return packs.get(file).subarray(start,start+len);
  }
  mkdirSync(out,{recursive:true});
  for(const [id,[pack,start,len,count]] of Object.entries(manifest.tiles)){
    if(!count)continue;
    const slice=member(base+pack,start,len),raw=JSON.parse(gunzipSync(slice));
    if(raw.id!==id||raw.b.length!==count)throw Error('Map mismatch '+id);
    const buffer=Uint8Array.from(slice).buffer;
    await prepareHistoricalCrown(raw,buffer,manifest);await prepareRoofPatches(raw,buffer,manifest);
    const tile=projectEstateSeam(raw);
    space.add(tile);tiles.set(id,{tile,raw});
  }
  let cells=0,fronts=0,bytes=0;
  for(const [id,{tile,raw}] of tiles){
    const ref=index.tiles[id],packed=member(detail+ref.pack,ref.offset,ref.length);
    if(hash(packed)!==ref.compressedSha256)throw Error('Recipe mismatch '+id);
    const {recipes}=await validateTileDetail(JSON.parse(gunzipSync(packed)),raw,templates);
    const page=bakeTile(tile,recipes,space);
    if(!page.cells)continue;
    const data=gzipSync(page.bytes,{level:6}),sha=hash(data);
    if(data.length>CITY_LAYOUT.maxPacked)throw Error('Compressed page exceeds cap '+id);
    writeFileSync(out+'/'+sha+'.bin',data);
    pages[id]={sha,cells:page.cells,fronts:page.fronts,bytes:data.length};
    cells+=page.cells;fronts+=page.fronts;bytes+=data.length;
  }
  const result={inputs,version:CITY_LAYOUT.version,pages,cells,fronts,bytes};
  writeFileSync(out+'/index.tmp',JSON.stringify(result));renameSync(out+'/index.tmp',out+'/index.json');
  const keep=new Set(Object.values(pages).map(p=>p.sha+'.bin'));
  for(const f of readdirSync(out))if(/^[a-f0-9]{64}\.bin$/.test(f)&&!keep.has(f))unlinkSync(out+'/'+f);
  console.log({pages:Object.keys(pages).length,fronts,cells,bytes,westVillage:pages['7,4']});
  return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await compileCity();
