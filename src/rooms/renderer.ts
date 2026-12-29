import {ssr} from "three/addons/tsl/display/SSRNode.js";
import {ssgi} from "three/addons/tsl/display/SSGINode.js";
import {metalness,roughness} from "three/tsl";
import type {PerspectiveCamera} from "three";
import {createDrawMetrics} from "./draw-metrics.ts";
import { CustomToneMapping, HalfFloatType, UnsignedByteType, LinearSRGBColorSpace, WebGPUCoordinateSystem } from "three";
import type { Camera, Object3D, Mesh, MeshStandardMaterial, Scene, Texture } from "three";
import { RenderPipeline, WebGPURenderer, type Node } from "three/webgpu";
import { Fn, dot, mat3, pass, vec3, vec4, vec2, uv, float, smoothstep, screenSize, perspectiveDepthToViewZ, mix, mrt, normalView, output, emissive, renderOutput, rtt, agxToneMapping, uniform, renderGroup } from "three/tsl";
import { opticalBloom } from "./optical-bloom.ts";
import {createPhotoDepthNode} from "./photo-depth-node.ts";
import {validPhotoDepthOfField,type PhotoDepthOfField} from "./photo-depth-of-field.ts";
import { ssao } from "three/addons/tsl/display/SSAONode.js";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { createRenderBacklog, isAppleTouchDevice, isMobileScreen } from "../video-render";
import {DISPLAY_PHOTOMETRY as PHOTO,shadowReferenceMultiplier,roomBloomProfile} from "./display-photometry.ts";
import { displayToneProfile, loadGraphics } from "../graphics-settings";
import { roomSampleCount } from "./framebuffer-samples.ts";
import { setTextureAnisotropy } from "./texture-filtering.ts";
import { hdrEligibility } from "../hdr-capabilities.ts";
import { negotiateNativePresentation, NativeHDRPresentationError, retireAbandonedNativeDevice } from "./native-presentation.ts";
import { createGpuTiming } from "./gpu-timing";
import {applyUrbanGrade} from "./urban-color-node.ts";
import {trackRoomRendererLoss} from "./renderer-loss.ts";

type Display = { mode?: number; p3?: boolean; forceWebGL?: boolean; disableUrbanGrade?: boolean; recovering?: boolean };

function roomToneMapping(hdr: boolean, p3: boolean, urbanGrade?:ReturnType<typeof uniform<"float">>) {
  const toneMapping = Fn(([color, exposure]: [Node<"vec3">, Node<"float">]) => {
    const source=color.max(0).min(PHOTO.maxLinear);
    const gain=exposure.clamp(0,PHOTO.maxExposure);
    // Grade only in scene-linear radiance and before either tone curve.
    // Mobile/Apple and a requested compatibility recovery use the old graph.
    const bounded=urbanGrade?applyUrbanGrade(source,gain,urbanGrade):source;
    const linear = bounded.mul(gain).min(PHOTO.maxLinear);
    const luminance = vec3(...PHOTO.luma);
    const filmicCurve = (v: Node<"vec3">) => v.mul(v.mul(2.51).add(.03))
      .div(v.mul(v.mul(2.43).add(.59)).add(.14)).clamp(0,1);
    // HDR retains its established extended shoulder. SDR uses AgX's
    // desaturating highlight response, but the calibrated shadow toe
    // keeps low-luminance cinema scenes and powered-off displays dark.
    const filmic = filmicCurve(linear);
    const highlights = dot(linear,luminance).sub(1.7).max(0);
    const reference = filmicCurve(linear.mul(shadowReferenceMultiplier));
    const agx = agxToneMapping(bounded,gain) as Node<"vec3">;
    const weight = smoothstep(PHOTO.shadowStart,PHOTO.shadowEnd,dot(linear,luminance).div(PHOTO.sdrExposure));
    const blended = mix(reference,agx,weight);
    // Restore a touch of material color in the midtones while letting
    // brilliant highlights retain the filmic desaturation.
    const level = dot(blended,luminance);
    const saturation = smoothstep(.06,.28,level).mul(smoothstep(.65,.95,level).oneMinus()).mul(.12).add(1);
    const nonblack = smoothstep(0,.00001,linear.r.max(linear.g).max(linear.b));
    const sdr = mix(vec3(level),blended,saturation).clamp(0,1).mul(nonblack);
    const mapped = hdr ? filmic.mul(highlights.div(highlights.add(1.8)).mul(.85).add(1)) : sdr;
    const gamut = p3 ? mat3(
      .822462, .033194, .017083,
      .177538, .966806, .072397,
      0, 0, .910520,
    ).mul(mapped) : mapped;
    // The canvas expects display-encoded values. Keep scene and texture authoring in linear space.
    return gamut.mul(12.92).min(gamut.max(.0031308).pow(1 / 2.4).mul(1.055).sub(.055));
  });
  return (color: Node, exposure: Node) => toneMapping(color as Node<"vec3">, exposure as Node<"float">);
}

