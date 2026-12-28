import {graphicsDevice,type GraphicsDeviceInfo} from './device-graphics-profile.ts';
// The browser composites the video independently of the room's WebGL canvas.
export function isMobileScreen(info:GraphicsDeviceInfo) {
  return graphicsDevice(info).mobile;
}

let phoneVideo: HTMLIFrameElement | null = null;

export function setPhoneVideo(frame: HTMLIFrameElement | null) {
  phoneVideo = frame;
}

export function hasPhoneVideo() {
  return !!phoneVideo?.isConnected;
}

export function createRoomDrawGate() {
  let lastLimit = 0;
  let nextDraw = -Infinity, lastDraw = -Infinity;

  return (now: number, limit: number) => {
    if (limit !== lastLimit) {
      lastLimit = limit;
      nextDraw = lastDraw = -Infinity;
    }
    if (limit) {
      const interval = 1000 / limit;
      const tolerance = Math.min(3, interval * .15);
      // Small rAF jitter must not phase-lock a 60-Hz display to 30 FPS.
      // Keep phase across at most one missed deadline, without allowing
      // multiple immediate catch-up submissions on a high-refresh display.
      if (now + tolerance < nextDraw || now - lastDraw < interval * .5 - tolerance) return false;
      const late = now - nextDraw;
      // Reanchor after genuine jank, backgrounding or sustained GPU blockage.
      nextDraw = late > interval + tolerance ? now + interval : nextDraw + interval;
      lastDraw = now;
    }
    return true;
  };
}

// Bound a runaway queue without capping frame rate: completion notices can arrive ~100 ms late during video playback.
// Never block input or wait synchronously for GPU progress.
export function createRenderBacklog(queue?: Pick<GPUQueue, "onSubmittedWorkDone">, maxPending = 8) {
  const frames = new Map<number, number>();
  let serial = 0, completed = 0;
  let failed = false;
  const fail = () => {
    frames.clear();
    failed = true;
  };
  return {
    // A rejected fence is not a working renderer without throttling. Keep it
    // closed until the controller replaces the failed device.
    get ready() { return !failed && (!queue || frames.size < maxPending); },
    get failed() { return failed; },
    get completed() { return completed; },
    get pending() { return frames.size; },
    retire() { fail(); },
    oldestAge(now: number) {
      const started = frames.values().next().value;
      return started === undefined ? 0 : Math.max(0, now - started);
    },
    submitted(now: number) {
      if (failed) return;
      // WebGL has no WebGPU fence. This hook runs only after the ordinary
      // scene draw returns; do not add gl.finish() or a second GPU fence.
      const frame = ++serial;
      if (!queue) { completed = frame; return; }
      frames.set(frame, now);
      try {
        void queue.onSubmittedWorkDone().then(() => {
          if (failed) return;
          completed = Math.max(completed, frame);
          // A fence covers all earlier submissions, even if callbacks arrive together.
          for (const pending of frames.keys()) {
            if (pending > frame) break;
            frames.delete(pending);
          }
        }, fail);
      } catch {
        fail();
      }
    },
  };
}

export function createFrameMeter() {
  let last: number | undefined;
  let frames = 0, duration = 0, worst = 0, queueAge = 0;
  let simulation = 0, submission = 0, phaseFrames = 0;
  let stats = { fps: 0, worstMs: 0, queueMs: 0, simulationMs: 0, submissionMs: 0 };
  function clearPhases() { simulation = submission = phaseFrames = 0; }
  return {
    get stats() { return stats; },
    observeQueue(age: number) { queueAge = Math.max(queueAge, age); },
    // CPU timings are wall-clock costs of simulation/preparation and command
    // submission. Queue completion age is reported separately, not as GPU time.
    observePhases(simulationMs: number, submissionMs: number) {
      if (![simulationMs, submissionMs].every(x => Number.isFinite(x) && x >= 0)) return;
      simulation += simulationMs;
      submission += submissionMs;
      phaseFrames++;
    },
    reset() {
      last = undefined;
      frames = duration = worst = queueAge = 0;
      clearPhases();
      // Do not present a previous device/visible window as current. Idle
      // RAFs can reset repeatedly; allocate only on an actual change.
      if (stats.fps !== 0 || stats.worstMs !== 0 || stats.queueMs !== 0 ||
          stats.simulationMs !== 0 || stats.submissionMs !== 0) {
        stats = { fps: 0, worstMs: 0, queueMs: 0, simulationMs: 0, submissionMs: 0 };
      }
    },
    record(now: number) {
      const elapsed = last === undefined ? 0 : now - last;
      last = now;
      if (elapsed <= 0) return;
      frames++;
      duration += elapsed;
      worst = Math.max(worst, elapsed);
      if (duration >= 750) {
        stats = { fps: Math.round(frames * 1000 / duration), worstMs: Math.round(worst), queueMs: Math.round(queueAge),
          simulationMs: Math.round(simulation * 10 / Math.max(1, phaseFrames)) / 10,
          submissionMs: Math.round(submission * 10 / Math.max(1, phaseFrames)) / 10 };
        frames = duration = worst = queueAge = 0;
        clearPhases();
      }
      return elapsed;
    },
  };
}

// Lost or stalled GPU completions must not permanently gate room rendering.
// Mobile can spend several seconds compiling/uploading a newly visible room.
// A delayed RAF or one slow frame is not evidence of actual device loss.
export const MOBILE_QUEUE_STALL_MS=8000;
const MOBILE_QUEUE_POLL_SLICE_MS=250;
export function createDrawWatchdog(mobile=false) {
  let since: number | undefined, lastPoll:number|undefined, lastCompleted:number|undefined, blockedObserved=0;
  return (now: number, blocked: boolean, completed=0) => {
    if (!blocked) {
      since=lastPoll=lastCompleted=undefined;blockedObserved=0;
      return false;
    }
    if(!mobile){
      // Preserve the original desktop watchdog.
      since??=now;
      return now-since>=2500;
    }
    if(!Number.isFinite(now)||!Number.isFinite(completed)||lastPoll===undefined||now<lastPoll||completed!==lastCompleted){
      lastPoll=Number.isFinite(now)?now:undefined;lastCompleted=completed;blockedObserved=0;
      return false;
    }
    // Only count repeatedly observed, visible blockage with no completion
    // progress. A background/OS/main-thread gap contributes at most one slice,
    // so a resumed RAF cannot immediately condemn a healthy native renderer.
    blockedObserved+=Math.min(now-lastPoll,MOBILE_QUEUE_POLL_SLICE_MS);
    lastPoll=now;
    return blockedObserved>=MOBILE_QUEUE_STALL_MS;
  };
}

// Device UI lives outside the canvas. One broken overlay must not stop the
// scene, trigger GPU replacement or flood the console on every frame.
export function protectOverlay(name: string, update: (now: number) => void) {
  let retryAt = 0;
  return (now: number) => {
    if (now < retryAt) return;
    try {
      update(now);
    } catch (error) {
      retryAt = now + 250;
      console.warn(name + " overlay update failed", error);
    }
  };
}

// iPad Safari can request the desktop site and report itself as a Mac.
export function isAppleTouchDevice(info:GraphicsDeviceInfo) {
  return graphicsDevice(info).apple;
}

export function appleRenderScale(width: number, height: number, requested: number) {
  return Math.min(requested, Math.sqrt(950_000 / Math.max(1, width * height)));
}
