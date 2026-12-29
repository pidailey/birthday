"""Real production-game visual checks. Serve dist with vite preview on loopback.
Example: python scripts/engine-qa/manhattan.py captures --route --clock
Use --clock only for input checks on slow emulators. Never benchmark that run.
"""
import argparse, json, math
from pathlib import Path
from playwright.sync_api import sync_playwright
from manhattan_contract import expand_matrix, validate_comparison, sanitize_console, fresh_evidence_directory

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("out",type=Path)
parser.add_argument("--port",type=int,default=4173)
parser.add_argument("--browser")
parser.add_argument("--mobile",action="store_true")
parser.add_argument("--clock",action="store_true")
parser.add_argument("--route",action="store_true")
parser.add_argument("--frames",action="store_true",help="Save streamed browser JPEGs and compositor timestamps for a walking route")
parser.add_argument("--route-video-only",action="store_true",help="Record the continuous real walking route and stage JSON, without expensive separate still screenshots")
parser.add_argument("--inbound",action="store_true",help="Separate cold-resume street-to-Mansion route; not a continuous round trip")
parser.add_argument("--door-return",action="store_true",help="Separately validated close exterior entrance save, manual door tap and physical crossing (requires --inbound; not a street-to-door traverse)")
parser.add_argument("--short-route",action="store_true",help="Bounded continuous Mansion exit, short Charles Street walk/turn, backward approach return, and physical doorway entry; not extended junction route")
parser.add_argument("--cinematic-matrix",action="store_true",help="Pin clear/overcast/rain cloud and precipitation levels and collect actual visible scene material/instancing/weather diagnostics")
parser.add_argument("--stress",action="store_true",help="Walk across the Christopher Street tile boundary three times and cycle quality")
parser.add_argument("--compare",type=Path,help="Compare with an earlier directory of matched settled captures (Pillow required)")
parser.add_argument("--max-error",type=float,default=.12,help="Maximum mean absolute RGB difference for a visual-stability regression")
parser.add_argument("--report-visual-change",action="store_true",help="Record RGB change without gating intentional art changes; camera and weather checks still apply")
parser.add_argument("--build-json",type=Path,help="Exact build attestation from build.mjs, recorded with captures")
parser.add_argument("--wait-ms",type=int,default=240000,help="Bound each browser wait; increase explicitly for slow software browsers")
parser.add_argument("--sample-ms",type=int,default=4000,help="Wall-clock measurement window after readiness (not a hardware FPS promise)")
parser.add_argument("--fail-fast",action="store_true")
parser.add_argument("--capture-startup",action="store_true",help="Capture a clearly labeled, not-yet-settled startup frame for diagnosis")
parser.add_argument("--width",type=int)
parser.add_argument("--height",type=int)
parser.add_argument("--fov",type=float,help="Optional test-only matched vertical lens, for fixed-pose comparison after default FOV changes")
parser.add_argument("--hour",type=float,help="Optional fixed NYC civil hour in all selected weather profiles")
parser.add_argument("--normal-weather",action="store_true",help="Use the game's actual default weather, without a session-storage fixture")
parser.add_argument("--backend",choices=["auto","swiftshader","mesa"],default="auto")
parser.add_argument("--tier",choices=["low","high","ultra"],default="high")
parser.add_argument("--rtx",action="store_true",help="Require physical NVIDIA RTX WebGPU. Disallow software, throttling and mobile emulation.")
parser.add_argument("--legacy-city",action="store_true")
parser.add_argument("--meshlets",action="store_true")
parser.add_argument("--city-cinema",action="store_true")
parser.add_argument("--city-traffic",action="store_true")
parser.add_argument("--views",nargs="+",default=["charles"])
parser.add_argument("--skies",nargs="+",default=["clear"])
a=parser.parse_args()
if a.frames and not a.route:parser.error("--frames requires --route")
if a.stress and a.route:parser.error("Run stress and route as separate passes")
if a.route_video_only and (not a.route or a.compare):parser.error("Video-only is for walking routes, not still-image comparison")
if a.inbound and not a.route:parser.error("Inbound fixture requires --route")
if a.door_return and not a.inbound:parser.error("Door-return requires the separately labeled inbound route")
if a.short_route and (not a.route or a.inbound):parser.error("Short-route is a continuous round trip, not an inbound fixture")
if a.mobile and (a.stress or a.route):parser.error("Keyboard walking requires desktop controls")
if not 1000<=a.wait_ms<=900000 or not 0<=a.sample_ms<=30000:parser.error("Invalid bounded wait/sample window")
if bool(a.width)!=bool(a.height) or (a.width and not (240<=a.width<=3840 and 135<=a.height<=2160)):parser.error("Specify a valid width and height together")
if not 0<=a.max_error<=1:parser.error("Visual error limit must be in [0,1]")
if a.fov is not None and (not 35<=a.fov<=90 or a.route or a.stress):parser.error("Matched FOV is allowed only for fixed-pose views in [35,90]")
if a.hour is not None and not 0<=a.hour<24:parser.error("Hour must be in [0,24)")
if a.normal_weather and (a.hour is not None or a.skies!=["clear"] or a.cinematic_matrix):parser.error("Normal weather cannot be combined with a pinned sky/hour/conditions")
attestation=json.loads(a.build_json.read_text()) if a.build_json else None
if a.rtx and (a.mobile or a.clock or a.backend!="auto"):parser.error("RTX requires desktop Auto backend and real time")
if a.city_cinema and a.tier!="ultra":parser.error("cityCinema requires Ultra")
url=f"http://127.0.0.1:{a.port}/"
options="&".join(k for k,v in [("legacyCity",a.legacy_city),("meshlets",a.meshlets),("cityCinema",a.city_cinema),("cityTraffic",a.city_traffic),("adapterReport",a.rtx)] if v)
fresh_evidence_directory(a.out)
# Saved estate X/Z and yaw. Camera height always comes from the real floor.
views={
 "foyer":(18,18.15,math.pi),"entrance":(18,22.2,0),"threshold":(18,21.1,0),
 "mansion":(18,34,0),"junction":(-46.23,37.97,0),
 "homes":(-16,38.05,-.34),"shops":(27,38.1,3.03),"window":(24,41.9,3.1),
 "sidewalk":(12,33.6,1.57),"tree":(16.3,34.3,-1.9),"parking":(57,65,-1.22),
 "asphalt":(11,38,1.57),"charles":(18,35.7,1.571),"crossing":(-43,38,1.57),
 "vertical":(25,38.1,-2.9),"skyline":(-80,38.2,-1.57),
 "broadway":(2837.51,-2931.21,-.328),"west56":(2460,-3253.6,.87),
 "eighth":(2736.33,-3017.93,-.705),"lane":(-77,-3,1.57),
 "seam":(-218,193.06,math.pi/2)
}
skies={
 "clear":{},"partial":{"cloudCover":.51},"overcast":{"condition":"cloudy"},
 "sunrise":{"hour":5.7},"sunset":{"hour":19.65},"night":{"time":"night"},
 "rain":{"condition":"rain"},"after":{"afterRain":True}
}
if a.cinematic_matrix:
    skies.update(clear={"cloudCover":.1},overcast={"condition":"cloudy","cloudCover":.89},
        rain={"condition":"rain","cloudCover":.97,"rainfall":1})
