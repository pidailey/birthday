import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__sky_check",
  entry:"checkSkyScattering",
  title:"Sky scattering check",
  label:"Actual two-layer sky scattering check:"
});
