// Individually reviewed historical source silhouettes, approximate visual
// adaptations rather than contemporary surveyed facades. Existing map data,
// collision and ground remain authoritative; other tiles keep their old cap.
import flatiron from "../../scripts/nyc-flatiron-crown/flatiron-crown.json" with {type:"json"};
import jefferson from "../../scripts/nyc-jefferson-market-crown/jefferson-market-crown.json" with {type:"json"};
import empire from "../../scripts/nyc-empire-state-source/empire-state-source.json" with {type:"json"};
import grace from "../../scripts/nyc-grace-source/grace-source.json" with {type:"json"};
import type {Building,Manifest,Tile} from "./model.ts";
type P=[number,number,number];
type F=[number,number,number];
export type HistoricalCrown={
  wallTop:number;seamY:number;sourceTriangles:number;loftTriangles:number;visualTop?:number;originalRing?:number[];wholeSource?:boolean;
  vertices:P[];triangles:F[];
};
type SourceSpec={schema:number;tileId:string;bin:number;tupleSha256:string;source:{
  pack:string;offset:number;length:number;memberSha256:string;gltfSha256:string;
}} & HistoricalCrown;
type Pin={data:SourceSpec;bin:number;pack:string;offset:number;length:number;member:string;tuple:string;source:string;baseDm:number;heightDm:number;vertices:number;sourceTriangles:number;loftTriangles:number;wallTop:number;visualTop?:number;wholeSource?:boolean;seamY?:number;xyBounds?:readonly [number,number,number,number]};
const pins:Readonly<Record<string,Pin>>={
  "10,2":{data:flatiron as unknown as SourceSpec,bin:1016278,pack:"row-+00-00.bin",offset:206057,length:11473,
    member:"a9686c2cb270458fee45125a039f9b2791e2c80e28426531b5d9152e78c287d9",tuple:"bcdd07c385ede63c9257abdeee6338af66e8e66b86da5c5e2a517b30882513bc",source:"112c9dc6aab2a26b6a3c42e615c55ac1f8de53ee6c3da826017523bf6c3aa644",
    baseDm:128,heightDm:915,vertices:559,sourceTriangles:1017,loftTriangles:65,wallTop:96.4690964},
  "8,4":{data:jefferson as unknown as SourceSpec,bin:1082668,pack:"row-+01-00.bin",offset:93394,length:33097,
    member:"3c75b786df940d85a1d9a1aa4ec510cffcf298580e493e575ada4ef35f077352",tuple:"35221ec54a61bb8b4ae4356acf1d11b6c28f11b2348f1642bba463114bcfe576",source:"220b404cacfac012b5aa0ce18ce28f83655ed7efc4233d68dcd9682d1de8c630",
    baseDm:58,heightDm:540,vertices:219,sourceTriangles:287,loftTriangles:125,wallTop:34.0144264},
  "10,4":{data:grace as unknown as SourceSpec,bin:1008997,pack:"row-+01-00.bin",offset:271413,length:15966,
    member:"23073e92d4ed7aa009040a98fb3783006996eb36a7c47033075ca2e52114a5c8",tuple:"81dbbf0e0311dac68a414b430940d586d58bb3a6bae87b412f0ac5026acb1978",source:"e8d78a68e5529ce7c0c068410495fccd5bf9dd8b6f6e816203841617121bc910",
    baseDm:134,heightDm:326,vertices:259,sourceTriangles:460,loftTriangles:54,wallTop:13.4,visualTop:83.504,wholeSource:true,seamY:53.381823},
  "10,1":{data:empire as unknown as SourceSpec,bin:1015862,pack:"row-+00-00.bin",offset:193509,length:12548,
    member:"8dfb9c1335967e83765c29633626b815ecdaffb1451ebe63de4b17251b6681f9",tuple:"fc81fc2b81501c210610a08b5ff291c0545889eaa94d86870f0d6e6727a46d06",source:"29f1328c2d2ab82314b16bb10471e8f6d1f277afb6624da5087c036e03cf5333",
    baseDm:152,heightDm:3776,vertices:1009,sourceTriangles:1928,loftTriangles:46,wallTop:29.6,visualTop:458.8754456,xyBounds:[425.1977123,582.4591822,104.9,217.0335837]},
};
const accepted=new WeakMap<Tile,{building:Building;tuple:string;patch:HistoricalCrown}>();
const digest=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
function valid(p:HistoricalCrown,b:Building,pin:Pin):boolean{
  const top=pin.visualTop??(b[0]+b[1])/10;
  if(p.visualTop!==pin.visualTop||p.wholeSource!==pin.wholeSource)return false;
  if(b[0]!==pin.heightDm||b[1]!==pin.baseDm||b[3]!==pin.bin||b[4]!==0||
     p.vertices.length!==pin.vertices||p.triangles.length!==pin.sourceTriangles+pin.loftTriangles||p.sourceTriangles!==pin.sourceTriangles||p.loftTriangles!==pin.loftTriangles||
     Math.abs(p.wallTop-pin.wallTop)>1e-6||Math.abs(p.seamY-(pin.seamY??(p.wallTop+.6)))>1e-6)return false;
  const [minX,maxX,minZ,maxZ]=pin.xyBounds??[0,512,0,512],tol=pin.xyBounds?1e-6:0;
  if(!p.vertices.every(v=>v.length===3&&v.every(Number.isFinite)&&v[0]>=minX-tol&&v[0]<=maxX+tol&&v[2]>=minZ-tol&&v[2]<=maxZ+tol&&v[1]>=p.wallTop-1e-6&&v[1]<=top+1e-6)||
     Math.abs(Math.max(...p.vertices.map(v=>v[1]))-top)>1e-6)return false;
  return p.triangles.every(f=>{
    if(f.length!==3||new Set(f).size!==3||!f.every(i=>Number.isInteger(i)&&i>=0&&i<p.vertices.length))return false;
    const [a,b,c]=f.map(i=>p.vertices[i]),x=b.map((v,i)=>v-a[i]),y=c.map((v,i)=>v-a[i]);
    return Math.hypot(x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0])>1e-8;
  });
}
/** Verify the exact existing member already fetched by getTile. Missing
 * crypto, stale tuple or malformed sidecar retains the old mapped building. */
