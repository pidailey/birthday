// Long visible frames still accept a bounded movement step. Hidden tabs
// release the controls and reset the runtime clock before resuming.
export function walkingDelta(seconds:number,hidden:boolean){
  return hidden||!Number.isFinite(seconds)||seconds<=0?0:Math.min(seconds,.12);
}

// Preserve analog travel near centre and cap combined keyboard/drag input.
export function travelScale(forward: number, sideways: number) {
  return 2 / Math.max(1, Math.hypot(forward, sideways));
}

export function stick(value: number) {
  const t = Math.max(0, Math.min(1, (Math.abs(value)-.1)/.9));
  return Math.sign(value)*t*(.58+.42*t);
}

const clamp01=(n:number)=>Math.min(1,Math.max(0,Number.isFinite(n)?n:0));

// Reference footage has a stable horizon and moderate perspective, rather
// than an exaggerated widescreen action lens. Preserve horizontal field of
// view on tall displays, but transition continuously around square viewports.
export function walkingFov(aspect:number){
  const safe=Number.isFinite(aspect)&&aspect>0?aspect:1;
  const h=2*Math.atan(Math.tan(34*Math.PI/180)/safe)*180/Math.PI;
  return Math.min(104,Math.max(63,h));
}

// Contact cadence is driven by actual collision-resolved displacement.
// Pushing against a wall or resuming after a hidden frame cannot increase
// bob amplitude or play phantom walking steps.
export function walkingContact(stride:number,dt:number,velocity:number,phase:number){
  const valid=Number.isFinite(dt)&&dt>0&&dt<=.12&&Number.isFinite(stride)&&stride>=0;
  const distance=valid?Math.min(stride,dt*5):0;
  const speed=valid?Math.min(Math.max(0,Number.isFinite(velocity)?velocity:0),distance/dt):0;
  const next=(Number.isFinite(phase)?phase:0)+distance*4.5;
  const movement=clamp01(speed/1.5);
  return {phase:next,speed,headHeight:.014*Math.sin(next)*movement,pitch:.0018*Math.sin(next*2)*movement,contact:Math.floor(next/Math.PI)};
}
export function pointerTurnLean(dx:number,dt:number){
  if(!Number.isFinite(dx)||!Number.isFinite(dt)||dt<=0||dt>.12)return 0;
  return Math.max(-1,Math.min(1,-.0022*dx/dt/2.5));
}
