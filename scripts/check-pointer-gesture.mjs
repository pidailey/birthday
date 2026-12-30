import {runBrowserCheck} from "./browser-check.mjs";

await runBrowserCheck(import.meta.url,{
  path:"/__pointer_check",
  entry:"checkPointerGesture",
  title:"Pointer gesture check",
  label:"Actual pointer ownership check:"
});
