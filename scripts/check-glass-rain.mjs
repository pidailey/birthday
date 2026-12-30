import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__glass_rain_check",
  entry:"checkGlassRain",
  title:"Glass rain check",
  label:"Actual glazing rain shader check:",
  mobile:"android"
});
