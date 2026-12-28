import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStudioFeedBacking,STUDIO_FEED_WIDTH,STUDIO_FEED_HEIGHT} from '../src/rooms/auditorium/studio/feed-backing.ts';
const dimensions=c=>[c.width,c.height];
function fixture(mobile){
 const made=[],painted=[];
 const backing=createStudioFeedBacking(mobile,()=>{const c={width:300,height:150,id:made.length};made.push(c);return c;},
  c=>painted.push([c.id,c.width,c.height]));
 return {...backing,made,painted};
}
test('desktop still allocates and paints the original feed and standby dimensions in original order',()=>{
 const x=fixture(false);
 assert.deepEqual(dimensions(x.feed),[1152,512]);
 assert.deepEqual(dimensions(x.standby),[1152,512]);
 assert.deepEqual(x.painted,[[1,1152,512],[0,1152,512]]);
 assert.equal(x.ensureFeed(),false);assert.equal(x.ensureStandby(),false);assert.equal(x.hide(),false);
 assert.deepEqual(x.painted,[[1,1152,512],[0,1152,512]]);
});
test('mobile hidden producer canvases are tiny but visible standby and feed are exact-size initialized',()=>{
 const x=fixture(true);
 const feed=x.feed,standby=x.standby;
 assert.deepEqual(dimensions(feed),[1,1]);assert.deepEqual(dimensions(standby),[1,1]);assert.equal(x.painted.length,0);
 assert.equal(x.ensureStandby(),true);
 assert.deepEqual(dimensions(feed),[1,1]);assert.deepEqual(dimensions(standby),[STUDIO_FEED_WIDTH,STUDIO_FEED_HEIGHT]);
 assert.deepEqual(x.painted,[[1,1152,512]]);
 assert.equal(x.ensureStandby(),false);assert.equal(x.ensureFeed(),true);
 assert.deepEqual(dimensions(feed),[1152,512]);
 assert.deepEqual(x.painted,[[1,1152,512],[0,1152,512]]);
 assert.equal(x.ensureFeed(),false);assert.equal(x.hide(),true);assert.equal(x.hide(),false);
 assert.deepEqual(dimensions(feed),[1,1]);assert.deepEqual(dimensions(standby),[1,1]);
 assert.equal(x.ensureFeed(),true);assert.equal(x.ensureStandby(),true);
 assert.equal(x.feed,feed);assert.equal(x.standby,standby);
 assert.deepEqual(x.painted,[[1,1152,512],[0,1152,512],[0,1152,512],[1,1152,512]]);
});

test('actual studio console feed consumers initialize full backing before their direct image draw',()=>{
 const read=file=>readFileSync(new URL('../src/rooms/auditorium/studio/'+file,import.meta.url),'utf8');
 const consoleSource=read('console.ts'),scene=read('scene.ts'),studio=read('index.ts');
 assert.match(consoleSource,/else ensureFeedBacking\(\);\s*preview\.drawImage\(video \? feed : canvas,/);
 assert.equal((scene.match(/api\.ensureFeedBacking\)/g)||[]).length,2);
 assert.match(studio,/ensureFeedBacking:\(\)=>\{backing\.ensureFeed\(\);\}/);
 const x=fixture(true);
 x.ensureFeed(); // explicit console-visible feed, no active media signal
 assert.deepEqual(dimensions(x.feed),[1152,512]);assert.deepEqual(x.painted,[[0,1152,512]]);
});
