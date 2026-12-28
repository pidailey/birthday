/** Original motion-design content for the Times Square LED installations.
 * No copied advertising, live network streams, audio or brand assets. */
export type ScreenArtwork={ink:string;accent:string;shade:string;headline:readonly [string,string];subline:string;label:string;motif:"orbit"|"arches"|"ridges"|"ribbon"};
const artworks:readonly ScreenArtwork[]=[
 {ink:"#f7f4df",accent:"#f7b64e",shade:"#232947",headline:["CITY","IN MOTION"],subline:"THE NEXT CHAPTER",label:"NYC / 01",motif:"orbit"},
 {ink:"#eafaf5",accent:"#46d8b6",shade:"#123c51",headline:["AFTER","THE RAIN"],subline:"A DIFFERENT PERSPECTIVE",label:"URBAN / 02",motif:"ridges"},
 {ink:"#fff6e8",accent:"#fd8b92",shade:"#531f52",headline:["LIGHT","EVERYWHERE"],subline:"DESIGN FOR TOMORROW",label:"STUDIO / 03",motif:"arches"},
 {ink:"#e5efff",accent:"#68a8ff",shade:"#202f6b",headline:["LOOK","UP."],subline:"THE WORLD IS STILL MOVING",label:"NYC / 04",motif:"ribbon"},
];
export function screenMotion(seconds:number,seed:number,reducedMotion=false){
 const t=reducedMotion?0:Math.max(0,Number.isFinite(seconds)?seconds:0);
 const i=Math.floor((t+seed*3.73)/12),a=((t+seed*3.73)%12)/12;
 const blend=Math.max(0,Math.min(1,(a-.87)/.13));
 return {index:((i+seed)%artworks.length+artworks.length)%artworks.length,next:((i+seed+1)%artworks.length+artworks.length)%artworks.length,blend:blend*blend*(3-2*blend),phase:reducedMotion?0:(t/18+seed*.137)*Math.PI*2};
}
export function screenBrightness(day:number){const d=Math.max(0,Math.min(1,Number.isFinite(day)?day:1));return 1.1+d*d*7.15}
export function screenTextureSize(width:number,height:number):readonly [number,number]{
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error("Invalid LED aspect.");
 const aspect=width/height;if(aspect>=1)return [1536,Math.max(320,Math.min(1536,Math.round(1536/aspect/8)*8))];
 return [Math.max(384,Math.min(1536,Math.round(1536*aspect/8)*8)),1536];
}
function paint(ctx:CanvasRenderingContext2D,w:number,h:number,art:ScreenArtwork,phase:number,alpha:number){
 const small=Math.min(w,h),horizontal=w>h*1.65;ctx.save();ctx.globalAlpha=alpha;
 const grad=ctx.createLinearGradient(0,0,w,h);grad.addColorStop(0,art.shade);grad.addColorStop(.68,"#101724");grad.addColorStop(1,"#080b15");ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
 const cx=w*(horizontal?.73:.50),cy=h*(horizontal?.52:.39),rad=small*.5,shift=Math.sin(phase)*.055*small;
 ctx.save();ctx.translate(cx+shift,cy);ctx.lineCap="round";
 // Layered motion-designed sculpture: generous scale, continuously animated
 // perspective/spacing, high-resolution lines, and soft secondary glows.
 for(let k=0;k<28;k++){
   const q=k/27,angle=phase*.18+k*.16,rr=rad*(.18+q*.91);ctx.strokeStyle=art.accent;ctx.globalAlpha=alpha*(.12+.69*(1-q));ctx.lineWidth=small*(.003+.004*(1-q));
   ctx.beginPath();
   if(art.motif==="orbit")ctx.ellipse(0,0,rr,rr*(.52+.1*Math.sin(angle)),angle,0,Math.PI*2);
   else if(art.motif==="arches"){ctx.moveTo(-rr,rr*.45);ctx.bezierCurveTo(-rr,-rr,rr,-rr,rr,rr*.45)}
   else if(art.motif==="ridges"){for(let j=0;j<=48;j++){const x=-rr+2*rr*j/48,y=Math.sin(j*.21+q*5+phase*.33)*rr*.29+q*rad*.54;if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}}
   else{for(let j=0;j<=72;j++){const a=j/72*Math.PI*2,r=rr*(.85+.13*Math.sin(3*a+angle));const x=Math.cos(a)*r,y=Math.sin(a)*r*.72;if(!j)ctx.moveTo(x,y);else ctx.lineTo(x,y)}}
   ctx.stroke();
 }
 ctx.restore();
 const glow=ctx.createRadialGradient(cx,cy,0,cx,cy,rad*.82);glow.addColorStop(0,art.accent);glow.addColorStop(1,art.shade+"00");ctx.globalAlpha=alpha*.11;ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);ctx.globalAlpha=alpha;
 // Editorial original content, not generic luminous rectangles. Scale the
 // hierarchy to each real screen ratio, including tall portrait LED walls.
 const pad=small*.065,x=pad,top=horizontal?h*.30:h*.64;ctx.fillStyle=art.ink;ctx.textBaseline="top";
 ctx.font=`600 ${Math.round(small*.038)}px sans-serif`;ctx.fillText(art.label,x,pad);
 const nominal=small*(horizontal?.142:.125);ctx.font=`900 ${Math.round(nominal)}px sans-serif`;
 const maxW=horizontal?w*.56:w-pad*2;const actual=Math.min(nominal,nominal*maxW/Math.max(...art.headline.map(s=>ctx.measureText(s).width)));ctx.font=`900 ${Math.floor(actual)}px sans-serif`;
 ctx.fillText(art.headline[0],x,top);ctx.fillText(art.headline[1],x,top+actual*1.04);
 ctx.fillStyle=art.accent;ctx.fillRect(x,top+actual*2.28,Math.min(maxW*.5,small*.28),Math.max(1,small*.008));
 ctx.fillStyle=art.ink;ctx.font=`500 ${Math.round(small*.034)}px sans-serif`;ctx.fillText(art.subline,x,Math.min(h-small*.065,top+actual*2.52),maxW);
 ctx.globalAlpha=alpha*.52;ctx.font=`400 ${Math.round(small*.023)}px monospace`;ctx.fillText("NEW YORK  /  MOTION STUDIES",x,h-pad*.70,maxW);ctx.restore();
}
/** A single high-resolution original still of a motion-design scene.
 * The authored art and editorial hierarchy are unchanged. GPU UV motion
 * and crossfade animate the fixed plates; no per-frame Canvas upload. */
