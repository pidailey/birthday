import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__studio_light_check",
  entry:"checkStudioLight",
  title:"Studio lighting check",
  label:"Actual baked studio lighting check:",
  mobile:"iphone"
});
