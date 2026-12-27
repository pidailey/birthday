# Loopback-only, disposable browser QA. No real account, PIN, live service, or external network.
import argparse,json,os,threading,hashlib,math
from pathlib import Path
from urllib.parse import urlsplit
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
a=argparse.ArgumentParser();a.add_argument('dist',type=Path);a.add_argument('out',type=Path);a.add_argument('--mobile',action='store_true');a.add_argument('--skip-estate-shot',action='store_true');a.add_argument('--street',action='store_true');a.add_argument('--street-only',action='store_true');a.add_argument('--drag-fallback',action='store_true');a.add_argument('--relative-look',action='store_true');a.add_argument('--width',type=int,default=640);a.add_argument('--height',type=int,default=360);args=a.parse_args();
if not 240<=args.width<=1280 or not 180<=args.height<=960: a.error('bounded viewport required')
if not (args.dist/'index.html').is_file() or not (args.dist/'nyc.html').is_file(): a.error('local production game dist required')
args.out.mkdir(parents=True,exist_ok=True)
report={'complete':False,'mobile':args.mobile,'dragFallback':args.drag_fallback,'relativeLook':args.relative_look,'viewport':[480 if args.mobile else args.width,args.height],'checks':{},'stages':{},'shots':{},'errors':[]}
def save():(args.out/'results.json').write_text(json.dumps(report,indent=1))
class Handler(SimpleHTTPRequestHandler):
 def __init__(self,*a,**k):super().__init__(*a,directory=str(args.dist),**k)
 def log_message(self,*a):pass
