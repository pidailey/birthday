import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__phone_notice_check",
  entry:"checkPhoneNotice",
  title:"Phone notice check",
  label:"Actual phone notice check:",
  timeoutMs:180000,
  noDiscovery:true,
  mobile:"portrait"
});
