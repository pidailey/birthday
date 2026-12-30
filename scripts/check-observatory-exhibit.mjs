import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__observatory_exhibit",
  entry:"checkObservatoryExhibit",
  title:"Observatory exhibit check",
  label:"Actual observatory exhibit check:",
  timeoutMs:180000,
  mobile:"portrait"
});
