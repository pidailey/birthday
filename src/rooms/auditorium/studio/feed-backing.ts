// The producer canvases are shared by the cinema and local preview. Keep their
// object identity stable and allocate full pixels before any visible use.
export const STUDIO_FEED_WIDTH=1152;
export const STUDIO_FEED_HEIGHT=512;
type CanvasSize={width:number;height:number};
export function createStudioFeedBacking<T extends CanvasSize>(mobile:boolean,make:()=>T,paintNoSignal:(canvas:T)=>void){
 const full=(canvas:T)=>{
  if(canvas.width===STUDIO_FEED_WIDTH&&canvas.height===STUDIO_FEED_HEIGHT)return false;
  canvas.width=STUDIO_FEED_WIDTH;canvas.height=STUDIO_FEED_HEIGHT;return true;
 };
 const idle=(canvas:T)=>{
  if(canvas.width===1&&canvas.height===1)return false;
  canvas.width=canvas.height=1;return true;
 };
 const feed=make();
 if(mobile)idle(feed);else full(feed);
 const standby=make();
 if(mobile)idle(standby);else {full(standby);paintNoSignal(standby);paintNoSignal(feed);}
 function ensure(canvas:T){
  if(!mobile||!full(canvas))return false;
  // Before a visible consumer can observe the resized backing, initialize
  // the exact-size no-signal image. A failed video decode remains valid.
  paintNoSignal(canvas);return true;
 }
 return {feed,standby,ensureFeed:()=>ensure(feed),ensureStandby:()=>ensure(standby),
  hide(beforeShrink?:()=>void){
   if(!mobile||feed.width===1&&feed.height===1&&standby.width===1&&standby.height===1)return false;
   // The consumer can still own immutable full-size GPU storage during
   // its idle grace. Disconnect that texture before mutating its image.
   beforeShrink?.();
   const a=idle(feed),b=idle(standby);return a||b;
  }};
}
