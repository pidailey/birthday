// Original modular exterior architecture, not surveyed elevations. The shared
// template's x/y coordinates are fractions of a metric bay; z in [-1,0] is
// its measured-safe inward relief. No geometry projects past the footprint.
import {EPS,P,Parts,polygon,inset,type Bounds,type Pt,type GeneratedFamily,type GeneratedBand,type FacadeRole,type TemplateKey,type SharedFacadeComponent} from "./regenerated-component-geometry.ts";
// Preserve the established component/type API for scene owners and consumers.
export {metricFacadeUV} from "./regenerated-component-geometry.ts";
export type {GeneratedFamily,GeneratedBand,FacadeRole,TemplateKey,Vec3,SharedFacadeGeometry,SharedFacadeComponent} from "./regenerated-component-geometry.ts";
function surround(b:Parts,r:Bounds,arch:number,wall:FacadeRole,top:GeneratedBand){
  const [x,y,X,Y]=r;
  b.rect(wall,[0,0,x,1],0);b.rect(wall,[X,0,1,1],0);b.rect(wall,[x,0,X,y],0);
  // Crown and classic lower plinth are genuinely shaped recessed course
  // profiles, entirely within the bounding plane. No decorative z-fighting.
  if((top==="crown"||top==="ground"||top==="entry")&&Y<.91){
    const h=1-Y,w=X-x,margin=.035*w,channel:Bounds=[x+margin,Y+h*.16,X-margin,1-h*.13];
    b.rect(wall,[x,Y,x+margin,1],0);b.rect(wall,[X-margin,Y,X,1],0);
    b.rect(wall,[x+margin,Y,X-margin,channel[1]],0);b.rect("trim",[x+margin,channel[3],X-margin,1],0);
    const a=inset(channel,margin*.30,h*.10),c=inset(a,margin*.35,h*.07);
    b.ring("accent",polygon(channel,0),polygon(a,0),0,-.13);
    b.ring("trim",polygon(a,0),polygon(c,0),-.13,-.32);b.rect("trim",c,-.32);
  }else b.rect(wall,[x,Y,X,1],0);
  if(arch){const a=polygon(r,arch).slice(2);
    for(let i=0;i<a.length-1;i++){const j=i+1;b.face(wall,[P(...a[j],0),P(...a[i],0),P(a[i][0],Y,0),P(a[j][0],Y,0)])}
  }
}
type Shape={rect:Bounds;arch:number;wall:FacadeRole;trim:FacadeRole;trimX:number;trimY:number;frameX:number;frameY:number;bars:number;transom:number;wood:boolean};
function shape(family:GeneratedFamily,band:GeneratedBand,v:0|1):Shape{
  let rect:Bounds=[.20,.24,.80,.85],arch=0,wall:FacadeRole="wall",trim:FacadeRole="trim",trimX=.034,trimY=.028,frameX=.025,frameY=.023,bars=1,transom=.52,wood=false;
  switch(family){
    case "brownstone":rect=[.235,.22,.765,.87];arch=v?.14:0;trimX=.045;trimY=.045;frameX=.025;transom=.52;break;
    case "prewar-masonry":rect=[.17,.23,.83,.86];arch=v?.12:0;trimX=.032;trimY=.030;break;
    case "postwar-residential":rect=[.105,.29,.895,.82];trimX=.026;trimY=.024;frameX=.025;bars=v?2:1;transom=.73;break;
    case "commercial":rect=band==="ground"||band==="entry"?[.10,.08,.90,.88]:[.13,.19,.87,.86];trimX=.025;trimY=.025;bars=band==="ground"?2:1;transom=.78;break;
    case "industrial":rect=[.12,.15,.88,.87];arch=v?.10:0;trimX=.023;trimY=.027;bars=2;transom=.43;break;
    case "civic":rect=[.21,.17,.79,.87];arch=v?.25:.13;trimX=.048;trimY=.033;bars=1;transom=.64;break;
    case "curtain-wall":rect=[.065,.15,.935,.94];wall="spandrel";trim="frame";trimX=.012;trimY=.014;frameX=.018;frameY=.016;bars=v?1:0;transom=band==="ground"?.78:0;break;
    case "service":rect=[.18,.20,.82,.80];trimX=.024;trimY=.030;bars=0;transom=0;break;
  }
  if(band==="ground"&&family!=="commercial"&&family!=="curtain-wall"){rect=[rect[0],Math.max(.20,rect[1]),rect[2],Math.min(.83,rect[3])];}
  if(band==="entry"&&family!=="service"){rect=[.19,.045,.81,.865];arch=family==="brownstone"&&v?.16:0;trimX=.035;trimY=.028;bars=0;transom=.74;wood=family==="brownstone"||family==="prewar-masonry"||family==="postwar-residential"}
  return {rect,arch,wall,trim,trimX,trimY,frameX,frameY,bars,transom,wood};
}
function actualSash(b:Parts,s:Shape,band:GeneratedBand,family:GeneratedFamily){
  const r=s.rect,poly=polygon(r,s.arch);surround(b,r,s.arch,s.wall,band);
  const a=inset(r,s.trimX*.46,s.trimY*.37),c=inset(a,s.trimX*.33,s.trimY*.30),d=inset(c,s.trimX*.21,s.trimY*.33);
  b.ring(s.trim,poly,polygon(a,s.arch),0,-.14);
  b.ring("accent",polygon(a,s.arch),polygon(c,s.arch),-.14,-.23);
  b.ring(s.trim,polygon(c,s.arch),polygon(d,s.arch),-.23,-.39);
  // A broad chamfered real reveal leads into a differently colored metal or
  // painted wood frame, with two distinct depth levels and a recessed pane.
  const e=inset(d,s.frameX*.38,s.frameY*.38),g=inset(e,s.frameX*.62,s.frameY*.62),frame=s.wood?"wood":"frame";
  b.ring("recess",polygon(d,s.arch),polygon(e,s.arch),-.39,-.57);
  b.ring(frame,polygon(e,s.arch),polygon(g,s.arch),-.57,-.69);
  const q=polygon(g,s.arch);const [x,y,X,Y]=g;
  b.ring(frame,q,q,-.69,-.86);
  // Thin neutral opaque backing: unknown rooms are not reconstructed.
  // The optical adapter can use reflection/IOR but never expose imaginary
  // tenants or an unmodeled building interior through the entire building.
  b.face("recess",q.map(p=>P(...p,-.98)));
  if(s.wood){
    const split=y+(Y-y)*.54;
    b.rect("wood",[x,y,X,split],-.83);
    const r0:Bounds=[x+(X-x)*.10,y+(split-y)*.16,X-(X-x)*.10,split-(split-y)*.13];
    // Separate molded recessed lower door panel, cut out of wood face.
    // Replace backing wood face above with annulus where this panel sits.
    // Keep the very shallow bevel toward the viewer, never above wall plane.
    const r1=inset(r0,(X-x)*.045,(split-y)*.045);
    b.ring("wood",polygon(r0,0),polygon(r1,0),-.73,-.78);b.rect("wood",r1,-.78);
    const glassR:Bounds=[x,split,X,Y];b.face("glass",polygon(glassR,s.arch).map(p=>P(...p,-.86)),glassR);
    b.bar(frame,[x,split-.012,X,split+.012],-.65,-.86);
    // Small original metal pull, not a playable door or its exact identity.
    b.bar("accent",[X-(X-x)*.21,split-.14,X-(X-x)*.18,split-.045],-.59,-.73);
  }else{
    b.face("glass",q.map(p=>P(...p,-.86)),g);
    // Mullions and transom clips never extend above the arched opening.
    const spring=s.arch?Y-(Y-y)*s.arch:Y,h=Y-y,w=X-x,th=Math.min(.014,w*.035),tv=Math.min(.012,h*.03),cy=s.transom?y+h*s.transom:0;
    if(cy>y&&cy<spring)b.bar(frame,[x,cy-tv,X,cy+tv],-.65,-.86);
    for(let n=1;n<=s.bars;n++){
      const u=x+w*n/(s.bars+1);let top=spring;
      if(s.arch)top=spring+(Y-spring)*Math.sqrt(Math.max(0,1-((u-x-w*.5+th)/(w*.5))**2))-.006;
      if(cy>y&&cy<top){b.bar(frame,[u-th,y,u+th,cy-tv],-.65,-.86);b.bar(frame,[u-th,cy+tv,u+th,top],-.65,-.86)}
      else b.bar(frame,[u-th,y,u+th,top],-.65,-.86);
    }
  }
  // A sculpted sloping masonry sill lies within the aperture itself; no
  // detached road obstacle and no flat drawn-on ledge. It closes the lower
  // reveal and preserves the exact lower extents of the open bay.
  if(family!=="curtain-wall"&&band!=="entry"){
    const [l,bottom,R]=r,innerY=d[1],outerY=bottom+(innerY-bottom)*.32;
    b.face("trim",[P(l,bottom,0),P(R,bottom,0),P(R,outerY,-.035),P(l,outerY,-.035)]);
    b.face("accent",[P(l,outerY,-.035),P(R,outerY,-.035),P(R,innerY,-.38),P(l,innerY,-.38)]);
  }
}
function solidPanel(b:Parts,band:GeneratedBand){
  // Short, narrow and solid-service frontages still have physical courses
  // and a recessed relief panel; no tiny implausible windows invented.
  const r:Bounds=[.075,.16,.925,.84];surround(b,r,0,"wall",band);
  const a=inset(r,.025,.04),c=inset(a,.035,.045);
  b.ring("trim",polygon(r,0),polygon(a,0),0,-.12);
  b.ring("accent",polygon(a,0),polygon(c,0),-.12,-.35);b.rect("wall",c,-.35);
}
const templates=new Map<TemplateKey,SharedFacadeComponent>();
export function sharedFacadeComponent(family:GeneratedFamily,band:GeneratedBand,variant:0|1):SharedFacadeComponent{
  const key:TemplateKey=`${family}:${band}:${variant}`;let t=templates.get(key);if(t)return t;
  const b=new Parts();if(band==="flat")b.rect("wall",[0,0,1,1],0);else if(band==="solid"||family==="service")solidPanel(b,band);else actualSash(b,shape(family,band,variant),band,family);
  t=b.finish(key);templates.set(key,t);return t;
}
// Incremental, bounded richer original design grammar. Targets describe
// gross aperture fraction (including frame), never surveyed clear glazing.
// Quantized normalized fractions bound shared-template identity while
// keeping a 5mm-class physical frame scale and 0.5 percentage-point gross
// target resolution. Existing general-purpose templates remain unchanged.
export type ProfiledFacadeDesign={readonly opening:string;readonly roofEdge:string;readonly glazingRatio?:number;readonly frameM?:number;readonly groundCourseM?:number;readonly year?:number|null};
export type FacadeEndMask=0|1|2|3; // 1: begin edge; 2: end edge
export type ProfiledFacadeMetrics={readonly requestedGross:number;readonly realizedGross:number;readonly openingWidthFraction:number;readonly openingHeightFraction:number;readonly frameFractionX:number;readonly frameFractionY:number;readonly clamped:boolean;readonly endMask:FacadeEndMask;readonly shutters:boolean;readonly louver:boolean};
export type ProfiledFacadeComponent=SharedFacadeComponent&{readonly design:ProfiledFacadeMetrics};
const pcache=new Map<string,ProfiledFacadeComponent>();
const PROFILE_CACHE_LIMIT=1024;
export function profiledFacadeCacheSize(){return pcache.size}
const qround=(n:number,step:number)=>Math.round(n/step)*step;
const bounded=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));
const polyArea=(points:readonly Pt[])=>Math.abs(points.reduce((n,a,i)=>{const c=points[(i+1)%points.length];return n+a[0]*c[1]-c[0]*a[1]},0))*.5;
function courseHeight(f:GeneratedFamily,band:GeneratedBand,roof:string){
  const crown=band==="crown";if(f==="curtain-wall")return crown?.058:.038;
  const h=f==="civic"?.13:f==="brownstone"?.105:f==="prewar-masonry"?.09:f==="industrial"?.055:f==="commercial"?.075:.065;
  return crown?Math.min(.19,h+(roof==="cornice"||roof==="frieze"?.06:.035)):h;
}
const FIT_INTERVALS=2**24,FIT_LOW=.10,FIT_HIGH=4;
const archAreaFactors=new Map<number,number>([[0,1]]);
let exactAnalyticFits=0,guardedLegacyFits=0;
export function profiledFitStats(){return {exactAnalyticFits,guardedLegacyFits}}
function archFactor(arch:number){let p=archAreaFactors.get(arch);if(p===undefined){p=polyArea(polygon([0,0,1,1],arch));archAreaFactors.set(arch,p)}return p}
function fitShape(s:Shape,family:GeneratedFamily,band:GeneratedBand,gross:number,course:number,plinth:number,minDoorW:number,minDoorH:number):Bounds{
  const [x,y,X,Y]=s.rect,w=X-x,h=Y-y;
  const xLimit=.055,maxWidth=1-2*xLimit,minBottom=band==="entry"?.035:Math.max(family==="curtain-wall"?.023:.065,plinth+.016);
  const maxTop=1-course-.012,maxHeight=Math.max(.08,maxTop-minBottom);
  const minW=band==="entry"?minDoorW:0,minH=band==="entry"?minDoorH:0;
  const rect=(k:number):Bounds=>{const cw=Math.min(maxWidth,Math.max(minW,w*k)),ch=Math.min(maxHeight,Math.max(minH,h*k)),cy=band==="entry"?minBottom:bounded((y+Y-ch)*.5,minBottom,maxTop-ch);return [.5-cw*.5,cy,.5+cw*.5,cy+ch]};
  const area=(k:number)=>polyArea(polygon(rect(k),s.arch));
  // This is the original exact 24-iteration implementation. A numerical
  // tie, plateau ambiguity, invalid analytical bracket or any unusual input
  // deliberately falls back instead of silently changing a template byte.
  const legacy=()=>{guardedLegacyFits++;let lo=FIT_LOW,hi=FIT_HIGH;for(let i=0;i<24;i++){const m=(lo+hi)*.5;if(area(m)<gross)lo=m;else hi=m}return rect((lo+hi)*.5)};
  const factor=archFactor(s.arch),target=gross/factor;
  if(![factor,target,w,h,minW,minH,maxWidth,maxHeight].every(Number.isFinite)||factor<=0||w<=0||h<=0)return legacy();
  const width=(k:number)=>Math.min(maxWidth,Math.max(minW,w*k)),height=(k:number)=>Math.min(maxHeight,Math.max(minH,h*k)),rectArea=(k:number)=>width(k)*height(k);
  // Closed-form inversion of the clamped rectangle area. On each piece,
  // both dimensions are fixed, one is linear, or both are linear in k.
  // The ellipse polygon's normalized area factor is independent of position
  // and metric size, and computed once per actual original arch profile.
  let candidate=FIT_LOW;
  if(target>rectArea(FIT_LOW)){
    candidate=FIT_HIGH;
    if(target<rectArea(FIT_HIGH)){
      const breaks=[FIT_LOW,FIT_HIGH,minW/w,maxWidth/w,minH/h,maxHeight/h].filter(k=>k>=FIT_LOW&&k<=FIT_HIGH).sort((a,b)=>a-b);
      for(let i=1;i<breaks.length;i++){
        const a=breaks[i-1],b=breaks[i];if(b<=a||target>rectArea(b))continue;
        const mid=(a+b)*.5,linearW=w*mid>minW&&w*mid<maxWidth,linearH=h*mid>minH&&h*mid<maxHeight;
        const k=linearW&&linearH?Math.sqrt(target/(w*h)):linearW?target/(w*height(mid)):linearH?target/(h*width(mid)):a;
        candidate=bounded(k,a,b);break;
      }
    }
  }
  if(!Number.isFinite(candidate))return legacy();
  let index=bounded(Math.floor((candidate-FIT_LOW)/(FIT_HIGH-FIT_LOW)*FIT_INTERVALS),0,FIT_INTERVALS-1);
  // Never return the analytical fraction itself. Reconstruct the exact
  // dyadic interval using the same sequence of floating-point midpoint
  // operations as the old search. The actual shoelace area checks on both
  // bounds guarantee the original strict-less-than branch; near ties fall
  // back to the original routine. Thus metric positions and topology do not
  // change merely because the expensive threshold search is bypassed.
  for(let retry=0;retry<3;retry++){
    let lo=FIT_LOW,hi=FIT_HIGH;
    for(let bit=23;bit>=0;bit--){const mid=(lo+hi)*.5;if((index>>>bit)&1)lo=mid;else hi=mid}
    const a=area(lo),b=area(hi);
    if(!Number.isFinite(a+b)||Math.abs(a-gross)<1e-12||Math.abs(b-gross)<1e-12)return legacy();
    if((index===0||a<gross)&&(index===FIT_INTERVALS-1||b>=gross)){exactAnalyticFits++;return rect((lo+hi)*.5)}
    if(a>=gross&&index>0)index--;else if(b<gross&&index<FIT_INTERVALS-1)index++;else break;
  }
  return legacy();
}
// Continuous horizontal course: same cross-section at every internal bay
// seam, no duplicate caps or displaced coordinates. At actual edge ends
// preserve a .055-width untouched plane with an inward return at its end.
function bandCourse(b:Parts,y0:number,y1:number,ends:FacadeEndMask,heavy:boolean,wall:FacadeRole){
  if(y1-y0<EPS)return;
  const l=ends&1?.055:0,r=ends&2?.945:1,span=y1-y0;
  if(l>0)b.rect(wall,[0,y0,l,y1],0);if(r<1)b.rect(wall,[r,y0,1,y1],0);
  const section=heavy?[[0,0],[.11,-.13],[.30,-.26],[.43,-.08],[.60,0],[.79,-.12],[1,0]]:[[0,0],[.18,-.08],[.35,-.18],[.62,-.05],[.83,-.10],[1,0]];
  for(let k=0;k<section.length-1;k++){
    const a=section[k],c=section[k+1],ay=y0+a[0]*span,cy=y0+c[0]*span,az=a[1],cz=c[1],role:FacadeRole=k%3===1?"accent":"trim";
    b.face(role,[P(l,ay,az),P(r,ay,az),P(r,cy,cz),P(l,cy,cz)]);
    if(l>0)b.face(wall,[P(l,ay,0),P(l,ay,az),P(l,cy,cz),P(l,cy,0)]);
    if(r<1)b.face(wall,[P(r,ay,az),P(r,ay,0),P(r,cy,0),P(r,cy,cz)]);
  }
}
function civicPier(b:Parts,r:Bounds,wall:FacadeRole){
  const [x,y,X,Y]=r,w=X-x,h=Y-y,margin=Math.max(.055,.18*w);
  if(w<.13||h<.37){b.rect(wall,r,0);return}
  const a:Bounds=[x+margin,y+h*.11,X-margin,y+h*.88];
  if(a[2]-a[0]<.03){b.rect(wall,r,0);return}
  b.rect(wall,[x,y,a[0],Y],0);b.rect(wall,[a[2],y,X,Y],0);b.rect(wall,[a[0],y,a[2],a[1]],0);b.rect(wall,[a[0],a[3],a[2],Y],0);
  const c=inset(a,(a[2]-a[0])*.13,h*.02);b.ring("trim",polygon(a,0),polygon(c,0),0,-.12);
  const slots=3,cw=(c[2]-c[0])/slots;
  for(let i=0;i<slots;i++){
    const u=c[0]+cw*i,v=u+cw,bay:Bounds=[u,c[1],v,c[3]],inside=inset(bay,cw*.19,h*.008);
    b.ring("accent",polygon(bay,0),polygon(inside,0),-.12,-.36);b.rect("trim",inside,-.36);
  }
}
function profiledSurround(b:Parts,s:Shape,family:GeneratedFamily,course:number,plinth:number,band:GeneratedBand,ends:FacadeEndMask){
  const [x,y,X,Y]=s.rect,bottom=plinth,top=1-course;
  const side=(r:Bounds)=>family==="civic"?civicPier(b,r,s.wall):b.rect(s.wall,r,0);
  side([0,bottom,x,top]);side([X,bottom,1,top]);b.rect(s.wall,[x,bottom,X,y],0);b.rect(s.wall,[x,Y,X,top],0);
  if(s.arch){const a=polygon(s.rect,s.arch).slice(2);for(let i=0;i<a.length-1;i++){const j=i+1;b.face(s.wall,[P(...a[j],0),P(...a[i],0),P(a[i][0],Y,0),P(a[j][0],Y,0)])}}
  if(plinth>0)bandCourse(b,0,plinth,ends,false,s.wall);
  bandCourse(b,top,1,ends,band==="crown"||family==="civic"||family==="brownstone",s.wall);
}
function frameGrid(b:Parts,g:Bounds,arch:number,frame:FacadeRole,fx:number,fy:number,family:GeneratedFamily,opening:string,variant:0|1,band:GeneratedBand){
  const [x,y,X,Y]=g,w=X-x,h=Y-y,spring=Y-h*arch;
  // Source-profile frame width becomes a genuine metre-bounded sash bar
  // thickness (fx/fy). Historic 6-over-6 has narrower muntins, not a fake
  // repeated atlas. Old glazing and industrial grids stay different.
  const six=opening==="sash"&&(family==="brownstone"||family==="prewar-masonry")&&band!=="entry";
  const n=six?2:opening==="industrial"?2:opening==="paired"?1:family==="curtain-wall"?variant:opening==="ribbon"?2:1;
  const hrails=six?[.25,.50,.75]:opening==="industrial"?[.29,.62]:family==="curtain-wall"?band==="ground"?[.80]:[]:opening==="ribbon"?[.70]:[.54];
  const segments=hrails.map(v=>({y:y+v*h,half:fy*(six&&v!==.50?.24:.5)})).filter(q=>q.y-q.half>y&&q.y+q.half<spring);
  for(const q of segments)b.bar(frame,[x,q.y-q.half,X,q.y+q.half],-.62,-.86);
  for(let k=1;k<=n;k++){
    const u=x+w*k/(n+1),half=fx*(six?.22:.42),upper=arch?spring+(Y-spring)*Math.sqrt(Math.max(0,1-((u-x-w*.5+half)/(w*.5))**2))-.006:Y;
    let bottom=y;for(const q of segments){const qy=q.y-q.half;if(qy>bottom&&qy<upper)b.bar(frame,[u-half,bottom,u+half,qy],-.63,-.86);bottom=Math.max(bottom,q.y+q.half)}
    if(upper>bottom)b.bar(frame,[u-half,bottom,u+half,upper],-.63,-.86);
  }
}
function profiledOpening(b:Parts,s:Shape,band:GeneratedBand,family:GeneratedFamily,opening:string,variant:0|1,shutters:boolean,course:number,plinth:number,ends:FacadeEndMask,fx:number,fy:number,louver:boolean){
  profiledSurround(b,s,family,course,plinth,band,ends);
  const r=s.rect,a=inset(r,s.trimX*.45,s.trimY*.4),c=inset(a,s.trimX*.35,s.trimY*.32),d=inset(c,s.trimX*.20,s.trimY*.28);
  b.ring(s.trim,polygon(r,s.arch),polygon(a,s.arch),0,-.12);b.ring("accent",polygon(a,s.arch),polygon(c,s.arch),-.12,-.22);
  b.ring(s.trim,polygon(c,s.arch),polygon(d,s.arch),-.22,-.42);
  const e=inset(d,fx*.15,fy*.15),g=inset(e,fx,fy),frame=s.wood?"wood":"frame";
  b.ring("recess",polygon(d,s.arch),polygon(e,s.arch),-.42,-.56);b.ring(frame,polygon(e,s.arch),polygon(g,s.arch),-.56,-.68);
  const q=polygon(g,s.arch),[x,y,X,Y]=g,w=X-x,h=Y-y;
  b.ring(frame,q,q,-.68,-.86);b.face("recess",q.map(p=>P(...p,-.98)));
  if(louver){
    // Genuine metal louvers: each inclined slat has a front lip and a
    // recessed angled blade, with visible neutral backing between them.
    const count=Math.max(4,Math.min(10,Math.round(h/Math.max(.025,fy*3.8))));
    for(let i=0;i<count;i++){const dy=h/count,py=y+(i+.13)*dy,qy=py+dy*.45;
      b.face("frame",[P(x,py,-.62),P(X,py,-.62),P(X,qy,-.82),P(x,qy,-.82)]);
      b.bar("accent",[x,py,X,py+dy*.10],-.61,-.72);
    }return;
  }
  if(s.wood){
    const split=y+h*.54,r0:Bounds=[x+w*.10,y+(split-y)*.16,X-w*.10,split-(split-y)*.13],r1=inset(r0,w*.045,(split-y)*.045);
    // A separately shaped original inset wood panel: partition lower face
    // around the molding, rather than stacking it over a complete face.
    b.rect("wood",[x,y,r0[0],split],-.83);b.rect("wood",[r0[2],y,X,split],-.83);b.rect("wood",[r0[0],y,r0[2],r0[1]],-.83);b.rect("wood",[r0[0],r0[3],r0[2],split],-.83);
    b.ring("wood",polygon(r0,0),polygon(r1,0),-.83,-.91);b.rect("wood",r1,-.91);
    const glassR:Bounds=[x,split,X,Y];b.face("glass",polygon(glassR,s.arch).map(p=>P(...p,-.86)),glassR);b.bar(frame,[x,split-fy*.5,X,split+fy*.5],-.64,-.86);
    b.bar("accent",[X-w*.21,split-h*.18,X-w*.18,split-h*.045],-.59,-.73);return;
  }
  b.face("glass",q.map(p=>P(...p,-.86)),g);
  frameGrid(b,g,s.arch,frame,fx,fy,family,opening,variant,band);
  if(shutters){
    // Original wood side shutters stand within the measured-safe aperture
    // reveal. They never claim a specific historical shutter or project out.
    const spring=Y-h*s.arch,sw=w*.13,bottom=y+h*.025,top=spring-h*.025;
    if(top>bottom&&sw>.015)for(const u of [x,X-sw]){
      b.bar("wood",[u,bottom,u+sw,top],-.54,-.72);
      const count=9,dy=(top-bottom)/count;for(let k=0;k<count;k++){
        const py=bottom+(k+.18)*dy;b.face("accent",[P(u+sw*.12,py,-.505),P(u+sw*.88,py,-.505),P(u+sw*.88,py+dy*.40,-.55),P(u+sw*.12,py+dy*.40,-.55)])
      }
    }
  }
  if(family!=="curtain-wall"&&band!=="entry"){
    const [l,bottom,R]=r,innerY=d[1],outerY=bottom+(innerY-bottom)*.25;
    b.face("trim",[P(l,bottom,0),P(R,bottom,0),P(R,outerY,-.04),P(l,outerY,-.04)]);
    b.face("accent",[P(l,outerY,-.04),P(R,outerY,-.04),P(R,innerY,-.42),P(l,innerY,-.42)]);
  }
}
const costCache=new Map<string,number>(),COST_CACHE_LIMIT=16384;
function rememberCost(key:string,value:number){costCache.delete(key);costCache.set(key,value);if(costCache.size>COST_CACHE_LIMIT){const oldest=costCache.keys().next().value;if(oldest!==undefined)costCache.delete(oldest)}}
function profiledParameters(family:GeneratedFamily,band:GeneratedBand,variant:0|1,p:ProfiledFacadeDesign,width:number,height:number,ends:FacadeEndMask){
  // Tiny/contact faces retain deliberate plane-only fallback. Entries have
  // separate minimum human-scale opening dimensions; a target upper-window
  // ratio cannot shrink a door into a miniature object.
  const shape0=shape(family,band,variant),louver=p.opening==="louver"&&family==="service"&&band!=="flat"&&width>=.95&&height>=1.5;
  const gross=qround(bounded(p.glazingRatio??polyArea(polygon(shape0.rect,shape0.arch)),.08,.86),.005),frameM=p.frameM??.055;
  const fx=qround(bounded(frameM/Math.max(width,.01),.006,.11),.0015),fy=qround(bounded(frameM/Math.max(height,.01),.006,.11),.0015);
  const course=courseHeight(family,band,p.roofEdge),plinth=band==="ground"&&family!=="curtain-wall"?qround(bounded((p.groundCourseM??.35)/Math.max(height,.01),.035,.18),.005):0;
  const old=p.year!=null&&p.year<1945,shutters=!!(old&&variant&&band!=="entry"&&band!=="solid"&&band!=="flat"&&(family==="brownstone"||family==="prewar-masonry")&&p.opening==="sash");
  const dw=band==="entry"?qround(.95/Math.max(width,.01),.0015):0,dh=band==="entry"?qround(2.08/Math.max(height,.01),.0015):0;
  const key=`${family}:${band}:${variant}:p:${Math.round(gross*200)}:${Math.round(fx/.0015)}:${Math.round(fy/.0015)}:${Math.round(course*1000)}:${Math.round(plinth*200)}:${ends}:${p.opening}:${Number(shutters)}:${Number(louver)}:${Math.round(dw/.0015)}:${Math.round(dh/.0015)}` as TemplateKey;
  return {family,band,variant,p,ends,shape0,louver,gross,fx,fy,course,plinth,shutters,dw,dh,key};
}
function fillProfiled(out:Parts,info:ReturnType<typeof profiledParameters>):ProfiledFacadeMetrics{
  const {family,band,variant,p,ends,shape0,louver,gross,fx,fy,course,plinth,shutters,dw,dh}=info;
  let actual=0,usedFx=fx,usedFy=fy,openingWidth=0,openingHeight=0;
  if(band==="flat"){out.rect("wall",[0,0,1,1],0)}
  else if((band==="solid"||family==="service")&&!louver){
    const r:Bounds=[.075,.20,.925,Math.min(.78,1-course-.04)],s:Shape={...shape0,rect:r,arch:0,wall:"wall"};profiledSurround(out,s,family,course,0,band,ends);
    const a=inset(r,.025,.035),c=inset(a,.035,.04);out.ring("trim",polygon(r,0),polygon(a,0),0,-.12);out.ring("accent",polygon(a,0),polygon(c,0),-.12,-.34);out.rect("wall",c,-.34);
  }else{
    const s:Shape={...shape0};if(louver){s.arch=0;s.wood=false;}
    s.rect=fitShape(s,family,band,gross,course,plinth,dw,dh);actual=polyArea(polygon(s.rect,s.arch));
    const sw=s.rect[2]-s.rect[0],sh=s.rect[3]-s.rect[1];openingWidth=sw;openingHeight=sh;s.trimX=Math.min(s.trimX,sw*.11);s.trimY=Math.min(s.trimY,sh*.11);
    const fX=Math.min(fx,sw*.15),fY=Math.min(fy,sh*.15);usedFx=fX;usedFy=fY;
    profiledOpening(out,s,band,family,p.opening,variant,shutters,course,plinth,ends,fX,fY,louver);
  }
  return Object.freeze({requestedGross:gross,realizedGross:actual,openingWidthFraction:openingWidth,openingHeightFraction:openingHeight,frameFractionX:usedFx,frameFractionY:usedFy,clamped:Math.abs(actual-gross)>.006,endMask:ends,shutters,louver});
}
// Planning huge buildings costs only a compact exact topology count, not
// thousands of synchronously allocated vertex buffers. The same polygon
// emitter runs in count-only mode; actual geometry is materialized by the
// resumable runtime instance iterator as each page is prepared.
export function profiledFacadeTriangleCount(family:GeneratedFamily,band:GeneratedBand,variant:0|1,p:ProfiledFacadeDesign,width:number,height:number,ends:FacadeEndMask):number{
  const info=profiledParameters(family,band,variant,p,width,height,ends),prior=costCache.get(info.key);
  if(prior!==undefined){rememberCost(info.key,prior);return prior}
  const out=new Parts(true);fillProfiled(out,info);rememberCost(info.key,out.count);return out.count;
}
export function profiledFacadeComponent(family:GeneratedFamily,band:GeneratedBand,variant:0|1,p:ProfiledFacadeDesign,width:number,height:number,ends:FacadeEndMask):ProfiledFacadeComponent{
  const info=profiledParameters(family,band,variant,p,width,height,ends),key=info.key;
  const prior=pcache.get(key);if(prior){pcache.delete(key);pcache.set(key,prior);return prior}
  const out=new Parts(),design=fillProfiled(out,info),component=out.finish(key);
  if(out.count!==component.triangles)throw Error("Original profiled geometry count mismatch");
  const planned=costCache.get(key);if(planned!==undefined&&planned!==out.count)throw Error("Original profiled planned count mismatch");
  rememberCost(key,out.count);
  const result=Object.freeze({...component,design});pcache.set(key,result);
  if(pcache.size>PROFILE_CACHE_LIMIT){const oldest=pcache.keys().next().value;if(oldest!==undefined)pcache.delete(oldest)}
  return result;
}
