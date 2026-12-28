import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
const src=fileURLToPath(new URL("../src/",import.meta.url));
const source=name=>readFileSync(join(src,name),"utf8");
test("live game selects WebGPU before any WebGL2 fallback",()=>{
  const renderer=source("rooms/renderer.ts"),runtime=source("rooms/runtime.ts");
  assert.match(renderer,/const forceWebGL = Boolean\(display\.forceWebGL\) \|\| !navigator\.gpu;/);
  assert.match(renderer,/new WebGPURenderer\(\{\s*canvas,\s*forceWebGL,/);
  assert.match(runtime,/core \|\|= openRoomRenderer\(glEl,\{mode:state\.mode,p3:/);
  assert.match(renderer,/if \(display\.forceWebGL \|\| !navigator\.gpu\) throw error;[\s\S]*?forceWebGL:true/);
  assert.match(source("bow-preview.ts"),/navigator\.gpu\?\.requestAdapter\(\)/);
  const liveFiles=readdirSync(src,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()&&e.name.endsWith(".ts"));
  for(const f of liveFiles)assert.doesNotMatch(readFileSync(join(f.parentPath,f.name),"utf8"),/new\s+(?:\w+\.)?WebGLRenderer\s*\(/,f.name);
});
