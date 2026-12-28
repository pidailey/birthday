// One replacement transaction at a time. The world and device overlays belong
// to the caller, not the renderer; a failed candidate must never become live.
export type RecoveryReason = "device-lost" | "queue-failed" | "queue-stalled" | "draw-failed" | "memory-pressure";
type RecoveryWait = "pending" | "cooldown" | "exhausted";
type Hooks<T> = {
  now: () => number;
  signal: AbortSignal;
  visible: () => boolean;
  isNative: () => boolean;
  retire: () => void | Promise<void>;
  open: (forceWebGL: boolean) => Promise<T>;
  install: (candidate: T) => void;
  discard: (candidate: T) => void | Promise<void>;
  starting: () => void;
  failed: () => void;
  waiting?: (state: RecoveryWait, delayMs: number) => void;
};
const MOBILE_ATTEMPT_LIMIT = 3;
const MOBILE_STABLE_MS = 10000;
const MOBILE_STABLE_FRAMES = 30;
function guardedCleanup(cleanup: () => void | Promise<void>) {
  // A cleanup failure never makes the new device unusable or generates an
  // unhandled rejection. Release calls themselves must be idempotent.
  return Promise.resolve().then(cleanup).catch(() => {});
}
export function createRendererRecovery<T>(hooks: Hooks<T>, timeoutMs = 15000, mobile = false) {
  let flight: Promise<void> | undefined;
  let retryAfter = 0, lastNativeTry = -Infinity;
  let attempts = 0, restored = 0, opening = 0;
  let lastLatencyMs = 0, lastReason: RecoveryReason | null = null;
  let episodeAttempts = 0, stableSince: number | undefined, stableFrames = 0, lastFrame: number | undefined, lastCompleted = 0;
  let lastWait: RecoveryWait | undefined, awaitingPresentationAt:number|undefined;
  const active = () => !hooks.signal.aborted;
  function resetStreak() { stableSince=lastFrame=undefined;stableFrames=lastCompleted=0; }
  function wait(state: RecoveryWait, delay = 0) {
    if (lastWait === state) return;
    lastWait = state;
    try { hooks.waiting?.(state, delay); } catch { /* never block recovery */ }
  }
  function mobileDelay() { return 15000 * 2 ** Math.max(0,episodeAttempts-1); }
  function openWithDeadline(forceWebGL: boolean): Promise<T> {
    return new Promise((resolve, reject) => {
      let pending = true;
      function cancel(error: Error) {
        if (!pending) return;
        pending = false;
        finish();
        reject(error);
      }
      const canceled = () => cancel(new Error("Recovery canceled"));
      const timer = setTimeout(() => cancel(new Error("Renderer initialization timed out")), timeoutMs);
      function finish() {
        clearTimeout(timer);
        hooks.signal.removeEventListener("abort", canceled);
      }
      hooks.signal.addEventListener("abort", canceled, { once: true });
      if (!active()) { canceled(); return; }
      // A browser cannot cancel requestAdapter()/requestDevice(). Keep the
      // allocation occupied through late-candidate cleanup, not just open().
      opening++;
      Promise.resolve().then(() => { if(!active())throw Error("Recovery canceled");return hooks.open(forceWebGL); }).then(candidate => {
        if (!pending) { return guardedCleanup(() => hooks.discard(candidate)); }
        pending = false;
        finish();
        resolve(candidate);
      }, error => {
        if (!pending) return;
        pending = false;
        finish();
        reject(error);
      }).finally(() => { opening--; });
    });
  }
  return {
    get stats() { return { attempts, restored, lastLatencyMs, lastReason, recovering: !!flight,
      ...(mobile?{recoveryEpisodeAttempts:episodeAttempts,recoveryPendingOpen:opening,recoveryExhausted:lastWait==="exhausted"}:{}),
    }; },
    // Installation alone is not a healthy generation. Renew the mobile retry
    // allowance after sustained visible, completed frames of that generation.
    presented(now:number, visible:boolean, completed:number) {
      if (!mobile || episodeAttempts===0) return;
      if (!visible || !Number.isFinite(now) || !Number.isFinite(completed) || completed<1) { resetStreak(); return; }
      if(awaitingPresentationAt!==undefined){
        restored++;lastLatencyMs=Math.max(0,Math.round(now-awaitingPresentationAt));awaitingPresentationAt=undefined;
      }
      if (stableSince===undefined || lastFrame===undefined || completed<lastCompleted || now-lastFrame>1000) {
        resetStreak();stableSince=lastFrame=now;lastCompleted=completed;return;
      }
      if (completed>lastCompleted) {
        stableFrames+=completed-lastCompleted;lastCompleted=completed;lastFrame=now;
      }
      if (now-stableSince>=MOBILE_STABLE_MS && stableFrames>=MOBILE_STABLE_FRAMES) {
        episodeAttempts=0;resetStreak();lastWait=undefined;
      }
    },
    request(reason: RecoveryReason) {
      const now = hooks.now();
      if (flight || !active() || !hooks.visible()) return;
      if(mobile){awaitingPresentationAt=undefined;resetStreak();}
      // Mobile permits ONE outstanding allocation, including late cleanup.
      // A hung browser open is not permission to create a competing context.
      if (mobile && opening>0) { wait("pending"); return; }
      if (mobile && episodeAttempts>=MOBILE_ATTEMPT_LIMIT) { awaitingPresentationAt=undefined;wait("exhausted");return; }
      if (opening>=2) return;
      if (now<retryAfter) { if(mobile)wait("cooldown",retryAfter-now);return; }
      // Keep the existing desktop cadence. Mobile tries native at most once
      // in each unhealthy episode; explicit memory pressure goes to WebGL2.
      const native = hooks.isNative() && now-lastNativeTry>=60000 &&
        (!mobile || (episodeAttempts===0 && reason!=="memory-pressure"));
      if (native) lastNativeTry = now;
      attempts++;
      if(mobile){episodeAttempts++;resetStreak();lastWait=awaitingPresentationAt=undefined;}
      retryAfter = now + (mobile?mobileDelay():4000);
      lastReason = reason;
      flight = Promise.resolve().then(async () => {
        hooks.starting();
        // Retire old attachments BEFORE allocating a replacement context.
        await guardedCleanup(hooks.retire);
        if (!active()) return;
        const candidate = await openWithDeadline(!native);
        let accepted = false;
        try {
          if (!active()) return;
          hooks.install(candidate);
          accepted = true;
          if(mobile)awaitingPresentationAt=now;
          else {restored++;lastLatencyMs=Math.max(0,Math.round(hooks.now()-now));}
        } finally {
          if (!accepted) await guardedCleanup(() => hooks.discard(candidate));
        }
      }).catch(() => {
        if (active()) {
          retryAfter = hooks.now() + (mobile?mobileDelay():15000);
          if(mobile)wait(opening>0?"pending":episodeAttempts>=MOBILE_ATTEMPT_LIMIT?"exhausted":"cooldown",retryAfter-hooks.now());
          else try { hooks.failed(); } catch { /* diagnostics cannot block recovery */ }
        }
      }).finally(() => { flight = undefined; });
      return flight;
    },
  };
}
