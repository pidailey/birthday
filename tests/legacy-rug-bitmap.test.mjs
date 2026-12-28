
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ScreenBitmapGate} from '../src/rooms/mansion/screen-bitmap.ts';
const turn=()=>new Promise(resolve=>setImmediate(resolve));

test('waitIdle is bounded and canceled without releasing or duplicating the physical bitmap slot',async()=>{
 const gate=new ScreenBitmapGate(),started=Promise.withResolvers(),physical=Promise.withResolvers(),abort=new AbortController();
 let closed=0,launches=0;
 const first=gate.export(()=>{launches++;started.resolve();return physical.promise},1000,abort.signal);
 await started.promise;abort.abort();await assert.rejects(first,/canceled/);
 assert.equal(gate.pending,true);
 for(let i=0;i<4;i++){
   const departed=new AbortController(),waiting=gate.waitIdle(1000,departed.signal);
   departed.abort();assert.equal(await waiting,false);
 }
 assert.equal(await gate.waitIdle(5),false);assert.equal(gate.pending,true);
 const waiting=gate.waitIdle(1000);physical.resolve({close(){closed++}});
 assert.equal(await waiting,true);await turn();assert.equal(closed,1);assert.equal(launches,1);assert.equal(gate.pending,false);
 assert.equal(await gate.waitIdle(5),true);
});
function actualRugLoader(fetchBitmap,decode,warn){
 const src=readFileSync(new URL('../src/rooms/mansion/legacy-room/interior.ts',import.meta.url),'utf8');
 const start=src.indexOf('    async loadRug(signal: AbortSignal)'),end=src.indexOf('    bedroomLighting(',start);assert(start>=0&&end>start);
 const body=src.slice(start,end).replace('signal: AbortSignal','signal');
 return new Function('ScreenBitmapGate','fetch','createImageBitmap','warn',`
   let rugBitmap,rugGeneration=0;const rugGate=new ScreenBitmapGate(),
   rug={visible:false,scale:{y:0}},rugTexture={image:null,needsUpdate:false,dispose(){}},rugUrl='fixture.png',console={warn};
   const api={${body}};return {api,rug,rugTexture,rugGate}
 `)(ScreenBitmapGate,fetchBitmap,decode,warn);
}
test('actual L1 reentry waits for canceled physical decode, closes stale bitmap, publishes only newest unchanged rug pixels',async()=>{
 const first=Promise.withResolvers(),started=Promise.withResolvers();
 let requests=0,launched=0,oldClosed=0,newClosed=0,peak=0,active=0;
 const bitmap={width:700,height:506,close(){newClosed++}};
 const room=actualRugLoader(async()=>{requests++;return {ok:true,blob:async()=>({original:true})}},
  async(blob,opts)=>{assert.equal(blob.original,true);assert.deepEqual(opts,{imageOrientation:'flipY'});launched++;active++;peak=Math.max(peak,active);
   try{if(launched===1){started.resolve();return await first.promise}return bitmap}finally{active--}},assert.fail);
 const old=new AbortController(),reopen=new AbortController(),a=room.api.loadRug(old.signal);
 await started.promise;old.abort();await a;
 const b=room.api.loadRug(reopen.signal);await turn();
 assert.equal(requests,1);assert.equal(launched,1);assert.equal(room.rug.visible,false);
 first.resolve({width:700,height:506,close(){oldClosed++}});await b;
 assert.equal(oldClosed,1);assert.equal(peak,1);assert.equal(requests,2);assert.equal(launched,2);
 assert.equal(room.rug.visible,true);assert.equal(room.rugTexture.image,bitmap);assert.equal(room.rugTexture.needsUpdate,true);assert.equal(room.rug.scale.y,506/700);
 room.api.unloadRug();assert.equal(newClosed,1);assert.equal(room.rug.visible,false);assert.equal(room.rugTexture.image,null);
});
test('unload invalidates physical completion even without signal delivery and never publishes stale image',async()=>{
 const physical=Promise.withResolvers(),started=Promise.withResolvers();let closed=0;
 const room=actualRugLoader(async()=>({ok:true,blob:async()=>({})}),()=>{started.resolve();return physical.promise},assert.fail);
 const pending=room.api.loadRug(new AbortController().signal);await started.promise;
 room.api.unloadRug();
 physical.resolve({width:700,height:506,close(){closed++}});await pending;
 assert.equal(closed,1);assert.equal(room.rug.visible,false);assert.equal(room.rugTexture.image,null);
});
