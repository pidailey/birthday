// Original procedural urban audio. No sampled speech, music, vehicle or
// street recordings. Reuse the existing bounded filtered-noise layers.
type RoadAnchor={x:number;z:number;dx?:number;dz?:number;before?:number;after?:number};
type Listener={x:number;y:number;z:number};
type Passing={cycle:number;x:number;z:number;dx:number;dz:number;y:number;start:number;end:number};
const clamp=(n:number)=>Math.min(1,Math.max(0,Number.isFinite(n)?n:0));
const cycleSeconds=29;

// Airflow and distant traffic remain quiet beneath other game audio. Inside
// the glass house, optionally admit only muffled ambient sound, not local
// vehicle noise. An enclosed basement remains completely isolated.
function streetGain(p:Listener,air:number,throughGlass:boolean){
  const edge=Math.max(-p.x,p.x-36,p.z-22,-14-p.z);
  return clamp((edge+1)/11)*clamp(air)+(throughGlass?.13*clamp(air):0);
}
function bed(gain:number,flow:number,air:number){
  return {id:"urban-distance",position:null,roll:0,lowHz:96,highHz:610,lowGain:.06,highGain:.009,gain:gain*flow,cutoff:420+clamp(air)*1050};
}

/** One diffuse bed and one bounded, world-anchored passing-traffic cue at
 * most. A real nearest mapped road centre and tangent (if available) are
 * sampled once per pass. The source no longer follows the listener's
 * position, and starts/ends inaudibly instead of jumping across the stereo
 * field. The simulated cue is not a claim about observed real traffic. */
export class StreetSoundscape{
  private passing:Passing|null=null;
  sample(x:number,y:number,z:number,day:number,rain:number,seconds:number,air:number,road?:RoadAnchor,throughGlass=false){
    if(![x,y,z,seconds].every(Number.isFinite))return [];
    const p={x,y,z},gain=streetGain(p,air,throughGlass);
    if(gain<.005){this.passing=null;return []}
    const flow=.40+.37*clamp(day)+.065*Math.sin(seconds*.109)+.035*Math.sin(seconds*.47);
    const distant=bed(gain,flow,air);
    if(throughGlass||!road||![road.x,road.z].every(Number.isFinite))return [distant];
    const cycle=Math.floor(seconds/cycleSeconds),phase=seconds-cycle*cycleSeconds;
    if(this.passing?.cycle!==cycle){
      const directionLength=Math.hypot(road.dx??0,road.dz??0);
      // Never infer a driving route beyond verified mapped segment bounds.
      // Without tangent/extent, retain a stationary road-local filtered cue.
      // Near a short curve or junction a stationary cue is also safer.
      const hasSegment=directionLength>.01&&Number.isFinite(road.before)&&Number.isFinite(road.after);
      const dx=hasSegment?road.dx!/directionLength:0,dz=hasSegment?road.dz!/directionLength:0;
      const low=hasSegment?-Math.min(46,Math.max(0,road.before!)):0;
      const high=hasSegment?Math.min(46,Math.max(0,road.after!)):0;
      const direction=cycle%2===0?1:-1;
      this.passing={cycle,x:road.x,z:road.z,dx,dz,y:y-1.1,start:direction>0?low:high,end:direction>0?high:low};
    }
    const a=this.passing;
    const duration=12,progress=clamp((phase-2)/duration);
    const along=a.start+(a.end-a.start)*progress;
    const position={x:a.x+a.dx*along,y:a.y,z:a.z+a.dz*along};
    const distance=Math.hypot(position.x-x,position.z-z);
    // Fade each event independently of the listener position, so the
    // source can safely be re-anchored at the next cycle.
    const window=phase>=2&&phase<=2+duration?Math.sin(Math.PI*progress)**2:0;
    const approach=1-clamp(distance/54),audible=window*(.20+.80*approach*approach);
    return [distant,
      {id:"urban-tyres",position,roll:.12,lowHz:171,highHz:1630,lowGain:.049,highGain:.012+.015*clamp(rain),
        gain:gain*flow*audible,cutoff:750+1900*approach}
    ];
  }
}

// Stateless compatibility fixture: normal gameplay owns a StreetSoundscape
// for stable spatial state and passes a mapped road point when loaded.
export function streetSound(x:number,y:number,z:number,day:number,rain:number,seconds:number,air:number){
  return new StreetSoundscape().sample(x,y,z,day,rain,seconds,air,{x,z:z+7,dx:1,dz:0,before:46,after:46});
}
