import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__graphics_status_check",
  entry:"checkGraphicsStatus",
  title:"Graphics status check",
  label:"Actual graphics status check:",
  timeoutMs:180000,
  noDiscovery:true,
  mobile:"portrait"
});