if a.normal_weather:
    skies={"default":None}
    a.skies=["default"]
if a.inbound:
    views={"door-return":(18,22.2,0)} if a.door_return else {"inbound":(18,35.7,0)}
def compare(target,metrics):
    from PIL import Image,ImageChops,ImageStat
    prior=a.compare/target.name
    ref=json.loads((prior/"settled.json").read_text())
    validate_comparison(ref,metrics)
    before=Image.open(prior/"settled.png").convert("RGB")
    after=Image.open(target/"settled.png").convert("RGB")
    if before.size!=after.size:raise ValueError("Pixel dimensions changed")
    difference=ImageChops.difference(before,after)
    mean=sum(ImageStat.Stat(difference).mean)/765
    (target/"visual-error.json").write_text(json.dumps(dict(meanAbsoluteRGB=mean,
        note="Pixel change measures difference, not photographic quality.",
        threshold=None if a.report_visual_change else a.max_error)))
    if not a.report_visual_change and mean>a.max_error:raise AssertionError(f"{target.name} RGB error {mean:.4f}")

def run(browser,view,sky):
    x,z,yaw=views[view]
    target=a.out/(view+"-"+sky)
    target.mkdir()
    viewport=(dict(width=a.width,height=a.height) if a.width else
        dict(width=390,height=844) if a.mobile else dict(width=720,height=405))
    context=browser.new_context(viewport=viewport,has_touch=a.mobile,is_mobile=a.mobile,
        **({"record_video_dir":str(target),"record_video_size":viewport} if a.route and not a.frames else {}))
    context.route("**/*",lambda r:r.continue_() if r.request.url.startswith((url,"blob:","data:")) else r.abort())
    context.add_init_script(path=Path(__file__).with_name("probe.js"))
    room=dict(version=5,x=x,z=z,yaw=yaw,floor=0,city=not(0<=x<=36 and -14<=z<=28))
    save=dict(v=1,avConfigured=True,st={"a":{"k":"stereo"},"d":{"k":"sdr"}},room=room)
    prefs=dict(res="auto",an="8",md=1,reflections="high" if a.tier=="ultra" else "baked",q=a.tier,fps="60",drs=1,meter=1,scaleVersion=1)
    profile=None if a.normal_weather else {"condition":"clear","time":"day",**skies[sky]}
    if a.hour is not None:profile["hour"]=a.hour
    context.add_init_script("""if(window===top){
      const [save,prefs,profile,cap,webgl]=%s;
      if(webgl)Object.defineProperty(navigator,"gpu",{value:undefined,configurable:true});
      localStorage.setItem("birthday-party",JSON.stringify({verified:true,name:"@world-verification"}));
      localStorage.setItem("birthday-save1",JSON.stringify(save));
      localStorage.setItem("birthday-gfx5",JSON.stringify(prefs));
      if(profile!==null)sessionStorage.setItem("manhattan-weather-profile-v1",JSON.stringify(profile));
      // Suppress headless pointer recentering. Test turns still go through
      // the same game listeners and sensitivity as physical mouse input.
      window.addEventListener("mousemove",event=>{
        if(event.isTrusted && document.pointerLockElement)event.stopImmediatePropagation();
      },true);
      if(cap){
        const raf=requestAnimationFrame.bind(window),times=new WeakMap();
        window.requestAnimationFrame=cb=>raf(t=>{
          const last=times.get(cb);
          if(window.stepping&&last!==undefined)t=Math.min(t,last+100);
          times.set(cb,t);cb(t);
        });
      }
    }"""%json.dumps([save,prefs,profile,a.clock,a.backend!="auto"]))
    try:
        page=context.new_page()
    except Exception as exc:
        failure={"status":"failed","view":view,"sky":sky,"error":str(exc),"clockLimited":a.clock}
        (target/"failure.json").write_text(json.dumps(failure,indent=2))
        context.close()
        return failure
    closed=False
    page.set_default_timeout(a.wait_ms)
    errors=[]
    console_warnings=[]
    failed_requests=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("crash",lambda *_:errors.append("renderer crash"))
    page.on("console",lambda m:console_warnings.append({"type":m.type,"text":sanitize_console(m.text)[:1000]})
        if m.type in {"warning","error"} and len(console_warnings)<100 else None)
    page.on("requestfailed",lambda r:failed_requests.append(dict(url=r.url.removeprefix(url),failure=r.failure))
        if r.url.startswith(url) else None)
    def wait(condition):page.wait_for_function(condition,polling=250)
    def snap(name):
        result=page.evaluate("""()=>({...measureGame(true),yaw:Room.camera.rotation.y,
        pitch:Room.camera.rotation.x,fov:Room.camera.fov,fog:[Room.scene.fog.near,Room.scene.fog.far]})""")
        result.update(clockLimited=a.clock,errors=errors,consoleWarnings=console_warnings,failedLocalRequests=failed_requests,
            viewport=viewport,playableMs=ready,mobile=a.mobile,requestedRenderer=a.backend,
            graphicsTier=a.tier,sampleWindowMs=a.sample_ms,fixtureLens=a.fov,
            weatherSource="game-default" if a.normal_weather else "pinned-fixture")
        if attestation:
            result.update(revision=attestation["revision"],distSha256=attestation["sha256"])
        if a.cinematic_matrix:
            # Inspect actual live scene objects without serializing the scene
            # itself. Visibility here is the scene flag, not a screen-occlusion
            # or GPU draw-call claim. Measurements stay separate from art scores.
            result["cinematicScene"]=page.evaluate("""()=> {
              const scene=Room.scene,city=scene.getObjectByName("Manhattan geographic scene");
              const mats=new Set(),textureSet=new Set(),surfaceMaterials=new Map(),
                counts={meshObjects:0,instancedMeshes:0,instances:0};
              city?.traverseVisible(o=>{
                if(!o.isMesh)return;
                counts.meshObjects++;
                if(o.isInstancedMesh){counts.instancedMeshes++;counts.instances+=o.count;}
                for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){
                  mats.add(m);
                  if(/road|asphalt|pavement|sidewalk|curb|patch|wet/i.test(o.name+" "+m.name)&&
                      surfaceMaterials.size<32&&!surfaceMaterials.has(m)){
                    surfaceMaterials.set(m,{mesh:o.name,material:m.name,type:m.type,
                      roughness:typeof m.roughness==="number"?m.roughness:null,
                      metalness:typeof m.metalness==="number"?m.metalness:null,
                      envMapIntensity:m.envMapIntensity??null,hasMap:!!m.map,
                      hasNormalMap:!!m.normalMap,hasRoughnessMap:!!m.roughnessMap});
                  }
                }
              });
              const pbr=[...mats].filter(m=>m.isMeshStandardMaterial||m.isMeshPhysicalMaterial);
              const mapped={};
              for(const key of ["map","normalMap","roughnessMap","aoMap","metalnessMap","envMap"]){
                let loaded=0,assigned=0;
                for(const m of pbr)if(m[key]){
                  const t=m[key];assigned++;textureSet.add(t);
                  if(t.image?.width||Array.isArray(t.image)||t.source?.data?.width)loaded++;
                }
                mapped[key]={assigned,loaded};
              }
              const light=[],weatherNames=[];
              scene.traverseVisible(o=>{
                if(o.isDirectionalLight)light.push({name:o.name,intensity:o.intensity,castShadow:o.castShadow});
                if((o.isMesh||o.isPoints)&&/mist|fog|haze|rain|cloud|sky/i.test(o.name))weatherNames.push(o.name);
              });
              const fog=scene.fog;
              return {...counts,pbrMaterials:pbr.length,uniqueMappedTextures:textureSet.size,mapped,
                surfaceMaterials:[...surfaceMaterials.values()],
                sceneEnvironmentType:scene.environment?.type??null,sceneBackgroundType:scene.background?.type??null,
                sceneEnvironmentMapping:scene.environment?.mapping??null,
                sceneEnvironmentIntensity:scene.environmentIntensity??null,
                fog:fog?{type:fog.isFogExp2?"exponential":"linear",near:fog.near??null,far:fog.far??null,density:fog.density??null,color:fog.color?.getHexString()??null}:null,
                directionalLights:light,weatherObjectNames:[...new Set(weatherNames)].sort().slice(0,64)};
            }""")
        print(f"{view}/{sky}: capturing {name}",flush=True)
        (target/(name+".json")).write_text(json.dumps(result,indent=2))
        print(name,result["room"],result["city"]["drawCalls"],flush=True)
        if not a.route_video_only:page.screenshot(path=target/(name+".png"))
        if name=="settled" and a.compare:compare(target,result)
    def turn(angle,pitch=0):
        page.evaluate("""([yaw,pitch])=>{
          let d=Room.camera.rotation.y-yaw;
          document.dispatchEvent(new MouseEvent("mousemove",{movementX:Math.round(Math.atan2(Math.sin(d),Math.cos(d))/.0022),
           movementY:Math.round((Room.camera.rotation.x-pitch)/.0022)}))
        }""",[angle,pitch])
        wait(f"Math.cos(Room.camera.rotation.y-({angle}))>.999 && Math.abs(Room.camera.rotation.x-({pitch}))<.03")
    def walk(key,condition):
        page.keyboard.down(key)
        try:page.wait_for_function(condition,polling=50,timeout=a.wait_ms)
        finally:page.keyboard.up(key)
        wait("Room.camera===firstCamera&&Room.scene===firstScene")
    try:
        print(f"{view}/{sky}: opening real game",flush=True)
        page.goto(url+("?"+options if options else ""),wait_until="domcontentloaded")
        wait("window.Room?.cityStats&&document.querySelector('#black')?.style.opacity==='0'")
        ready=page.evaluate("performance.now()")
        print(f"{view}/{sky}: playable after {ready:.0f}ms",flush=True)
        # Store reference identity inside the browser. Return void so Playwright
        # does not attempt to serialize the entire cyclic Three.Scene graph.
        page.evaluate("()=>{window.firstCamera=Room.camera;window.firstScene=Room.scene;}")
        initial=page.evaluate("measureGame()")
        (target/"startup.json").write_text(json.dumps(initial,indent=2))
        print(f"{view}/{sky}: startup tiles/detail {initial['city'].get('loaded')}/{initial['city'].get('detailTiles')}; pending {initial['city'].get('pending')}; renderer {initial['city'].get('backend')}",flush=True)
        if a.capture_startup:page.screenshot(path=target/"startup.png",timeout=a.wait_ms)
        wait("()=>{const s=Room.cityStats();return !s.pending&&s.loaded>=5&&!s.sidecarPending&&s.detailTiles>0}")
        if a.rtx:
            wait("Room.cityStats().facadePages>0 && Room.cityStats().facadePagePending===0" if not a.legacy_city else "true")
            adapter=page.evaluate("""()=>{const d=document.querySelector('canvas[data-renderer]')?.dataset;
              return {description:d?.adapterReport,backend:d?.renderer,meshlets:d?.meshlets}}""")
            (target/"adapter.json").write_text(json.dumps(adapter,indent=2))
            if adapter.get("backend")!="webgpu" or "rtx" not in adapter.get("description","").lower():
                raise RuntimeError("Cannot attest an RTX adapter and WebGPU backend. Check adapter.json for redacted device details.")
        print(f"{view}/{sky}: ready city tiles and near detail",flush=True)
        actual=page.evaluate("[Room.camera.position.x,Room.camera.position.z]")
        if math.dist(actual,[x,z])>.3:raise ValueError(f"Standing point rejected at {view}: {actual}")
        if a.fov is not None:
            # Fixed-lens diagnostic only, never mutate the saved standing point,
            # camera orientation, world geometry or the normal walking route.
            page.evaluate("(fov)=>{Room.camera.fov=fov;Room.camera.updateProjectionMatrix()}",a.fov)
        serial=page.evaluate("Room.graphicsDiagnostics().drawSerial")
        wait(f"Room.graphicsDiagnostics().drawSerial>={serial+2}")
        recorder=None
        if a.frames:
            from manhattan_frames import RouteFrames
            recorder=RouteFrames(page,target)
        if view in ("vertical","asphalt") or a.route or a.stress:
            # Request pointer lock via a real user-gesture click, not an unsupported
            # programmatic lock that would require trusted activation.
            page.mouse.move(viewport["width"]/2,viewport["height"]/2)
            page.mouse.down()
            page.mouse.up()
            wait("document.pointerLockElement?.id==='stage'")
        if view in ("vertical","asphalt"):turn(yaw,1.05 if view=="vertical" else -.75)
        # Separate startup from the post-readiness measurement window. The probe
        # uses actual frame intervals; never compare a clock-limited walking run
        # as real-time performance.
        page.evaluate("measureGame(true)")
        if a.sample_ms:page.wait_for_timeout(a.sample_ms)
        snap("settled")
        if a.stress:
            page.evaluate("window.stepping=true")
            for i in range(3):
                walk("w","Room.camera.position.x<=-224")
                walk("s","Room.camera.position.x>=-218")
                turn(-math.pi/2)
                turn(math.pi/2)
                snap(f"cross-{i}")
            page.evaluate("document.exitPointerLock()")
            page.locator(".street-settings summary").click()
            for tier in ("Detail","Performance","Auto"):
                page.locator(".street-settings button").last.click()
                wait(f"Room.cityStats().quality==='{tier}'")
                wait("!Room.cityStats().pending&&!Room.cityStats().sidecarPending")
                snap(tier)
        if a.route and a.inbound:
            # Cold resume at a validated public street point, then use normal
            # keyboard and manual Grand Entrance interaction. This is separate
            # evidence, never claimed to be the uninterrupted outbound route.
            page.evaluate("window.stepping=true")
            walk("w","Room.camera.position.z<=22.1")
            snap("return-approach")
            page.mouse.click(viewport["width"]/2,viewport["height"]/2)
            walk("w","Room.camera.position.z<=18.5")
            snap("return")
        if a.route and not a.inbound:
            # Continuous movement, no camera assignment or forced door state.
            # First click acquired pointer lock; the Grand Entrance is a
            # manual sliding door. A second real click interacts with it
            # from the initial facing pose (normal game interaction range).
            page.mouse.click(viewport["width"]/2,viewport["height"]/2)
            page.evaluate("window.stepping=true")
            walk("w","Room.camera.position.z>=21")
            snap("threshold")
            walk("w","Room.camera.position.z>=35.7" if a.short_route else "Room.camera.position.z>=37.7")
            snap("exit")
            turn(math.pi/2)
            walk("w","Room.camera.position.x<=14" if a.short_route else "Room.camera.position.x<=-44")
            snap("street-turn" if a.short_route else "junction")
            turn(.64,1.15)
            snap("up")
            turn(-math.pi/2)
            walk("w","Room.camera.position.x>=17.8")
            if a.short_route:
                # Actual backward walking keeps the camera facing the street
                # during the approach. This is a practical software-renderer
                # fixture; it avoids repeatedly drawing the heavy glass
                # Mansion interior until the last physical doorway crossing.
                turn(math.pi)
                walk("s","Room.camera.position.z<=22.1")
                snap("return-approach")
            turn(0)
            walk("w","Room.camera.position.z<=18.5")
            snap("return")
        if errors:raise RuntimeError(errors)
        result={"status":"passed","view":view,"sky":sky,
            "routeKind":("door-return" if a.door_return else "inbound" if a.inbound else "short-round-trip" if a.short_route else "extended-junction") if a.route else None,
            "captures":sorted(p.name for p in target.glob("*.png") if p.name not in {"startup.png","failure.png"}),
            "stageMetrics":sorted(p.name for p in target.glob("*.json") if p.name!="startup.json"),
            "clockLimited":a.clock}
        if recorder is not None:
            result["recording"]=recorder.finish()
        elif a.route:
            video=page.video
            context.close()
            closed=True
            recording=Path(video.path()) if video else None
            if not recording or not recording.is_file() or recording.stat().st_size<=0:
                raise RuntimeError("Walking route recording was not saved")
            result["recording"]={"file":recording.name,"bytes":recording.stat().st_size}
        return result
    except Exception as exc:
        failure={"status":"failed","view":view,"sky":sky,"error":str(exc),
            "routeKind":("door-return" if a.door_return else "inbound" if a.inbound else "short-round-trip" if a.short_route else "extended-junction") if a.route else None,
            "pageErrors":errors,"consoleWarnings":console_warnings,"failedLocalRequests":failed_requests,"clockLimited":a.clock}
        # Persist the failure first: a lost/unresponsive renderer may not allow
        # any further protocol call or screenshot.
        (target/"failure.json").write_text(json.dumps(failure,indent=2))
        print(f"{view}/{sky}: failed: {exc}",flush=True)
        if not closed:
            try:page.screenshot(path=target/"failure.png",timeout=5000)
            except Exception:pass
        return failure
    finally:
        if not closed:context.close()

with sync_playwright() as pw:
    args=["--enable-unsafe-swiftshader","--disable-dev-shm-usage","--disable-gpu-watchdog","--ignore-gpu-blocklist"]
    if a.rtx:args=["--disable-dev-shm-usage"]
    if a.backend=="mesa":args+=["--ozone-platform=x11","--use-gl=angle","--use-angle=gl"]
    if a.backend=="swiftshader":args+=["--use-angle=swiftshader"]
    results=[]
    try:
        matrix=expand_matrix((["door-return"] if a.door_return else ["inbound"] if a.inbound else ["foyer"]) if a.route else ["seam"] if a.stress else a.views,
            a.skies,views,skies)
    except ValueError as exc:parser.error(str(exc))
    browser=pw.chromium.launch(args=args,executable_path=a.browser,headless=not a.rtx)
    try:
        for view,sky in matrix:
            result=run(browser,view,sky)
            results.append(result)
            (a.out/"summary.json").write_text(json.dumps({"schema":1,"plannedScenarios":len(matrix),
                "scenarioResults":results,"revision":attestation["revision"] if attestation else None},
                indent=2))
            if a.fail_fast and result["status"]!="passed":break
    finally:browser.close()
raise SystemExit(int(any(r["status"]!="passed" for r in results)))