export async function prepareHistoricalCrown(tile:Tile,bytes:ArrayBuffer,manifest:Manifest):Promise<void>{
  const pin=pins[tile.id];if(!pin)return;
  accepted.delete(tile);
  try{
    const ref=manifest.tiles[tile.id],s=pin.data;
    if(!ref||ref[0]!==pin.pack||ref[1]!==pin.offset||ref[2]!==pin.length||bytes.byteLength!==pin.length||
      s.schema!==1||s.tileId!==tile.id||s.bin!==pin.bin||s.tupleSha256!==pin.tuple||
      s.source.pack!==pin.pack||s.source.offset!==pin.offset||s.source.length!==pin.length||
      s.source.memberSha256!==pin.member||s.source.gltfSha256!==pin.source||await digest(bytes)!==pin.member)return;
    const matches=tile.b.filter(b=>b[3]===pin.bin);if(matches.length!==1)return;
    const building=matches[0],tuple=JSON.stringify(building),patch=s as HistoricalCrown;
    if(valid(patch,building,pin)&&await digest(new TextEncoder().encode(tuple).buffer as ArrayBuffer)===pin.tuple)
      accepted.set(tile,{building,tuple,patch});
  }catch{/* Optional historical source never breaks mapped tile loading. */}
}
export function historicalCrownFor(tile:Tile,b:Building):HistoricalCrown|undefined{
  const entry=accepted.get(tile);
  return entry&&entry.building===b&&entry.tuple===JSON.stringify(b)?entry.patch:undefined;
}

/** The verified geometric source shape is also used for the explicitly
 * pinned Empire outline in distant render-only residency. Actual map
 * body height and ground collision remain unchanged. */
export function empireFarSource():HistoricalCrown|undefined{
  const pin=pins["10,1"],p=pin.data,r=p.originalRing;
  if(!r||r.length!==20||p.tileId!=="10,1"||p.bin!==pin.bin||p.source.memberSha256!==pin.member||p.source.gltfSha256!==pin.source)return;
  // Structural validation uses the same exact public map identity parameters.
  const b=[pin.heightDm,pin.baseDm,1931,pin.bin,0,[r]] as Building;
  return valid(p,b,pin)?p:undefined;
}

/** Render-only exact owner outline for the historical compound and original spire. */
export function graceFarSource():HistoricalCrown|undefined{
  const pin=pins["10,4"],p=pin.data,r=p.originalRing;
  if(!r||r.length!==64||p.tileId!=="10,4"||p.bin!==pin.bin||p.source.memberSha256!==pin.member||p.source.gltfSha256!==pin.source)return;
  return valid(p,[pin.heightDm,pin.baseDm,1900,pin.bin,0,[r]] as Building,pin)?p:undefined;
}
