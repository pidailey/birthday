export type CityQuality="Auto"|"Detail"|"Performance";

// Startup only: keep base geometry and collision usable, then enable the
// requested close detail after the renderer has submitted two frames and its
// queue/fence is ready. Quality selections are never queued or overwritten.
export class CityStartupDetail {
  private released=false;
  private visibleBaseStart?:number;
  tryRelease(drawSerial:number,backendReady:()=>boolean){
    if(this.released||drawSerial<2||!backendReady())return false;
    this.released=true;return true;
  }
  // Deferred mobile city entry can occur after hundreds of indoor frames.
  // Count only successful draw serials after the exact nearby base tile is
  // visible, not indoor frames or a new renderer's reset serial.
  tryReleaseVisible(drawSerial:number,baseVisible:boolean,backendReady:()=>boolean){
    if(this.released)return false;
    if(!baseVisible||!Number.isSafeInteger(drawSerial)||drawSerial<0){this.suspendVisible();return false}
    if(this.visibleBaseStart===undefined||drawSerial<this.visibleBaseStart){
      this.visibleBaseStart=drawSerial;return false;
    }
    return this.tryRelease(drawSerial-this.visibleBaseStart,backendReady);
  }
  suspendVisible(){this.visibleBaseStart=undefined}
  policy(quality:CityQuality,low:boolean){
    return {low,realism:this.released&&quality!=="Performance",near:this.released&&quality!=="Performance"};
  }
}
