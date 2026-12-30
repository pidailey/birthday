import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__baked_sky_check",
  entry:"checkBakedSky",
  title:"Baked sky check",
  label:"Actual compact and HD sky capture check:"
});
