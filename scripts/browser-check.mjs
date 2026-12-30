import {spawn} from "node:child_process";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {basename,join} from "node:path";
import {fileURLToPath} from "node:url";
import {createServer} from "vite";

const android="--user-agent=Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36";
const profiles={
  android:[android],
  portrait:["--window-size=430,932","--force-device-scale-factor=1",android],
  iphone:["--user-agent=Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1"]
};

// Each command owns one loopback server, profile and sibling TypeScript fixture.
export async function runBrowserCheck(url,{path,entry,title,label,mobile,noDiscovery=false,timeoutMs=120000}){
  const name=basename(fileURLToPath(url),".mjs");
  const profile=await mkdtemp(join(tmpdir(),name+"-"));
  const {promise,resolve,reject}=Promise.withResolvers();
  let server,browser,timer;
  try{
    server=await createServer({
      cacheDir:join(profile,"vite-cache"),
      optimizeDeps:noDiscovery?{noDiscovery:true,include:[]}:undefined,
      server:{host:"127.0.0.1",port:0,hmr:false},
      plugins:[{name,configureServer(vite){
        vite.middlewares.use(path+"/result",async(req,res)=>{
          try{
            const chunks=[];
            for await(const chunk of req)chunks.push(chunk);
            const result=JSON.parse(Buffer.concat(chunks).toString());
            res.end();
            if(result.error)reject(new Error(result.error));
            else resolve(result);
          }catch(error){res.end();reject(error)}
        });
        vite.middlewares.use(path,(_req,res)=>{
          res.setHeader("Content-Type","text/html");
          res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><script type="module">
            let result;
            try{const fixture=await import("/scripts/${name}.ts");result=await fixture.${entry}();}
            catch(error){result={error:error.stack||String(error)};}
            await fetch("${path}/result",{method:"POST",body:JSON.stringify(result)});
          </script>`);
        });
      }}]
    });
    await server.listen();
    const {port}=server.httpServer.address();
    const args=["--headless","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
      `--user-data-dir=${profile}`,`http://127.0.0.1:${port}${path}`];
    if(mobile&&process.argv.includes("--mobile"))args.unshift(...profiles[mobile]);
    if(process.env.BIRTHDAY_CHROME_NO_SANDBOX==="1")args.unshift("--no-sandbox");
    browser=spawn(process.env.BIRTHDAY_CHROME||"chromium",args,{stdio:["ignore","ignore","pipe"]});
    let tail="";
    browser.stderr.setEncoding("utf8").on("data",line=>{tail=(tail+line).slice(-4000)});
    browser.once("error",reject);
    browser.once("exit",code=>reject(new Error("Chromium exited "+code+": "+tail)));
    timer=setTimeout(()=>reject(new Error(title+" timed out")),timeoutMs);
    console.log(label,JSON.stringify(await promise));
  }finally{
    clearTimeout(timer);
    if(browser?.pid&&browser.exitCode===null&&browser.signalCode===null){
      const exited=new Promise(done=>browser.once("exit",done));
      browser.kill();
      await exited;
    }
    try{await server?.close()}finally{await rm(profile,{recursive:true,force:true})}
  }
}