export function drawScreenArtworkPlate(ctx:CanvasRenderingContext2D,w:number,h:number,index:number,seed:number){
 if(!Number.isInteger(index)||!artworks[index]||!Number.isFinite(seed))throw Error("Invalid LED artwork scene.");
 const phase=((index*.37+seed*.137)%1)*Math.PI*2;
 paint(ctx,w,h,artworks[index],phase,1);
}

/** Conservative area-average of this exact original authored palette in
 * scene-linear RGB. Gradient background dominates; small ink/accent regions
 * contribute the sign's hue. No per-frame canvas readback or claimed pixel
 * exact radiance. Existing artwork/motion are untouched. */
const plateRadiances=artworks.map(a=>{
 const terms:[[string,number],[string,number],[string,number],[string,number],[string,number]]=[[a.shade,.30],["#101724",.30],["#080b15",.20],[a.accent,.12],[a.ink,.08]];
 const linear=(n:number)=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
 const channel=(i:number)=>terms.reduce((v,[hex,weight])=>v+linear(parseInt(hex.slice(1+i*2,3+i*2),16)/255)*weight,0);
 return Object.freeze([channel(0),channel(1),channel(2)] as const);
});
export function screenPlateRadiance(index:number):readonly[number,number,number]|null{return plateRadiances[index]??null}