with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server,sync_playwright() as pw:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 url='http://127.0.0.1:%s/'%server.server_port
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-precise-memory-info'])
 report['browser']=b.version
 ctx=b.new_context(viewport={'width':480 if args.mobile else args.width,'height':args.height},device_scale_factor=1,has_touch=args.mobile,is_mobile=args.mobile,timezone_id='UTC',reduced_motion='reduce',service_workers='block')
 ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith((url,'blob:','data:')) else r.abort())
 ctx.add_init_script("""if(location.hostname==='127.0.0.1'){Object.defineProperty(navigator,'gpu',{value:undefined,configurable:true});window.WebSocket=class extends WebSocket{constructor(){throw new DOMException('isolated','SecurityError')}};let seed=0x6ba7f201;Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);if(window===top){sessionStorage.setItem('manhattan-weather-profile-v1',JSON.stringify({condition:'clear',time:'day'}));if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('birthday-party',JSON.stringify({verified:true,name:'@world-verification'}));localStorage.setItem('birthday-save1',JSON.stringify({v:1,avConfigured:true,st:{a:{k:'stereo'},d:{k:'sdr'}},room:{version:5,x:18,z:27.64,floor:0,yaw:0}}));localStorage.setItem('birthday-gfx5',JSON.stringify({res:'auto',an:'8',md:1,reflections:'baked',q:'high',fps:'60',drs:1,meter:1,scaleVersion:1}));}}}""")
 if args.drag_fallback:ctx.add_init_script("if(location.hostname==='127.0.0.1')Object.defineProperty(Element.prototype,'requestPointerLock',{value:undefined,configurable:true})")
 p=ctx.new_page();p.set_default_timeout(150000)
 p.on('pageerror',lambda e:report['errors'].append(e.name));p.on('crash',lambda *_:report['errors'].append('crash'))
 p.on('framenavigated',lambda f:print('navigation',urlsplit(f.url).path,flush=True) if f==p.main_frame else None)
 def wait(expr):p.wait_for_function(expr,polling=200)
 def stage(name,shot=False):
  result=p.evaluate("""()=>{const canvas=document.querySelector('#city-canvas,#gl');const gl=canvas?.getContext('webgl2');const ext=gl?.getExtension('WEBGL_debug_renderer_info');return {now:performance.now(),renderer:gl?(ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)):null,city:window.NYC?.stats(),room:window.Room?.camera?.position?.toArray(),yaw:window.Room?.camera?.rotation?.y,buttons:[...document.querySelectorAll('button')].filter(e=>e.offsetWidth>0).map(e=>[e.id,e.textContent.slice(0,80)]).slice(0,15),heap:performance.memory?.usedJSHeapSize}}""")
  report['stages'][name]=result;save();print(name,str(result)[:1800],flush=True)
  if shot:
   data=p.screenshot(path=args.out/(name+'.png'),animations='disabled',timeout=150000);report['shots'][name]=hashlib.sha256(data).hexdigest();save()
  return result
 def check(k,v):report['checks'][k]=bool(v);save();assert v,k
 try:
  p.goto(url,wait_until='domcontentloaded')
  wait("window.Room?.camera && document.querySelector('#black')?.style.opacity==='0'")
  stage('mansion',not args.mobile and not args.skip_estate_shot)
  # Real outward physical keyboard crossing; no fake gate session or direct city URL.
  p.keyboard.down('s')
  p.wait_for_url('**/nyc.html**',wait_until='domcontentloaded',timeout=150000)
  p.keyboard.up('s')
  wait("window.NYC?.stats().drawSerial>0")
  first=stage('city-first')
  check('physical_gate',first.get('city') is not None)
  print('controls',p.evaluate("()=>[...document.querySelectorAll('button,select')].map(e=>[e.id,e.textContent.slice(0,70),e.hidden])"),flush=True)
  # Inspect actual live quality control. Use DOM click on the real labelled button.
  def control(pattern):
   return p.evaluate("""pattern=>{const es=[...document.querySelectorAll('button')],e=es.find(x=>pattern.test?false:new RegExp(pattern,'i').test(x.id+' '+x.textContent));if(!e)return null;const id=e.id;e.click();return id}""",pattern)
  def settle():
   wait("()=>{const s=NYC.stats();return !s.pending && s.drawSerial>2 && !s.sidecarPending}")
   serial=p.evaluate("NYC.stats().drawSerial");wait(f"NYC.stats().drawSerial>={serial+2}")
  # Expand current collapsed controls (if present) with true UI behavior, not obsolete map/start controls.
  for _ in range(3):
   city=p.evaluate('NYC.stats()')
   if city.get('quality')=='Detail':break
   click=control('quality-toggle|quality')
   if click is None:break
  settle()
  detail=stage('detail',not args.street_only)
  check('detail',detail['city'].get('quality')=='Detail' and detail['city'].get('detailTiles',0)>0)
  def turn_to(target,pitch_target=0):
   def angle(d):return math.atan2(math.sin(d),math.cos(d))
   canvas=p.locator('#city-canvas');box=canvas.bounding_box();cx=round(box['x']+box['width']/2);cy=round(box['y']+box['height']/2)
   if args.relative_look:
    p.mouse.click(cx,cy);p.wait_for_timeout(200)
    locked=p.evaluate("document.pointerLockElement===document.querySelector('#city-canvas')")
    print('relative look pointer lock',locked,flush=True)
    if locked:
     for attempt in range(20):
      before=p.evaluate('NYC.stats().heading');diff=angle(target-before['yaw']);dp=pitch_target-before['pitch']
      if abs(diff)<.018 and abs(dp)<.018:
       p.evaluate('document.exitPointerLock()');return True
      dx=max(-220,min(220,round(-diff/.0032)));dy=max(-150,min(150,round(-dp/.0032)))
      p.evaluate("([dx,dy])=>document.querySelector('#city-canvas').dispatchEvent(new MouseEvent('mousemove',{bubbles:true,movementX:dx,movementY:dy,clientX:320,clientY:180}))",[dx,dy])
      p.wait_for_timeout(100);after=p.evaluate('NYC.stats().heading')
      if after==before:
       p.evaluate("([dx,dy])=>document.querySelector('#city-canvas').dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',movementX:dx,movementY:dy,clientX:320,clientY:180}))",[dx,dy])
       p.wait_for_timeout(100);after=p.evaluate('NYC.stats().heading')
      print('relative',attempt,before,dx,dy,after,flush=True)
     p.evaluate('document.exitPointerLock()')
   for attempt in range(16):
    start=p.evaluate('NYC.stats().heading');diff=angle(target-start['yaw']);dp=pitch_target-start['pitch']
    if abs(diff)<.018 and abs(dp)<.018:return True
    step=max(-int(box['width']*.40),min(int(box['width']*.40),round(-diff/.0032)))
    dy=max(-int(box['height']*.38),min(int(box['height']*.38),round(-dp/.0032)))
    p.evaluate('document.exitPointerLock()')
    p.mouse.move(cx,cy);p.mouse.down();p.wait_for_timeout(160)
    p.mouse.move(cx+step,cy+dy,steps=4);p.mouse.up();p.evaluate('document.exitPointerLock()')
    p.wait_for_timeout(150)
    end=p.evaluate('NYC.stats().heading');print('turn',attempt,start,step,dy,end,flush=True)
   h=p.evaluate('NYC.stats().heading');return abs(angle(h['yaw']-target))<.025 and abs(h['pitch']-pitch_target)<.025
  if args.street or args.street_only:
   target=-2.8
   check('street_heading',turn_to(target));settle();street=stage('street',True)
   check('same_gate_position',math.hypot(street['city']['position']['x']-detail['city']['position']['x'],street['city']['position']['z']-detail['city']['position']['z'])<.1)
   if args.street_only:
    check('no_page_errors',not report['errors']);report['complete']=True;return_early=True
   else:
    check('heading_restored',turn_to(detail['city']['heading']['yaw']));settle();return_early=False
   if return_early:raise StopIteration
  # Rotate using current canvas dragging and exercise actual movement without changing position programmatically.
  canvas=p.locator('#city-canvas');box=canvas.bounding_box()
  if args.mobile:
   cdp=ctx.new_cdp_session(p);mobile_controls=p.evaluate("()=>[...document.querySelectorAll('[id]')].filter(e=>/stick|move|touch/.test(e.id)).map(e=>[e.id,e.getBoundingClientRect().toJSON()])");print('mobile controls',mobile_controls,flush=True)
   sticks=[(name,box) for name,box in mobile_controls if ('walk' in name or 'move' in name) and box['width']>20 and box['height']>20]
   if sticks:
    name,stick=sticks[0];x=stick['x']+stick['width']*.5;y=stick['y']+stick['height']*.5
    before=p.evaluate('NYC.stats().position')
    cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
    cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':y+stick['height']*.36}]})
    try:wait(f"Math.hypot(NYC.stats().position.x-{before['x']},NYC.stats().position.z-{before['z']})>.10")
    finally:cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
    check('mobile_touch_walk',p.evaluate('NYC.stats().position')!=before)
   else: print('No visible mobile stick element; mobile emulation quality/render checks only',flush=True)
  # Actual movement heading remains inward here, so pressing W crosses back through the gate.
  # Before return, exercise weather and Performance controls with stable pose.
  control('weather-toggle|sky-toggle|weather|sky')
  settle();weather=stage('weather')
  check('weather',weather['city'].get('weather')!=detail['city'].get('weather'))
  for _ in range(3):
   if p.evaluate('NYC.stats()').get('quality')=='Performance':break
   control('quality-toggle|quality')
  settle();perf=stage('performance')
  check('performance',perf['city'].get('quality')=='Performance' and perf['city'].get('reduced'))
  # Use actual walking return: gate start yaw faces Mansion (estate yaw=0).
  p.keyboard.down('w')
  p.wait_for_url(url+'**',wait_until='domcontentloaded',timeout=150000)
  # URL glob above includes city; wait specifically for path to become root.
  wait("location.pathname==='/' && window.Room?.camera && document.querySelector('#black')?.style.opacity==='0'")
  p.keyboard.up('w');last=stage('returned')
  check('physical_return',last.get('room') is not None)
  check('no_page_errors',not report['errors']);report['complete']=True
 except StopIteration:pass
 except Exception as e:
  report['failureType']=type(e).__name__;report['failure']=str(e)[:300];print(type(e).__name__,str(e)[:300],flush=True);raise
 finally:save();ctx.close();b.close();server.shutdown()
