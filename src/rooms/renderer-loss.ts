import type { WebGPURenderer } from "three/webgpu";
import type { RecoveryReason } from "./renderer-recovery.ts";

// Capture loss before init() can finish: Three installs its device/context
// listeners during initialization and a lost Renderer can silently no-op draws.
export function trackRoomRendererLoss(renderer: Pick<WebGPURenderer, "onDeviceLost" | "onError">) {
  let reason: RecoveryReason | null = null;
  let retired = false, validationErrors=0;
  let publish: ((reason: RecoveryReason) => void) | undefined;
  const onLost = renderer.onDeviceLost.bind(renderer);
  const onError = renderer.onError.bind(renderer);
  function mark(next: RecoveryReason) {
    if (retired || reason === next || reason === "memory-pressure") return;
    if (!reason || next === "memory-pressure") {
      reason = next;
      publish?.(next);
    }
  }
  renderer.onDeviceLost = info => {
    if (retired) return;
    mark("device-lost");
    onLost(info);
  };
  renderer.onError = info => {
    if (retired) return;
    // Three r187 forwards the actual GPUError constructor name as type.
    const type = (info as unknown as { type?: string }).type;
    if (type === "GPUOutOfMemoryError" || type === "GPUInternalError") {
      mark(type === "GPUOutOfMemoryError" ? "memory-pressure" : "device-lost");
    } else {
      if(type==="GPUValidationError")validationErrors=Math.min(Number.MAX_SAFE_INTEGER,validationErrors+1);
      onError(info);
    }
  };
  return {
    get reason() { return reason; },
    get validationErrors(){return validationErrors;},
    attach(listener: (reason: RecoveryReason) => void) {
      if (retired) return;
      publish = listener;
      if (reason) listener(reason);
    },
    checkGL(gl?: Pick<WebGL2RenderingContext, "isContextLost">) {
      if (!retired && gl && !reason) {
        try { if (gl.isContextLost()) mark("device-lost"); }
        catch { mark("device-lost"); }
      }
      return reason;
    },
    retire() { retired = true; publish = undefined; },
  };
}
