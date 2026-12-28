import type {Manifest,Tile} from "../model.ts";

export type XY=readonly [number,number];
export type DisplayPin={id:string;tile:string;part:number;bin:number;tuple:string;path:readonly XY[];bottom:number;top:number;width:number;seed:number};
const one='[1027,165,1908,1022581,0,[[4397,3023,4292,3452,4125,3360,4210,3206,4217,3210,4338,2991]]]';
export const displayPins:readonly DisplayPin[]=[
 {id:"One Times Square G1 East",tile:"10,-1",part:11,bin:1022581,tuple:one,path:[[5557.052,-194.4644],[5553.8878,-181.5364]],bottom:21,top:66.3644,width:13.3096,seed:0},
 {id:"One Times Square DX corner",tile:"10,-1",part:11,bin:1022581,tuple:one,path:[[5542.7417,-169.1591],[5531.0729,-175.5874],[5537.5106,-187.251]],bottom:22,top:52.7086,width:26.6446,seed:1},
 {id:"Nasdaq curved Broadway/43rd",tile:"10,-1",part:124,bin:1085682,tuple:'[2246,171,1998,1085682,0,[[5404,3351,5122,3866,4866,3726,4855,3747,4657,3639,4642,3627,4622,3606,4612,3590,4602,3563,4597,3535,4599,3497,4689,3092,4701,3065,4711,3054,4728,3040,4749,3031,4778,3028,4807,3034]]]',path:[[5585.9499,-194.3647],[5587.8978,-203.1304],[5589.2092,-206.0811],[5590.374,-207.3624],[5592.2484,-208.906],[5594.6331,-209.928],[5597.8536,-210.2611],[5601.0598,-209.5978],[5601.1734,-209.5374]],bottom:21.6,top:58.176,width:25.6032,seed:2},
 {id:"Marriott Broadway 45–46th",tile:"10,-1",part:114,bin:1024727,tuple:'[1760,134,1985,1024727,0,[[3858,342,3935,198,4135,306,4211,165,4273,198,4335,83,5109,500,5078,623,5006,584,4977,638,5000,647,5020,660,5042,686,5053,708,5058,732,5058,757,5050,789,5037,811,5020,829,5006,838,4984,849,4959,854,4934,854,4918,850,4895,840,4875,826,4848,875,4966,939,4934,1058,4858,1017,4848,1035,3945,547,3951,536,3909,514,3970,402]]]',path:[[5614.7378,-471.9002],[5632.0809,-462.5565],[5626.8249,-436.0703],[5625.998,-432.7626],[5614.005,-404.9513],[5604.4094,-407.5176],[5595.4839,-412.3411]],bottom:22.4,top:46.079912,width:100.47732,seed:3},
 {id:"TSX Broadway 47th",tile:"11,-1",part:143,bin:1085493,tuple:'[1460,149,1913,1085493,0,[[1368,321,1240,558,1020,439,1004,469,672,290,780,89,796,72,816,59,839,51,862,50,878,52,901,59,914,68,932,84]]]',path:[[5698.6687,-484.2295],[5709.1406,-503.7189],[5710.9219,-505.6116],[5713.1346,-507.0498],[5715.7005,-507.9423],[5718.2426,-508.0528],[5720.0196,-507.8307],[5722.5627,-507.0567],[5724.05,-506.0271],[5725.8074,-504.4649],[5742.4054,-495.4426]],bottom:22.7486,top:50.5616,width:60.124932,seed:4},
];
export const memberPins:Readonly<Record<string,readonly [string,number,number,string]>>={
 "10,-1":["row--01-00.bin",134409,9447,"bfc354df99fbcfcb17908a7b494ad3262a9cbc83b5ee1db826a742df1ca8894a"],
 "11,-1":["row--01-00.bin",176005,10053,"3299ee2367bcda29a2468dbb430cc2fc269ed8ca1c1f6c5e7fdbe54c50d8d00f"]
};
const qualified=new WeakMap<Tile,string>(),verification=new WeakMap<Tile,object>();
export async function prepareTimesSquareDisplays(tile:Tile,member:ArrayBuffer,manifest:Manifest){
 // Every validation attempt revokes the old identity first, including an
 // absent/changed manifest and a new attempt racing an older digest.
 const token={};verification.set(tile,token);qualified.delete(tile);
 const id=tile.id,pin=memberPins[id],ref=manifest.tiles?.[id];
 if(!pin||!ref||ref[0]!==pin[0]||ref[1]!==pin[1]||ref[2]!==pin[2]||member.byteLength!==pin[2])return false;
 try{
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",member)),x=>x.toString(16).padStart(2,"0")).join("");
   const latest=manifest.tiles?.[id];
   if(verification.get(tile)!==token||tile.id!==id||!latest||latest[0]!==pin[0]||latest[1]!==pin[1]||latest[2]!==pin[2]||sha!==pin[3])return false;
   qualified.set(tile,id);return true;
 }catch{return false}
}
export function approvedPin(tile:Tile,p:DisplayPin){
 return qualified.get(tile)===tile.id&&p.tile===tile.id&&tile.b[p.part]?.[3]===p.bin&&
   tile.b.filter(b=>b[3]===p.bin).length===1&&JSON.stringify(tile.b[p.part])===p.tuple;
}
export function approvedDisplayPins(tile:Tile){return displayPins.filter(p=>approvedPin(tile,p))}
