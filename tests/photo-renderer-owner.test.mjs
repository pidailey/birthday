import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createPhotoTraceOwner} from "../src/rooms/photo-trace-owner.ts";

const runtime=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
const gate=runtime.slice(runtime.indexOf("var traceOwned="),runtime.indexOf("output.checkLoss?.();",runtime.indexOf("var traceOwned=")));
const canSubmit=new Function("renderer","photoMode","canDraw",gate+";return roomSubmission;");

test("a cancelled trace blocks its retired owner, never the renderer awaiting first presentation",()=>{
 const old={},replacement={},trace=createPhotoTraceOwner(),job=new AbortController();
 const photo={tracingFor:renderer=>trace.owns(renderer)};
 assert.equal(canSubmit(old,photo,true),true);
 trace.begin(old,job);
 assert.equal(canSubmit(old,photo,true),false);
 trace.cancel();
 assert.equal(job.signal.aborted,true);
 // The old asynchronous job intentionally has not completed yet.
 assert.equal(canSubmit(old,photo,true),false);
 assert.equal(canSubmit(replacement,photo,true),true);
 assert.equal(canSubmit(replacement,photo,false),false);
 trace.finish(job);
 assert.equal(canSubmit(old,photo,true),true);
});

test("stale capture completion cannot release another renderer's trace ownership",()=>{
 const first={},second={},trace=createPhotoTraceOwner(),a=new AbortController(),b=new AbortController();
 trace.begin(first,a);trace.cancel();trace.begin(second,b);trace.finish(a);
 assert.equal(trace.owns(first),false);
 assert.equal(trace.owns(second),true);
 trace.finish(b);assert.equal(trace.owns(second),false);
});
