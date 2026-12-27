"""Real production-game visual checks. Serve dist with vite preview on loopback.
Example: python scripts/engine-qa/manhattan.py captures --route --clock
Use --clock only for input checks on slow emulators. Never benchmark that run.
"""
import argparse, json, math, time
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("out",type=Path)
parser.add_argument("--port",type=int,default=4173)
parser.add_argument("--browser")
parser.add_argument("--mobile",action="store_true")
parser.add_argument("--clock",action="store_true")
parser.add_argument("--route",action="store_true")
parser.add_argument("--stress",action="store_true",help="Walk across the Christopher Street tile boundary three times and cycle quality")
parser.add_argument("--compare",type=Path,help="Compare with an earlier directory of matched settled captures (Pillow required)")
parser.add_argument("--max-error",type=float,default=.12,help="Maximum mean absolute RGB difference as a fraction of full scale")
parser.add_argument("--backend",choices=["auto","swiftshader","mesa"],default="auto")
parser.add_argument("--tier",choices=["low","high"],default="high")
parser.add_argument("--views",nargs="+",default=["charles"])
parser.add_argument("--skies",nargs="+",default=["clear"])
a=parser.parse_args()
if a.stress and a.route:parser.error("Run stress and route as separate passes")
if a.mobile and (a.stress or a.route):parser.error("Keyboard walking requires desktop controls")
url=f"http://127.0.0.1:{a.port}/"
a.out.mkdir(parents=True,exist_ok=True)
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
def compare(target,metrics):
    from PIL import Image,ImageChops,ImageStat
    prior=a.compare/target.name
    ref=json.loads((prior/"settled.json").read_text())
    if ref["viewport"]!=metrics["viewport"] or ref["city"]["weather"]!=metrics["city"]["weather"]:
        raise ValueError("Weather or viewport mismatch")
    if math.dist(ref["room"],metrics["room"])>.02 or any(abs(ref[k]-metrics[k])>.003 for k in ("yaw","pitch","fov")):
        raise ValueError("Camera mismatch")
    before=Image.open(prior/"settled.png").convert("RGB")
    after=Image.open(target/"settled.png").convert("RGB")
    if before.size!=after.size:raise ValueError("Pixel dimensions changed")
    difference=ImageChops.difference(before,after)
    mean=sum(ImageStat.Stat(difference).mean)/765
    (target/"visual-error.json").write_text(json.dumps(dict(meanAbsoluteRGB=mean)))
    if mean>a.max_error:raise AssertionError(f"{target.name} RGB error {mean:.4f}")

