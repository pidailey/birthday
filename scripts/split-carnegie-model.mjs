// Reproducible offline packaging of the exact already-verified lossless
// derivative. No conversion, external calls or public unsplit copy.
import {createHash} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {CARNEGIE_MODEL_BYTES,CARNEGIE_MODEL_SHA,CARNEGIE_MODEL_PARTS} from '../src/nyc/landmarks/carnegie-identity.ts';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
if(process.argv.length!==3)throw Error('Usage: node --experimental-strip-types scripts/split-carnegie-model.mjs /path/to/verified-decoded.glb');
const source=readFileSync(process.argv[2]);
if(source.length!==CARNEGIE_MODEL_BYTES||hash(source)!==CARNEGIE_MODEL_SHA)throw Error('Original lossless Carnegie GLB checksum mismatch.');
let cursor=0;
const parts=CARNEGIE_MODEL_PARTS.map(part=>{
 if(part.offset!==cursor)throw Error('Carnegie part layout mismatch.');
 const bytes=source.subarray(cursor,cursor+=part.bytes),out=fileURLToPath(new URL('../public/'+part.file,import.meta.url));
 if(bytes.length!==part.bytes||hash(bytes)!==part.sha256)throw Error('Carnegie part checksum mismatch.');
 if(existsSync(out)&&!readFileSync(out).equals(bytes))throw Error('Refusing to replace mismatched existing part.');
 return {part,bytes,out};
});
if(cursor!==source.length)throw Error('Carnegie part layout incomplete.');
for(const {part,bytes,out} of parts){if(!existsSync(out))writeFileSync(out,bytes,{flag:'wx'});console.log(`${part.sha256}  ${part.file} (${part.bytes} bytes)`)}
