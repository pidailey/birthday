import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__collision_check",
  entry:"checkCollisionGrid",
  title:"Collision grid check",
  label:"Actual estate collision broadphase check:"
});