def run(browser,view,sky):
    x,z,yaw=views[view]
    target=a.out/(view+"-"+sky)
    target.mkdir(exist_ok=True)
    viewport=dict(width=390,height=844) if a.mobile else dict(width=720,height=405)
    context=browser.new_context(viewport=viewport,has_touch=a.mobile,is_mobile=a.mobile,
        **({"record_video_dir":str(target),"record_video_size":viewport} if a.route else {}))
    context.route("**/*",lambda r:r.continue_() if r.request.url.startswith((url,"blob:","data:")) else r.abort())
    context.add_init_script(path=Path(__file__).with_name("probe.js"))
    room=dict(version=5,x=x,z=z,yaw=yaw,floor=0,city=not(0<=x<=36 and -14<=z<=28))
    save=dict(v=1,avConfigured=True,st={"a":{"k":"stereo"},"d":{"k":"sdr"}},room=room)
    prefs=dict(res="auto",an="8",md=1,reflections="baked",q=a.tier,fps="60",drs=1,meter=1,scaleVersion=1)
    profile={"condition":"clear","time":"day",**skies[sky]}
    context.add_init_script("""if(window===top){
      const [save,prefs,profile,cap,webgl]=%s;
      if(webgl)Object.defineProperty(navigator,"gpu",{value:undefined,configurable:true});
      localStorage.setItem("birthday-party",JSON.stringify({verified:true,name:"@world-verification"}));
      localStorage.setItem("birthday-save1",JSON.stringify(save));
      localStorage.setItem("birthday-gfx5",JSON.stringify(prefs));
      sessionStorage.setItem("manhattan-weather-profile-v1",JSON.stringify(profile));
      if(cap){
        const raf=requestAnimationFrame.bind(window),times=new WeakMap();
        window.requestAnimationFrame=cb=>raf(t=>{
          const last=times.get(cb);
          if(window.stepping&&last!==undefined)t=Math.min(t,last+100);
          times.set(cb,t);cb(t);
        });
      }
    }"""%json.dumps([save,prefs,profile,a.clock,a.backend!="auto"]))
    page=context.new_page()
    page.set_default_timeout(900000)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("crash",lambda *_:errors.append("renderer crash"))
    def wait(condition):page.wait_for_function(condition,polling=100)
    def snap(name):
        result=page.evaluate("""()=>({...measureGame(true),yaw:Room.camera.rotation.y,
        pitch:Room.camera.rotation.x,fov:Room.camera.fov,fog:[Room.scene.fog.near,Room.scene.fog.far]})""")
        result.update(clockLimited=a.clock,errors=errors,viewport=viewport,playableMs=ready)
        (target/(name+".json")).write_text(json.dumps(result,indent=2))
        print(name,result["room"],result["city"]["drawCalls"],flush=True)
        page.screenshot(path=target/(name+".png"))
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
        try:page.wait_for_function(condition,polling=50,timeout=240000)
        finally:page.keyboard.up(key)
        wait("Room.camera===firstCamera&&Room.scene===firstScene")
    try:
        page.goto(url,wait_until="domcontentloaded")
        wait("window.Room?.cityStats&&document.querySelector('#black')?.style.opacity==='0'")
        ready=page.evaluate("performance.now()")
        page.evaluate("window.firstCamera=Room.camera;window.firstScene=Room.scene")
        wait("()=>{const s=Room.cityStats();return !s.pending&&s.loaded>=5&&!s.sidecarPending&&s.detailTiles>0}")
        actual=page.evaluate("[Room.camera.position.x,Room.camera.position.z]")
        if math.dist(actual,[x,z])>.3:raise ValueError(f"Standing point rejected at {view}: {actual}")
        serial=page.evaluate("Room.graphicsDiagnostics().drawSerial")
        wait(f"Room.graphicsDiagnostics().drawSerial>={serial+2}")
        if view in ("vertical","asphalt") or a.route or a.stress:
            page.evaluate("document.querySelector('#stage').requestPointerLock()")
            wait("document.pointerLockElement?.id==='stage'")
        if view in ("vertical","asphalt"):turn(yaw,1.05 if view=="vertical" else -.75)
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
        if a.route:
            # Continuous movement, no camera assignment or forced door state.
            page.evaluate("window.stepping=true")
            page.mouse.click(viewport["width"]/2,viewport["height"]/2)
            walk("w","Room.camera.position.z>=21")
            snap("threshold")
            walk("w","Room.camera.position.z>=37.7")
            snap("exit")
            turn(math.pi/2)
            walk("w","Room.camera.position.x<=-44")
            snap("junction")
            turn(.64,1.15)
            snap("up")
            turn(-math.pi/2)
            walk("w","Room.camera.position.x>=17.8")
            turn(0)
            walk("w","Room.camera.position.z<=18.5")
            snap("return")
        if errors:raise RuntimeError(errors)
    finally:
        context.close()

with sync_playwright() as pw:
    args=["--enable-unsafe-swiftshader","--disable-dev-shm-usage","--disable-gpu-watchdog","--ignore-gpu-blocklist"]
    if a.backend=="mesa":args+=["--ozone-platform=x11","--use-gl=angle","--use-angle=gl"]
    if a.backend=="swiftshader":args+=["--use-angle=swiftshader"]
    browser=pw.chromium.launch(args=args,executable_path=a.browser)
    for view in (["foyer"] if a.route else ["seam"] if a.stress else a.views):
        for sky in a.skies:run(browser,view,sky)
    browser.close()
