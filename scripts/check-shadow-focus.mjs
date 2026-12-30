import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__shadow_check",
  entry:"checkShadowFocus",
  title:"Shadow focus check",
  label:"Actual Ultra shadow focus check:"
});
