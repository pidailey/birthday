import {spawn} from "node:child_process";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createServer} from "vite";

const trace=process.argv.includes("--trace")||process.argv.includes("--trace-ray"),traceMode=process.argv.includes("--trace-ray")?"ray":"path",gpu=trace||process.argv.includes("--webgpu"),profile=await mkdtemp(join(tmpdir(),"gng-optical-bloom-"));
let pass,fail,browser,timer;
const result=new Promise((a,b)=>{pass=a;fail=b;});
const server=await createServer({cacheDir:join(profile,"vite"),optimizeDeps:{noDiscovery:true,include:[]},server:{host:"127.0.0.1",port:0,hmr:false},plugins:[{name:"optical-bloom-qa",configureServer(vite){
 vite.middlewares.use("/__optics/progress",(req,res)=>{let body="";req.on("data",v=>{body+=v;});req.on("end",()=>{console.log(body);res.end();});});
 vite.middlewares.use("/__optics/result",(req,res)=>{let body="";req.on("data",x=>{body+=x;});req.on("end",()=>{res.end();try{const r=JSON.parse(body);r.error?fail(Error(r.error)):pass(r);}catch(e){fail(e);}});});
 vite.middlewares.use("/__optics",(_,res)=>{res.setHeader("Content-Type","text/html");res.end('<!doctype html><script type="module">let r;try{const mod=await import('+JSON.stringify(trace?"/scripts/check-photo-trace.ts":"/scripts/check-optical-bloom.ts")+');r=await (mod.checkPhotoTrace||mod.checkOpticalBloom)('+(trace?JSON.stringify(traceMode):gpu)+');}catch(e){r={error:String(e.stack||e)}}await fetch("/__optics/result",{method:"POST",body:JSON.stringify(r)});</script>');});
}}]});
try{
 await server.listen();const port=server.httpServer.address().port;
 const args=["--headless","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-dev-shm-usage","--disable-background-networking",`--user-data-dir=${profile}`,`http://127.0.0.1:${port}/__optics`];
 if(gpu)args.unshift("--enable-unsafe-webgpu","--enable-features=Vulkan","--use-vulkan=swiftshader","--disable-vulkan-surface");
 if(process.env.BIRTHDAY_CHROME_NO_SANDBOX==="1")args.unshift("--no-sandbox");
 browser=spawn(process.env.BIRTHDAY_CHROME||"chromium",args,{stdio:["ignore","ignore","pipe"]});let logs="";
 browser.stderr.setEncoding("utf8");browser.stderr.on("data",s=>{logs=(logs+s).slice(-4500);});
 browser.once("error",fail);browser.once("exit",c=>fail(Error("Browser exit "+c+": "+logs)));
 timer=setTimeout(()=>fail(Error("Optical check timeout: "+logs)),trace?900000:240000);
 const actual=await result;
 if(gpu&&actual.backend!=="webgpu")throw Error("Native WebGPU unavailable: "+JSON.stringify(actual));
 console.log(JSON.stringify(actual));
}finally{
 clearTimeout(timer);if(browser?.pid&&browser.exitCode===null){const ended=new Promise(resolve=>browser.once("exit",resolve));browser.kill();await ended;}
 await server.close();await rm(profile,{recursive:true,force:true});
}
