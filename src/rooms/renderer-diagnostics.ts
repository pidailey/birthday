// Session-local diagnostics. No persistent log, network, raw error text/stack,
// or per-frame snapshots. Record only latest fault per installed generation.
export type FrameStage="scene-preparation"|"draw-submission"|"post-draw";
type Stage=FrameStage|"backend"|"queue"|"unclassified";
type Reason="device-lost"|"memory-pressure"|"queue-failed"|"queue-stalled"|"draw-failed"|"scene-failed";
type Context={native:boolean;hdr:boolean;apple:boolean;samples:unknown;width:unknown;height:unknown;zone:unknown;exposure:unknown;lost:boolean;presented:boolean;reason?:unknown;validationErrors?:unknown};
const reasons=new Set<Reason>(["device-lost","memory-pressure","queue-failed","queue-stalled","draw-failed","scene-failed"]);
const reason=(v:unknown)=>typeof v==="string"&&reasons.has(v as Reason)?v as Reason:null;
const integer=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?v:null;
const number=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0?v:null;
const zone=(v:unknown)=>typeof v==="string"&&/^[A-Za-z0-9-]{1,48}$/.test(v)?v:null;
function stageOf(stage:FrameStage|null,why:Reason|null):Stage {
  if(stage==="scene-preparation"||stage==="draw-submission"||stage==="post-draw")return stage;
  if(why==="queue-failed"||why==="queue-stalled")return "queue";
  if(why==="device-lost"||why==="memory-pressure")return "backend";
  return "unclassified";
}
// Stage tells where exception surfaced, not why. A preparation exception can
// still involve GPU allocation; never call it a proven driver loss.
export function classifyRoomFrameFault(stage:FrameStage|null):"draw-failed"|"scene-failed" {
  return stage==="draw-submission"?"draw-failed":"scene-failed";
}
function snapshot(c:Context,generation:number) {
  return {generation,backend:c.native?"webgpu":"webgl2",displayRange:c.hdr?"hdr":"sdr",appleProtected:c.apple===true,
    samples:integer(c.samples),bufferWidth:integer(c.width),bufferHeight:integer(c.height),zone:zone(c.zone),exposure:number(c.exposure),
    state:c.lost?"lost":c.presented?"live":"waiting",failureReason:c.lost?reason(c.reason):null,validationErrors:integer(c.validationErrors)};
}
type Failure=ReturnType<typeof snapshot>&{stage:Stage;presentedBeforeLoss:boolean;observedAtMs:number|null};
export function createRendererDiagnostics(){
  let generation=1,lastFailure:Failure|null=null;
  return {
    installed(){generation++},
    capture(c:Context,stage:FrameStage|null,now:number){
      if(!c.lost||lastFailure?.generation===generation)return;
      const current=snapshot(c,generation);
      lastFailure={...current,stage:stageOf(stage,current.failureReason),presentedBeforeLoss:c.presented===true,observedAtMs:number(now)};
    },
    read(c:Context){return {rendererContext:snapshot(c,generation),lastRendererFailure:lastFailure?{...lastFailure}:null}}
  };
}