// Three's dispose is asynchronous. On a dead device it may reject or
// wait for initialization; explicitly release the backend even in that case.
async function disposeBackend(renderer: WebGPURenderer) {
  let device: GPUDevice | undefined, gl: WebGL2RenderingContext | undefined;
  try {
    const context = renderer.getContext();
    if (renderer.coordinateSystem === WebGPUCoordinateSystem) {
      device = (context as GPUCanvasContext)?.getConfiguration?.()?.device;
    } else gl = context as WebGL2RenderingContext;
  } catch { /* a partially initialized backend may have no canvas context */ }
  const backend = renderer.backend as unknown as { device?: GPUDevice; gl?: WebGL2RenderingContext };
  device ??= backend.device;
  gl ??= backend.gl;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(() => renderer.dispose()).catch(() => {}),
      new Promise<void>(resolve => { timer = setTimeout(resolve, 1200); }),
    ]);
  } finally {
    clearTimeout(timer);
    // An externally supplied canvas does not lose its WebGL context on
    // Three.dispose(). Release it deliberately before allocating another.
    try { device?.destroy(); } catch { /* already lost */ }
    try { gl?.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* already lost */ }
  }
}

async function createRoomRenderer(canvas: HTMLCanvasElement, display: Display) {
  const apple = isAppleTouchDevice(navigator);
  if(apple)canvas.dataset.protectedSdr="true";
  const forceWebGL = Boolean(display.forceWebGL) || !navigator.gpu;
  const canHDR=Boolean(!forceWebGL && display.mode && hdrEligibility({
    highDynamicRange:matchMedia("(dynamic-range: high)").matches,
    hasWebGPU:!!navigator.gpu,appleProtected:apple,
  })==="checking");
  // Low/Balanced Apple devices retain the native backend, but avoid its
  // separate four-sample color/depth framebuffer allocation. Quality is
  // read only when creating a backend; no live sample-count mutation.
  const samples=roomSampleCount(apple,forceWebGL,apple?loadGraphics(true).q:undefined,display.recovering);
  const renderer = new WebGPURenderer({
    canvas,
    forceWebGL,
    alpha: false,
    // Resolve geometry edges before display or bloom, without accumulating previous frames.
    antialias: samples>0,
    samples,
    powerPreference: "high-performance",
    // Protected Apple output is eight-bit standard SDR. Internal PBR
    // framebuffer/intermediates retain Three's existing half-float precision.
    ...(apple ? { outputType: UnsignedByteType } : canHDR ? { outputType: HalfFloatType } : {}),
  });
  const loss = trackRoomRendererLoss(renderer);
  const initialBackend=renderer.backend;
  let abandonedRetired=false;
  const retireAbandoned=()=>{
    if(!abandonedRetired&&initialBackend!==renderer.backend){
      abandonedRetired=true;
      retireAbandonedNativeDevice(initialBackend,renderer.backend);
    }
  };
  try {
    await renderer.init();
    retireAbandoned();
    if(canHDR&&renderer.coordinateSystem!==WebGPUCoordinateSystem)throw new NativeHDRPresentationError("HDR attempt internally selected WebGL");
    if(loss.reason)throw Error("Renderer lost during initialization: "+loss.reason);
    return await configureRoomRenderer(renderer,canvas,display,apple,canHDR,loss);
  } catch (error) {
    loss.retire();
    retireAbandoned();
    await disposeBackend(renderer);
    throw error;
  }
}
async function configureRoomRenderer(renderer:WebGPURenderer,canvas:HTMLCanvasElement,display:Display,apple:boolean,canHDR:boolean,loss:ReturnType<typeof trackRoomRendererLoss>) {
  const native = renderer.coordinateSystem === WebGPUCoordinateSystem;
  if(apple&&!native&&renderer.samples>0)throw Error("Reopening protected Apple WebGL without multisampling");
  let hdr = false, p3 = false;
  canvas.dataset.renderer = native ? "webgpu" : "webgl2";
  canvas.dataset.msaaSamples = String(renderer.samples);
  let queue: GPUQueue | undefined, gl: WebGL2RenderingContext | undefined;
  let maxTextureDimension = 4096;
  if (native) {
    const device=(renderer.backend as unknown as {device?:GPUDevice}).device;
    if(!device)throw Error("Missing native WebGPU device");
    if(typeof location!=="undefined"&&new URLSearchParams(location.search).has("adapterReport"))
      canvas.dataset.adapterReport=device.adapterInfo?.description??"";
    const presentation=await negotiateNativePresentation(device,()=>renderer.getContext() as GPUCanvasContext,{apple,hdr:canHDR,p3:!!display.p3});
    queue=device.queue;
    maxTextureDimension=device.limits.maxTextureDimension2D??maxTextureDimension;
    hdr=presentation.hdr;p3=presentation.p3;
    canvas.dataset.canvasFormat=presentation.format;
    canvas.dataset.canvasColorSpace=presentation.colorSpace;
    canvas.dataset.canvasVerification=presentation.verified?"verified":"requested";
  } else {
    gl = renderer.getContext() as WebGL2RenderingContext;
    if(loss.checkGL(gl))throw Error("WebGL context lost during initialization");
    maxTextureDimension = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || maxTextureDimension,
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || maxTextureDimension);
  }
  // Experimental geometry clustering is explicitly opt-in on native PC.
  // The r187 pipeline forwards unsupported materials to the standard path.
  if(native&&!isMobileScreen(navigator)&&!display.recovering&&typeof location!=="undefined"&&new URLSearchParams(location.search).has("meshlets")){
    try{
      const {MeshletDrawingPipeline}=await import("three/addons/pipelines/MeshletDrawingPipeline.js");
      const pipeline=new MeshletDrawingPipeline({lodThreshold:.85,shadowLodThreshold:1.5});
      const standard=renderer.drawingPipeline;
      renderer.drawingPipeline=pipeline;
      standard.dispose();
      canvas.dataset.meshlets="enabled";
    }catch{canvas.dataset.meshlets="unavailable"}
  }
  canvas.dataset.dynamicRange = hdr ? "hdr" : "sdr";
  if(!native){canvas.dataset.canvasFormat="webgl2";canvas.dataset.canvasColorSpace="srgb";canvas.dataset.canvasVerification="requested";}
  renderer.outputColorSpace = LinearSRGBColorSpace;
  const urbanGrade=!apple&&!isMobileScreen(navigator)&&!display.disableUrbanGrade?uniform(0).setGroup(renderGroup):undefined;
  const setUrbanGrade=(amount:number)=>{
    const actual=urbanGrade&&Number.isFinite(amount)?Math.max(0,Math.min(1,amount)):0;
    if(urbanGrade)urbanGrade.value=actual;
    const label=actual.toFixed(3);if(canvas.dataset.urbanGrade!==label)canvas.dataset.urbanGrade=label;
    return actual;
  };
  setUrbanGrade(0);
  renderer.library.addToneMapping(roomToneMapping(hdr, p3,urbanGrade), CustomToneMapping);
  renderer.toneMapping = CustomToneMapping;
  const profile=displayToneProfile(hdr);
  renderer.toneMappingExposure=profile.exposure;
  canvas.dataset.toneMapping=profile.curve;
  canvas.dataset.exposure=String(profile.exposure);
  const timestampBackend = renderer.backend as unknown as {trackTimestamp: boolean};
  const gpuTiming = createGpuTiming({
    // The renderer has already requested supported device features. No
    // timestamp allocation at startup or on ordinary/mobile frames.
    available: () => native && !isMobileScreen(navigator) && renderer.hasFeature("timestamp-query"),
    tracking: enabled => { timestampBackend.trackTimestamp = enabled; },
    resolve: () => renderer.resolveTimestampsAsync("render"),
  });
  const drawMetrics=createDrawMetrics(renderer.info);
  const status = { renderer, hdr, native, apple, maxTextureDimension, gpuTiming,drawMetrics,setUrbanGrade,urbanGrade:()=>urbanGrade?.value??0,
    get validationErrors(){return loss.validationErrors;},
    backlog: createRenderBacklog(queue, apple ? 4 : isMobileScreen(navigator) ? 5 : 8),
    lost: false, reason: "device-lost" as import("./renderer-recovery").RecoveryReason };
  let retired = false;
  loss.attach(reason=>{
    status.lost=true;
    status.reason=reason;
    const label=document.querySelector<HTMLElement>("#hint");
    if(label){
      label.textContent=native?"Restoring WebGPU…":"Restoring the room…";
      label.style.opacity="1";
    }
  });
  // WebGL loss may precede its asynchronous DOM event. Never acknowledge a
  // no-op draw on that context as a visible frame or a valid saved pose.
  const checkLoss=()=>status.lost||!!loss.checkGL(gl);
  if(checkLoss())throw Error("Renderer lost during configuration");
  // A reload can otherwise overlap the old tab's attachments with the new
  // renderer. Leave back/forward-cache pages intact.
  let retiring: Promise<void> | undefined;
  const detach = () => {
    if (retired) return;
    retired = true;
    loss.retire();
    status.lost = true;
    status.backlog.retire();
    gpuTiming.retire();
    drawMetrics.retire();
    window.removeEventListener("pagehide", release);
    window.removeEventListener("mansion:room-ready", orderReleaseAfterRoom);
  };
  const retire = () => {
    detach();
    return retiring ??= disposeBackend(renderer);
  };
  const release = (event: PageTransitionEvent) => {
    if (!event.persisted) void retire();
  };
  function orderReleaseAfterRoom() {
    if (retired) return;
    // The first backend is opened before buildRoom registers its last-save
    // handler. Once room-ready fires (before startSaver), move this listener
    // after that handler so a healthy final pose can be flushed synchronously.
    // Keep immediate teardown for startup unloads and all replacement paths.
    window.removeEventListener("pagehide", release);
    window.addEventListener("pagehide", release);
  }
  window.addEventListener("pagehide", release);
  window.addEventListener("mansion:room-ready", orderReleaseAfterRoom, { once: true });
  return Object.assign(status, { retire,checkLoss });
}

