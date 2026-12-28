/** Offline, deterministic generator. Runs against the repository's pinned Three version;
 * no image buffers, external assets, sockets or network access. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createOctagonalLampResources} from '../src/nyc/street-furniture/octagonal-lamp.ts';

class BlobReader {
  readAsArrayBuffer(blob){blob.arrayBuffer().then(value=>{this.result=value;this.onloadend?.()}).catch(e=>this.onerror?.(e))}
  readAsDataURL(){throw new Error('This lamp must have no embedded or external textures')}
}
export async function generateStreetlamp(){
  if(typeof globalThis.FileReader==='undefined')globalThis.FileReader=BlobReader;
  const resources=createOctagonalLampResources('near');
  try{
    const asset=resources.model();
    asset.userData={units:'metres',up:'+Y',roadway:'+Z',location:'not surveyed',kind:'NYC octagonal standard family; independently authored'};
    const glb=await new GLTFExporter().parseAsync(asset,{binary:true,onlyVisible:true,includeCustomExtensions:false});
    return Buffer.from(glb);
  }finally{resources.dispose()}
}
const path=fileURLToPath(new URL('../offline/street-furniture/nyc-octagonal-cobrahead.glb',import.meta.url));
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const b=await generateStreetlamp();
  if(process.argv.length!==3||!['--check','--write'].includes(process.argv[2]))throw new Error('Pass --write to generate, or --check to compare the pinned offline asset.');
  if(process.argv[2]==='--write'){await mkdir(dirname(path),{recursive:true});await writeFile(path,b)}
  else if(!b.equals(await readFile(path)))throw new Error('Pinned octagonal lamp does not match generator');
  console.log('bytes',b.length,'sha256',createHash('sha256').update(b).digest('hex'));
}
