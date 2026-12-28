import {isExtendedHdrCanvas} from "../hdr-capabilities.ts";

// A rejected extended-range canvas is a presentation negotiation failure,
// not proof that native WebGPU is unavailable. The owner may retry SDR once
// after retiring the attempted renderer and its context.
export class NativeHDRPresentationError extends Error {
  constructor(cause:unknown) {
    super("Extended WebGPU canvas output was not verified",{cause});
    this.name="NativeHDRPresentationError";
  }
}
class PresentationValidationTimeout extends Error {}
type BackendDeviceOwner={device?:GPUDevice|null;parameters?:{device?:GPUDevice}};

// Three r187 can replace its initial native backend with WebGL inside
// Renderer.init(). The renderer can no longer dispose that abandoned
// backend through its normal owner. Only destroy a genuinely distinct,
// internally-created device, never the active or externally provided one.
export function retireAbandonedNativeDevice(initial:unknown,active:unknown){
  const old=initial as BackendDeviceOwner|null|undefined;
  const current=active as BackendDeviceOwner|null|undefined;
  const device=old?.device;
  if(!device||old===current||device===current?.device||old?.parameters?.device!==undefined)return;
  try{device.onuncapturederror=null;}catch{/* failed candidate */}
  try{device.destroy();}catch{/* already lost */}
}

type ValidationDevice=Pick<GPUDevice,"pushErrorScope"|"popErrorScope">;
type PresentationRequest={apple:boolean;hdr:boolean;p3:boolean};

async function validatePresentation<T>(device:ValidationDevice,operation:()=>T,timeoutMs:number):Promise<T>{
  device.pushErrorScope("validation");
  let value:T|undefined,failure:{error:unknown}|undefined;
  try{value=operation();}catch(error){failure={error};}
  // Always balance the scope, including synchronous configure exceptions.
  // A hung GPU must not block fallback indefinitely. The caller owns
  // renderer disposal, so a late scope result can never publish a backend.
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    const error=await Promise.race([
      device.popErrorScope(),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new PresentationValidationTimeout("Canvas validation timed out")),timeoutMs)}),
    ]);
    if(failure)throw failure.error;
    if(error)throw Error("Canvas configuration validation failed");
    return value as T;
  }finally{clearTimeout(timer);}
}
const mode=(config:GPUCanvasConfigurationOut)=>config.toneMapping?.mode??"standard";
const gamut=(config:GPUCanvasConfigurationOut)=>config.colorSpace??"srgb";
function sameCore(a:GPUCanvasConfigurationOut|null|undefined,b:GPUCanvasConfigurationOut){
  return !!a&&a.device===b.device&&a.format===b.format&&mode(a)===mode(b)&&a.alphaMode===b.alphaMode;
}
function samePresentation(a:GPUCanvasConfigurationOut|null|undefined,b:GPUCanvasConfigurationOut){
  return !!a&&sameCore(a,b)&&gamut(a)===gamut(b);
}
function protectedAppleConfiguration(c:GPUCanvasConfigurationOut){
  // The caller explicitly requests UnsignedByteType in Three (BGRA8).
  // Missing optional toneMapping is the standard-range browser default.
  return c.format==="bgra8unorm"&&mode(c)==="standard"&&gamut(c)==="srgb";
}
export async function negotiateNativePresentation(
  device:ValidationDevice,getContext:()=>GPUCanvasContext,request:PresentationRequest,timeoutMs=2000,
){
  try{
    if(request.apple&&request.hdr)throw Error("Protected Apple canvas must use SDR");
    // Three r187 configures lazily when getContext() first accesses the
    // backend context; open the GPU validation scope before this operation.
    const context=await validatePresentation(device,getContext,timeoutMs);
    const read=():GPUCanvasConfigurationOut|null|undefined=>
      typeof context.getConfiguration==="function"?context.getConfiguration():undefined;
    let actual=read();
    if(actual===null)throw Error("WebGPU canvas is not configured");
    if(request.hdr&&!isExtendedHdrCanvas(actual))throw Error("Extended canvas readback rejected");
    if(request.apple&&actual&&!protectedAppleConfiguration(actual))throw Error("Protected Apple SDR canvas readback rejected");
    if(!request.hdr&&actual&&mode(actual)==="extended")throw Error("Unexpected extended canvas on SDR path");

    // Apple keeps Three's default sRGB/standard configuration for all sizes.
    // Non-Apple optional P3 remains a separate, validated gamut preference;
    // on failure retain/recover the original verified canvas configuration.
    if(!request.apple&&request.p3&&actual){
      const previous=actual;
      try{
        await validatePresentation(device,()=>context.configure({...previous,colorSpace:"display-p3"}),timeoutMs);
        actual=read();
        if(!sameCore(actual,previous))throw Error("Wide-gamut configuration changed canvas output mode");
      }catch(error){
        // A hung validation scope is an unhealthy backend, not permission
        // to stack another configure on that device. Retire it upstream.
        if(error instanceof PresentationValidationTimeout)throw error;
        actual=read();
        if(!samePresentation(actual,previous)){
          await validatePresentation(device,()=>context.configure(previous),timeoutMs);
          actual=read();
          if(!samePresentation(actual,previous))throw Error("Original canvas configuration could not be restored");
        }
      }
    }
    if(request.hdr&&!isExtendedHdrCanvas(actual))throw Error("Extended canvas readback changed");
    return {
      context,hdr:request.hdr&&isExtendedHdrCanvas(actual),
      p3:!request.apple&&actual?.colorSpace==="display-p3",
      format:actual?.format??(request.apple?"bgra8unorm-requested":"unverified"),
      colorSpace:actual?.colorSpace??(request.apple?"srgb-requested":"unverified"),
      verified:!!actual,
    };
  }catch(error){
    if(request.hdr)throw new NativeHDRPresentationError(error);
    throw error;
  }
}