// Three can fall back internally before binding a context. After a partial
// WebGPU initialization a different API needs a fresh canvas.
export async function openRoomRenderer(canvas: HTMLCanvasElement, display: Display) {
  try {
    return { canvas, output: await createRoomRenderer(canvas, display) };
  } catch (error) {
    if (display.forceWebGL || !navigator.gpu) throw error;
    let failedCanvas=canvas,lastError=error;
    if(error instanceof NativeHDRPresentationError){
      // createRoomRenderer has already retired this attempted device. Fresh
      // native SDR negotiation is independent of the failed HDR canvas.
      const sdrCanvas=canvas.cloneNode(false) as HTMLCanvasElement;
      try{
        const output=await createRoomRenderer(sdrCanvas,{...display,mode:0});
        return {canvas:sdrCanvas,output};
      }catch(sdrError){failedCanvas=sdrCanvas;lastError=sdrError;}
    }
    console.warn("WebGPU startup failed, trying WebGL 2", lastError);
    const fallback = failedCanvas.cloneNode(false) as HTMLCanvasElement;
    const output = await createRoomRenderer(fallback, { ...display, forceWebGL:true });
    return { canvas:fallback, output };
  }
}

// Include surface relief and gloss, which can shimmer even when the base color is filtered.
export function applyTextureFiltering(scene: Object3D, renderer: WebGPURenderer, requested: number) {
  const level = Math.max(1, Math.min(requested || 1, renderer.getMaxAnisotropy()));
  const textures = new Set<Texture>();
  const materials = new Set<MeshStandardMaterial>();
  scene.traverse(object => {
    const material = (object as Mesh).material;
    if (!material) return;
    if (Array.isArray(material)) {
      for (const item of material) materials.add(item as MeshStandardMaterial);
    } else materials.add(material as MeshStandardMaterial);
  });
  for (const m of materials) {
    for (const map of [m.map, m.emissiveMap, m.normalMap, m.bumpMap, m.roughnessMap, m.metalnessMap]) {
      if (map?.generateMipmaps && !map.isRenderTargetTexture) textures.add(map);
    }
  }
  for (const texture of textures) {
    setTextureAnisotropy(texture, level);
  }
}

