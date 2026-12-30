import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__residency_check",
  entry:"checkReflectionResidency",
  title:"Reflection residency check",
  label:"Actual reflection residency check:"
});
