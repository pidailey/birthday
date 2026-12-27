// Filtered wind, tyres and distant low traffic share the existing Web Audio
// ambience group. Two beds at most, in the listener's estate coordinates.
export function streetSound(x:number,y:number,z:number,day:number,rain:number,seconds:number,air:number){
  const street=Math.min(1,Math.max(0,(Math.max(-x,x-36,z-22,-14-z)+1)/11))*air;
  if(street<.005)return [];
  const flow=.42+.35*day+.09*Math.sin(seconds*.107)+.045*Math.sin(seconds*.51);
  const cycle=seconds%37,offset=cycle<15?(cycle-7)*7:(26-cycle)*5;
  const approach=Math.max(0,1-Math.abs(offset)/37);
  return [
    {id:"urban-distance",position:null,roll:0,lowHz:96,highHz:610,lowGain:.06,highGain:.009,gain:street*flow,cutoff:520+air*860},
    {id:"urban-tyres",position:{x:x+offset,y:y-1.1,z:z+(cycle<15?7:-9)},roll:.12,lowHz:171,highHz:1630,lowGain:.049,highGain:.012+.015*rain,gain:street*flow*approach**2,cutoff:840+1700*approach}
  ];
}
