import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__phone_capture_check",
  entry:"checkPhoneCapture",
  title:"Phone capture check",
  label:"Actual multiplayer phone capture check:"
});