export function createRoomPostFX(renderer: WebGPURenderer, scene: Scene, camera: Camera, mobile: boolean, advanced = false, compact = false, photoFocus?:PhotoDepthOfField) {
  // Completed native resources have an owner before constructing the next
  // graph node. A fault during construction cannot strand earlier targets.
  const resources:{dispose():void}[]=[];
  function own<T extends {dispose():void}>(resource:T):T {
    resources.push(resource);return resource;
  }
  function retireGraph(){
    const failures:unknown[]=[];
    // Reverse exact construction order matches the existing retirement order.
    // Detach ownership before callbacks so a reentrant cleanup is idempotent.
    for(const resource of resources.splice(0).reverse()){
      try{resource.dispose();}catch(error){failures.push(error);}
    }
    return failures;
  }
  try {
  // Desktop AO needs normals as well as depth. Resolve edges with FXAA
  // after tone mapping instead of multisampling every MRT attachment.
  const samples = advanced ? 0 : renderer.samples;
  const main = own(pass(scene, camera, { samples }));
  main.renderTarget.samples = samples;
  const cinematic=advanced&&!mobile&&!photoFocus&&renderer.coordinateSystem===WebGPUCoordinateSystem&&
    typeof location!=="undefined"&&new URLSearchParams(location.search).has("cityCinema");
  if (advanced) {
    // SSAO reads only XYZ. Keeping emissive strength in W avoids a third
    // full-resolution attachment and a second geometry pass.
    const peak=emissive.r.max(emissive.g).max(emissive.b).clamp(0,PHOTO.bloomTagMax);
    const normal=vec4(normalView,peak.add(PHOTO.bloomTagBase));
    main.setMRT(cinematic?mrt({output,normal,surface:vec4(roughness,metalness,0,1)}):mrt({output,normal}));
  }
  const color=main.getTextureNode();
  const highlights=own(opticalBloom(color,renderer.toneMappingExposure,mobile,compact,
    advanced?main.getTextureNode("normal").a:undefined));
  // Opposed depth taps cancel the slope of a flat surface. Reject large
  // discontinuities so distant walls do not halo silhouettes in the foreground.
  const depth = main.getTextureNode("depth");
  const { near, far } = camera as Camera & {near:number; far:number};
  // Only the explicitly requested photo graph pays for the gather. It borrows
  // these existing pass textures and owns no render target.
  const focus=createPhotoDepthNodeIfRequested();
  function createPhotoDepthNodeIfRequested(){
    if(!photoFocus)return;
    const node=createPhotoDepthNode(color,depth,near,far);
    node.update(photoFocus,(camera as Camera & {aspect:number}).aspect);return node;
  }
  const shade = Fn(() => {
    const z = main.getViewZNode().negate().toVar();
    const radius = screenSize.y.mul(.045).div(z.max(.3)).clamp(2,14);
    const reach = z.mul(radius).div(screenSize.y).max(.008);
    const obscured = float(0).toVar();
    const axes = mobile ? [[1,0],[0,1]] : [[1,0],[0,1],[.51,.51],[.51,-.51]];
    for (const [x,y] of axes) {
      const offset = vec2(x,y).mul(radius).div(screenSize);
      const delta = (sign:number) => perspectiveDepthToViewZ(
        depth.sample(uv().add(offset.mul(sign))).r, float(near), float(far)
      ).add(z).div(reach).toVar();
      const a = delta(1), b = delta(-1);
      const fade = smoothstep(1.6,4,a.abs().max(b.abs())).oneMinus();
      obscured.addAssign(smoothstep(.11,1.3,a.add(b)).mul(fade));
    }
    return obscured.mul(.38/axes.length).oneMinus();
  })();
  const ambient = advanced ? own(ssao(depth, main.getTextureNode("normal"), camera)) : undefined;
  if (ambient) {
    // The built-in depth-aware blur retains wall edges at half resolution.
    ambient.resolutionScale = .5;
    ambient.samples.value = 12;
    ambient.radius.value = .62;
    ambient.intensity.value = 1.05;
    ambient.bias.value = .035;
  }
  // Emissive displays and brilliant fixtures shouldn't be dimmed by contact shadows.
  const lit = smoothstep(.85,2,dot(color.rgb,vec3(.2126,.7152,.0722))).oneMinus().mul(.78);
  const ambientShade = ambient ? ambient.getTextureNode().r.clamp(.35,1).sub(1).mul(lit).add(1) : shade;
  const image=focus?focus.node:color;
  let composition = (compact?image:image.mul(ambientShade)).add(highlights);
  if(cinematic){
    // r187 samples arbitrary UVs internally. A .xyz swizzle loses TextureNode.sample().
    const surface=main.getTextureNode("surface"),normal=main.getTextureNode("normal") as unknown as Node<"vec3">;
    const bounce=own(ssgi(color,depth,normal,camera as PerspectiveCamera));
    bounce.resolutionScale=.5;bounce.useTemporalFiltering=false;
    bounce.sliceCount.value=2;bounce.stepCount.value=6;bounce.radius.value=3;
    const mirror=own(ssr(color,depth,normal,{camera,metalnessNode:surface.g,roughnessNode:surface.r,reflectNonMetals:true}));
    mirror.resolutionScale=.5;
    const reflection=mirror.getTextureNode(),weight=smoothstep(.15,.56,surface.r).oneMinus().mul(reflection.a).mul(.32);
    const extra=bounce.getGINode().rgb.clamp(0,1).mul(.18).add(reflection.rgb.mul(weight));
    composition=composition.add(vec4(extra,0));
  }
  // FXAA expects display-encoded input. The existing custom output transform
  // (including the room's filmic curve) must happen before it, exactly once.
  const display = advanced ? own(rtt(renderOutput(composition))) : undefined;
  const pipeline = own(new RenderPipeline(renderer, display ? fxaa(display) : composition));
  pipeline.outputColorTransform = !display;
  let bloomExposure=renderer.toneMappingExposure, retired=false;
  return {
    render(settings?:PhotoDepthOfField){
      if(retired)throw Error("Room post-processing graph retired");
      if(focus&&settings)focus.update(settings,(camera as Camera & {aspect:number}).aspect);
      const exposure=renderer.toneMappingExposure;
      if(bloomExposure!==exposure){
        bloomExposure=exposure;
        const profile=roomBloomProfile(exposure);
        highlights.threshold.value=profile.threshold;
        highlights.smoothWidth.value=profile.knee;
      }
      pipeline.render();
    },
    dispose() {
      if(retired)return;
      retired=true;
      // Native material/target disposal can throw on a failed backend.
      // Detach this graph first and attempt every independent owner exactly
      // once; preserve failures so renderer recovery can retire the device.
      const failures=retireGraph();
      if(failures.length===1)throw failures[0];
      if(failures.length>1)throw new AggregateError(failures,"Room post-processing retirement failed");
    },
  };
  }catch(error){
    const failures=retireGraph();
    if(failures.length)throw new RoomPostFXConstructionRetirementError([error,...failures],"Room post-processing construction and retirement failed");
    throw error;
  }
}

