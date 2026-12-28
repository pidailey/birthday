// A replacement device existing is not the same as a room successfully drawn
// by it. Idle timers, tab lifecycle, input and camera tweens share this gate.
export function createVisiblePoseGate<T extends object>(initial:T) {
  let owner=initial, phase:"waiting"|"live"|"lost"="waiting";
  let pausedAt:number|undefined, pausedMs=0;
  return {
    get live(){return phase==="live";},
    time(now:number){return (pausedAt??now)-pausedMs;},
    lose(now:number){
      if(phase==="lost")return false;
      pausedAt??=now;
      phase="lost";
      return true;
    },
    install(replacement:T){owner=replacement;phase="waiting";},
    observe(candidate:T,visible:boolean,completed:number,now:number){
      if(phase!=="waiting"||candidate!==owner||!visible||!(completed>0))return false;
      if(pausedAt!==undefined){pausedMs+=Math.max(0,now-pausedAt);pausedAt=undefined;}
      phase="live";
      return true;
    },
  };
}
