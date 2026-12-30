import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__map_comparison_check",
  entry:"checkMapComparison",
  title:"Map comparison check",
  label:"Actual map comparison check:",
  timeoutMs:180000,
  noDiscovery:true,
  mobile:"portrait"
});
