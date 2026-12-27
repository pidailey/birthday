import test from "node:test";
import assert from "node:assert/strict";
import {CH, CHL, LET, SVG, row, grp, swt, PAGES, DOCK, registerNativePhoneApps} from "../src/phoneos-markup.ts";
import {createYoutubeMarkup} from "../src/phoneos-youtube-markup.ts";

test("phone presentation preserves ordered native registrations and delegates lifecycle to the caller", () => {
  const ids=["phone","messages","safari","music","camera","settings","clock","calendar","instructions","house-map","home","youtube","shorts","radio","netflix"];
  const names=ids.map(id=>id==="house-map"?"houseMapApp":id+"App");
  let calls=0;
  const handlers=Object.fromEntries(names.map(name=>[name,()=>{calls++;return name;}]));
  const registered=[];
  registerNativePhoneApps((...args)=>registered.push(args),handlers);
  assert.equal(calls,0);
  assert.deepEqual(registered.map(r=>r[0]),[...ids,"room"]);
  for(const [i,id] of ids.entries()){
    assert.equal(registered[i][0],id);
    assert.equal(registered[i][4],handlers[names[i]]);
  }
  assert.equal(registered.find(r=>r[0]==="room")[4],null);
  assert.equal(registered.find(r=>r[0]==="clock")[5],"clk");
  assert.equal(registered.find(r=>r[0]==="calendar")[5],"cal");
  assert.deepEqual(DOCK,["phone","safari","messages","music"]);
  assert.deepEqual(PAGES[0].slice(0,3),["instructions","home","house-map"]);
  assert.equal(new Set([...PAGES.flat(),...DOCK]).size,PAGES.flat().length+DOCK.length);
});

test("native row, switch, icon and keypad presentation retains accessible markup",()=>{
  assert.equal(SVG("<path/>"),'<svg viewBox="0 0 24 24" ><path/></svg>');
  assert.equal(row("",0,"Label","Value"),'<div class="sr " ><span>Label</span><em>Value</em></div>');
  assert.ok(row("#123","gear","Settings","","settings").includes('data-go="settings" role="button" tabindex="0"'));
  assert.ok(row("#123","gear","Settings","","settings").endsWith(CH+"</div>"));
  assert.ok(row("",0,"Toggle","",0,swt(true)).includes('role="switch" tabindex="0" aria-checked="true"'));
  assert.equal(grp([swt(false)]),'<div class="sg"><div class="sw " role="switch" tabindex="0" aria-checked="false"></div></div>');
  assert.ok(CHL.includes("viewBox"));
  assert.deepEqual(LET,["","ABC","DEF","GHI","JKL","MNO","PQRS","TUV","WXYZ"]);
});

test("YouTube initial static presentation is deterministic and does not share mutable per-window tab state",()=>{
  const a=createYoutubeMarkup(),b=createYoutubeMarkup();
  assert.deepEqual(a,b);
  assert.notEqual(a.TABS,b.TABS);
  assert.notEqual(a.TABS[0],b.TABS[0]);
  assert.equal(a.TABS[0][0],"Home");
  assert.ok(a.html.includes('class="rs yx-home-results"'));
  assert.ok(a.html.includes('aria-label="Play" inert'));
  assert.ok(a.html.includes('aria-label="Settings" inert'));
  assert.ok(a.html.includes('data-k="q" data-v="hd720" class="on"'));
  assert.ok(a.html.includes('data-k="r" data-v="1" class="on"'));
});
