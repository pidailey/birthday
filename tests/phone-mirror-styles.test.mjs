import test from "node:test";
import assert from "node:assert/strict";
import {screenSVG} from "../src/phone-view.ts";

test("every repeated handset mirror uses cached sanitized canonical styles",()=>{
 let scans=0;
 const originals={document:globalThis.document,CSSStyleRule:globalThis.CSSStyleRule,XMLSerializer:globalThis.XMLSerializer};
 class StyleRule {
  constructor(selectorText,cssText){this.selectorText=selectorText;this.cssText=cssText;}
 }
 const rules=[
  new StyleRule("#phdev","#phdev{visibility:hidden;transform:scale(.5);transition:opacity .3s}"),
  new StyleRule("#phscr","#phscr{background-image:url(https://example.invalid/private-wallpaper.png)}"),
  new StyleRule(".unrelated",".unrelated{display:none}"),
 ];
 globalThis.CSSStyleRule=StyleRule;
 globalThis.document={get styleSheets(){scans++;return [
  {cssRules:rules},
  {get cssRules(){throw new Error("Cross-origin stylesheet");}}
 ];}};
 globalThis.XMLSerializer=class{serializeToString(){return '<div id="phscr" class="os"/>';}};
 const screen={children:[],cloneNode(){return {removeAttribute(){}};}};
 try {
  const captures=Array.from({length:3},()=>decodeURIComponent(screenSVG(screen).split(",")[1]));
  for(const mirror of captures){
   assert.ok(mirror.includes("#phscr{background-image:none}"));
   assert.ok(!mirror.includes("example.invalid"));
   assert.ok(!mirror.includes(".unrelated"));
   assert.ok(mirror.includes("transition:none!important;animation:none!important"));
   assert.ok(mirror.includes("#phdev{visibility:visible!important;transform:none!important;width:393px!important;height:846px!important}"));
   assert.ok(mirror.includes('viewBox="0 0 393 846"'));
  }
  assert.equal(captures[0],captures[1]);
  assert.equal(captures[1],captures[2]);
  assert.equal(scans,1,"cached final styles need no repeat stylesheet scans");
 }finally{
  for(const [key,value] of Object.entries(originals)){
   if(value===undefined)delete globalThis[key];else globalThis[key]=value;
  }
 }
});
