import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__phone_haptics_check",
  entry:"checkPhoneHaptics",
  title:"Phone haptics check",
  label:"Actual phone haptics check:",
  timeoutMs:180000,
  noDiscovery:true,
  mobile:"portrait"
});
