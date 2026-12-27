// node scripts/prepare-city-surfaces.mjs <cache> [--fetch]
// ImageMagick 6. Verified originals are kept outside the deployed tree.
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdirSync,readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
const dir=fileURLToPath(new URL("../public/nyc-data/textures/street/",import.meta.url));
const cache=process.argv[2];
if(!cache)throw Error("Supply a private cache directory");
mkdirSync(cache,{recursive:true});
const {assets}=JSON.parse(readFileSync(join(dir,"sources.json")));
for(const {id,size,maps} of assets)for(const [channel,sha256] of Object.entries(maps)){
  const name=id+"_"+channel+"_1k.jpg",source=join(cache,name);
  if(!existsSync(source)&&process.argv.includes("--fetch")){
    execFileSync("curl",["-fLSs","--retry","2","-A","TheGngHouse-offline-assets/1.0","https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/"+id+"/"+name,"-o",source]);
  }
  if(createHash("sha256").update(readFileSync(source)).digest("hex")!==sha256)throw Error("Unexpected input "+name);
  execFileSync("convert",[source,"-strip","-filter","Lanczos","-resize",size+"x"+size+"!","-quality",channel==="nor_gl"?"91":"85",join(dir,id+"_"+channel+".webp")]);
}
