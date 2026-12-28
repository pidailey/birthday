import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {CARNEGIE_MODEL_BYTES,CARNEGIE_MODEL_SHA,CARNEGIE_MODEL_PARTS,loadCarnegieBytes} from '../src/nyc/landmarks/carnegie-identity.ts';
const parts=CARNEGIE_MODEL_PARTS,raw=parts.map(p=>readFileSync('public/'+p.file));
const ab=b=>Uint8Array.from(b).buffer,sha=b=>createHash('sha256').update(b).digest('hex');
const exact=(i)=>ab(raw[i]);
function reader(signal,changes={}){
 const calls=[];let active=0,max=0;
 const read=async(file,limit,s)=>{
  const i=calls.length;calls.push(file);assert.equal(s,signal);assert.equal(file,parts[i].file);assert.equal(limit,parts[i].bytes);
  active++;max=Math.max(max,active);try{return changes[i]?await changes[i]():exact(i)}finally{active--}
 };
 return {calls,read,max:()=>max};
}
const abort=()=>new AbortController();
test('shipping contains exactly two contiguous content-addressed Carnegie model parts and no public duplicate',async()=>{
 assert.equal(parts.length,2);let offset=0;
 for(let i=0;i<parts.length;i++){
  const p=parts[i];assert.equal(p.offset,offset);assert.equal(p.bytes,raw[i].length);assert.ok(p.bytes<=10.5*1024*1024);assert.equal(p.sha256,sha(raw[i]));assert.ok(p.file.endsWith('-'+p.sha256.slice(0,16)+'.bin'));offset+=p.bytes;
 }
 assert.equal(offset,CARNEGIE_MODEL_BYTES);assert.equal(sha(Buffer.concat(raw)),CARNEGIE_MODEL_SHA);
 assert.deepEqual(readdirSync('public/nyc-landmarks').filter(f=>f.startsWith('carnegie-exterior-')).sort(),parts.map(p=>p.file.split('/').pop()).sort());
 assert.ok(!existsSync('public/nyc-landmarks/carnegie-exterior-61d08d274e128f67.glb'));
 const c=JSON.parse(readFileSync('public/nyc-landmarks/credits.json')).historical_building_models.find(x=>x.bin===1046980);
 assert.equal(c.asset_sha256,CARNEGIE_MODEL_SHA);assert.equal(c.asset_bytes,CARNEGIE_MODEL_BYTES);assert.equal(c.source_sha256,'bcabb3a9ce2702d683acbaa6ec57b71f10d7becd4b6e2128218f1eb1beb53960');
 assert.deepEqual(c.asset_parts,parts.map(p=>({...p,file:p.file.split('/').pop()})));
 const ctrl=abort(),r=reader(ctrl.signal),assembled=await loadCarnegieBytes(ctrl.signal,r.read);
 assert.deepEqual(r.calls,parts.map(p=>p.file));assert.equal(r.max(),1);assert.equal(assembled.byteLength,CARNEGIE_MODEL_BYTES);assert.equal(sha(new Uint8Array(assembled)),CARNEGIE_MODEL_SHA);
 assert.ok(Buffer.from(assembled).equals(Buffer.concat(raw)));
});
for(const i of [0,1]){
 test('missing or truncated/oversized part '+(i+1)+' is rejected without further read',async()=>{
  for(const [change,message] of [[()=>Promise.reject(Error('missing fixture part')),/missing fixture part/],[()=>ab(raw[i].subarray(0,-1)),/size mismatch/],[()=>new ArrayBuffer(parts[i].bytes+1),/size mismatch/]]){
   const ctrl=abort(),r=reader(ctrl.signal,{[i]:change});await assert.rejects(loadCarnegieBytes(ctrl.signal,r.read),message);assert.equal(r.calls.length,i+1);assert.equal(r.max(),1);
  }
 });
 test('equal-length bit flip or swapped part '+(i+1)+' is rejected by its own SHA',async()=>{
  for(const change of [()=>{const b=new Uint8Array(exact(i));b[b.length-5]^=1;return b.buffer},()=>exact(1-i)]){
   const ctrl=abort(),r=reader(ctrl.signal,{[i]:change});await assert.rejects(loadCarnegieBytes(ctrl.signal,r.read),/part checksum mismatch/);assert.equal(r.calls.length,i+1);assert.equal(r.max(),1);
  }
 });
}
test('already canceled source never reads a part',async()=>{
 const ctrl=abort();ctrl.abort();const r=reader(ctrl.signal);await assert.rejects(loadCarnegieBytes(ctrl.signal,r.read),/canceled/);assert.equal(r.calls.length,0);
});
test('cancel first part despite an uncooperative reader prevents the second request',async()=>{
 const ctrl=abort(),r=reader(ctrl.signal,{0:()=>{ctrl.abort();return exact(0)}});await assert.rejects(loadCarnegieBytes(ctrl.signal,r.read),/canceled/);assert.equal(r.calls.length,1);
});
test('cancel second in-flight part prevents reconstructed bytes escaping',async()=>{
 const ctrl=abort();let finish,start;const started=new Promise(r=>{start=r}),r=reader(ctrl.signal,{1:()=>new Promise(r=>{finish=r;start()})});
 const pending=loadCarnegieBytes(ctrl.signal,r.read);await started;ctrl.abort();finish(exact(1));await assert.rejects(pending,/canceled/);assert.equal(r.calls.length,2);assert.equal(r.max(),1);
});
