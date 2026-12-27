import base64, hashlib, json, math, os, pathlib, re, secrets, shutil, subprocess, time, urllib.error, urllib.request
from contextlib import ExitStack
root=pathlib.Path.cwd()
out=pathlib.Path(os.environ["RUNNER_TEMP"])/"nyc-qa-artifacts"
result={"baseline":"1d38c2091dc8493abfc8a57fe3f92ca866c12155","candidateTree":"6cd0fe30f3686e2446da6d3c699dcd2dd2ec9481","note":"Synthetic localhost QA; no real credentials, no GPU-completed FPS claim.","runs":{}}
def save():
    (out/"qa-result.json").write_text(json.dumps(result,indent=2)+"\n")
class QAHTTPError(RuntimeError):
    def __init__(self,status,code,network):
        super().__init__("WebDriver HTTP failure")
        self.status=status;self.code=code;self.network=network
def record_error(target,e):
    target["errorType"]=type(e).__name__
    if isinstance(e,QAHTTPError):
        target["httpStatus"]=e.status;target["webdriverCode"]=e.code;target["networkCode"]=e.network
def request(method,path,body=None,deadline=20):
    payload=None if body is None else json.dumps(body).encode()
    req=urllib.request.Request("http://127.0.0.1:9515"+path,data=payload,method=method,headers={"Content-Type":"application/json"})
    try:
        with urllib.request.urlopen(req,timeout=deadline) as r:
            value=json.load(r).get("value")
    except urllib.error.HTTPError as exc:
        code=None;network=None
        try:
            details=json.loads(exc.read(8192)).get("value",{})
            raw_code=details.get("error","")
            if isinstance(raw_code,str) and re.fullmatch(r"[a-z ]{1,48}",raw_code):code=raw_code
            raw_message=details.get("message","")
            match=re.search(r"net::ERR_[A-Z0-9_]{1,60}",raw_message) if isinstance(raw_message,str) else None
            if match:network=match.group(0)
        except Exception:pass
        raise QAHTTPError(exc.code,code,network) from None
    if isinstance(value,dict) and value.get("error"):
        raise RuntimeError("WebDriver error")
    return value
def wait_http(url,seconds=12):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:
            with urllib.request.urlopen(url,timeout=2) as r:
                if r.status==200:return
        except Exception:pass
        time.sleep(.3)
    raise TimeoutError("local service unavailable")
def wait_value(eval_,expr,seconds):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:
            if eval_(expr):return
        except QAHTTPError:pass
        time.sleep(.35)
    raise TimeoutError("render phase exceeded bounded wait")
def sanitized(s):
    keys=("loaded","pending","total","facadeCells","detailTiles","closePBR","realism","quality","reduced","backend","drawSerial","drawCalls","triangles","mansionPreview","sky","skyPhoto","skyEnvironment","position","sidecarReady","sidecarTiles","sidecarPending","sidecarFailed","sidecarRecipeEdges","sidecarQualifiedEdges","sidecarFallbacks","sidecarPackBytes","weather","skyHDR","postEffects")
    return {k:s[k] for k in keys if k in s}
def write_png(value,name):
    b=base64.b64decode(value,validate=True)
    if len(b)>5_000_000 or not b.startswith(b"\x89PNG\r\n\x1a\n"):raise RuntimeError("invalid screenshot")
    (out/name).write_bytes(b)
