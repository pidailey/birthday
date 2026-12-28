import test from 'node:test';
import assert from 'node:assert/strict';
import {footprintGeometry} from '../src/nyc/building-overview-geometry.ts';

// Bounded synthetic NYH2 triangle roof descriptor. Real-pack tests separately
// check all 1,524 exact source custom silhouettes and every ordinary ring.
function sample(){
  const b=Buffer.alloc(8+9+2+12+3*8+3+3);
  b.writeUInt16LE(60,2);b[4]=128;b[5]=1;
  b.writeFloatLE(5,8);b.writeUInt16LE(3,12);b.writeUInt16LE(3,14);b[16]=3;
  b.writeUInt16LE(3,17);for(const [i,[x,z]] of [[0,0],[20,0],[0,20]].entries()){b.writeInt16LE(x,19+i*4);b.writeInt16LE(z,21+i*4)}
  for(const [i,[x,z]] of [[0,0],[2,0],[0,2]].entries()){b.writeFloatLE(x,31+i*8);b.writeFloatLE(z,35+i*8)}
  b.set([0,129,2,0,1,2],55);
  return b;
}
const tile=b=>({id:'0,0',ix:0,iz:0,parts:1,points:3,roofIndices:0,shapeVertices:3,shapeIndices:3,body:new DataView(b.buffer,b.byteOffset,b.byteLength)});
test('bounded original-silhouette extension rejects malformed count, value, datum and index before geometry admission',()=>{
  const g=footprintGeometry(tile(sample()));assert.equal(g.attributes.position.count,9);assert.equal(g.index.count,21);g.dispose();
  for(const change of [b=>b.writeFloatLE(NaN,8),b=>b.writeFloatLE(7,8),b=>b[16]=128,b=>b.writeUInt16LE(289,14),b=>b.writeFloatLE(-3,31),b=>b[55]=15,b=>b[56]=1,b=>b[60]=3]){
    const b=sample();change(b);assert.throws(()=>footprintGeometry(tile(b)),/Invalid distant building data/);
  }
  assert.throws(()=>footprintGeometry(tile(sample().subarray(0,-1))),/Invalid distant building data/);
});
