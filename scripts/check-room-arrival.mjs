import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__room_arrival_check",
  entry:"checkRoomArrival",
  title:"Room arrival check",
  label:"Actual room arrival check:",
  timeoutMs:180000,
  noDiscovery:true,
  mobile:"portrait"
});
