import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__phone_edge_privacy_check",
  entry:"checkPhoneEdgePrivacy",
  title:"Phone edge privacy check",
  label:"Actual phone edge privacy check:",
  timeoutMs:180000,
  noDiscovery:true,
  mobile:"portrait"
});
