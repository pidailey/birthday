import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveSavedPosition,canSaveCinemaStanding,FOYER_RESUME,RESUME_MARGIN} from '../src/rooms/resume-position.ts';
import {AUDITORIUM,TIER_Y,GALLERY,GALLERY_Z,isBlocked,floorAt} from '../src/rooms/auditorium/layout.ts';
import {access,serviceWalk} from '../src/rooms/auditorium/service-route.ts';
import {cinemaLocal,cinemaWorld,BASEMENT_Y,LIFT} from '../src/rooms/mansion/basement.ts';
import {within,estateFloor,estateZone,UPPER} from '../src/rooms/mansion/layout.ts';
const src=readFileSync(new URL('../src/rooms/runtime.ts',import.meta.url),'utf8');
const saver=src.slice(src.indexOf('function rememberStanding('),src.indexOf('function startSaver(){'));
const at=(delta)=>{const p=cinemaWorld({x:access,y:0,z:AUDITORIUM.z1+delta});return {x:p.x,z:p.z,floor:p.y}};
const valid=at(1),inside=at(.8),threshold=at(.15),service=at(-.8);
const makeRecord=p=>({v:1,room:{version:5,L:{bri:.5},...p,yaw:.7,wing:false},unrelated:{unchanged:true}});
const original=makeRecord(valid);
// Real cold geometry contract: auditorium rectangle, floor/collider, closed
// internal gallery partition. The resolver independently excludes service.
const geometry={
 estate:p=>estateFloor(p.x,p.z,p.floor),lift:()=>null,legacy:()=>false,
 cinema(p){const q=cinemaLocal({x:p.x,y:p.floor,z:p.z}),floor=BASEMENT_Y+floorAt(q.x,q.z,q.y);
  if(floor-BASEMENT_Y<.6&&Math.abs(q.z-GALLERY_Z)<RESUME_MARGIN&&Math.abs(q.x-GALLERY.doorX)<.85)return null;
  return isBlocked(q.x,q.z,RESUME_MARGIN)?null:floor;
 }
};
function saveAt(candidate,zone,stored=original){
 let record=JSON.stringify(stored),writes=0;
 const context={poseReady:()=>true,awake:true,cupBusy:false,PHN:{held:false},tw:null,sitting:null,echoOpen:false,studioFocus:null,window:{},photoMode:null,
  houseZone:()=>zone,camera:{position:{x:candidate.x,z:candidate.z}},floorHeight:()=>candidate.floor,
  localStorage:{getItem:k=>k==='birthday-save1'?record:null,setItem:(k,v)=>{assert.equal(k,'birthday-save1');record=v;writes++}},
  L:{bri:.8},yaw:1.2,home:{inWing:false,onStreet:false},holdStreetSave:null,streetSave:()=>false,
  canSaveCinemaStanding};
 new Function(...Object.keys(context),'var lastRoomSave="",lastStoredSave="",lastStanding,standingDirty=false;'+saver+';saveRoom()')(...Object.values(context));
 return {record:JSON.parse(record),writes};
}
test('reachable open speaker-gallery threshold is not cold-restorable, and cannot replace last valid B save',async()=>{
 const z=AUDITORIUM.z1+.15;
 assert.ok(serviceWalk(access,z,0,RESUME_MARGIN,true));
 assert.equal(serviceWalk(access,z,0,RESUME_MARGIN,false),false);
 assert.ok(within(AUDITORIUM,access,z,-.10));assert.equal(within(AUDITORIUM,access,z,RESUME_MARGIN),false);
 const originalRestore=await resolveSavedPosition(original.room,geometry);
 assert.equal(originalRestore.zone,'cinema');assert.equal(originalRestore.x,valid.x);
 const invalid=await resolveSavedPosition({...original.room,...threshold},geometry);assert.equal(invalid.x,FOYER_RESUME.x);
 const result=saveAt(threshold,'auditorium');
 assert.equal(result.writes,0);
 assert.deepEqual(result.record,original);
 const restored=await resolveSavedPosition(result.record.room,geometry);
 assert.deepEqual(restored,originalRestore);
});
test('legitimate standing B and upper gallery retain exact x/z/floor/yaw and unchanged v5 schema',async()=>{
 const b=saveAt(inside,'auditorium');assert.equal(b.writes,1);
 assert.deepEqual([b.record.room.x,b.record.room.z,b.record.room.floor,b.record.room.yaw,b.record.room.version],[inside.x,inside.z,inside.floor,1.2,5]);
 const restored=await resolveSavedPosition(b.record.room,geometry);assert.equal(restored.zone,'cinema');assert.equal(restored.x,inside.x);
 const upper={x:18,z:-1.75,floor:UPPER};assert.equal(estateZone(upper.x,upper.z,upper.floor),'gallery');
 const g=saveAt(upper,'gallery');assert.equal(g.writes,1);
 const u=await resolveSavedPosition(g.record.room,geometry);
 assert.deepEqual([u.x,u.z,u.floor,u.yaw,u.recovered],[upper.x,upper.z,upper.floor,1.2,false]);
 assert.deepEqual(g.record.unrelated,original.unrelated);
});
test('service interior and mid-lift remain excluded despite finite standing coordinates',async()=>{
 assert.ok(serviceWalk(access,AUDITORIUM.z1-.8,0,RESUME_MARGIN,true));
 assert.deepEqual(saveAt(service,'speaker-gallery').record,original);
 assert.deepEqual(saveAt({x:LIFT.center,z:(LIFT.z1+LIFT.z2)/2,floor:-6},'elevator').record,original);
 const s=await resolveSavedPosition({...original.room,...service},geometry);
 assert.equal(s.x,FOYER_RESUME.x);
});
test('closed internal auditorium gallery partition cannot replace a valid B save',async()=>{
 const p=cinemaWorld({x:GALLERY.doorX,y:0,z:GALLERY_Z+.1}),candidate={x:p.x,z:p.z,floor:p.y};
 assert.ok(within(AUDITORIUM,GALLERY.doorX,GALLERY_Z+.1,RESUME_MARGIN));
 const result=saveAt(candidate,'auditorium');assert.equal(result.writes,0);assert.deepEqual(result.record,original);
});
