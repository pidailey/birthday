import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__box_check",
  entry:"checkRoutingReflection",
  title:"Regional reflection check",
  label:"Actual regional reflection check:",
  mobile:"android"
});
