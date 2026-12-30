import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__carpet_check",
  entry:"checkCarpetSurface",
  title:"Carpet surface check",
  label:"Actual wool carpet material check:"
});