class RoomPostFXConstructionRetirementError extends AggregateError {}

export function roomEffects(renderer: WebGPURenderer, scene: Scene, camera: Camera, mobile: boolean) {
  let effect: ReturnType<typeof createRoomPostFX> | undefined;
  // Ultra is an explicit opt-in to the advanced SDR desktop pipeline.
  // Keep its extra buffers off mobile and the extended-range HDR path.
  const advancedAvailable = !mobile && renderer.domElement.dataset.dynamicRange !== "hdr";
  type Mode = "ssao-fxaa" | "contact" | "bloom";
  const failed = new Set<Mode>();
  let focusFailed=false,activeFocus=false;
  let active:Mode|undefined, retiring=false, constructing=false;
  let retirementFailure:{error:unknown}|undefined;
  function reportPhotoFocus(status:string){
    if(renderer.domElement.dataset.photoFocus!==status)renderer.domElement.dataset.photoFocus=status;
  }
  function reportMode(mode:string) {
    if(renderer.domElement.dataset.postEffects!==mode)renderer.domElement.dataset.postEffects=mode;
  }
  function dispose() {
    const old=effect;
    effect=undefined;active=undefined;activeFocus=false;
    if(!old)return; // Reentrant disposal cannot retire the same graph twice.
    retiring=true;
    try{old.dispose();}
    catch(error){retirementFailure={error};throw error;}
    finally{retiring=false;}
  }
  function draw(enabled:boolean, ultra=false, compact=false, photoFocus?:PhotoDepthOfField){
    // Do not allocate on a backend while its old graph is being retired,
    // or after retirement failed. A new renderer gets a fresh owner.
    if(retiring||constructing)throw Error("Room post-processing graph retiring or constructing");
    if(retirementFailure)throw retirementFailure.error;
    const eligible=!!photoFocus&&validPhotoDepthOfField(photoFocus)&&advancedAvailable&&
      renderer.coordinateSystem===WebGPUCoordinateSystem&&!mobile;
    if(enabled){
      let mode:Mode|undefined=ultra&&advancedAvailable?"ssao-fxaa":compact?"bloom":"contact";
      while(mode){
        if(!failed.has(mode)){
          const focusWanted=eligible&&!focusFailed;
          if(active!==mode||activeFocus!==focusWanted)dispose();
          const tone=renderer.toneMapping,space=renderer.outputColorSpace,auto=renderer.autoClear;
          const target=renderer.getRenderTarget(),mrtState=renderer.getMRT();
          const xr=renderer.xr.enabled;
          try{
            if(!effect){
              active=mode;activeFocus=focusWanted;
              constructing=true;
              try{effect=createRoomPostFX(renderer,scene,camera,mobile,mode==="ssao-fxaa",mode==="bloom",focusWanted?photoFocus:undefined);}
              finally{constructing=false;}
            }
            effect.render(focusWanted?photoFocus:undefined);
            reportPhotoFocus(focusWanted?"active":photoFocus?"unavailable":"off");
            reportMode(mode); return;
          }catch(error){
            // A failing nested pass may leave the output in raw linear mode.
            // Restore the caller's state before attempting a cheaper graph.
            renderer.toneMapping=tone;renderer.outputColorSpace=space;
            renderer.autoClear=auto;renderer.xr.enabled=xr;
            renderer.setRenderTarget(target);renderer.setMRT(mrtState);
            // A failed partial-construction retirement is a backend failure,
            // not merely an unsupported optional shader. No retries on it.
            if(error instanceof RoomPostFXConstructionRetirementError){
              retirementFailure={error};dispose();throw error;
            }
            // A DOF-only fault must not mark the ordinary Ultra/Contact graph
            // unavailable. Retry the identical sharp graph on this owner.
            if(focusWanted)focusFailed=true;else failed.add(mode);
            try{dispose();}
            catch(retirementError){
              throw new AggregateError([error,retirementError],"Room effect draw and retirement failed");
            }
            console.warn("Room effect unavailable:",focusWanted?"photo-focus":mode,error);
            if(focusWanted)continue;
          }
        }
        mode=mode==="ssao-fxaa"?"contact":mode==="contact"?"bloom":undefined;
      }
    }
    dispose();renderer.render(scene,camera);reportPhotoFocus(photoFocus?"unavailable":"off");reportMode("off");
  }
  return {draw,dispose};
}
