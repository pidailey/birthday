import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {avPage,gfxPage,hubDashboardMarkup,pad,ico,sw,card,greet,hubDate,hubTime} from '../src/rooms/runtime-hub-markup.ts';

// Golden SHA-256 values were generated from the original production helper
// bodies in runtime.ts before extraction. Capture all existing HTML bytes,
// including aria-pressed, data-action, option text and default/unknown states.
const sha=text=>createHash('sha256').update(text).digest('hex');
const graphics=[
 [{q:'ultra',res:'auto',an:'16',fps:'0',drs:1,meter:0,md:1,reflections:'high'},'290327cbe5672a80844f76bf92502353a9e01f1b1fbfe3d425bc06a06b652224'],
 [{q:'low',res:'0.75',an:'1',fps:'30',drs:0,meter:1,md:0,reflections:'off'},'2aa27523645798299512acc1e78fd59ff4286ac79e4731a1b68d876aebcd5076'],
 [{q:'med',res:'1.5',an:'4',fps:'60',drs:1,meter:1,md:0,reflections:'baked'},'abce3a5afa497af21a993ce8460044ad5f8c861c66e2d23b833c6c1b5e36c175'],
 [{q:'high',res:'2',an:8,fps:60,drs:1,meter:0,md:1,reflections:'high'},'46d707a454dde613d86732962f1321168a8c0b36558f2762b892373e236ffeb3'],
];
const av={vol:'47',ambienceVol:'-10',uiVol:'139',effectsVol:'oops',mediaVol:'22.8',sfx:1,amb:0,thunder:1,spatial:0,hdrb:1,capt:0,hap:0,silent:1,p3:1,lowlat:0,surr:'5.1',sr:'96',hrtf:1};
const date=h=>({getHours:()=>h,toLocaleTimeString:(locale,options)=>{assert.deepEqual(locale,[]);assert.deepEqual(options,{hour:'numeric',minute:'2-digit',hour12:true});return '5:05 PM'},toLocaleDateString:(locale,options)=>{assert.deepEqual(locale,[]);assert.deepEqual(options,{weekday:'short',month:'short',day:'numeric'});return 'Sun, Dec 28'}});
const icons=Object.freeze({cloud:'<cloud/>',bulb:'<bulb/>',tv:'<tv/>'}),lights=Object.freeze({room:1,desk:0,tv:1});
const weather=Object.freeze({temp:3,high:8,low:-3,label:'Rain',icon:'<rain/>'});

test('graphics preferences preserve exact HTML and all four preset states',()=>{
 for(const [state,expected] of graphics)assert.equal(sha(gfxPage(Object.freeze(state))),expected,state.q);
});
test('audio markup preserves desktop, iOS, Android and unknown platform options and volume clamping',()=>{
 for(const [plat,expected] of [
  ['pc','c143fe0d9e1cc103f665ac74d025db8aee8c715af66a1dfbc8e2a857535fe0da'],
  ['ios','a33f875ab5dfe1672fb2b8cc9d2b27af0b12a2680ca6155e238aed7c997fdd48'],
  ['and','6336c10bbc2181fdbc22e0f36efe36c81ff7f11a4f3890930c12b2bf800b3746'],
  ['unknown','d2a5c378baafe26620477f91b260d0fae7a49b36237b7c5416870b4f4430d3ab'],
 ])assert.equal(sha(avPage(Object.freeze({...av,plat}))),expected,plat);
});
test('dashboard preserves weather absence, live reading, device state, greeting and icon fallback bytes',()=>{
 for(const [h,w,ix,expected] of [
  [5,null,icons,'cab0c7aa461dfd55aed68e3fc79c302865f75bb77aaf336aad9129b0a03d12d9'],
  [12,weather,icons,'0342c524817c27aac388f4924e12855c7c00ccc3a269fe677d63dfeef9102a73'],
  [18,weather,Object.freeze({...icons,person:'<person/>'}),'f9c16828bd0511b9ba81983a99f74a96638d08cada6d2a76467226ada20067bb'],
 ])assert.equal(sha(hubDashboardMarkup(date(h),w,ix,lights)),expected,String(h));
});
test('primitive controls and locale-aware date formatting preserve exact output',()=>{
 const actual=JSON.stringify([pad(5),pad(12),ico('<line/>',true),ico('<line/>'),sw(1,'on','On','Caption',true),sw(0,'off','Off'),card('tv','<tv/>','TV','Standby','Turn on'),greet(date(0)),greet(date(12)),greet(date(18)),hubDate(date(5)),hubTime(date(5))]);
 assert.equal(sha(actual),'c00294b877226a50d213b074d80e86aebf84873ebb4a6ed73277dc26fc67f3c3');
});