def start(stack,args):
    p=subprocess.Popen(args,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    def stop():
        p.terminate()
        try:p.wait(timeout=4)
        except subprocess.TimeoutExpired:p.kill();p.wait()
    stack.callback(stop)
# Copy exact reviewed (QA-only camera instrumented) built versions to
# disposable localhost sites. Replace PIN verifier in those copies only.
test_pin=f"{secrets.randbelow(1_000_000):06d}"
def prepare_site(source,label):
    site=pathlib.Path(os.environ["RUNNER_TEMP"])/("realism-"+label+"-site")
    assert not site.exists()
    shutil.copytree(source/"dist",site/"birthday")
    match=re.findall(r"const PIN_HASH\s*=\s*['\"]([a-f0-9]{64})['\"]",(source/"src/setup.ts").read_text())
    assert len(match)==1
    old=match[0].encode();replacement=hashlib.sha256(test_pin.encode()).hexdigest().encode()
    assert old!=replacement
    count=0
    for js in (site/"birthday/assets").glob("*.js"):
        data=js.read_bytes()
        if old in data:
            assert data.count(old)==1;js.write_bytes(data.replace(old,replacement,1));count+=1
    assert count==1
    return site

game="http://127.0.0.1:8765/birthday/"
# Fixed synthetic saved coordinates checked against actual mapped tile 7,4.
# No auth is seeded; every context enters random local-only test PIN.
poses={
 "gate":{"version":5,"x":18,"z":27.30,"floor":0,"yaw":math.pi,"wing":False},
 "tree":{"version":5,"x":14.382131067913477,"z":34.29216660457618,"floor":.518125,"yaw":-1.7818896600176433,"wing":False,"city":True},
}
def session_api(stack,pose,fixture):
    args=["--headless=new","--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-background-networking","--disable-sync","--no-first-run","--disable-default-apps","--window-size=640,400","--no-proxy-server","--host-resolver-rules=MAP * ^NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"]
    args+=["--disable-webgpu"]
    caps={"browserName":"chrome","pageLoadStrategy":"eager","goog:chromeOptions":{"binary":shutil.which("google-chrome"),"args":args}}
    session=request("POST","/session",{"capabilities":{"alwaysMatch":caps}})
    sid=session["sessionId"];base="/session/"+sid
    def call(method,path,body=None,deadline=60):return request(method,base+path,body,deadline)
    def close():
        try:call("DELETE","",deadline=4)
        except Exception:pass
    stack.callback(close)
    call("POST","/timeouts",{"pageLoad":30000,"script":15000,"implicit":0})
    def eval_(expr):return call("POST","/execute/sync",{"script":"return ("+expr+")","args":[]},deadline=60)
    def action(expr):return call("POST","/execute/sync",{"script":expr,"args":[]},deadline=60)
    def cdp(cmd,params):return call("POST","/goog/cdp/execute",{"cmd":cmd,"params":params},deadline=60)
    save_data={"v":1,"avConfigured":True,"st":{"a":{"k":"stereo"},"d":{"k":"sdr"}},"room":pose}
    gfx={"scaleVersion":1,"q":"low","res":"0.75","an":"2","reflections":"off","md":0,"fps":"0","meter":0,"drs":1}
    seed=r'''if(location.origin==='http://127.0.0.1:8765'&&location.pathname==='/birthday/'){
      if(!sessionStorage.getItem('__tree_vehicle_qa_seeded')){sessionStorage.setItem('__tree_vehicle_qa_seeded','1');
       localStorage.setItem('birthday-save1',JSON.stringify(SAVE_DATA));
       localStorage.setItem('birthday-gfx5',JSON.stringify(GFX_DATA));
       sessionStorage.setItem('manhattan-weather-profile-v1',JSON.stringify({condition:'clear',time:'day'}));}
      window.qaErrors=0;window.qaShaderErrors=0;window.qaEntryComplete=false;window.qaInput=0;window.qaFastFrames=0;window.qaFrameIntervals=[];let last=0;
      const originalError=console.error.bind(console);console.error=(...args)=>{if(args.some(v=>typeof v==='string'&&/shader|program.{0,20}(invalid|link|valid)|webgl.*error/i.test(v)))window.qaShaderErrors++;originalError(...args)};
      window.addEventListener('error',()=>window.qaErrors++);window.addEventListener('unhandledrejection',()=>window.qaErrors++);
      window.addEventListener('keydown',e=>{if(['KeyW','KeyS'].includes(e.code))window.qaInput++},true);
      window.addEventListener('mansion:entry-complete',()=>window.qaEntryComplete=true);
      requestAnimationFrame(function frame(t){if(last){const dt=t-last;if(dt<250)window.qaFastFrames++;window.qaFrameIntervals.push(Math.round(dt));if(window.qaFrameIntervals.length>60)window.qaFrameIntervals.shift()}last=t;requestAnimationFrame(frame)});
    }'''.replace("SAVE_DATA",json.dumps(save_data)).replace("GFX_DATA",json.dumps(gfx))
    cdp("Page.addScriptToEvaluateOnNewDocument",{"source":seed})
    cdp("Network.enable",{});cdp("Network.setCacheDisabled",{"cacheDisabled":True})
    cdp("Emulation.setDeviceMetricsOverride",{"width":320 if fixture=="gate" else 400,"height":240 if fixture=="gate" else 280,"deviceScaleFactor":1,"mobile":False})
    return call,eval_,action,cdp
def type_input(call,selector,value):
    e=call("POST","/element",{"using":"css selector","value":selector})
    eid=e["element-6066-11e4-a52e-4f735466cecf"]
    call("POST","/element/"+eid+"/value",{"text":value,"value":list(value)})
def click(call,selector):
    e=call("POST","/element",{"using":"css selector","value":selector})
    call("POST","/element/"+e["element-6066-11e4-a52e-4f735466cecf"]+"/click",{})
def key_walk(call,key,ms=1200):
    steps=[{"type":"keyDown","value":key},{"type":"pause","duration":ms},{"type":"keyUp","value":key}]
    try:call("POST","/actions",{"actions":[{"type":"key","id":"walk","actions":steps}]},deadline=20)
    finally:
        try:call("DELETE","/actions",deadline=5)
        except Exception:pass
def stats(eval_):
    return eval_(r'''(()=>{const s=Room.cityStats(),d=Room.graphicsDiagnostics(),p=Room.camera.position,tree=[],cars=[];
      Room.scene.traverse(o=>{
       if(o.name==='Nearby alpha-tested leaf sprays'&&o.isMesh){const m=o.material.map;tree.push({cards:o.isInstancedMesh?o.count:o.geometry.index.count/6,static:!o.isInstancedMesh,map:[m?.image?.width??0,m?.image?.height??0],mips:m?.mipmaps?.length??0,alpha:o.material.alphaTest,revision:o.parent.userData.treeFamilyDetail??null})}
       if(o.name.startsWith('Parked vehicle ')&&o.isMesh)cars.push({name:o.name,triangles:(o.geometry.index?.count??o.geometry.attributes.position.count)/3})
      });return {x:p.x,y:p.y,z:p.z,yaw:Room.camera.rotation.y,quality:s.quality,onStreet:s.onStreet,loaded:s.loaded,pending:s.pending,detailTiles:s.detailTiles,realism:s.realism,vehicles:s.vehicles,vehicleDraws:s.vehicleDraws,vehicleTriangles:s.vehicleTriangles,vehicleNear:s.vehicleNear,weather:s.weather,backend:d.backend,drawSerial:d.drawSerial,drawCalls:d.drawCalls,triangles:d.triangles,tree,cars,fastFrames:qaFastFrames,frameIntervals:qaFrameIntervals.slice(),input:qaInput,errors:qaErrors,shaderErrors:qaShaderErrors,pathname:location.pathname,query:location.search}})()''')
def login(call,eval_,action,pose):
    call("POST","/url",{"url":game},deadline=35)
    wait_value(eval_,"!!document.querySelector('#party-gate')&&!document.querySelector('#party-gate').hidden",25)
    assert not eval_("!!localStorage.getItem('birthday-party')") and not eval_("!!window.Room")
    type_input(call,"#party-user","qa_guest");type_input(call,"#party-pin",test_pin)
    wait_value(eval_,"window.qaEntryComplete===true && !!window.Room && Room.graphicsDiagnostics().drawSerial>0",110)
    assert eval_("JSON.parse(localStorage.getItem('birthday-party')).verified===true")
    p=stats(eval_); assert p["pathname"]=="/birthday/" and not p["query"]
    assert abs(p["x"]-pose["x"])<.15 and abs(p["z"]-pose["z"])<.15
    assert p["onStreet"]==bool(pose.get("city"))
    action("window.qaFirstCamera=Room.camera;window.qaFirstScene=Room.scene")
    return p
def settled(eval_):
    wait_value(eval_,"Room.cityStats().loaded>=5 && Room.cityStats().pending===0",70)
    serial=eval_("Room.graphicsDiagnostics().drawSerial")
    wait_value(eval_,f"Room.graphicsDiagnostics().drawSerial>={serial+2}",40)
def shot(call,eval_,name):
    s=stats(eval_);assert not s["errors"] and not s["shaderErrors"];assert s["pathname"]=="/birthday/" and not s["query"]
    write_png(call("GET","/screenshot"),name+".png")
    return s
def quality(call,eval_,value):
    for _ in range(3):
        if eval_("Room.cityStats().quality")==value:break
        if not eval_("document.querySelector('.street-settings').open"):click(call,".street-settings summary")
        click(call,".street-settings button:nth-of-type(2)")
    assert eval_("Room.cityStats().quality")==value
    if eval_("document.querySelector('.street-settings').open"):click(call,".street-settings summary")
    settled(eval_)
    if value=="Detail":wait_value(eval_,"Room.cityStats().realism&&Room.cityStats().detailTiles>0",50)
def gate_motion(call,ev,target):
    # Performance is an existing real quality control; it disables optional
    # close details while preserving collision. Native W/S only, no clock,
    # no camera mutation or gate bypass.
    target["phase"]="set_performance";save()
    quality(call,ev,"Performance")
    before=stats(ev);target["before"]=before;save()
    assert before["quality"]=="Performance" and before["detailTiles"]==0
    target["phase"]="native_walk_forward";target["forwardSamples"]=[];save()
    for _ in range(8):
       key_walk(call,"w",1000)
       p=stats(ev);target["forwardSamples"].append(p);save()
       if p["onStreet"] and p["z"]>34.6:break
       if len(target["forwardSamples"])>=2 and p["fastFrames"]==before["fastFrames"]:break
    target["out"]=stats(ev);save()
    assert eval_identity(ev)
    if not target["out"]["onStreet"] or target["out"]["z"]<=34.6:
       target["physicalGate"]="inconclusive" if target["out"]["fastFrames"]-before["fastFrames"]<10 else "failed"
       return
    target["phase"]="native_walk_reverse";target["reverseSamples"]=[];save()
    for _ in range(8):
       key_walk(call,"s",1000);p=stats(ev);target["reverseSamples"].append(p);save()
       if not p["onStreet"] and p["z"]<27.5:break
       if len(target["reverseSamples"])>=2 and p["fastFrames"]==target["out"]["fastFrames"]:break
    target["back"]=stats(ev);save()
    assert eval_identity(ev)
    target["physicalGate"]="passed" if not target["back"]["onStreet"] and target["back"]["z"]<27.5 else "inconclusive" if target["back"]["fastFrames"]-target["out"]["fastFrames"]<10 else "failed"
def eval_identity(ev):
    return ev("Room.scene===qaFirstScene && Room.camera===qaFirstCamera && location.pathname==='/birthday/' && !location.search")
def run(root,label,fixture):
    key=label+"-"+fixture
    target=result["runs"][key]={"fixture":fixture,"passed":False,"viewport":[320,240] if fixture=="gate" else [400,280],"backendRequested":"webgl2"}
    target["phase"]="start_local_server";save()
    with ExitStack() as stack:
        start(stack,["python","-m","http.server","8765","--bind","127.0.0.1","--directory",str(root)])
        wait_http(game)
        target["phase"]="browser_session";save()
        call,ev,action,cdp=session_api(stack,poses[fixture],fixture)
        target["phase"]="synthetic_pin_native_ui";save()
        target["entry"]=login(call,ev,action,poses[fixture]);save()
        target["phase"]="settle_base";save()
        settled(ev);target["baseReady"]=stats(ev);save()
        if fixture=="gate":
            gate_motion(call,ev,target)
            target["phase"]="gate_final_screenshot";save()
            target["end"]=shot(call,ev,key)
            target["sameScene"]=eval_identity(ev)
            target["passed"]=target["physicalGate"]=="passed" and target["sameScene"];save();return
        target["phase"]="set_detail_native_control";save()
        quality(call,ev,"Detail");target["qualityReady"]=stats(ev);save()
        target["phase"]="capture_tree_detail";save()
        target["detail"]=shot(call,ev,key+"-detail");save()
        st=target["detail"];assert st["onStreet"] and st["realism"] and st["detailTiles"]>0 and st["backend"]=="webgl2"
        assert st["tree"]
        if label=="candidate":
            assert all(t["static"] and t["map"]==[512,256] and t["mips"]==10 and t["alpha"]==.38 and t["cards"]<=1056 and t["revision"] for t in st["tree"])
            assert any(t["revision"]["historicalSamples"]>0 for t in st["tree"])
        else:assert all(not t["static"] for t in st["tree"])
        target["passed"]=True;target["phase"]="complete";save()
out.mkdir(parents=True,exist_ok=True);save()
baseline=pathlib.Path(os.environ["RUNNER_TEMP"])/"tree-vehicle-baseline"
candidate=pathlib.Path(os.environ["RUNNER_TEMP"])/"tree-vehicle-candidate"
sites={k:prepare_site(p,"tree-vehicle-"+k) for k,p in (("baseline",baseline),("candidate",candidate))}
# Only missing R2 probes: native gate and matched desktop tree. The
# prior real mobile/van comparison remains separate evidence. The exact
# bridge test in the source npm suite tests actual deck/terrain height
# reciprocity, not a physical browser crossing.
jobs=[("candidate","gate"),("baseline","tree"),("candidate","tree")]
with ExitStack() as stack:
    start(stack,["chromedriver","--port=9515","--allowed-ips=127.0.0.1"])
    wait_http("http://127.0.0.1:9515/status")
    for lb,fx in jobs:
        key=lb+"-"+fx
        try:run(sites[lb],lb,fx)
        except Exception as e:record_error(result["runs"].setdefault(key,{}),e);save()
a=result["runs"]["baseline-tree"];b=result["runs"]["candidate-tree"]
if a.get("passed") and b.get("passed"):
    p,q=a["detail"],b["detail"]
    assert p["backend"]==q["backend"] and p["weather"]==q["weather"] and p["quality"]==q["quality"]
    assert all(abs(p[f]-q[f])<.015 for f in ("x","z","yaw")) and abs(p["y"]-q["y"])<.035
    result["desktopMatchedComparison"]=True
result["requiredPassed"]=all(result["runs"][lb+"-"+fx].get("passed") for lb,fx in jobs)
save()
if not result["requiredPassed"]:raise SystemExit(1)
