import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__puddle_check",
  entry:"checkPuddleShading",
  title:"Puddle shading check",
  label:"Actual rain pooling shader check:"
});
