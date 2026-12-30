import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__party_link_check",
  entry:"checkPartyLink",
  title:"Party link check",
  label:"Actual party link check:",
  timeoutMs:180000,
  noDiscovery:true,
  mobile:"portrait"
});
